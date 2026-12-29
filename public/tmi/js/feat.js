// 功能页的四样：剪票、划词、待办圈、九阶。
import { calm, art, DATA } from "./girl.js?v=fcabea8e00e0";
import { put, wake } from "./stage.js?v=fcabea8e00e0";
const read = (el) => JSON.parse(el.querySelector("[data-copy]").textContent), NS = "http://www.w3.org/2000/svg", svg = (n, a = {}) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
const seen = (el, fn, o = { threshold: .4 }) => new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); fn(); } }, o).observe(el);

// ── 硬券：票根、齿孔、十个剪位。克劳德的剪子剪出圆顶，代码X 的剪出钥匙孔（和 App 里同一套画法） ──
const tick = document.querySelector("[data-ticket]");
if (tick) {
  const T = read(tick), s = put(tick.querySelector(".f-ticket-girl"), "claude", { act: "idle", tall: .72, foot: 24 }), W = 640, H = 150, STUB = 150, hint = tick.querySelector(".f-hint"); let now = "claude";
  const X = (i) => STUB + 34 + (i + .5) * (W - STUB - 68) / 10;
  const edge = (n, dome) => { let d = `M0 0H${W}V${H}`; for (let i = Math.min(10, n) - 1; i >= 0; i--) { const x = X(i); d += dome ? `H${x + 15}V${H - 24}A15 15 0 0 0 ${x - 15} ${H - 24}V${H}` : `H${x + 7}V${H - 24}A13 13 0 1 0 ${x - 7} ${H - 24}V${H}`; } return `${d}H0Z`; };
  // 票根上的字比票根宽就缩一点（英文手机上「5 hours」会顶到两边）
  const squeeze = (t) => { t.style.fontSize = ""; const w = t.getComputedTextLength(); if (w > STUB - 30) t.style.fontSize = `${(parseFloat(getComputedStyle(t).fontSize) * (STUB - 30) / w).toFixed(1)}px`; };
  document.fonts?.ready.then(() => tick.querySelectorAll(".ticket-win").forEach(squeeze));
  function draw(b, n) {
    const who = b.dataset.who, v = b.querySelector("svg"), [c, ct] = DATA.tones[who], low = n >= 9, tone = low ? "#A51D2D" : ct, face = low ? "#A51D2D" : c, d = edge(n, who === "claude"), id = `t-${who}`; b.dataset.n = n; b.style.setProperty("--t", tone);
    v.replaceChildren(); const defs = v.appendChild(svg("defs")), clip = defs.appendChild(svg("clipPath", { id })); clip.append(svg("path", { d }));
    const dot = defs.appendChild(svg("pattern", { id: `${id}-d`, width: 8, height: 8, patternUnits: "userSpaceOnUse" })); dot.append(svg("circle", { cx: 2, cy: 2, r: 1.5, fill: "#1F1E1D" }), svg("circle", { cx: 6, cy: 6, r: 1.5, fill: "#1F1E1D" }));
    const ring = defs.appendChild(svg("pattern", { id: `${id}-r`, width: 34, height: 34, patternUnits: "userSpaceOnUse" })); for (const [x, y] of [[0, 0], [34, 0], [0, 34], [34, 34], [17, 17]]) ring.append(svg("circle", { cx: x, cy: y, r: 12, fill: "none", stroke: face, "stroke-width": 2, opacity: .42 }));
    v.append(svg("path", { d, transform: "translate(13 15)", fill: `url(#${id}-d)` })); const g = v.appendChild(svg("g", { "clip-path": `url(#${id})` }));
    g.append(svg("rect", { width: W, height: H, fill: "#fff" }), svg("rect", { x: STUB, width: W - STUB, height: H, fill: face, opacity: .13 }), svg("rect", { x: STUB, width: W - STUB, height: H, fill: `url(#${id}-r)` }), svg("rect", { x: STUB + 15, y: 14, width: W - STUB - 29, height: H - 28, fill: "none", stroke: tone, "stroke-width": 2.5 }), svg("rect", { width: STUB, height: H, fill: tone }));
    for (let y = 9; y < H; y += 14) g.append(svg("circle", { cx: STUB, cy: y, r: 3.6, fill: "#F4EFE6" }));
    const win = g.appendChild(svg("text", { x: STUB / 2, y: H / 2 + 11, "text-anchor": "middle", fill: "#fff", class: "ticket-win" })); win.textContent = v.dataset.win; const pc = g.appendChild(svg("text", { x: W - 36, y: 78, "text-anchor": "end", fill: tone, class: "ticket-pc" })); pc.textContent = `${n * 10}%`; const u = g.appendChild(svg("text", { x: STUB + 38, y: 74, fill: tone, class: "ticket-used" })); u.textContent = T.used;
    v.append(svg("path", { d, fill: "none", stroke: "#1F1E1D", "stroke-width": 5, "stroke-linejoin": "miter" })); b.querySelector("em").textContent = low && n < 10 ? T.low.replace("{n}", 100 - n * 10) : ""; squeeze(win);
  }
  function chip(b, i) { if (calm.matches) return; const v = b.querySelector("svg"), c = svg("path", { d: b.dataset.who === "claude" ? "M-15 39V15A15 15 0 0 1 15 15V39Z" : "M-7 39V24A13 13 0 1 1 7 24V39Z", fill: "#fff", stroke: "#1F1E1D", "stroke-width": 4, class: "chip" }), g = svg("g", { transform: `translate(${X(i)} ${H - 39})` }); g.append(c); v.append(g); setTimeout(() => g.remove(), 900); }
  function lead(who) { if (who === now) return; now = who; s.g.el.remove(); const n = put(tick.querySelector(".f-ticket-girl"), who, { act: "idle", tall: .72, foot: 24 }); s.off(); s.g = n.g; s.live = n; }
  for (const b of tick.querySelectorAll(".ticket")) {
    draw(b, +b.dataset.n); b.addEventListener("click", () => {
      hint.classList.add("off"); let n = +b.dataset.n + 1; const who = b.dataset.who; lead(who); b.classList.remove("is-cut"); void b.offsetWidth;
      if (n > 10) { draw(b, 0); b.classList.add("is-new"); setTimeout(() => b.classList.remove("is-new"), 500); s.g.do("cheer", { then: () => s.g.do("idle") }); s.g.status(""); s.g.say(T.fresh); wake(); return; }
      draw(b, n); chip(b, n - 1); b.classList.add("is-cut"); const say = T.say[who][n]; s.g.do(n >= 10 ? { f: [["oops", 1400], ["sleep", 9e8]], mark: "" } : n >= 9 ? { f: [["oops", 9e8]] } : n >= 7 ? "look" : { f: [["poke", 700], ["idle", 9e8]] }); s.g.sx = .9; s.g.sy = 1.1; if (say) s.g.say(say, 4200); s.g.status(""); clearTimeout(s.t); if (n === 9) s.t = setTimeout(() => { s.g.status(T.low.replace("{n}", 10)); }, 4300); wake();
    });
  }
}

