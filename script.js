const GITHUB_LIST_URL = "https://raw.githubusercontent.com/9m2d8rgt7f-ctrl/family-shopping-list-lab/main/ai-data/shopping-list.json";

const state = { items: [], screen: "shopping" };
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

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => el.toast.classList.remove("is-visible"), 2600);
}

function setLoading(loading) {
  el.loading.hidden = !loading;
  el.refresh.disabled = loading;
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
    checkbox.disabled = true;
    checkbox.setAttribute("aria-label", item.name + "をカゴに入れた");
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
  action.disabled = true;
  action.setAttribute("aria-label", completed ? item.name + "を買うものリストに戻す" : item.name + "を削除");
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

async function loadItems() {
  setLoading(true);
  try {
    const response = await fetch(GITHUB_LIST_URL + "?t=" + Date.now(), { cache: "no-store" });
    if (!response.ok) throw new Error("GitHubからの取得に失敗しました: " + response.status);
    const payload = await response.json();
    if (payload.read_only !== true || !Array.isArray(payload.items) || payload.count !== payload.items.length) {
      throw new Error("GitHubのJSON形式が正しくありません。");
    }
    state.items = payload.items.slice().sort((a, b) =>
      (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)
    );
    render();
  } catch (error) {
    console.error(error);
    state.items = [];
    render();
    showToast("GitHubのリストを読み込めませんでした。");
  } finally {
    setLoading(false);
  }
}

function initialize() {
  el.navButtons.forEach(button => button.addEventListener("click", () => switchScreen(button.dataset.screen)));
  el.refresh.addEventListener("click", loadItems);
  switchScreen("shopping");
  loadItems();
}

initialize();
