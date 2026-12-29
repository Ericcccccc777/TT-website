// 角色自己的页：拖一下看完她的一天；点一句她就答；表情撕下来随便贴；两身行头划着看。
import { calm, art, DATA, remembered } from "./girl.js?v=fcabea8e00e0";
import { put, wake } from "./stage.js?v=fcabea8e00e0";
import { print } from "./print.js?v=fcabea8e00e0";

const lerp = (a, b, k) => a + (b - a) * k;
/** 「帧:毫秒 帧:毫秒」变成一串；末尾有 * 的一直循环。只写一个帧名就停在那张。 */
const strip = (s) => ({ f: s.replace("*", "").split(" ").map((q) => { const [n, ms] = q.split(":"); return [n, +ms || 9e8]; }), loop: s.endsWith("*") ? 0 : undefined });
const until = (f) => f.slice(0, -1).reduce((n, q) => n + q[1], 0);      // 演到最后一张要多久
const day = document.querySelector("[data-day]");
if (day) {
  const who = day.dataset.who, { days } = JSON.parse(day.querySelector("[data-copy]").textContent), bar = day.querySelector("input"), clock = day.querySelector(".day-clock b"), word = day.querySelector(".day-clock span"), hint = day.querySelector(".day-hint"), sun = day.querySelector(".day-sun"), moon = day.querySelector(".day-moon");
  const box = day.querySelector(".day-stage"), s = put(box, who, { act: strip(days[0][2]), tall: innerWidth < 760 ? .54 : .68, x: innerWidth < 1021 ? .5 : innerWidth < 1251 ? .34 : .36, foot: 0, room: innerWidth < 760 ? 92 : 108 }); let at = -1, auto = 0, touched = false, late = 0, script = "", pokes = 0, hush = 0;
  const mins = days.map(([t]) => { const [h, m] = t.split(":").map(Number); return (h < 6 ? h + 24 : h) * 60 + m; });
  days.forEach((d) => strip(d[2]).f.forEach(([f]) => art(who, f))); s.g.clear = () => clock.getBoundingClientRect(); s.g.roof = 10; const card = day.querySelector(".day-copy"); s.g.wall = () => innerWidth > 1020 ? card.getBoundingClientRect().left - 8 : 1e9;
  function set(v, quiet) {
    const i = Math.round(v), a = Math.floor(v), b = Math.min(days.length - 1, a + 1), now = lerp(mins[a], mins[b], v - a), h = Math.floor(now / 60) % 24, m = Math.floor(now % 60);
    clock.textContent = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; bar.style.setProperty("--v", v / (days.length - 1));
    const n = Math.max(0, Math.min(1, (now - 1050) / 150)), k = Math.max(0, Math.min(1, (now - 480) / 660)), q = Math.max(0, Math.min(1, (now - 1080) / 480));
    day.style.setProperty("--n", n.toFixed(3)); day.classList.toggle("is-night", n > .5);
    sun.style.setProperty("--x", `${lerp(4, 84, k)}%`); sun.style.setProperty("--y", `${lerp(74, 12, Math.sin(k * Math.PI))}%`); moon.style.setProperty("--x", `${lerp(26, 50, q)}%`); moon.style.setProperty("--y", `${lerp(70, 14, Math.sin(q * Math.PI * .6))}%`);
    if (i === at) return; at = i; const [, label, frame, line, own] = days[i]; word.textContent = label; bar.setAttribute("aria-valuetext", `${days[i][0]} ${label}`);
    const pair = { code_a: "code_b", type_a: "type_b", read_a: "read_b", game_a: "game_b", deep_a: "deep_b", draw_reveal: "", ricebite_b: "ricebite_c", ricebite_d: "ricebite_a", surf_wow: "surf_a" }[frame];
    const act = own ? strip(frame) : { f: pair ? [[frame, 900], [pair, 700]] : [[frame, 9e8]], loop: pair ? 0 : undefined }, wait = own?.late && !quiet && !calm.matches; clearTimeout(late); print(s.g, own?.shot);
    if (wait) act.at = (n) => { if (n === act.f.length - 1) late = setTimeout(() => s.g.say(line, 9e5), own.shot ? 1100 : 250); };      // 有些话要演到最后一张才说
    s.g.do({ ...act, mark: own ? own.mark : who === "gemini" ? "" : { sleep: "zzz", read_a: "read", deep_a: "think", code_a: "edit", type_a: "edit", test_c: "test", stamp_c: "commit" }[frame] }); s.lay(); s.g.sx = .88; s.g.sy = 1.12; s.g.say(quiet || wait ? "" : line || "", 9e5); script = quiet ? "" : line || ""; clearTimeout(hush); wake();
  }
  const stop = () => { touched = true; clearTimeout(auto); cancelAnimationFrame(glide.raf); hint.classList.add("off"); };
  function glide(to, ms) { const from = +bar.value, t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / ms), e = k * k * (3 - 2 * k); bar.value = lerp(from, to, e); set(+bar.value); if (k < 1) glide.raf = requestAnimationFrame(step); }; step(t0); }
  bar.addEventListener("input", () => { stop(); set(+bar.value); }); bar.addEventListener("keydown", (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); stop(); bar.value = Math.max(0, Math.min(days.length - 1, Math.round(+bar.value) + d)); set(+bar.value); });
  // 点到她身上：晃一下，回你一句，过会儿接着说刚才那句
  const on = (e) => { const r = s.g.hit.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
  function poke() { const l = DATA.hand?.[who]?.poke; if (!l) return; clearTimeout(late); clearTimeout(hush); s.g.sx = 1.08; s.g.sy = .9; s.g.say(l[pokes++ % l.length], 9e5); hush = setTimeout(() => s.g.say(script, 9e5), 2300); wake(); }
  let grab = null; box.addEventListener("pointerdown", (e) => { grab = { x: e.clientX, y: e.clientY, v: +bar.value }; box.setPointerCapture?.(e.pointerId); stop(); });
  box.addEventListener("pointerup", (e) => { if (grab && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6 && on(e)) poke(); });
  box.addEventListener("pointermove", (e) => { if (!grab) { box.style.cursor = on(e) ? "pointer" : ""; return; } bar.value = grab.v + (e.clientX - grab.x) / (box.clientWidth * .055); set(+bar.value); }); for (const n of ["pointerup", "pointercancel"]) box.addEventListener(n, () => { grab = null; });
  set(0); let live = false;
  new IntersectionObserver(([e]) => { live = e.isIntersecting; }).observe(day);
  const step = () => { if (touched) return; const n = Math.round(+bar.value); if (live && n < days.length - 1) glide(n + 1, 420); if (n < days.length - 1) { const d = days[n + 1]; auto = setTimeout(step, (d[3] ? 2700 : 1500) + (d[4] && !d[2].endsWith("*") ? until(strip(d[2]).f) : 0)); } };
  if (!calm.matches) auto = setTimeout(step, 2400);

  const follow = day.querySelector(".day-follow"); const mine = remembered(), mark = () => { follow.textContent = follow.dataset.done; follow.setAttribute("aria-pressed", "true"); };
  if (mine === who) mark(); follow.addEventListener("click", async () => { const her = await import("./her.js?v=fcabea8e00e0"); if (her.lead() !== who) her.swap(who); her.tone(who); mark(); if (!her.isOn()) her.enter(); s.g.do("wave", { then: () => { at = -1; set(+bar.value, true); } }); wake(); });
}

