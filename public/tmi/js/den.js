// 小屋页：往下翻就换一套房子的截图，点小图换角落，拉灯绳换白天黑夜；画一张挂她墙上，留句话写墙上（贴在「床边」那张图的画框和留言板里）；三套房子的牌桌点小图换。
import { shots, wipe } from "./shots.js?v=fcabea8e00e0";
import * as said from "./said.js?v=fcabea8e00e0";
import { calm } from "./girl.js?v=fcabea8e00e0";

const box = document.querySelector("[data-rooms]"), $ = (s) => box.querySelector(s), $$ = (s) => [...box.querySelectorAll(s)], T = JSON.parse($(":scope > [data-copy]").textContent), stage = $("[data-shots]"), v = $(".shot-one img").src.split("?")[1] || "";
const S = shots(stage, { v, facts: T.facts }), steps = $$("[data-step]"), strips = Object.fromEntries($$("[data-strip]").map((s) => [s.dataset.strip, s])), cord = $(".cord"), tag = $(".shot-tag"), wide = matchMedia("(min-width: 901px)"), turns = {}, next = (key, list) => list[(turns[key] = (turns[key] ?? -1) + 1) % list.length], wait = (ms) => new Promise((r) => setTimeout(r, ms));
let cur = null, greeted = false, dwell = 0, px0 = -1, py0 = -1;
addEventListener("pointermove", (e) => { px0 = e.clientX; py0 = e.clientY; }, { passive: true }); const came = (e) => e.pointerType === "mouse" && (e.clientX !== px0 || e.clientY !== py0);      // 鼠标没动、是页面翻到它底下的，不算指着

// ---- 换一张 ----
function mark(id) { const [k] = id; tag.firstElementChild.textContent = T.areas[k]; tag.lastElementChild.textContent = T.facts[id].name; for (const b of $$("[data-shot]")) b.setAttribute("aria-pressed", String(b.dataset.shot === id)); }
function go(id, o) { clearTimeout(dwell); mark(id); return S.show(id, o); }
function lamp(on) { box.classList.toggle("is-night", on); cord.setAttribute("aria-pressed", String(!on)); for (const im of $$(".shot-strip:not([hidden]) img")) { const u = im.getAttribute("src").replace(/-(day|night)-s\./, `-${on ? "night" : "day"}-s.`); if (u !== im.getAttribute("src")) im.src = u; } }
for (const b of $$("[data-shot]")) {
  b.addEventListener("click", () => go(b.dataset.shot));
  b.addEventListener("pointerenter", (e) => { clearTimeout(dwell); if (came(e)) { S.peek(b.dataset.shot); dwell = setTimeout(() => go(b.dataset.shot), 130); } }); b.addEventListener("pointerleave", () => clearTimeout(dwell));
}

// ---- 翻到哪一段，就看哪一套 ----
function at(s) {
  if (cur === s) return; const was = cur; cur = s; const key = s.dataset.step, night = key === "night", id = T.sets[key][0]; for (const k in strips) strips[k].hidden = k !== key; lamp(night); steps.forEach((q) => q.classList.toggle("is-on", q === s)); let lines;
  if (key === "0" && said.get() && !greeted) { greeted = true; lines = [["claude", T.board.said]]; } go(id, { night, lines }); if (wide.matches && was) setTimeout(() => { if (cur === s) T.sets[key].slice(1).forEach((k) => S.peek(k, night)); }, 900);
}
// 手机上图占着上半屏，翻到下半屏的那段才算
const line = wide.matches ? "-49% 0px -49% 0px" : "-76% 0px -22% 0px", io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) at(e.target); }, { rootMargin: line }); steps.forEach((s) => io.observe(s));
cord.addEventListener("click", () => { cord.classList.remove("is-pulled"); void cord.offsetWidth; cord.classList.add("is-pulled"); setTimeout(() => { const on = !S.dark; lamp(on); S.show(S.id, { night: on }); }, calm.matches ? 0 : 160); });

// ---- 画一张，挂她墙上。只存在这个浏览器里 ----
const INK = ["#1F1E1D", "#D97757", "#4D6BFE", "#F2B24A", ""], cv = $("[data-pad] canvas"), c2 = cv.getContext("2d"), cell = new Uint8Array(256), FIRST = "................|.11..........11.|.1211......1121.|.12221111112221.|.12222222222221.|1222222222222221|1221122222211221|1221122222211221|1222222222222221|1244222112224421|1222212112122221|.12222122122221.|..112222222211..|...1133333311...|..122344443221..|..122233332221.."; let ink = 1, down = false, px = 7, py = 7;
const show = () => { c2.fillStyle = "#FDFBF6"; c2.fillRect(0, 0, 16, 16); cell.forEach((n, i) => { if (n) { c2.fillStyle = INK[n - 1]; c2.fillRect(i % 16, i >> 4, 1, 1); } }); };
function saved() { let s = ""; try { s = localStorage.getItem("tmi-frame") || ""; } catch { /* 无痕窗口 */ } if (!/^[0-4]{256}$/.test(s)) return false; [...s].forEach((n, i) => { cell[i] = +n; }); show(); return true; }
FIRST.replace(/\|/g, "").split("").slice(0, 256).forEach((n, i) => { cell[i] = n === "." ? 0 : +n; }); show();
const dab = (e) => { const r = cv.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 16), y = Math.floor((e.clientY - r.top) / r.height * 16); if (x < 0 || y < 0 || x > 15 || y > 15) return; cell[y * 16 + x] = ink === 4 ? 0 : ink + 1; show(); };
cv.addEventListener("pointerdown", (e) => { down = true; try { cv.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } dab(e); }); cv.addEventListener("pointermove", (e) => { if (down) dab(e); }); for (const t of ["pointerup", "pointercancel"]) cv.addEventListener(t, () => { down = false; });
cv.addEventListener("keydown", (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { px = Math.max(0, Math.min(15, px + d[0])); py = Math.max(0, Math.min(15, py + d[1])); show(); c2.fillStyle = "#A9492A"; c2.fillRect(px + .3, py + .3, .4, .4); e.preventDefault(); } else if (e.key === " " || e.key === "Enter") { cell[py * 16 + px] = ink === 4 ? 0 : ink + 1; show(); e.preventDefault(); } });
const inks = $$("[data-ink]"); inks.forEach((b, i) => b.addEventListener("click", () => { ink = i; inks.forEach((q, j) => q.setAttribute("aria-pressed", String(i === j))); }));
$("[data-clear]").addEventListener("click", () => { cell.fill(0); show(); });

