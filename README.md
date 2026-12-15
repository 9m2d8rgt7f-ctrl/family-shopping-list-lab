# 家族の買い物リスト

家族4人程度で使う、スマートフォン向けの共有買い物リストです。

## 現在の実装

- 買い物リスト／リスト登録の2画面
- 画面下部の固定メニューで切り替え
- 改行ごとに商品を登録（空行は無視、重複登録可）
- チェックした商品だけを完了リストへ移動
- 完了商品を買うものリストへ戻す
- 個別削除／完了リスト一括削除
- 商品の登録順を維持
- 更新ボタンを押したときだけサーバーから最新データを取得
- 通知・自動同期・バックアップ機能は設けない

## 構成

- GitHub Pages：画面の公開
- Supabase Free：家族共有データの保存
- HTML / CSS / JavaScript：アプリ本体

Supabase Free は現時点で月額 $0、データベース 500 MB、アクティブな無料プロジェクト2件などの枠があります。一方、1週間ほどデータベースの利用が少ないとプロジェクトが一時停止される場合があります。利用再開はSupabaseの管理画面から行えます。
参照：[Supabaseの料金](https://supabase.com/pricing)／[無料プロジェクトの一時停止](https://supabase.com/docs/guides/platform/free-project-pausing)

## セットアップ（Supabase）

1. SupabaseでFreeプランのプロジェクトを作成します。支払い情報の入力を求められた場合は、条件に合わないため先へ進まず、いったん作業を止めてください。
2. プロジェクトのSQL Editorを開き、リポジトリ内の `supabase-setup.sql` の内容を実行します。
3. Project Settings の API から Project URL と publishable key（または legacy anon key）を取得します。
4. `script.js` 冒頭の `SUPABASE_URL` と `SUPABASE_ANON_KEY` にそれぞれ設定します。secret key / service_role key は絶対に設定しないでください。
5. GitHub Pagesを有効にします（Settings → Pages → Deploy from a branch → main → /(root) → Save）。
6. 公開されたサイトのURLを最初に開くと、共有用のリストIDがURLに自動で付与されます。そのURLを家族に共有してください。以後、家族全員が同じURLを使います。

## アクセス制御について

このアプリは個人アカウントやログインを使わず、共有URLに含まれるランダムなリストIDをアクセスキーとして使います。SupabaseのRLSはリクエストヘッダーのキーとリストIDが一致するデータだけを操作できるようにしています。

URLを知っている人はリストを閲覧・編集できます。URLを第三者に転送しないでください。これは家族用の簡易共有方式であり、個人認証や機密情報向けの強固なアクセス制御ではありません。

## 注意

- 無料枠を超える有料機能は使いません。Supabaseの有料プランへのアップグレードは行わないでください。
- GitHub FreeでGitHub Pagesを使う場合、このリポジトリはPublicである必要があります。公開リポジトリにはソースコードが表示されます。
- フロントエンドに置くのはSupabaseのProject URLとpublishable/anon keyだけです。service_role keyなどの秘密鍵は置かないでください。
- 初期版には自動バックアップがありません。必要な商品情報は利用者側でも確認してください。
