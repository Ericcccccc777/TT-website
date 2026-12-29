// 每一页都用：记住选的语言、菜单点别处收起。
for (const a of document.querySelectorAll("a[data-lang]")) a.addEventListener("click", () => { try { localStorage.setItem("lang", a.dataset.lang); } catch { /* 无痕窗口不记 */ } });
const menu = document.querySelector(".bar details");
document.addEventListener("click", (e) => { if (menu?.open && !menu.contains(e.target)) menu.open = false; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu?.open) { menu.open = false; menu.querySelector("summary").focus(); } });
