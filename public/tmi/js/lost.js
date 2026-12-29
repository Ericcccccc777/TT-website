// 失物招领处：指针划过的地方有颜色，按铃她就应声。
import { mountInk } from "./ink.js?v=fcabea8e00e0";
import { put, wake } from "./stage.js?v=fcabea8e00e0";
import { DATA, calm } from "./girl.js?v=fcabea8e00e0";

const box = document.querySelector("[data-lost]"), T = JSON.parse(box.querySelector("[data-copy]").textContent), view = box.querySelector(".lost-view"), cv = view.querySelector("canvas");
let lead = "claude"; try { lead = localStorage.getItem("pet") || lead; } catch { /* 无痕窗口 */ } if (!DATA.frames?.[lead]) lead = "claude";
const S = [1672, 941], COUNTER = 752; let ink = null, k = 1, ox = 0, oy = 0, W = 0, H = 0, rung = 0, turn = 0, seen = null;
const her = put(box.querySelector(".lost-girl"), lead, { act: "idle" });
her.lay = () => { const g = her.g, small = innerWidth < 760; g.unit = small ? .9 : Math.min(1.16, k * 1.12); g.x = small ? W * .3 : Math.max(W * .2, 190); g.y = oy + (COUNTER + 14) * k; g.place(); };
function lay() {
  W = view.clientWidth; H = view.clientHeight; const small = innerWidth < 760; k = Math.max(W / S[0], H / S[1]); ox = small ? W - S[0] * k * .99 : (W - S[0] * k) * .5; oy = (H - S[1] * k) * (small ? 1 : .5);
  if (small) ox = Math.min(0, W * .5 - S[0] * k * .67);
  for (const [n, v] of [["px", ox], ["py", oy], ["pw", S[0] * k], ["ph", S[1] * k]]) box.style.setProperty(`--${n}`, `${v}px`);
  if (ink) { ink.resize(W, H); ink.fit({ x: ox, y: oy, w: S[0] * k, h: S[1] * k }); } her.lay(); wake();
}
lay(); addEventListener("resize", lay);
const say = (text, act, ms) => { const my = ++turn; her.g.do(act, { then: () => my === turn && her.g.do("idle") }); her.g.say(text, ms); };
(async () => {
  try { ink = await mountInk(cv, "/tmi/img/scene/lost/", { v: box.dataset.v, night: false, cell: innerWidth < 760 ? 4.4 : 5, her: DATA.tones[lead][0] }); } catch (e) { console.warn("ink", e); }
  if (ink) { box.classList.add("has-ink"); cv.addEventListener("inklost", () => { ink = null; box.classList.remove("has-ink"); }); lay(); ink.start(); const [u, v] = ink.toUv(her.g.x, her.g.y - her.g.tall * .5); ink.splash(u, v, .3, { ms: 1500 }); }
  else box.querySelector(".lost-still").src = `/tmi/img/scene/lost/full.webp?v=${box.dataset.v}`;
  setTimeout(() => say(T.say[0], { f: [["glance_up", 1500], ["idle", 300]] }, 2200), 900); setTimeout(() => { if (!rung) say(T.say[1], { f: [["oops", 1300], ["look", 1500]] }, 2600); }, 4200); setTimeout(() => { if (!rung) say(T.say[2], { f: [["wave", 1500], ["happy", 900]] }, 2800); }, 8200);
})();
box.addEventListener("pointermove", (e) => {
  if (!ink || calm.matches) return; const r = view.getBoundingClientRect(), [u, v] = ink.toUv(e.clientX - r.left, e.clientY - r.top); if (seen) ink.stroke(seen[0], seen[1], u, v, .075, { keep: true }); seen = [u, v];
});
box.addEventListener("pointerleave", () => { seen = null; });
for (const a of box.querySelectorAll(".lost-in a")) for (const ev of ["pointerenter", "focus"]) a.addEventListener(ev, () => { if (!ink) return; const r = view.getBoundingClientRect(), q = a.getBoundingClientRect(), [u, v] = ink.toUv(q.left - r.left + q.width / 2, q.top - r.top + q.height / 2); ink.splash(u, v, .2, { ms: 700 }); });
box.querySelector("[data-bell]").addEventListener("click", (e) => { const r = view.getBoundingClientRect(), q = e.currentTarget.getBoundingClientRect(); if (ink) { const [u, v] = ink.toUv(q.left - r.left + q.width / 2, q.top - r.top + q.height * .4); ink.splash(u, v, .22, { ms: 500 }); ink.wave(u, v, 1); } say(T.ring[Math.min(rung++, T.ring.length - 1)], rung > 2 ? "sulk" : "wave", 2200); });
