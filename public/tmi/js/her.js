// 跟着你的那位。她在页面的格子边上跳着走（和 App 里站在窗口边、Dock 上一个道理），坐到哪格，哪格就有颜色。
// 位置用整页的坐标，所以你一滚，她就跟着那格一起动；那格快看不见了，她再跳到下一格。
import { Girl, Rings, grabbable, DATA, calm, art, MAIN, remembered, remember, face } from "./girl.js?v=fcabea8e00e0";

const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 无痕窗口不记 */ } } };
const pick = (a) => Array.isArray(a) ? a[Math.floor(Math.random() * a.length)] : a;
const COPY = JSON.parse(document.getElementById("her-copy")?.textContent || "{}");
const layer = document.createElement("div"); layer.className = "her-layer"; document.body.append(layer);

let who = remembered() || DATA.who || "claude", g = null, on = false, raf = 0, timer = 0, last = 0, spot = null, held = false, later = 0, mine = null, callback = null, pin = "", loudT = 0;      // mine：你亲手放的地方；callback、pin：她叫你的那件事，和头顶替它留着的图标
export const lead = () => who;

const unit = () => innerWidth < 760 ? .5 : .66;
const nav = () => document.querySelector(".bar")?.getBoundingClientRect().bottom || 0;
/** 没有格子可站的时候：电脑上站在屏幕底边；窗口窄、两边没有空地时坐低一点，手机上只从底边探出头来，别挡字。 */
const dock = () => { const s = innerWidth < 760, end = document.body.getBoundingClientRect().bottom + scrollY; return { id: "dock", el: null, x: mine?.x !== undefined ? Math.max(50, Math.min(innerWidth - 50, mine.x)) : innerWidth - (s ? 52 : 96), hw: innerWidth, y: Math.min(end - 4, scrollY + innerHeight + (g && innerWidth < 1200 ? g.stature * (s ? .5 : .34) : -4)) }; };
function perches() {
  const s = innerWidth < 760; return [...document.querySelectorAll("[data-perch]")].filter((el) => el.getClientRects().length && (el.dataset.perchOn || (s ? "s" : "l")) === (s ? "s" : "l")).map((el) => {
    const r = el.getBoundingClientRect(), f = parseFloat(s && el.dataset.perchS || el.dataset.perch || ".8");
    return { id: el.dataset.line || "", el, act: el.dataset.act, x: Math.max(50, Math.min(innerWidth - 50, r.left + r.width * f)), hw: r.width / 2, cx: r.left + r.width / 2, y: r.top + scrollY + 1, top: r.top };
  });
}
const inView = (p) => p.top > nav() + g.stature * .96 && p.top < innerHeight - 24;
const world = () => { const d = dock(); return { soft: true, left: 0, right: innerWidth, top: scrollY - 2000, floor: d.y, ground: d, ledges: perches().filter((p) => p.top > 0 && p.top < innerHeight).map((p) => ({ ...p, x: p.cx })) }; };

function make() {
  g?.el.remove(); g = new Girl(who, { parent: layer, unit: unit(), label: (COPY.label || "").replace("{name}", DATA.names[who]) }); g.edge = true; g.pin = pin; g.el.classList.toggle("is-calling", !!callback);
  grabbable(g, {
    pan: true, toLocal: (x, y) => [x, y + scrollY], onNear(press) { if (!press) { const was = g.act?.name; g.notice(() => was === "paper" ? g.do("paper") : rest()); } wake(); },
    onLift() { held = true; spot = mine = null; clearTimeout(later); menu?.remove(); g.el.classList.remove("is-loud"); g.say(pick(COPY.lift?.[who])); rings.show({ ledges: [] }); wake(); },
    onDrop() { held = false; rings.hide(); aimed(null); const hit = [...document.querySelectorAll("[data-drop]")].find((el) => { const r = el.getBoundingClientRect(), x = g.x, y = g.y - scrollY - g.tall * .5; return x > r.left - 20 && x < r.right + 20 && y > r.top - 70 && y < r.bottom + 40; }); if (hit) { hit.click(); return; } mine = { top: scrollY }; wake(); },
    onTap() { if (callback) { const c = callback; callback = null; hush(); c(); return; } g.do("poke", { then: rest }); g.say(pick(COPY.poke?.[who])); faces(); wake(); },
  });
  g.el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (callback) { const c = callback; callback = null; hush(); c(); } else { g.do("wave", { then: rest }); g.say(pick(COPY.poke?.[who])); faces(); wake(); } } });
}
// 拎着她的时候，影子落在哪儿、哪一格亮着，松手就站在哪儿
const rings = new Rings(layer); let target = null;
function aimed(el) { if (el === target) return; target?.removeAttribute("data-aim"); target = el; el?.setAttribute("data-aim", ""); }
// 点她一下，旁边冒出另外几位，点谁换谁
let menu = null;
function faces() {
  menu?.remove(); menu = document.createElement("span"); menu.className = "her-faces"; menu.style.left = `${g.x}px`; menu.style.top = `${g.y + 6}px`;
  for (const w of MAIN) if (w !== who) { const b = document.createElement("button"); b.type = "button"; b.title = DATA.names[w]; b.setAttribute("aria-label", DATA.names[w]); const im = new Image(); im.src = face(w); im.alt = ""; b.append(im); b.onclick = () => swap(w); menu.append(b); }
  layer.append(menu); const m = menu, half = m.offsetWidth / 2 + 8; m.style.left = `${Math.max(half, Math.min(innerWidth - half, g.x))}px`; setTimeout(() => m.remove(), 5200);
}
export function tone(w) { const [c, t] = DATA.tones[w]; document.documentElement.dataset.her = w; document.documentElement.style.setProperty("--her", c); document.documentElement.style.setProperty("--her-text", t); }
export function swap(w) {
  if (!MAIN.includes(w) || w === who) return; who = w; remember(w); store.set("tmi-picked", w); tone(w); menu?.remove();
  dispatchEvent(new CustomEvent("lead", { detail: { who: w } })); if (on) { const at = spot; g.el.remove(); make(); enter(at); }
}