// ── 划词 ──
const word = document.querySelector("[data-word]");
if (word) {
  const T = read(word), page = word.querySelector(".page-scrap"), card = word.querySelector(".word-card"), [b, i, btn, p] = ["header b", "header i", "button", "p"].map((q) => card.querySelector(q)), hint = word.querySelector(".f-hint"), dict = Object.fromEntries(Object.entries(T.dict).map(([k, v]) => [k.toLowerCase(), v])); let said = "", used = false;
  if (matchMedia("(hover: none)").matches) hint.textContent = T.tap; if (!("speechSynthesis" in window)) btn.remove();
  function open(head, ipa, text, r) {
    page.querySelectorAll(".is-hit").forEach((x) => x.classList.remove("is-hit")); said = head; b.textContent = head.length > 26 ? T.whole : head; i.textContent = ipa || ""; p.textContent = text; card.hidden = false; card.classList.remove("on"); void card.offsetWidth; card.classList.add("on");
    const box = page.getBoundingClientRect(), w = card.offsetWidth, x = Math.max(-6, Math.min(box.width - w + 6, r.left - box.left + r.width / 2 - w / 2)); card.style.left = `${x}px`; card.style.top = `${r.bottom - box.top + 14}px`; card.style.setProperty("--tip", `${Math.max(20, Math.min(w - 40, r.left - box.left + r.width / 2 - x))}px`);
  }
  const hit = (el) => { const v = dict[el.dataset.w]; if (!v) return; open(el.textContent, v[0], v[1], el.getBoundingClientRect()); el.classList.add("is-hit"); };
  page.addEventListener("click", (e) => { const w = e.target.closest("[data-w]"); if (!w || String(getSelection()).trim()) return; used = true; hint.classList.add("off"); hit(w); });
  document.addEventListener("selectionchange", () => { clearTimeout(open.t); open.t = setTimeout(() => {
    const sel = getSelection(), text = String(sel).trim(); if (!text || !sel.rangeCount || !page.contains(sel.anchorNode) || card.contains(sel.anchorNode)) return; used = true; hint.classList.add("off"); const r = sel.getRangeAt(0).getBoundingClientRect(), k = text.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
    if (dict[k]) { open(text, dict[k][0], dict[k][1], r); return; } const ids = [...page.querySelectorAll(".sent")].filter((s) => sel.getRangeAt(0).intersectsNode(s)).map((s) => +s.dataset.s); if (ids.length) open(ids.map((n) => T.text[n][0]).join(" "), "", ids.map((n) => T.text[n][1]).join(""), r);
  }, 180); });
  btn.addEventListener("click", () => { const u = new SpeechSynthesisUtterance(said); u.lang = T.voice; u.rate = .92; speechSynthesis.cancel(); speechSynthesis.speak(u); });
  seen(page, () => setTimeout(() => { if (!used) hit([...page.querySelectorAll("[data-w]")].pop()); }, 1300));
}

