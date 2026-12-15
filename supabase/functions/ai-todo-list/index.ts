// Read-only endpoint for the experimental family ToDo lists.
// This function never writes, updates, or deletes data.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  "Pragma": "no-cache",
  "Expires": "0",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "GET only" }), {
      status: 405,
      headers: corsHeaders,
    });
  }

  const listId = new URL(req.url).searchParams.get("list");
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!listId || !uuidPattern.test(listId)) {
    return new Response(JSON.stringify({
      error: "A valid list parameter is required.",
      example: "?list=YOUR-SHARED-LIST-UUID",
    }), { status: 400, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKeysJson = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  const publishableKeys = publishableKeysJson
    ? JSON.parse(publishableKeysJson)
    : null;
  const apiKey =
    publishableKeys?.default ??
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!supabaseUrl || !apiKey) {
    return new Response(JSON.stringify({
      error: "Server configuration is incomplete.",
    }), { status: 500, headers: corsHeaders });
  }

  const common = new URLSearchParams({
    list_id: `eq.${listId}`,
  });
  const itemsQuery = new URLSearchParams(common);
  itemsQuery.set("select", "id,name,due_date,status,recurring_id,sort_order,created_at");
  itemsQuery.set("order", "sort_order.asc,created_at.asc");

  const recurringQuery = new URLSearchParams(common);
  recurringQuery.set("select", "id,name,next_date,interval_days,created_at");
  recurringQuery.set("order", "next_date.asc");

  try {
    const headers = { apikey: apiKey, "x-list-key": listId };
    const [itemsResponse, recurringResponse] = await Promise.all([
      fetch(`${supabaseUrl}/rest/v1/todo_items?${itemsQuery.toString()}`, {
        method: "GET", headers,
      }),
      fetch(`${supabaseUrl}/rest/v1/todo_recurring?${recurringQuery.toString()}`, {
        method: "GET", headers,
      }),
    ]);

    if (!itemsResponse.ok || !recurringResponse.ok) {
      return new Response(JSON.stringify({
        error: "Could not read the ToDo lists.",
        todo_items_status: itemsResponse.status,
        todo_recurring_status: recurringResponse.status,
      }), { status: 502, headers: corsHeaders });
    }

    const [items, recurring] = await Promise.all([
      itemsResponse.json(),
      recurringResponse.json(),
    ]);

    return new Response(JSON.stringify({
      read_only: true,
      todo_items_count: items.length,
      todo_recurring_count: recurring.length,
      todo_items: items,
      todo_recurring: recurring,
    }), { status: 200, headers: corsHeaders });
  } catch (_error) {
    return new Response(JSON.stringify({
      error: "The database could not be reached.",
    }), { status: 502, headers: corsHeaders });
  }
});