// 画框里：一张纸，画居中，一格一格的
function framed(g, w, h, tone) { const m = h * .1, s = Math.floor((h - 2 * m) / 16), x = Math.round((w - 16 * s) / 2), y = Math.round((h - 16 * s) / 2); g.fillStyle = `rgb(${tone})`; g.fillRect(0, 0, w, h); cell.forEach((n, i) => { if (n) { g.fillStyle = INK[n - 1]; g.fillRect(x + (i % 16) * s, y + (i >> 4) * s, s, s); } }); }
// 留言板上：盖住右上那张空白纸，写大一点，拉近了看得清
const HAND = '"Hannotate SC","HanziPen SC","Kaiti SC","STKaiti","KaiTi","Bradley Hand","Comic Sans MS",cursive';
function noted(text) {
  return (g, w, h, tone) => {
    const W = w * .56, H = h * .5, zh = /[\u3040-\u9fff]/.test(text); g.save(); g.translate(w * .69, h * .34); g.rotate(.035); g.fillStyle = "rgba(31,30,29,.45)"; g.fillRect(-W / 2 + 8, -H / 2 + 9, W, H); g.fillStyle = `rgb(${tone})`; g.fillRect(-W / 2, -H / 2, W, H); g.lineWidth = 4; g.strokeStyle = "#1F1E1D"; g.strokeRect(-W / 2, -H / 2, W, H);
    g.fillStyle = "#A9492A"; g.beginPath(); g.arc(0, -H / 2 + 17, 10, 0, 7); g.fill(); g.fillStyle = "#1F1E1D"; g.textAlign = "center"; g.textBaseline = "middle"; const bits = zh ? [...text] : text.split(/(?<=\s)/); let size = 62, rows = [];
    for (; size > 24; size -= 3) { g.font = `700 ${size}px ${HAND}`; rows = [""]; for (const b of bits) { const t = rows[rows.length - 1] + b; if (g.measureText(t.trimEnd()).width > W - 46 && rows[rows.length - 1]) rows.push(b); else rows[rows.length - 1] = t; } if (rows.length * size * 1.22 < H - 62 && rows.every((r) => g.measureText(r.trimEnd()).width <= W - 46)) break; }
    rows.forEach((r, i) => g.fillText(r.trim(), 0, 16 + (i - (rows.length - 1) / 2) * size * 1.22)); g.restore();
  };
}
if (saved()) S.hang("frame", framed); { const f = said.get(); if (f) S.hang("board", noted(f.text)); }
let looking = 0;
async function see(what, text) { const my = ++looking; if (S.id !== "0-wall") await go("0-wall", { lines: [] }); else mark("0-wall"); S.hush(); if (my !== looking) return; if (!wide.matches) stage.scrollIntoView?.({ block: "nearest" }); await S.look(what, 2600); if (my !== looking || S.id !== "0-wall") return; S.say("claude", text, 3600); }
$("[data-hang]").addEventListener("click", () => { show(); try { localStorage.setItem("tmi-frame", cell.join("")); } catch { /* 无痕窗口：这一回还是挂得上 */ } S.hang("frame", framed); see("frame", next("hang", T.pad.say)); });
$("[data-pin]").addEventListener("submit", (e) => { e.preventDefault(); const i = e.target.elements.line, text = i.value.trim() || i.placeholder; said.keep(text); i.value = ""; i.blur(); S.hang("board", noted(text)); see("board", next("pin", T.board.say)); });

// ---- 牌桌：三套房子各一张 ----
for (const t of document.querySelectorAll("[data-table]")) {
  const view = t.querySelector(".shot-view"), bs = [...t.querySelectorAll("[data-k]")]; let on = bs.findIndex((b) => b.getAttribute("aria-pressed") === "true"), my = 0, timer = 0;
  const pick = async (k) => { clearTimeout(timer); if (k === on) return; on = k; const n = ++my; bs.forEach((b, i) => b.setAttribute("aria-pressed", String(i === k))); const im = new Image(1600, 1000); im.src = bs[k].querySelector("img").src.replace("-s.webp", ".webp"); im.draggable = false; try { await im.decode(); } catch { return; } if (n !== my) return; const el = document.createElement("div"); el.className = "shot-one"; el.append(im); im.alt = `${t.querySelector("h3").textContent} · ${bs[k].textContent.trim()}`; await wipe(view, el); };
  bs.forEach((b, k) => { b.addEventListener("click", () => pick(k)); b.addEventListener("pointerenter", (e) => { if (came(e)) timer = setTimeout(() => pick(k), 130); }); b.addEventListener("pointerleave", () => clearTimeout(timer)); });
}
// 别的页面指到某一条（比如更新日志指「谁住进来」）：把那一条打开，滚过去
const unfold = () => { const d = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d?.tagName === "DETAILS") { d.open = true; d.scrollIntoView({ block: "center" }); } }; addEventListener("hashchange", unfold); unfold();
