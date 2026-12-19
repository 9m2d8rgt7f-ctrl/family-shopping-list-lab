/* Supabase project settings are added after the project is created. */
const SUPABASE_URL = "https://gxfmvcofiksapvfmjnoa.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_NEdee0E1lDbGt1ofsbrA0w_9OmY9cIM";
const GITHUB_SYNC_URL = "https://gxfmvcofiksapvfmjnoa.supabase.co/functions/v1/sync-github-shopping-list";
const GITHUB_SNAPSHOT_URL = "https://raw.githubusercontent.com/9m2d8rgt7f-ctrl/family-shopping-list-lab/main/ai-data/shopping-list.json";

const state = { items: [], screen: "shopping", client: null, listId: null, syncPending: false, syncInFlight: false };
const el = {
  title: document.querySelector("#page-title"),
  refresh: document.querySelector("#refresh-button"),
  shoppingScreen: document.querySelector("#shopping-screen"),
  entryScreen: document.querySelector("#entry-screen"),
  activeList: document.querySelector("#active-list"),
  completedList: document.querySelector("#completed-list"),
  activeEmpty: document.querySelector("#active-empty"),
  completedEmpty: document.querySelector("#completed-empty"),
  complete: document.querySelector("#complete-button"),
  clearCompleted: document.querySelector("#clear-completed-button"),
  input: document.querySelector("#item-input"),
  add: document.querySelector("#add-button"),
  loading: document.querySelector("#loading-indicator"),
  toast: document.querySelector("#toast"),
  navButtons: [...document.querySelectorAll(".nav-button")]
};

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => el.toast.classList.remove("is-visible"), 2600);
}

function setLoading(loading) {
  el.loading.hidden = !loading;
  el.refresh.disabled = loading;
  el.add.disabled = loading;
  el.complete.disabled = loading;
  el.clearCompleted.disabled = loading;
}