// ── 待办圈：勾满十二项，一圈掉下来，再飞回去 ──
const todo = document.querySelector("[data-todo]");
if (todo) {
  const T = read(todo), v = todo.querySelector("svg"), boxes = [...todo.querySelectorAll("input")], left = todo.querySelector(".todo-left"), R = 172, r = 128, seg = []; let busy = false, raf = 0;
  const P = (a, q) => `${(Math.cos(a) * q).toFixed(2)} ${(Math.sin(a) * q).toFixed(2)}`;
  for (let i = 0; i < 12; i++) { const a = -Math.PI / 2 + i * Math.PI / 6 + .035, b = a + Math.PI / 6 - .07, g = v.appendChild(svg("g", { class: "seg" })), m = (a + b) / 2; g.append(svg("path", { d: `M${P(a, R)}A${R} ${R} 0 0 1 ${P(b, R)}L${P(b, r)}A${r} ${r} 0 0 0 ${P(a, r)}Z` }), svg("path", { class: "seg-tick", d: `M${P(m - .07, 150)}L${P(m, 141)}L${P(m + .1, 162)}` })); seg.push({ g, cx: Math.cos(m) * 150, cy: Math.sin(m) * 150, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0 }); g.addEventListener("click", () => { if (!busy) { boxes[i].checked = !boxes[i].checked; paint(); } }); }
  const face = v.appendChild(svg("g", { class: "moni-face" })); face.innerHTML = '<path d="M-58 -54H58V30H-58ZM-28 58H28M0 30V58" /><path class="eye" d="M-26 -22V-6M26 -22V-6"/><path class="mouth" d="M-16 6Q0 20 16 6"/>';
  const move = () => { for (const s of seg) s.g.setAttribute("transform", `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.a.toFixed(1)} ${s.cx.toFixed(1)} ${s.cy.toFixed(1)})`); };
  function paint() { const n = boxes.filter((b) => !b.checked).length; seg.forEach((s, i) => s.g.classList.toggle("is-on", boxes[i].checked)); left.textContent = n ? T.left.replace("{n}", n) : T.done; todo.classList.toggle("is-done", !n); if (!n && !busy) fall(); }
  function fall() {
    if (calm.matches) return; busy = true; const t0 = performance.now(); let last = t0; seg.forEach((s, i) => Object.assign(s, { vx: (Math.random() - .5) * 190 + s.cx * .5, vy: -120 - Math.random() * 190, va: (Math.random() - .5) * 420, wait: i * 26 }));
    const step = (t) => { const dt = Math.min(.033, (t - last) / 1000), e = t - t0; last = t; if (e < 2600) for (const s of seg) { if (e < s.wait) continue; s.vy += 1500 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.va * dt; const f = 186 - s.cy; if (s.y > f) { s.y = f; s.vy *= -.42; s.vx *= .66; s.va *= .5; if (Math.abs(s.vy) < 40) s.vy = 0; } const wall = 190; if (Math.abs(s.x + s.cx) > wall) { s.x = Math.sign(s.x + s.cx) * wall - s.cx; s.vx *= -.6; } }
      else { const k = Math.min(1, (e - 2600) / 620), q = 1 - (1 - k) ** 3; if (!step.from) { step.from = seg.map((s) => [s.x, s.y, s.a % 360]); boxes.forEach((b) => { b.checked = false; }); seg.forEach((s) => s.g.classList.remove("is-on")); left.textContent = T.left.replace("{n}", 12); todo.classList.remove("is-done"); } seg.forEach((s, i) => { const [x, y, a] = step.from[i]; s.x = x * (1 - q); s.y = y * (1 - q); s.a = a * (1 - q); }); if (k >= 1) { busy = false; move(); return; } } move(); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }
  boxes.forEach((b) => b.addEventListener("change", () => { if (busy) { b.checked = !b.checked; return; } paint(); })); paint();
}

// ── 九阶 ──
const stage = document.querySelector("[data-stage]");
if (stage) {
  const T = read(stage), view = stage.querySelector(".stage-view i"), bar = stage.querySelector("input"), now = stage.querySelector(".stage-now"); let who = "claude", auto = 0; try { who = localStorage.getItem("pet") || who; } catch { /* 无痕窗口 */ }
  view.style.backgroundImage = `url(/tmi/img/journey/${who}.webp)`; stage.dataset.who = who;
  const set = () => { const n = +bar.value - 1; view.style.backgroundPosition = `${n % 3 * 50}% ${Math.floor(n / 3) * 50}%`; now.textContent = `${T.nth.replace("{n}", n + 1)}　${T.names[n]}`; bar.style.setProperty("--v", n / 8); bar.setAttribute("aria-valuetext", T.names[n]); };
  bar.addEventListener("input", () => { clearInterval(auto); set(); }); set(); seen(stage, () => { if (!calm.matches) auto = setInterval(() => { if (+bar.value >= 9) { clearInterval(auto); return; } bar.value = +bar.value + 1; set(); }, 1100); });
}

// 从外面带着 #id 来的，直接翻开那一条
const open = () => { const d = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d?.tagName === "DETAILS") { d.open = true; d.scrollIntoView({ block: "center" }); } }; addEventListener("hashchange", open); setTimeout(open, 60);
