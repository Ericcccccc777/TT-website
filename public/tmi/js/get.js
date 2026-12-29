// 下载页：按系统挑按钮和步骤；点下载，她跳进箱子跟着走；图里的按钮能先练一遍。
import { calm, art } from "./girl.js?v=fcabea8e00e0";
import { put, wake } from "./stage.js?v=fcabea8e00e0";

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = $("[data-get]"), T = JSON.parse($("[data-copy]", root).textContent);
const smooth = (el, block = "start") => el.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block });
const detect = () => /win/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || "") ? "win" : "mac";
const onPhone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || "") && !matchMedia("(pointer: fine)").matches);
let os = "mac", lead = "claude"; try { lead = localStorage.getItem("pet") || lead; } catch { /* 无痕窗口 */ }

// ── 系统 ──
const tabs = $$("[data-tab]");
let sit = () => {};
function setOS(o) {
  os = o;
  $$("[data-choose-os]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.chooseOs === o));
  tabs.forEach((b) => { const on = b.dataset.tab === o; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
  $$("[data-dl] [data-os]").forEach((a) => { a.hidden = a.dataset.os !== o; });
  $$("[data-os-other]").forEach((a) => { a.hidden = a.dataset.osOther === o; });
  $$("[data-for]").forEach((e) => { e.hidden = e.dataset.for !== o; });
  sit(); watch();
}
tabs.forEach((b, i) => {
  b.addEventListener("click", () => setOS(b.dataset.tab));
  b.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: 1 - i, ArrowRight: 1 - i, Home: 0, End: 1 }[e.key]; if (d === undefined) return;
    e.preventDefault(); setOS(tabs[d].dataset.tab); tabs[d].focus();
  });
});
$$("[data-choose-os]").forEach((b) => b.addEventListener("click", () => setOS(b.dataset.chooseOs)));
const pick = $("[data-picker]"); if (pick) pick.hidden = false;
const phone = $("[data-phone]");
if (phone && onPhone) {
  phone.hidden = false; root.classList.add("on-phone"); const b = $("[data-copy-link]", phone);
  b.addEventListener("click", async () => { try { await navigator.clipboard.writeText(location.href.split("#")[0]); b.textContent = b.dataset.done; } catch { b.textContent = location.href; } });
}

// ── 箱子：她坐在盖上。点下载，盖子打开，她跳进去，箱子掉下去，页面翻到第一步 ──
const stage = $(".get-stage"), spot = $(".get-girl"), box = () => $(".parcel-box:not([hidden])");
let gone = false, tapped = 0; const s = put(spot, lead, { act: "idle", tall: .5, foot: 0, max: 1.5, ground: 0, tap() { const l = T.tap[lead]; s.g.do("poke", { then: () => s.g.do("idle") }); s.g.say(l[tapped++ % l.length]); } });
art(lead, "fly"); art(lead, "happy");
sit = () => {
  const b = box(); if (!b || gone) return; const r = b.getBoundingClientRect(), q = spot.getBoundingClientRect();
  s.foot = q.bottom - (r.top + r.height * .224) - 3; if (!s.away) s.lay();
};
addEventListener("resize", () => sit());
$$("[data-dl] a").forEach((a) => a.addEventListener("click", (e) => {
  if (gone || s.away) return; const o = a.dataset.os || a.dataset.osOther; if (o && o !== os) setOS(o);
  if (onPhone || e.metaKey || e.ctrlKey) return;
  gone = true; stage.classList.add("is-open"); s.g.say(T.go[lead], 1500); s.g.do("happy"); wake();
  const h = box().getBoundingClientRect().height, k = calm.matches ? 0 : 1;
  setTimeout(() => { stage.classList.add("is-in"); s.g.leap({ y: s.g.y + h * .72, x: s.g.x, hw: 400 }, s.g.x + 1); wake(); }, 620 * k);
  setTimeout(() => { stage.classList.remove("is-open"); stage.classList.add("is-shut"); s.g.el.style.opacity = "0"; }, 1240 * k);
  setTimeout(() => stage.classList.add("is-off"), 1600 * k);
  setTimeout(() => smooth($("#install")), 2250 * k);
  setTimeout(() => { stage.classList.remove("is-in", "is-shut", "is-off"); s.g.el.style.opacity = ""; s.g.do("idle"); s.g.say(""); gone = false; sit(); }, 4200);
}));

