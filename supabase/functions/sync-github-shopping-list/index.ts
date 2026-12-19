// Synchronize the latest read-only Supabase shopping list to one GitHub JSON file.
// GitHub write token is stored only as a Supabase Edge Function secret.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const REPOSITORY = "9m2d8rgt7f-ctrl/family-shopping-list-lab";
const FILE_PATH = "ai-data/shopping-list.json";
const BRANCH = "main";
const SOURCE_LIST_ID = "035d1943-3697-4446-a2f7-92006dff1cbe";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function fetchCurrentList(supabaseUrl: string) {
  const endpoint = `${supabaseUrl}/functions/v1/ai-shopping-list?list=${SOURCE_LIST_ID}`;
  const response = await fetch(endpoint, { headers: { "Cache-Control": "no-cache" } });
  if (!response.ok) throw new Error(`Supabase read failed: HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.read_only !== true || !Array.isArray(payload.items) ||
      payload.count !== payload.items.length) {
    throw new Error("Supabase returned an invalid shopping-list snapshot.");
  }
  return {
    read_only: true,
    source: "Supabase ai-shopping-list Edge Function",
    source_url: endpoint,
    fetched_at: new Date().toISOString(),
    count: payload.items.length,
    items: payload.items,
  };
}

async function githubRequest(url: string, token: string, init: RequestInit = {}) {
  return await fetch(url, {
    ...init,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "family-shopping-list-sync",
      ...(init.headers || {}),
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let body: { list_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "A JSON request body is required." }, 400);
  }

  if (body.list_id !== SOURCE_LIST_ID) {
    return json({ error: "The list_id is invalid." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const githubToken = Deno.env.get("GITHUB_CONTENTS_TOKEN");
  if (!supabaseUrl || !githubToken) {
    return json({ error: "Server configuration is incomplete. Check Supabase secrets." }, 500);
  }

  const apiUrl = `https://api.github.com/repos/${REPOSITORY}/contents/${FILE_PATH}`;

  try {
    // Retry SHA conflicts. Re-read Supabase on each attempt so retries use fresh data.
    for (let attempt = 1; attempt <= 3; attempt++) {
      const snapshot = await fetchCurrentList(supabaseUrl);
      const content = JSON.stringify(snapshot, null, 2) + "\n";

      const currentResponse = await githubRequest(`${apiUrl}?ref=${BRANCH}`, githubToken);
      if (!currentResponse.ok) {
        throw new Error(`GitHub read failed: HTTP ${currentResponse.status}`);
      }
      const currentFile = await currentResponse.json();

      if (currentFile.content && currentFile.encoding === "base64") {
        const oldBytes = Uint8Array.from(atob(currentFile.content.replace(/\n/g, "")), c => c.charCodeAt(0));
        const oldText = new TextDecoder().decode(oldBytes);
        try {
          const oldSnapshot = JSON.parse(oldText);
          if (JSON.stringify(oldSnapshot.items) === JSON.stringify(snapshot.items) &&
              oldSnapshot.count === snapshot.count) {
            return json({ success: true, changed: false, message: "GitHub is already up to date.", fetched_at: snapshot.fetched_at });
          }
        } catch {
          // Replace an invalid or outdated JSON file below.
        }
      }

      const updateResponse = await githubRequest(apiUrl, githubToken, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Update AI shopping list snapshot",
          content: encodeBase64Utf8(content),
          sha: currentFile.sha,
          branch: BRANCH,
        }),
      });

      if (updateResponse.ok) {
        const result = await updateResponse.json();
        return json({
          success: true,
          changed: true,
          fetched_at: snapshot.fetched_at,
          commit_sha: result.commit?.sha ?? null,
        });
      }

      if ((updateResponse.status === 409 || updateResponse.status === 422) && attempt < 3) {
        continue;
      }
      throw new Error(`GitHub update failed: HTTP ${updateResponse.status}`);
    }
    throw new Error("GitHub update conflict. Please retry.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown synchronization error.";
    return json({ success: false, error: message }, 502);
  }
});
