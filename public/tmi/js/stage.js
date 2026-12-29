// 让一位小人站在某个框里：自己找大小、自己动，看不见就停，点得着、拎得动。角色、下载、好友、账号、常见问题、404 几页都用它。
import { Girl, DATA, grabbable } from "./girl.js?v=fcabea8e00e0";

const live = new Set(), WORLD = { ledges: [], left: -1e5, right: 1e5, top: -1e5, floor: 1e5 }; let raf = 0, last = 0, slow = 0;
function loop(t) {
  raf = 0; const dt = Math.min(.1, (t - (last || t)) / 1000); last = t; let hot = false, on = false;
  for (const s of live) { if (!s.on) continue; on = true; if (s.g.tick(dt, s.world || WORLD).includes("land")) s.landed?.(); if (s.g.moving) hot = true; }
  if (!on || document.hidden) { last = 0; return; }
  if (hot) raf = requestAnimationFrame(loop); else { raf = -1; slow = setTimeout(() => { raf = requestAnimationFrame(loop); }, 50); }
}
export const wake = () => { if (raf === -1) { clearTimeout(slow); raf = 0; } if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } };
document.addEventListener("visibilitychange", wake);
const io = new IntersectionObserver((es) => { for (const e of es) { const s = [...live].find((x) => x.box === e.target); if (s) for (const q of live) if (q.box === e.target) q.on = e.isIntersecting; } wake(); }, { rootMargin: "80px" });
const ro = new ResizeObserver((es) => { for (const e of es) for (const s of live) if (s.box === e.target && !s.away) s.lay(); });

/** tall：站着的她占这个框多高（0–1）；x：左右位置；foot：脚离底边多少像素；deep：近景，往下沉多少（只看上半身）；room：头顶至少留多少像素，悬空盘腿那种高的姿势就缩一点（换了姿势要再 lay 一次）；tap、ground：见 hands。 */
export function put(box, who, { act = "idle", tall = .8, x = .5, foot = 12, deep = 0, bw = false, label = "", max = 3, room, tap, ground, still = false } = {}) {
  const g = new Girl(who, { parent: box, bw, label }); if (!label) { g.el.tabIndex = -1; g.el.removeAttribute("role"); }
  const s = { g, box, on: false, tall, x, foot, deep, lay() { const w = box.clientWidth, h = box.clientHeight; g.unit = Math.min(max, h * s.tall / 236, w / 236, room !== undefined && g.act?.high ? (h - s.foot - room) / g.act.high : 9); g.x = w * s.x; g.y = h - s.foot + s.deep * g.unit * 236; g.place(); },
    off() { live.delete(s); g.el.remove(); } };
  live.add(s); s.lay(); g.do(act); io.observe(box); ro.observe(box); hands(s, { tap, ground, still }); return s;
}
/** 她能被甩到多远：外面有裁边的（电脑屏幕里）到裁边为止，没有就到窗口边。 */
function reach(box) {
  const r = box.getBoundingClientRect(); let a = 0, b = document.documentElement.clientWidth;
  for (let e = box; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).overflowX !== "visible") { const q = e.getBoundingClientRect(); a = Math.max(a, q.left); b = Math.min(b, q.right); }
  return [a - r.left, b - r.left];
}
/** 每一页的小人都点得着、拎得动，和首页一个手感：点她有反应；拎起来松手，她照样摔下来，缓一缓自己走回原处，隔着高低走不过去的就跳回去。
    tap：点她时这一页另有安排；lift：被拎起来时顺带做什么；ground：地面离框底多高，不给就是她坐的那条线；still：只能点不能拎；wake：这一页自己的循环。 */
export function hands(s, { tap, lift, ground, still, wake: go = wake } = {}) {
  const g = s.g, real = g.do.bind(g), said = {}; let next = null, own = null, was = null, face = 0, homing = false, timer = 0;
  const talk = (k) => { const l = DATA.hand?.[g.who]?.[k]; if (l) g.say(l[(said[k] = (said[k] ?? -1) + 1) % l.length], 2200); };
  const keep = () => { const a = g.act; if (a && a !== own) was = a.then || (() => real(a.name)); };      // 她本来在做什么，完了接着做
  const play = (name, then) => { real(name, { then }); own = g.act; };
  g.do = (name, o) => { if (s.away) next = [name, o]; else real(name, o); };      // 她不在原处的时候，这一页要她做的事先记着
  const home = () => { const { x, y } = g; s.lay(); const h = [g.x, g.y]; g.x = x; g.y = y; g.place(); return h; };
  const back = () => { if (!s.away) return; s.away = homing = false; g.face = face; s.lay(); const n = next; next = null; real("idle"); if (n) real(...n); else was?.(); go(); };
  const goHome = () => {
    if (!s.away || g.state !== "act") return; const [x, y] = home(), d = Math.abs(x - g.x); if (d < 4 && Math.abs(y - g.y) < 3) { back(); return; }
    if (Math.abs(y - g.y) < 3 && d < 320 * g.unit) g.walkTo(x, back); else { homing = true; g.leap({ id: "home", x, y, hw: 1e5 }, x); } go();
  };
  s.landed = () => { if (!s.away) return; if (homing) { back(); return; } const hard = g.impact > 1000; play(hard ? "oops" : "idle", () => real("idle")); timer = setTimeout(goHome, hard ? 1300 : 800); };
  grabbable(g, {
    pan: true, still, toLocal: (x, y) => { const r = s.box.getBoundingClientRect(), k = r.width / (s.box.offsetWidth || r.width) || 1; return [(x - r.left) / k, (y - r.top) / k]; },
    onNear(press) { if (!press && !s.away && !g.act?.then) { keep(); if (g.notice(() => was?.())) own = g.act; } go(); },
    onTap() {
      if (s.away) { talk("poke"); go(); return; } if (tap && tap() !== false) { go(); return; }      // 这一页有自己的反应；返回 false 就照平常那样
      if (g.act?.then && g.act !== own) { g.nudge(.9); go(); return; }      // 正演到一半（比如刚翻到答案），不打断
      keep(); play("poke", () => was?.()); talk("poke"); go();
    },
    onLift() {
      clearTimeout(timer); homing = false; if (!s.away) { keep(); s.away = true; face = g.face; } const [a, b] = reach(s.box), y = ground === undefined ? home()[1] : s.box.clientHeight - (typeof ground === "function" ? ground() : ground);
      s.world = { soft: true, ledges: [], left: a, right: b, top: -1e5, floor: y, ground: { id: "floor", x: 0, y, hw: 1e5 } }; lift?.(); talk("lift"); go();
    },
    onDrop: go,
  });
  return s;
}
/** 文案里写的「帧:毫秒」变成一件事。 */
export const acting = (o) => ({ f: o.f.map((q) => { const [n, ms] = q.split(":"); return [n, +ms]; }), loop: o.loop ? 0 : undefined, mark: o.mark });