// ── 一步一图，图里的按钮能先练一遍 ──
let io = null;
function watch() {
  if (calm.matches) return; io?.disconnect();
  io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .45 });
  $$(".stps:not([hidden]) .stp:not(.in)").forEach((li) => io.observe(li));
}
if (!calm.matches) $$(".stps").forEach((ol) => ol.classList.add("anim"));
const again = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
const flash = (li) => { li.classList.add("in"); again(li, "flash"); };
$$("[data-jump]").forEach((a) => a.addEventListener("click", (e) => {
  const li = document.getElementById(a.dataset.jump); if (!li) return; e.preventDefault(); smooth(li); flash(li);
}));
const timers = new Map();
function show(li, img, text, cls) {
  const p = $(".peek", li), b = $(".peek-say", li); if (!p) return; clearTimeout(timers.get(li));
  p.src = img; b.textContent = text; p.className = `peek ${cls}`; b.className = `peek-say ${cls}`; void p.offsetWidth; p.classList.add("on"); b.classList.add("on");
  timers.set(li, setTimeout(() => { p.classList.remove("on"); b.classList.remove("on"); }, 2100));
}
function next(li) {
  li.classList.add("is-done"); const n = li.nextElementSibling; if (!n) return;
  setTimeout(() => { smooth(n, innerWidth < 760 ? "start" : "center"); flash(n); }, 950);
}
$$(".stp").forEach((li) => {
  const all = $$("[data-yes]", li);
  all.forEach((y, i) => y.addEventListener("click", () => {
    all.slice(0, i + 1).forEach((q) => q.classList.add("is-hit"));
    if (i < all.length - 1) { again(all[i + 1], "nudge"); return; }
    show(li, T.happy, T.yes, ""); next(li);
  }));
  $$("[data-no]", li).forEach((n) => n.addEventListener("click", () => {
    again(n, "shake"); const bin = n.dataset.no === "bin"; show(li, bin ? T.oops : T.sulk, bin ? T.bin : T.away, bin ? "to-bin" : "");
  }));
  // 第一步：真的能把图标拖进文件夹
  const it = $("[data-carry]", li), into = $("[data-into]", li); if (!it) return; let id = null, x0 = 0, y0 = 0, dx = 0, dy = 0;
  const over = (e) => { const r = into.getBoundingClientRect(); return e.clientX > r.left - 14 && e.clientX < r.right + 14 && e.clientY > r.top - 14 && e.clientY < r.bottom + 14; };
  it.addEventListener("pointerdown", (e) => { id = e.pointerId; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; try { it.setPointerCapture(id); } catch { /* 合成事件没有指针 */ } li.classList.add("is-carry"); e.preventDefault(); });
  it.addEventListener("pointermove", (e) => { if (e.pointerId !== id) return; dx = e.clientX - x0; dy = e.clientY - y0; it.style.translate = `${dx}px ${dy}px`; into.classList.toggle("is-over", over(e)); });
  const up = (e) => {
    if (e.pointerId !== id) return; id = null; li.classList.remove("is-carry"); into.classList.remove("is-over");
    if (over(e) || Math.hypot(dx, dy) < 5) {
      const a = it.getBoundingClientRect(), r = into.getBoundingClientRect();
      it.style.transition = "translate .34s cubic-bezier(.4,0,.6,1), scale .34s, opacity .2s .24s";
      it.style.translate = `${r.left - a.left + dx}px ${r.top - a.top + dy}px`; it.style.scale = ".3"; it.style.opacity = "0";
      into.classList.add("is-fed"); show(li, T.happy, T.in, "low"); next(li);
      setTimeout(() => { it.style.cssText = ""; into.classList.remove("is-fed"); }, 2600);
    } else {
      it.style.transition = "translate .3s cubic-bezier(.2,.8,.2,1)"; it.style.translate = "0 0"; setTimeout(() => { it.style.cssText = ""; }, 320);
    }
  };
  it.addEventListener("pointerup", up); it.addEventListener("pointercancel", up); it.addEventListener("dragstart", (e) => e.preventDefault());
});
// 最后一格：她站在你屏幕的角上
$$("[data-home]").forEach((h) => {
  const q = put(h, lead, { act: "idle", tall: .8, foot: 0 });
  new IntersectionObserver(([e], ob) => { if (!e.isIntersecting) return; ob.disconnect(); q.g.do("cheer", { then: () => q.g.do("idle") }); q.g.say(T.home, 9e6); wake(); }, { threshold: .8 }).observe(h);
});

const sync = () => { const m = location.hash.match(/^#(mac|win)-\d+$/); if (m) { setOS(m[1]); document.getElementById(m[0].slice(1))?.scrollIntoView(); } };
setOS(detect()); sync(); addEventListener("hashchange", sync); setTimeout(() => sit(), 120); addEventListener("load", () => sit());
