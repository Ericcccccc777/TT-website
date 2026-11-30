// 下载页「一步一图」:按系统挑按钮和页签;「卡在哪一步」跳到那一步;看到哪一步才画圈。只在下载页用。
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

function detectOS() {
  const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || "";
  return /win/i.test(p) ? "win" : "mac";
}
const isPhone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || "") && !matchMedia("(pointer: fine)").matches);

const os = detectOS();
// 首屏:主按钮给你这台电脑的系统,另一个降成一行字
$$("[data-dl] [data-os]").forEach((a) => { a.hidden = a.dataset.os !== os; });
$$("[data-os-other]").forEach((a) => { a.hidden = a.dataset.osOther === os; });

const phone = $("[data-phone]");
if (phone && isPhone) {
  phone.hidden = false;
  const b = $("[data-copy]", phone);
  b.addEventListener("click", () => navigator.clipboard?.writeText(location.href).then(() => { b.textContent = b.dataset.done; }));
}

// 页签
function setOS(o) {
  $$("[data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === o)));
  $$(".stps, .chips").forEach((el) => { el.hidden = el.dataset.for !== o; });
  watch();
}
$$("[data-tab]").forEach((t) => t.addEventListener("click", () => setOS(t.dataset.tab)));

// 卡在哪一步:跳过去,那一步的号码闪两下
$$("[data-jump]").forEach((a) => a.addEventListener("click", (e) => {
  const li = document.getElementById(a.dataset.jump);
  if (!li) return;
  e.preventDefault();
  li.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  li.classList.add("in");
  li.classList.remove("flash"); void li.offsetWidth; li.classList.add("flash");
}));

// 看到哪一步才画圈、划叉、让图标走一遍(只一次)
let io = null;
function watch() {
  if (reduce || !("IntersectionObserver" in window)) return;
  io?.disconnect();
  io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.45 });
  $$(".stps:not([hidden]) .stp:not(.in)").forEach((li) => io.observe(li));
}
if (!reduce && "IntersectionObserver" in window) $$(".stps").forEach((ol) => ol.classList.add("anim"));
setOS(os);
