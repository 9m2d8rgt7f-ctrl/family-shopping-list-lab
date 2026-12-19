const GITHUB_LIST_URL = "https://raw.githubusercontent.com/9m2d8rgt7f-ctrl/family-shopping-list-lab/main/ai-data/shopping-list.json";

const state = { items: [] };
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
  add: document.querySelector("#add-button"),
  loading: document.querySelector("#loading-indicator"),
  toast: document.querySelector("#toast"),
  navButtons: [...document.querySelectorAll(".nav-button")]
};

const sourceStatus = document.createElement("p");
sourceStatus.className = "helper-text";
sourceStatus.setAttribute("role", "status");
sourceStatus.textContent = "GitHubのリストを読み込んでいます…";
el.shoppingScreen.before(sourceStatus);

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => el.toast.classList.remove("is-visible"), 3000);
}

function setLoading(loading) {
  el.loading.hidden = !loading;
  el.refresh.disabled = loading;
}

function makeItemRow(item) {
  const li = document.createElement("li");
  li.className = "item-row";
  const name = document.createElement("span");
  name.className = "item-name";
  name.textContent = item.name;
  li.append(name);
  return li;
}

function render() {
  const active = state.items.filter(item => item.status === "active");
  const completed = state.items.filter(item => item.status === "completed");
  el.activeList.replaceChildren(...active.map(makeItemRow));
  el.completedList.replaceChildren(...completed.map(makeItemRow));
  el.activeEmpty.hidden = active.length > 0;
  el.completedEmpty.hidden = completed.length > 0;
}

async function loadItems() {
  setLoading(true);
  sourceStatus.textContent = "GitHubのリストを読み込んでいます…";
  try {
    const response = await fetch(GITHUB_LIST_URL + "?t=" + Date.now(), {
      cache: "no-store"
    });
    if (!response.ok) throw new Error("GitHubからの取得に失敗しました: " + response.status);
    const payload = await response.json();
    if (payload.read_only !== true || !Array.isArray(payload.items) || payload.count !== payload.items.length) {
      throw new Error("GitHubのJSON形式が正しくありません。");
    }
    state.items = payload.items.slice().sort((a, b) =>
      (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)
    );
    render();
    const savedAt = payload.fetched_at
      ? new Date(payload.fetched_at).toLocaleString("ja-JP")
      : "記録なし";
    sourceStatus.textContent = "表示元：GitHub ／ 保存日時：" + savedAt + " ／ 読み取り専用";
  } catch (error) {
    console.error(error);
    state.items = [];
    render();
    sourceStatus.textContent = "GitHubからリストを取得できませんでした。通信状況またはJSONを確認してください。";
    showToast("GitHubのリストを読み込めませんでした。");
  } finally {
    setLoading(false);
  }
}

function initialize() {
  el.title.textContent = "買い物リスト";
  el.entryScreen.hidden = true;
  el.complete.hidden = true;
  el.clearCompleted.hidden = true;
  el.add.hidden = true;
  el.navButtons.forEach(button => {
    if (button.dataset.screen !== "shopping") button.hidden = true;
    else button.classList.add("is-active");
  });
  el.refresh.addEventListener("click", loadItems);
  loadItems();
}

initialize();