function rest() {
  const act = spot?.act || "idle", me = g; g.do(act); wake(); if (act !== "idle") return;
  art(who, "paper_a"); clearTimeout(later); later = setTimeout(() => { if (g === me && g.state === "act" && g.act?.name === "idle") { g.do("paper"); wake(); } }, 5200);      // 你在看页面，她看报纸
}
function land() {
  clearTimeout(later); const p = spot || g.ledge; spot = p; const el = p?.el; if (mine && !el) mine.x = g.x;
  // 她在半空的时候你又滚了：原来那条底边已经不在那儿了，别停在半空，马上再跳一次
  if (!mine && (el ? !inView({ top: el.getBoundingClientRect().top }) : Math.abs(dock().y - g.y) > 6)) { spot = null; g.state = "act"; choose(); return; }
  if (el) { el.classList.add("is-lit"); el.dispatchEvent(new CustomEvent("perched", { bubbles: true, detail: { who } })); }
  later = setTimeout(() => { if (g.state !== "act") return; rest(); if (el && !el.dataset.said && !g.el.classList.contains("is-loud") && COPY.lines?.[p.id]) { el.dataset.said = "1"; g.say(pick(COPY.lines[p.id][who])); } }, g.impact > 1250 ? 620 : 220);
}
/** 挑一格：在屏幕里、她站得下、离中间最近的。都没有就去屏幕底边。 */
function choose() {
  if (!on || held || g.state === "air" || g.state === "held") return; let back = false;
  if (mine) { if (Math.abs(scrollY - mine.top) < innerHeight * .55) return; back = spot?.id === "dock" && mine.x !== undefined; mine = null; }      // 你放哪儿她就待哪儿，翻走了再说
  const list = perches().filter(inView), mid = innerHeight * .56, best = list.sort((a, b) => Math.abs(a.top - mid) - Math.abs(b.top - mid))[0];
  if (best) { if (spot?.el === best.el) return; const stay = spot?.el && list.find((p) => p.el === spot.el); if (stay && Math.abs(stay.top - mid) < innerHeight * .3) return; go(best); }
  else if (spot?.id !== "dock" || back) go(dock());
}
function go(p) {
  const edge = p.y < g.y ? scrollY + innerHeight + 160 : scrollY - 40; if (Math.abs(p.y - g.y) > innerHeight * 1.3) { g.y = edge; g.x = p.x + (p.x > innerWidth / 2 ? -140 : 140); }
  spot = p; clearTimeout(later); if (!g.el.classList.contains("is-loud")) g.say(""); menu?.remove(); g.leap({ ...p, hw: 1e5 }, p.x); wake();
}
function follow() {                                         // 滚动时：在屏幕底边的跟着底边走，坐在格子上的跟着格子走
  if (!on || !g || g.state === "air" || g.state === "held") return; g.roof = scrollY + nav() + 6;      // 说话时气泡不钻到导航条底下
  if (spot?.id === "dock") { const d = dock(); g.y = d.y; g.x = d.x; g.place(); } else if (spot?.el) { const r = spot.el.getBoundingClientRect(); g.y = r.top + scrollY + 1; g.place(); }
}
function refit() {                                          // 窗口变了：那格左右也挪了，她还坐在那格上
  if (!g) return; g.unit = unit(); const p = spot?.el && g.state === "act" && perches().find((q) => q.el === spot.el); if (p) g.x = mine ? Math.max(p.cx - p.hw, Math.min(p.cx + p.hw, g.x)) : p.x; g.place(); follow();
}
function tick(t) {
  raf = 0; if (!on || document.hidden) return; const dt = Math.min(.04, (t - (last || t)) / 1000); last = t;
  const w = world(); g.roof = scrollY + nav() + 6; for (const ev of g.tick(dt, w)) if (ev === "land") land(); else if (ev === "slid" && mine && spot?.id === "dock") mine.x = g.x;
  if (g.state === "held") { rings.aim(g, w); aimed(g.under(w)?.el); }
  if (spot?.el && g.state === "act") { const y = spot.el.getBoundingClientRect().top + scrollY + 1; if (Math.abs(y - g.y) > .5) { g.y += (y - g.y) * Math.min(1, dt * 16); g.place(); } }      // 座位自己挪了，她跟着挪
  if (!g.moving) { clearTimeout(timer); timer = setTimeout(() => { last = performance.now() - 60; wake(); }, 60); } else raf = requestAnimationFrame(tick);
}
function wake() { if (!raf && on) { clearTimeout(timer); if (performance.now() - last > 120) last = 0; raf = requestAnimationFrame(tick); } }