function switchScreen(screen) {
  state.screen = screen;
  const isShopping = screen === "shopping";
  el.shoppingScreen.hidden = !isShopping;
  el.entryScreen.hidden = isShopping;
  el.refresh.hidden = !isShopping;
  el.title.textContent = isShopping ? "買い物リスト" : "リスト登録";
  el.navButtons.forEach(button => {
    const active = button.dataset.screen === screen;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

function makeItemRow(item, completed = false) {
  const li = document.createElement("li");
  li.className = "item-row";

  if (!completed) {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "item-check";
    checkbox.checked = item.checked;
    checkbox.setAttribute("aria-label", item.name + "をカゴに入れた");
    checkbox.addEventListener("change", () => updateItem(item.id, { checked: checkbox.checked }));
    li.append(checkbox);
  }

  const name = document.createElement("span");
  name.className = "item-name";
  name.textContent = item.name;
  li.append(name);

  const action = document.createElement("button");
  action.type = "button";
  action.className = completed ? "icon-button restore-button" : "icon-button";
  action.textContent = completed ? "戻す" : "×";
  action.setAttribute("aria-label", completed ? item.name + "を買うものリストに戻す" : item.name + "を削除");
  action.addEventListener("click", () => {
    if (completed) restoreItem(item.id);
    else deleteItem(item.id);
  });
  li.append(action);
  return li;
}

function render() {
  const active = state.items.filter(item => item.status === "active");
  const completed = state.items.filter(item => item.status === "completed");
  el.activeList.replaceChildren(...active.map(item => makeItemRow(item)));
  el.completedList.replaceChildren(...completed.map(item => makeItemRow(item, true)));
  el.activeEmpty.hidden = active.length > 0;
  el.completedEmpty.hidden = completed.length > 0;
}

function ensureReady() {
  if (!state.client || !state.listId) {
    showToast("共有データベースの設定がまだ完了していません。READMEの設定手順を確認してください。");
    return false;
  }
  return true;
}

async function syncGitHubSnapshot() {
  if (!state.listId) return false;
  try {
    const response = await fetch(GITHUB_SYNC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ list_id: state.listId })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success !== true) {
      throw new Error(result.error || "GitHub同期に失敗しました。");
    }
    return true;
  } catch (error) {
    console.error("GitHub sync failed:", error);
    state.syncPending = true;
    return false;
  }
}

function requestGitHubSync() {
  state.syncPending = true;
  if (state.syncInFlight) return;
  state.syncInFlight = true;

  (async () => {
    while (state.syncPending) {
      state.syncPending = false;
      const synced = await syncGitHubSnapshot();
      if (!synced) {
        state.syncPending = true;
        showToast("GitHubへの反映に失敗しました。更新ボタンから再試行できます。");
        break;
      }
    }
    state.syncInFlight = false;
  })();
}

function syncAfterSave(successMessage) {
  if (successMessage) showToast(successMessage);
  // Keep the app responsive: synchronize the AI-facing GitHub snapshot
  // in the background after the Supabase save has succeeded.
  requestGitHubSync();
}

async function loadItems() {
  if (!ensureReady()) return false;
  setLoading(true);
  try {
    // Human-facing app reads directly from Supabase for the latest data.
    const { data, error } = await state.client
      .from("shopping_items")
      .select("id, name, checked, status, sort_order, created_at")
      .eq("list_id", state.listId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) throw error;
    state.items = data || [];
    render();
    return true;
  } catch (error) {
    console.error("Supabase list load failed:", error);
    showToast("読み込みに失敗しました。通信状況や設定を確認してください。");
    return false;
  } finally {
    setLoading(false);
  }
}

async function addItems() {
  if (!ensureReady()) return;
  const names = el.input.value.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
  if (!names.length) {
    showToast("追加する商品を入力してください。");
    return;
  }
  setLoading(true);
  try {
    const maxOrder = state.items.reduce((max, item) => Math.max(max, Number(item.sort_order) || 0), 0);
    const rows = names.map((name, index) => ({
      list_id: state.listId,
      name,
      checked: false,
      status: "active",
      sort_order: maxOrder + index + 1
    }));
    const { error } = await state.client.from("shopping_items").insert(rows);
    if (error) throw error;
    el.input.value = "";
    await loadItems();
    switchScreen("shopping");
    syncAfterSave(names.length + "件追加しました。");
  } catch (error) {
    console.error(error);
    showToast("追加できませんでした。");
  } finally {
    setLoading(false);
  }
}

async function updateItem(id, changes) {
  if (!ensureReady()) return;
  const previous = state.items;
  state.items = state.items.map(item => item.id === id ? { ...item, ...changes } : item);
  render();
  const { error } = await state.client.from("shopping_items").update(changes).eq("id", id).eq("list_id", state.listId);
  if (error) {
    console.error(error);
    state.items = previous;
    render();
    showToast("変更を保存できませんでした。");
    return;
  }
  syncAfterSave();
}

async function deleteItem(id) {
  if (!ensureReady()) return;
  const { error } = await state.client.from("shopping_items").delete().eq("id", id).eq("list_id", state.listId);
  if (error) {
    console.error(error);
    showToast("削除できませんでした。");
    return;
  }
  state.items = state.items.filter(item => item.id !== id);
  render();
  syncAfterSave();
}

async function completeCheckedItems() {
  if (!ensureReady()) return;
  const ids = state.items.filter(item => item.status === "active" && item.checked).map(item => item.id);
  if (!ids.length) {
    showToast("チェックした商品がありません。");
    return;
  }
  setLoading(true);
  try {
    const { error } = await state.client.from("shopping_items")
      .update({ status: "completed", checked: false })
      .in("id", ids)
      .eq("list_id", state.listId);
    if (error) throw error;
    await loadItems();
    syncAfterSave(ids.length + "件を完了リストに移動しました。");
  } catch (error) {
    console.error(error);
    showToast("完了処理に失敗しました。");
  } finally {
    setLoading(false);
  }
}

async function restoreItem(id) {
  if (!ensureReady()) return;
  const { error } = await state.client.from("shopping_items")
    .update({ status: "active", checked: false })
    .eq("id", id)
    .eq("list_id", state.listId);
  if (error) {
    console.error(error);
    showToast("戻せませんでした。");
    return;
  }
  await loadItems();
  syncAfterSave();
}

async function clearCompleted() {
  if (!ensureReady()) return;
  const { error } = await state.client.from("shopping_items")
    .delete()
    .eq("list_id", state.listId)
    .eq("status", "completed");
  if (error) {
    console.error(error);
    showToast("一括削除できませんでした。");
    return;
  }
  state.items = state.items.filter(item => item.status !== "completed");
  render();
  syncAfterSave();
}

function generateListId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    const value = character === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function initialize() {
  el.navButtons.forEach(button => button.addEventListener("click", () => switchScreen(button.dataset.screen)));
  el.refresh.addEventListener("click", async () => {
    await loadItems();
    if (state.syncPending && !state.syncInFlight) {
      requestGitHubSync();
    }
  });
  el.add.addEventListener("click", addItems);
  el.complete.addEventListener("click", completeCheckedItems);
  el.clearCompleted.addEventListener("click", clearCompleted);
  switchScreen("shopping");

  const params = new URLSearchParams(window.location.search);
  state.listId = params.get("list");
  const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("YOUR_") && !SUPABASE_ANON_KEY.includes("YOUR_");
  if (configured && !state.listId) {
    state.listId = generateListId();
    params.set("list", state.listId);
    const nextUrl = window.location.pathname + "?" + params.toString();
    window.history.replaceState({}, "", nextUrl);
    showToast("このURLを家族に共有してください。");
  }
  if (configured && state.listId && window.supabase?.createClient) {
    state.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { "x-list-key": state.listId } }
    });
    loadItems();
  } else {
    render();
    showToast("共有データベースの設定が必要です。READMEをご確認ください。");
  }
}

initialize();