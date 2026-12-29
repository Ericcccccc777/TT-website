// 那棵树：点一下长一截。长满了再点，树一抖，她掉下来，颜色从她落地的地方开始。
import { put, wake } from "./stage.js?v=fcabea8e00e0";
import { art, calm } from "./girl.js?v=fcabea8e00e0";

const box = document.querySelector("[data-grove]"), T = JSON.parse(box.querySelector("[data-copy]").textContent), line = box.querySelector("[data-line]"), cta = box.querySelector(".cta"), sky = box.querySelector(".grove-sky"), stage = box.querySelector(".grove-girl");
let n = 1, state = "tree", s = null, idle = 0, touched = false; const reduce = calm.matches, wait = (ms) => new Promise((r) => setTimeout(r, reduce ? Math.min(200, ms) : ms));
for (const f of ["lift", "land", "wave", "happy", "oops"]) art("claude", f);
const tell = (text) => { line.hidden = !text; line.textContent = text; line.classList.remove("on"); void line.offsetWidth; line.classList.add("on"); };
const show = () => { for (const im of box.querySelectorAll(".trees img")) { const on = +im.dataset.n === n; im.classList.toggle("is-on", on); if (on) { im.loading = "eager"; im.classList.remove("grew"); void im.offsetWidth; im.classList.add("grew"); } else if (+im.dataset.n === n + 1) im.loading = "eager"; } };
show();
/** 树根在哪：树放在画面的哪一块由 CSS 定，这里只读。 */
const root = () => { const r = box.querySelector(".is-ink").getBoundingClientRect(), b = box.getBoundingClientRect(); return { x: r.left - b.left + r.width / 2, y: r.bottom - b.top, w: r.width, h: r.height }; };

async function grow(byHand) {
  if (byHand) touched = true; clearTimeout(idle);
  if (state === "busy") return;
  if (state === "done") { state = "tree"; n = 1; s?.off(); s = null; box.classList.remove("is-bloom"); show(); tell(""); cta.textContent = T.tap; return; }
  if (n < 8) { n++; show(); tell(T.grow[n - 2]); if (n === 8) cta.textContent = T.tap; else if (!touched) idle = setTimeout(grow, 1500); return; }
  fall();
}
async function fall() {
  state = "busy"; box.classList.add("is-shaking"); tell(""); const r = root();
  for (let i = 0; i < (reduce ? 0 : 5); i++) apple(r, i);
  await wait(760); s = put(stage, "claude", { act: "idle" });
  const u = Math.min(.92, r.h / 560), floor = r.y + 4, x0 = r.x + r.w * .1, x1 = r.x + r.w * (innerWidth < 760 ? .16 : .34);
  s.world = { ledges: [], left: -1e5, right: 1e5, top: -1e5, floor, ground: { id: "ground", x: x1, hw: 1e4, y: floor } };
  s.lay = () => { const q = root(); s.g.unit = u; if (state === "done") { s.g.x = q.x + q.w * (innerWidth < 760 ? .16 : .34); s.g.y = q.y + 4; } s.g.place(); }; s.g.unit = u;
  s.g.x = x0; s.g.y = r.y - r.h * .52; s.g.color?.(true); s.g.say(T.drop, 900);
  const down = async () => { box.classList.remove("is-shaking"); state = "done"; s.g.do({ f: [["land", 420], ["wave", 1500], ["happy", 1200]] }, { then: () => s?.g.do("idle") }); box.style.setProperty("--bx", `${s.g.x}px`); box.style.setProperty("--by", `${s.g.y}px`); box.classList.add("is-bloom"); wake();
    await wait(500); s?.g.say(T.land[0], 2600); await wait(3300); s?.g.say(T.land[1], 3400); tell(T.after); cta.textContent = T.again; };
  if (reduce) { s.g.x = x1; s.g.y = floor; s.g.place(); down(); return; }
  s.g.leap({ id: "ground", x: x1, hw: 1e4, y: floor }, x1); wake(); const t0 = performance.now(); (function watch() { if (!s) return; if (s.g.state !== "air" || performance.now() - t0 > 2600) { if (s.g.state === "air") { s.g.x = x1; s.g.y = floor; } down(); } else requestAnimationFrame(watch); })();
}
function apple(r, i) {
  const im = new Image(); im.src = "/tmi/img/tree/apple.webp"; im.className = "apple"; im.alt = ""; box.append(im); const size = r.w * .062; im.style.width = `${size}px`;
  let x = r.x + (i - 2) * r.w * .15 + (i % 2) * 14, y = r.y - r.h * (.62 - (i % 3) * .1), vy = 0, vx = (i - 2) * 16, a = 0, last = 0, hops = 0; const at = 120 + i * 130;
  setTimeout(() => requestAnimationFrame(function step(t) { const dt = Math.min(.04, (t - (last || t)) / 1000); last = t; vy += 2300 * dt; y += vy * dt; x += vx * dt; a += vx * dt * 2.4; const f = r.y + 2 - size; if (y > f) { y = f; vy *= -.42; vx *= .8; hops++; } im.style.transform = `translate(${x}px, ${y}px) rotate(${a}deg)`; if (hops < 7) requestAnimationFrame(step); }), at);
  im.style.transform = `translate(${x}px, ${y}px)`; if (i === 0) for (const old of box.querySelectorAll(".apple")) if (old !== im) old.remove();
}
for (const b of box.querySelectorAll("[data-grow]")) b.addEventListener("click", () => grow(true));
// 路过的人不点，树自己慢慢长；第八截留给手
new IntersectionObserver((es, io) => { if (es[0].isIntersecting) { io.disconnect(); idle = setTimeout(() => { if (!touched) grow(false); }, 3600); } }, { threshold: .5 }).observe(sky);
