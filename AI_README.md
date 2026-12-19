# コンシェルジュAI向けデータ参照・更新ルール

## 現在のリストを確認するとき

買い物リストの現状を質問された場合は、会話履歴に残った商品一覧を現在の情報として使わず、必ずこのリポジトリの `ai-data/shopping-list.json` をその都度取得して確認する。

- 対象ファイル: `ai-data/shopping-list.json`
- このファイルはSupabaseから取得した読み取り用スナップショット。
- `fetched_at` を確認し、取得時刻を回答に明記する。
- ファイルを今回の応答で取得できなかった場合は、最新状態を確認できていないと伝える。過去の内容で補完しない。
- `status=active` は現在の買い物リスト、`status=completed` は完了リスト。
- `checked=true` はチェック済みを示す。
- この表示用ファイルを直接編集してはならない。

## リストを更新するとき

AIによる更新は、表示用ファイルを直接書き換えず、`ai-data/shopping-list-update.json` に更新要求を記入する方式とする。

更新要求の作成手順:

1. 必ず今回の応答中に `ai-data/shopping-list.json` をGitHubから取得する。
2. `items` の全項目を確認する。activeだけでなくcompletedも含める。
3. `fetched_at` の値をそのまま控える。
4. ユーザーの指示を反映したリスト全体を作成する。指示されていない項目は削除・変更しない。
5. `ai-data/shopping-list-update.json` の各欄を次のように記入する。
   - `schema_version`: 1
   - `request_status`: 更新要求を提出するときは `pending`
   - `list_id`: この共有リストのIDを維持する
   - `request_id`: 更新要求ごとに新しいUUIDを設定する
   - `expected_fetched_at`: 取得した表示用ファイルの `fetched_at` をそのまま設定する
   - `expected_items`: 取得した `items` 全体を、項目・値・配列順を保って複製する
   - `new_items`: 変更後のリスト全体を記入する。既存項目の `id` と `created_at` は維持し、新規項目ではこれらを省略してよい。全項目の `name`, `checked`, `status`, `sort_order` を正しく指定する
6. 更新要求ファイルを書き込んだだけでは、更新成功と判断しない。Supabaseへの保存成功が確認されるまで、ユーザーに更新完了と伝えない。

## 更新処理側で行う検証

- `request_status=pending` 以外は処理しない。
- `list_id`、`schema_version`、JSON形式、各項目の必須値を検証する。
- GitHubの現在の表示用ファイルと `expected_fetched_at` および `expected_items` を照合する。
- `expected_items` はactiveとcompletedの全項目を対象とし、項目の値と配列順を含めて比較する。JSONオブジェクトのキー順だけには依存しない。
- 一致しなければSupabaseを変更せず、競合として失敗を返す。
- 照合後に別の更新が割り込まないよう、照合とSupabaseへの保存を一体の処理として実装する。
- Supabaseへの保存成功後に限り、既存のSupabase→GitHub表示用スナップショット同期へ進む。
- 失敗時は表示用ファイルを更新せず、更新成功と扱わない。

## 現在の実装状況

- AI更新要求を処理するEdge Function `process-ai-shopping-list-update` を実装・デプロイ済み。
- GitHub Actions `process-ai-shopping-list-update.yml` を作成済み。更新要求ファイルへのpushをきっかけにEdge Functionを呼び出す。
- 処理結果は `ai-data/shopping-list-update-result.json` に記録する。
- Supabase側の原子的な比較・保存RPCを作成するSQLは `supabase-ai-shopping-update.sql`。**このSQLを実験用SupabaseのSQL Editorで実行するまでは、保存処理は完成しない。**
- 表示元は引き続き `shopping-list.json`、人間のアプリ操作の書き込み先はSupabase。

## 重要

この文書はAIへの運用指示であり、ChatGPTが毎回GitHubを自動参照することを保証する設定ではない。実際の会話では、GitHub連携が利用可能な画面で対象リポジトリとファイルを明示して取得すること。

## AI更新要求の自動処理

AIが `ai-data/shopping-list-update.json` を `request_status=pending` で更新すると、GitHub Actions の `process-ai-shopping-list-update.yml` が起動し、Supabase Edge Function `process-ai-shopping-list-update` を呼び出す。

処理結果は `ai-data/shopping-list-update-result.json` に記録される。AIはこの結果ファイルを今回GitHubから取得し、次の3項目を確認する。

- `success=true`
- `database_saved=true`
- `snapshot_synced=true`

3項目すべてが確認できた場合のみ、更新完了と報告する。結果ファイルが取得できない場合や一部がfalseの場合は、更新完了と報告しない。

この自動処理を有効にするには、Supabase SQL Editorでリポジトリ内の `supabase-ai-shopping-update.sql` を一度実行してRPC関数と受付テーブルを作成する必要がある。
