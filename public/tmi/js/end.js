// 结尾：搬家那天。她跳到纸箱上，颜色从纸箱开始漫开。你说过的那句写在箱子上。
import { mountInk } from "./ink.js?v=fcabea8e00e0";
import { Girl, DATA, calm, MAIN } from "./girl.js?v=fcabea8e00e0";
import { hands } from "./stage.js?v=fcabea8e00e0";
import * as her from "./her.js?v=fcabea8e00e0";
import * as said from "./said.js?v=fcabea8e00e0";

const box = document.querySelector("[data-end]");
const IMG = [1672, 941], SEAT = { box: [810, 566], case: [1034, 512], bag: [556, 716], books: [1556, 738] }, BOX = [682, 610, 254, 238];
if (box) {
  const T = JSON.parse(box.querySelector("[data-copy]").textContent), view = box.querySelector(".end-view"), cv = view.querySelector("canvas"), still = view.querySelector("img"), stage = box.querySelector(".end-girls"), perch = box.querySelector("[data-perch]"), label = box.querySelector(".end-label");
  let ink = null, k = 1, ox = 0, oy = 0, girls = [], seen = false, raf = 0, idle = 0, last = 0, lit = false, loading = false;
  const small = () => innerWidth < 760, px = (x, y) => [ox + x * k, oy + y * k];
  // 纸箱留给跟着你的那位。另外两位：一位在行李箱上；一位坐右边那摞书，左边是字和按钮，手机上书在画外，就坐皮箱
  const others = () => MAIN.filter((w) => w !== her.lead()).slice(0, 2);
  function layout() {
    const W = view.clientWidth, H = view.clientHeight; k = small() ? Math.max(W / 760, H / IMG[1]) : Math.max(W / IMG[0], H / IMG[1]); ox = small() ? Math.min(0, W / 2 - 800 * k) : (W - IMG[0] * k) / 2; oy = H - IMG[1] * k;
    if (ink) { ink.resize(W, H); ink.fit({ x: ox, y: oy, w: IMG[0] * k, h: IMG[1] * k }); }
    const [bx, by] = px(BOX[0], SEAT.box[1]), [lx, ly] = px(BOX[0], BOX[1]); Object.assign(perch.style, { left: `${bx}px`, top: `${by + view.offsetTop}px`, width: `${BOX[2] * k}px` }); Object.assign(label.style, { left: `${lx}px`, top: `${ly + BOX[3] * k * .17 + view.offsetTop}px`, width: `${BOX[2] * k}px`, height: `${BOX[3] * k * .62}px`, fontSize: `${Math.max(15, 34 * k)}px` });
    stage.style.top = `${view.offsetTop}px`; stage.style.bottom = "auto"; stage.style.height = `${H}px`;
    for (const s of girls) if (!s.away) s.lay();
  }
  function cast() {
    girls.forEach((s) => s.g.el.remove()); girls = others().map((w, i) => {
      const g = new Girl(w, { parent: stage, bw: !lit, label: DATA.names[w] }), s = { g, box: stage, lay() { g.unit = k * (small() ? 1 : .92); [g.x, g.y] = px(...SEAT[i ? (small() ? "bag" : "books") : "case"]); g.place(); } }, cheer = () => { g.do("cheer", { then: () => g.do("idle") }); flood(); };
      g.do(lit ? "idle" : "nap"); g.el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cheer(); go(); } });
      return hands(s, { tap: () => (lit ? false : cheer()), lift() { g.color(true); flood(); }, ground: () => 69 * k, wake: () => go() });      // 地板在画里离底边 69
    }); write(); layout();
  }
  function write() { const s = said.get()?.text; label.textContent = s || T.box[her.lead()]; label.classList.toggle("is-long", label.textContent.length > 12); }
  function flood() { if (lit) return; lit = true; box.classList.add("is-lit"); if (ink) { const [u, v] = [809 / IMG[0], 600 / IMG[1]]; ink.splash(u, v, .34, { ms: 1300 }); ink.wave(u, v, .8); setTimeout(() => ink.splash(u, v, 2.4, { ms: 3000 }), 800); } else still.src = still.dataset.day; girls.forEach(({ g }, i) => setTimeout(() => { g.color(true); g.do("cheer", { then: () => g.do("idle") }); go(); }, 1200 + i * 500)); }
  async function load() { if (loading) return; loading = true; try { ink = await mountInk(cv, "/tmi/img/scene/move/", { v: box.dataset.v, night: false, cell: small() ? 4.4 : 5 }); } catch (e) { console.warn("ink", e); } if (ink) { box.classList.add("has-ink"); cv.addEventListener("inklost", () => { ink = null; box.classList.remove("has-ink"); still.src = still.dataset.day; }); if (calm.matches) ink.all(1); layout(); if (seen) ink.start(); if (lit) ink.all(1); } }
  cast(); if (calm.matches) flood();
  new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); load(); } }, { rootMargin: "1000px" }).observe(box);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; seen ? (ink?.start(), go()) : ink?.stop(); }, { rootMargin: "40px" }).observe(box);
  perch.addEventListener("perched", () => { flood(); const s = said.get()?.text; if (!perch.dataset.told) { perch.dataset.told = "1"; setTimeout(() => her.tell(s ? T.back[her.lead()].replace("{text}", s) : T.line[her.lead()][0]), 1500); } });
  addEventListener("lead", cast); addEventListener("said", write); addEventListener("resize", layout);
  let wet = null; view.addEventListener("pointermove", (e) => { if (!ink || lit || e.pointerType !== "mouse") return; const r = view.getBoundingClientRect(), [u, v] = ink.toUv(e.clientX - r.left, e.clientY - r.top), t = performance.now(); if (wet && t - wet[2] < 200 && Math.hypot(u - wet[0], v - wet[1]) > .006) ink.stroke(wet[0], wet[1], u, v, .06, { keep: false, ms: 420 }); wet = [u, v, t]; }, { passive: true });
  function loop(t) { raf = 0; const dt = Math.min(.1, (t - (last || t)) / 1000); last = t; let hot = false; for (const s of girls) { if (s.g.tick(dt, s.world || { ledges: [], left: 0, right: 1e4, top: -1e4, floor: 1e4 }).includes("land")) s.landed(); if (s.g.moving) hot = true; } if (seen && !document.hidden) { if (hot) raf = requestAnimationFrame(loop); else raf = idle = setTimeout(() => { idle = 0; raf = requestAnimationFrame(loop); }, 60); } else last = 0; }
  const go = () => { if (idle) { clearTimeout(idle); raf = idle = 0; } if (!raf && seen && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } }; document.addEventListener("visibilitychange", go);
}