const ask = document.querySelector("[data-ask]");
if (ask) {
  const who = ask.dataset.who, { lines: A, moods } = JSON.parse(ask.querySelector("[data-copy]").textContent), list = [...ask.querySelectorAll("button")], s = put(ask.querySelector(".ask-girl"), who, { act: "idle", tall: .6, x: .5, foot: 22 }); let run = 0;
  const MOOD = moods || [["yawn", "sulk"], ["glance_up", "happy"], ["surf_wow", "cheer"], ["glance_back", "poke"]];
  list.forEach((b, i) => b.addEventListener("click", () => {
    const id = ++run; list.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); s.g.say(""); s.g.do({ f: [[MOOD[i][0], 1500], [MOOD[i][1], 9e8]] }); s.g.sx = .86; s.g.sy = 1.14; wake();
    A[i].forEach((line, n) => setTimeout(() => { if (id === run) s.g.say(line, n === A[i].length - 1 ? 7000 : 9e5); }, 380 + n * 1900)); setTimeout(() => { if (id === run) s.g.do("idle"); }, 380 + A[i].length * 1900 + 5200);
  }));
}

const peel = document.querySelector("[data-peel]");
if (peel) {
  const clear = peel.querySelector(".peel-clear"), stuck = new Set(); let z = 60;
  function stick(img, x, y, w) { const el = document.createElement("div"); el.className = "stuck"; el.append(img.cloneNode(true)); Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, zIndex: ++z }); el.style.setProperty("--r", `${(Math.random() * 24 - 12).toFixed(1)}deg`); document.body.append(el); stuck.add(el); clear.hidden = false; lift(el, img); return el; }
  function drop(el) { el.classList.remove("is-up"); el.style.setProperty("--r", `${(Math.random() * 24 - 12).toFixed(1)}deg`); }
  function lift(el) { let d = null; el.addEventListener("pointerdown", (e) => { d = [e.clientX, e.clientY, parseFloat(el.style.left), parseFloat(el.style.top), 0]; el.setPointerCapture(e.pointerId); el.classList.add("is-up"); el.style.zIndex = ++z; e.preventDefault(); }); el.addEventListener("pointermove", (e) => { if (!d) return; d[4] += Math.abs(e.movementX) + Math.abs(e.movementY); el.style.left = `${d[2] + e.clientX - d[0]}px`; el.style.top = `${d[3] + e.clientY - d[1]}px`; }); for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, () => { if (!d) return; const still = d[4] < 5; d = null; if (still) { el.classList.add("is-off"); stuck.delete(el); clear.hidden = !stuck.size; setTimeout(() => el.remove(), 260); } else drop(el); }); }
  for (const b of peel.querySelectorAll(".peel-one")) {
    const img = b.querySelector(".print, img"); let d = null, el = null;
    b.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" || e.button) return; const r = img.getBoundingClientRect(); d = { x: e.clientX, y: e.clientY, r }; b.setPointerCapture(e.pointerId); });
    b.addEventListener("pointermove", (e) => { if (!d) return; if (!el) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return; el = stick(img, d.r.left + scrollX, d.r.top + scrollY, d.r.width); el.classList.add("is-up"); b.classList.add("is-gone"); setTimeout(() => b.classList.remove("is-gone"), 900); } el.style.left = `${d.r.left + scrollX + e.clientX - d.x}px`; el.style.top = `${d.r.top + scrollY + e.clientY - d.y}px`; });
    for (const n of ["pointerup", "pointercancel"]) b.addEventListener(n, () => { if (el) { drop(el); b.dataset.dragged = "1"; setTimeout(() => delete b.dataset.dragged, 60); } d = el = null; });
    b.addEventListener("click", () => { if (b.dataset.dragged) return; const r = img.getBoundingClientRect(), w = Math.min(r.width, 200), go = stick(img, r.left + scrollX, r.top + scrollY, w); go.classList.add("is-up", "is-flying"); void go.offsetWidth; go.style.left = `${scrollX + 20 + Math.random() * (innerWidth - w - 40)}px`; go.style.top = `${scrollY + 90 + Math.random() * (innerHeight - w - 120)}px`; setTimeout(() => { go.classList.remove("is-flying"); drop(go); }, 420); });
  }
  clear.addEventListener("click", () => { [...stuck].forEach((el, i) => setTimeout(() => { el.classList.add("is-off"); setTimeout(() => el.remove(), 260); }, i * 60)); stuck.clear(); clear.hidden = true; });
}

for (const f of document.querySelectorAll("[data-flip]")) {
  const F = JSON.parse(f.querySelector("[data-copy]").textContent), img = f.querySelector(".dress-girl"), now = f.querySelector(".dress-now"), view = f.querySelector(".dress-view"); let at = 0, t = 0; const pre = () => F.forEach((q) => { new Image().src = q.src; });
  const set = (i) => { i = Math.max(0, Math.min(F.length - 1, i)); if (i === at) return; at = i; const q = F[i]; img.src = q.src; Object.assign(img.style, { left: `${q.l}%`, top: `${q.t}%`, width: `${q.w}%` }); now.textContent = q.label; };
  new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); pre(); } }, { rootMargin: "200px" }).observe(f);
  view.addEventListener("pointermove", (e) => { clearInterval(t); const r = view.getBoundingClientRect(); f.classList.add("is-lit"); set(Math.floor((e.clientX - r.left) / r.width * F.length)); });
  view.addEventListener("click", () => { f.classList.add("is-lit"); clearInterval(t); let n = 0; t = setInterval(() => { set((at + 1) % F.length); if (++n > F.length) clearInterval(t); }, 700); });
}
