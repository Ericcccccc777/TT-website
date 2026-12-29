// 小屋的截图台：换角落、换白天黑夜，图里的她们说句话；你画的画、留的话，贴进那张有画框的图里。小屋页和首页「换房」共用。
import { calm, tail } from "./girl.js?v=fcabea8e00e0";

const later = (ms) => new Promise((r) => setTimeout(r, ms));
/** 新的一张从右往左盖上来，边上是网点。盖好了把底下的拿掉。 */
export async function wipe(view, el) {
  const old = [...view.children]; el.classList.remove("is-in"); view.append(el);
  if (!calm.matches && old.length) { view.style.setProperty("--w", `${view.clientWidth}px`); el.classList.add("is-in"); await later(520); el.classList.remove("is-in"); }
  if (el.isConnected) for (let q = el.previousElementSibling; q;) { const p = q.previousElementSibling; q.remove(); q = p; }
}
/** 平放的一张 w×h，搭到图上斜着的四个角里（左上、右上、右下、左下）。 */
function lay(el, w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const a = x1 - x2, b = x3 - x2, c = x0 - x1 + x2 - x3, d = y1 - y2, e = y3 - y2, f = y0 - y1 + y2 - y3, k = a * e - b * d, g = (c * e - b * f) / k, i = (a * f - c * d) / k;
  el.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;transform-origin:0 0;transform:matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + i * x3) / h, (y3 - y0 + i * y3) / h, 0, i / h, 0, 0, 1, 0, x0, y0, 0, 1].map((n) => +n.toFixed(9)).join(",")})`;
}

export function shots(root, { v, facts }) {
  const view = root.querySelector(".shot-view"), over = root.querySelector(".shot-over"), wall = { frame: null, board: null }; let id = view.firstElementChild.dataset.id, dark = false, turn = 0, talk = 0, timers = [];
  const url = (k, n) => `/tmi/img/house/den-${k}-${n ? "night" : "day"}.webp?${v}`, seen = new Map();
  const fetchIt = (k, n = dark) => { const u = url(k, n); if (!seen.has(u)) { const im = new Image(1400, 1120); im.src = u; im.draggable = false; seen.set(u, im.decode().then(() => im, (e) => { seen.delete(u); throw e; })); } return seen.get(u); };

  // ---- 墙上那两样，搭在图里的画框和留言板上 ----
  function dress(box) {
    const at = facts[box.dataset.id]?.wall; box.querySelectorAll("canvas").forEach((c) => c.remove()); if (!at) return; const W = view.clientWidth / 100, H = view.clientHeight / 100;
    for (const key of ["frame", "board"]) { const draw = wall[key]; if (!draw || !at[key]) continue; const [w, h] = at[`${key}Size`], c = document.createElement("canvas"); c.width = 720; c.height = Math.round(720 * h / w); draw(c.getContext("2d"), c.width, c.height, at.paper[box.dataset.night ? 1 : 0]); lay(c, c.width / 2, c.height / 2, at[key].map(([x, y]) => [x * W, y * H])); c.style.setProperty("backface-visibility", "hidden"); box.append(c); }
  }
  new ResizeObserver(() => { for (const b of view.children) dress(b); place(); }).observe(view);

  // ---- 图里的她说一句 ----
  const heads = () => facts[id]?.heads || {}, narrow = () => over.clientWidth < 520;      // 手机上：右上角有灯绳，气泡让开；两句并排放不下，就一个说完另一个再说
  /** 话框站在各自头顶；两句挨着就往两边让，尖角还指着本人。让不开的，右边那句抬高一行。 */
  function place() {
    const W = over.clientWidth, H = over.clientHeight, all = [...over.querySelectorAll(".shot-say")].filter((b) => heads()[b.dataset.who]).map((b) => { const [hx, hy, dx = 0, dy = 0] = heads()[b.dataset.who], p = b.firstChild, w = p.offsetWidth / 2, h = p.offsetHeight; return { b, w, h, at: hx / 100 * W, x: (hx + dx) / 100 * W, y: Math.max(h + 22, (hy + dy) / 100 * H), free: !!dx }; }).sort((m, n) => m.at - n.at), fit = (q) => { q.x = Math.max(q.w + 8, Math.min(W - q.w - (narrow() && q.y - q.h < 96 ? 56 : 8), q.free ? q.x : Math.max(q.at - q.w * .8, Math.min(q.at + q.w * .8, q.x)))); };
    all.forEach(fit); if (all.length === 2) { const [l, r] = all, need = l.w + r.w + 6, less = need - (r.x - l.x); if (less > 0) { l.x -= less / 2; r.x += less / 2; fit(l); fit(r); const still = need - (r.x - l.x); if (still > 0) { l.x -= still; fit(l); if (need - (r.x - l.x) > 2) r.y -= l.h * .92; } } }
    for (const q of all) { q.b.style.transform = `translate(${q.at}px, ${q.y}px)`; tail(q.b, q.x - q.at, q.w * 2, q.h); }
  }
  function hush() { talk++; timers.forEach(clearTimeout); timers = []; over.querySelectorAll(".shot-say").forEach((b) => b.remove()); }
  function say(who, text, ms = 4200) { if (!text || !heads()[who]) return; over.querySelector(`.shot-say[data-who="${who}"]`)?.remove(); const b = document.createElement("div"), p = document.createElement("p"); b.className = "shot-say"; b.dataset.who = who; p.className = "say on"; p.textContent = text; b.append(p); over.append(b); place(); timers.push(setTimeout(() => { b.remove(); place(); }, ms)); }
  async function chat(list) { const my = ++talk; for (const [i, [who, text]] of list.entries()) { const one = narrow(); await later(i ? (one ? 2700 : 1500) : 260); if (my !== talk) return; if (one) over.querySelectorAll(".shot-say").forEach((b) => b.remove()); say(who, text, one ? 3600 : 4600 - i * 500); } }

  async function show(k, { night = dark, lines } = {}) {
    const my = ++turn, same = k === id && night === dark; dark = night; hush();
    if (!same) { let im; try { im = await fetchIt(k, night); } catch { return false; } if (my !== turn) return false; const box = document.createElement("div"); box.className = "shot-one"; box.dataset.id = k; if (night) box.dataset.night = 1; const pic = im.cloneNode(); pic.alt = facts[k]?.alt || ""; box.append(pic); id = k; dress(box); await wipe(view, box); if (my !== turn) return false; }
    chat(lines ?? facts[k]?.say ?? []); return true;
  }
  /** 凑近看墙上那一样，看一会儿再退回来。 */
  async function look(key, ms = 2400) {
    const box = view.lastElementChild, q = facts[id]?.wall?.[key]; if (!q) return; const W = view.clientWidth, H = view.clientHeight, xs = q.map(([x]) => x / 100 * W), ys = q.map(([, y]) => y / 100 * H), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, z = Math.min(3.4, W * .62 / w, H * .62 / h);
    const keep = (n, a) => Math.min(0, Math.max(a - a * z, n)); box.style.transition = calm.matches ? "none" : "transform .8s cubic-bezier(.4, 0, .15, 1)"; void box.offsetWidth; box.style.transform = `translate(${keep(W / 2 - (x0 + w / 2) * z, W)}px, ${keep(H / 2 - (y0 + h / 2) * z, H)}px) scale(${z})`; await later(calm.matches ? ms : 800 + ms); box.style.transform = ""; await later(calm.matches ? 0 : 820); box.style.transition = "";
  }
  return { show, look, say, chat, hush, peek: (k, n) => { fetchIt(k, n).catch(() => {}); }, get id() { return id; }, get dark() { return dark; }, hang(key, draw) { wall[key] = draw; for (const b of view.children) dress(b); } };
}
