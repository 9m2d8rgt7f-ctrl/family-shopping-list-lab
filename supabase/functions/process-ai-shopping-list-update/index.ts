// Process the AI concierge's pending GitHub update request.
// The database compare-and-replace is performed by a narrowly scoped SQL RPC.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const REPOSITORY = "9m2d8rgt7f-ctrl/family-shopping-list-lab";
const BRANCH = "main";
const UPDATE_PATH = "ai-data/shopping-list-update.json";
const SNAPSHOT_PATH = "ai-data/shopping-list.json";
const LIST_ID = "035d1943-3697-4446-a2f7-92006dff1cbe";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.keys(value).sort().reduce((out: Record<string, any>, key) => {
      out[key] = canonical(value[key]);
      return out;
    }, {});
  }
  return value;
}

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function githubGet(path: string, token: string) {
  const url = `https://api.github.com/repos/${REPOSITORY}/contents/${path}?ref=${BRANCH}`;
  const response = await fetch(url, {
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "family-shopping-list-ai-update",
    },
  });
  if (!response.ok) throw new Error(`GitHub read failed for ${path}: HTTP ${response.status}`);
  const file = await response.json();
  if (file.encoding !== "base64" || typeof file.content !== "string") {
    throw new Error(`GitHub file encoding is unsupported: ${path}`);
  }
  const bytes = Uint8Array.from(atob(file.content.replace(/\\n/g, "")), c => c.charCodeAt(0));
  return { content: new TextDecoder().decode(bytes), sha: file.sha };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let body: { list_id?: string; request_id?: string };
  try { body = await req.json(); } catch { return json({ error: "A JSON body is required." }, 400); }

  if (body.list_id !== LIST_ID) return json({ error: "Invalid test list ID." }, 400);
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!body.request_id || !uuidPattern.test(body.request_id)) {
    return json({ error: "A valid request_id is required." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKeysJson = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  const publishableKeys = publishableKeysJson ? JSON.parse(publishableKeysJson) : null;
  const apiKey = publishableKeys?.default ??
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const githubToken = Deno.env.get("GITHUB_CONTENTS_TOKEN");
  if (!supabaseUrl || !apiKey || !githubToken) {
    return json({ error: "Server configuration is incomplete. Check Supabase and GitHub secrets." }, 500);
  }

  try {
    const [updateFile, snapshotFile] = await Promise.all([
      githubGet(UPDATE_PATH, githubToken),
      githubGet(SNAPSHOT_PATH, githubToken),
    ]);
    const request = JSON.parse(updateFile.content);
    const snapshot = JSON.parse(snapshotFile.content);

    if (request.schema_version !== 1 || request.request_status !== "pending" ||
        request.list_id !== LIST_ID || request.request_id !== body.request_id) {
      return json({ error: "The update file is not a matching pending request." }, 409);
    }
    if (!Array.isArray(request.expected_items) || !Array.isArray(request.new_items) ||
        !snapshot || !Array.isArray(snapshot.items) || typeof snapshot.fetched_at !== "string") {
      return json({ error: "The update or snapshot JSON has an invalid format." }, 400);
    }

    if (request.expected_fetched_at !== snapshot.fetched_at ||
        JSON.stringify(canonical(request.expected_items)) !== JSON.stringify(canonical(snapshot.items))) {
      return json({ success: false, conflict: true, error: "The GitHub snapshot changed after the AI read it. No data was changed." }, 409);
    }

    const rpcResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/apply_ai_shopping_list_update`, {
      method: "POST",
      headers: {
        "apikey": apiKey,
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "x-list-key": LIST_ID,
      },
      body: JSON.stringify({
        p_list_id: LIST_ID,
        p_request_id: body.request_id,
        p_expected_items: request.expected_items,
        p_new_items: request.new_items,
      }),
    });
    const rpcResult = await rpcResponse.json().catch(() => null);
    if (!rpcResponse.ok || !rpcResult?.success) {
      return json({
        success: false,
        database_saved: false,
        conflict: rpcResult?.conflict === true,
        error: rpcResult?.message || rpcResult?.hint || `Database update failed: HTTP ${rpcResponse.status}`,
      }, rpcResult?.conflict ? 409 : 502);
    }

    const syncResponse = await fetch(`${supabaseUrl}/functions/v1/sync-github-shopping-list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ list_id: LIST_ID }),
    });
    const syncResult = await syncResponse.json().catch(() => ({}));
    if (!syncResponse.ok || syncResult.success !== true) {
      return json({
        success: false,
        database_saved: true,
        snapshot_synced: false,
        duplicate_request: rpcResult.duplicate === true,
        error: "Supabase was updated, but the GitHub display snapshot could not be synchronized. Retry this same request_id.",
      }, 502);
    }

    return json({
      success: true,
      database_saved: true,
      snapshot_synced: true,
      duplicate_request: rpcResult.duplicate === true,
      count: rpcResult.count ?? null,
      fetched_at: syncResult.fetched_at ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return json({ success: false, error: message }, 502);
  }
});