export function enter(at) {
  if (!g) make(); on = true; layer.hidden = false; const p = at?.el?.isConnected ? { ...at } : perches().filter(inView)[0] || dock();
  g.x = p.x + (p.x > innerWidth / 2 ? -60 : 60); g.y = scrollY - 20; g.place();
  Promise.all(["fly", "idle", "tuck"].map((f) => art(who, f))).then(() => { if (on) { spot = null; g.state = "act"; go(p); } });
}
export function leave() { if (!on) return; on = false; clearTimeout(timer); cancelAnimationFrame(raf); raf = 0; layer.hidden = true; menu?.remove(); spot = null; }

// ── 叫你 ──
const title = document.title; let flash = 0;
const hush = () => { clearInterval(flash); flash = 0; document.title = title; clearTimeout(loudT); pin = ""; if (!g) return; g.el.classList.remove("is-calling", "is-loud"); if (g.pin) { g.pin = ""; g.setMark(g.state === "act" ? g.act?.a.mark : ""); } };
/** 她有事叫你：话举五秒就收，只留头顶那个图标（一直举着，手机上往下翻一路都压着字），点她就回去。你切到别的标签页，标签上也会喊。 */
export function call(text, back, tab, mark = "ask") {
  callback = back; pin = mark; const loud = () => { if (!g || !callback) return; g.pin = pin; g.do("wave", { then: rest }); g.say(text, 5000); g.el.classList.add("is-calling", "is-loud"); clearTimeout(loudT); loudT = setTimeout(() => g.el.classList.remove("is-loud"), 5000); wake(); };
  if (on) loud(); else addEventListener("her-on", loud, { once: true });
  if (document.hidden && tab) { let i = 0; clearInterval(flash); flash = setInterval(() => { document.title = i++ % 2 ? title : tab; }, 900); document.addEventListener("visibilitychange", () => { clearInterval(flash); document.title = title; }, { once: true }); }
}
export function answered() { callback = null; hush(); g?.say(""); }
export const isOn = () => on;
/** 她现在在页面上的哪一块（整页坐标），没出来就是 null。 */
export const where = () => on && g ? { x: g.x, y: g.y, tall: g.tall } : null;
export const tell = (text) => { if (on && g?.state === "act") { g.el.classList.remove("is-loud"); g.do("poke", { then: rest }); g.say(text, 4200); wake(); } };

let st = 0; addEventListener("scroll", () => { follow(); clearTimeout(st); st = setTimeout(choose, 130); }, { passive: true });
addEventListener("resize", () => { requestAnimationFrame(refit); clearTimeout(st); st = setTimeout(choose, 200); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
setInterval(() => { if (on && !document.hidden) choose(); }, 1600);

if (location.hash === "#lab") window.labHer = () => ({ g, spot, mine, held, raf, on, dock: dock(), list: perches() });
const hero = document.querySelector("[data-desk]");
if (hero) {
  let was = false;
  new IntersectionObserver(([e]) => { const out = !e.isIntersecting || e.intersectionRatio < .22; if (out === was) return; was = out; if (out) { enter(); dispatchEvent(new Event("her-on")); } else leave(); }, { threshold: [0, .1, .22, .35] }).observe(hero);
  addEventListener("lead", (e) => { if (e.target === window || !e.detail) return; if (e.detail.who !== who) { who = e.detail.who; if (g) { g.el.remove(); g = null; make(); } } });
} else if (!document.body.classList.contains("no-her")) setTimeout(() => { enter(); dispatchEvent(new Event("her-on")); }, calm.matches ? 0 : 900);
