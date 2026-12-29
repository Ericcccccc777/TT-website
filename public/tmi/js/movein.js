// 首页「换房」：往右拉账单，拉过门牌就搬家。大图是全屋，小图是屋里的她们，都是 App 里的截图。
import { shots } from "./shots.js?v=fcabea8e00e0";

const box = document.querySelector("[data-movein]"), T = JSON.parse(box.querySelector("[data-copy]").textContent), tape = box.querySelector(".tape-in"), bar = tape.querySelector("input"), tab = tape.querySelector(".tape-tab"), plates = [...tape.querySelectorAll(".plate")], v = box.querySelector(".shot-one img").src.split("?")[1] || "";
const all = shots(box.querySelector(".move-all"), { v, facts: T.facts }), near = shots(box.querySelector(".move-in"), { v, facts: T.facts }), zh = T.lang === "zh"; let k = 0, used = false, my = 0, met = false;

const amount = (n) => (n <= 450 ? n / 450 * 1e7 : 1e7 + (n - 450) / 550 * 9e7), say = (n) => { if (zh) return n >= 1e8 ? `1 ${T.unit[1]}` : `${Math.round(n / 1e4).toLocaleString("en-US")} ${T.unit[0]}`; const m = n / 1e6; return `${m >= 10 ? Math.round(m) : m.toFixed(1)} ${T.unit[0]}`; };
const lines = (n) => { const id = T.rooms.near[n], who = Object.keys(T.facts[id].heads || {}); return ["claude", "codex", "deepseek", "gemini"].filter((w) => who.includes(w) && T.move[w]?.[n]).map((w) => [w, T.move[w][n]]); };
function show() {
  const x = +bar.value, n = amount(x), was = k; k = n >= 1e8 ? 2 : n >= 1e7 ? 1 : 0; tape.style.setProperty("--at", x / 1000); tape.classList.toggle("is-far", x > 620); const txt = T.saved.replace("{n}", say(n)); tab.textContent = x ? txt : T.pull; bar.setAttribute("aria-valuetext", txt);
  plates.forEach((p, i) => { p.classList.toggle("is-on", i <= k && (i > 0 || used)); p.classList.toggle("is-now", i === k); }); if (k === was) return; const at = ++my; met = true; all.show(T.rooms.all[k]); setTimeout(() => { if (at === my) near.show(T.rooms.near[k], { lines: lines(k) }); }, 160);
}
bar.addEventListener("input", () => { if (!used) { used = true; tape.classList.remove("is-idle"); } show(); }); tape.classList.add("is-idle"); show();
// 翻到这儿她先招呼一声，另外两套的图这时候才去取
new IntersectionObserver(([e], io) => { if (e.intersectionRatio < .6) return; io.disconnect(); if (!met) near.chat(lines(k)); for (const n of [1, 2]) { all.peek(T.rooms.all[n], false); near.peek(T.rooms.near[n], false); } }, { threshold: [0, .6, .8] }).observe(box.querySelector(".move-in"));
