// 「圈起来」：在一桌东西上画一圈，圈里上色，墨尼答。电脑上自己画；手机上点一样，圈自动画好（竖着划要留给滚动）。
import * as her from "./her.js?v=fcabea8e00e0";
import { calm } from "./girl.js?v=fcabea8e00e0";

const box = document.querySelector("[data-moni]");
if (box) {
  const T = JSON.parse(box.querySelector("[data-copy]").textContent), area = box.querySelector(".table-in"), veil = box.querySelector(".veil"), pen = box.querySelector(".pen"), x = pen.getContext("2d"), hint = box.querySelector(".pen-hint"), q = box.querySelector(".moni-q"), a = box.querySelector(".moni-a"), card = box.querySelector(".moni-card");
  const scraps = [...area.querySelectorAll(".scrap")]; let W = 0, H = 0, line = [], drawing = false, used = false, run = 0, auto = 0;
  const two = (n) => String(n).padStart(2, "0"), hm = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;

  // 渡轮每 20 分钟一班，从你电脑上的现在算起
  let boats = []; const clock = area.querySelector(".clock"), tock = () => { clock.textContent = hm(new Date()); }; tock(); setInterval(tock, 5000);
  function timetable() {
    const now = new Date(), t = new Date(now); t.setSeconds(0, 0); t.setMinutes(Math.floor(now.getMinutes() / 20) * 20); boats = [0, 1, 2, 3].map((i) => new Date(+t + i * 12e5));
    const box = area.querySelector(".times"); while (box.children.length > 2) box.lastChild.remove();
    boats.forEach((d, i) => { for (const [k, v] of [[0, hm(d)], [1, i ? hm(new Date(+d + 15e5)) : T.ferry.gone]]) { const u = document.createElement("u"); u.textContent = v; if (!i) u.className = "gone"; box.append(u); } });
  }
  function answer(id) {
    if (id !== "ferry") return T.items[id]; timetable();
    const now = new Date(), next = boats.filter((d) => d > now), min = Math.max(1, Math.round((next[0] - now) / 6e4)), s = min <= 4 ? T.ferry.tight : T.ferry.a;
    return { q: T.ferry.q, a: s.replace("{now}", hm(now)).replace("{dep}", hm(next[0])).replace("{min}", min).replace("{arr}", hm(new Date(+next[0] + 15e5))).replace("{next}", hm(next[1])) };
  }

  function size() { const d = Math.min(2, devicePixelRatio || 1); W = area.clientWidth; H = area.clientHeight; pen.width = W * d; pen.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); line = []; veil.style.clipPath = ""; }
  const tone = () => getComputedStyle(document.documentElement).getPropertyValue("--her-text").trim();
  function ink(pts, closed) {
    x.clearRect(0, 0, W, H); if (pts.length < 2) return; x.strokeStyle = tone(); x.lineCap = x.lineJoin = "round";
    for (let i = 1; i < pts.length; i++) { const [p, r] = [pts[i - 1], pts[i]], v = Math.hypot(r[0] - p[0], r[1] - p[1]); x.lineWidth = Math.max(3.2, 8.5 - v * .16) * Math.min(1, .35 + i / 9); x.beginPath(); x.moveTo(...p); x.lineTo(...r); x.stroke(); }
    if (closed) { x.lineWidth = 3; x.setLineDash([2, 9]); x.beginPath(); x.moveTo(...pts.at(-1)); x.lineTo(...pts[0]); x.stroke(); x.setLineDash([]); }
  }
  const inside = (pts, px, py) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if (yi > py !== yj > py && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c; } return c; };
  function bloom(pts) {                                      // 颜色从圈的中间往外长满
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length, t0 = performance.now(), id = run;
    const step = (t) => { if (id !== run) return; const k = calm.matches ? 1 : Math.min(1, (t - t0) / 520), e = 1 - (1 - k) ** 3; veil.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z M${pts.map(([a, b]) => `${(cx + (a - cx) * e).toFixed(1)} ${(cy + (b - cy) * e).toFixed(1)}`).join("L")}Z")`; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function type(el, text, ms, id) { return new Promise((ok) => { let i = 0; const go = () => { if (id !== run) return; el.textContent = text.slice(0, i); i += 1; if (i <= text.length) setTimeout(go, calm.matches ? 0 : ms); else ok(); }; go(); }); }
  async function reply(got) {
    const id = run; card.classList.remove("is-new"); void card.offsetWidth; card.classList.add("is-new"); a.textContent = ""; q.textContent = ""; await type(q, got.q || "", 34, id); if (got.q) await new Promise((r) => setTimeout(r, calm.matches ? 0 : 420)); await type(a, got.a, 22, id);
  }
  function close(pts) {
    run++; const r0 = area.getBoundingClientRect(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), wide = Math.max(...xs) - Math.min(...xs), high = Math.max(...ys) - Math.min(...ys);
    if (wide < 34 || high < 34) { ink([]); return; } used = true; hint.classList.remove("on"); ink(pts, true); bloom(pts);
    const g = her.where(); if (g) { const gx = g.x - scrollX - r0.left, gy = g.y - scrollY - r0.top - g.tall * .35; if (inside(pts, gx, gy)) { her.tell(T.girl[her.lead()]); } }
    let best = null, top = .22; for (const s of scraps) { const r = s.getBoundingClientRect(); let n = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (inside(pts, r.left - r0.left + r.width * (i + .5) / 6, r.top - r0.top + r.height * (j + .5) / 6)) n++; if (n / 36 > top) { top = n / 36; best = s; } }
    if (best) { reply(answer(best.dataset.id)); const w = innerWidth < 760; if (w) card.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" }); } else if (!g || !line.near) reply({ a: T.miss });
  }
  function ring(el) {                                        // 替你画一圈：绕着那样东西，手抖一点
    const r0 = area.getBoundingClientRect(), r = el.getBoundingClientRect(), cx = r.left - r0.left + r.width / 2, cy = r.top - r0.top + r.height / 2, rx = r.width * .6 + 12, ry = r.height * .6 + 10, n = 46, s = Math.random() * 6, pts = []; run++; const id = run; let i = 0;
    const step = () => { if (id !== run) return; for (let k = 0; k < 2 && i <= n; k++, i++) { const t = -2.2 + i / n * 6.5, w = 1 + Math.sin(t * 2 + s) * .035 + Math.sin(t * 5 + s) * .014, sq = Math.pow(Math.abs(Math.cos(t)) ** 3 + Math.abs(Math.sin(t)) ** 3, -1 / 3); pts.push([cx + Math.cos(t) * rx * w * sq * .93, cy + Math.sin(t) * ry * w * sq * .93]); } ink(pts); if (i <= n && !calm.matches) requestAnimationFrame(step); else { if (calm.matches) while (i <= n) { const t = -2.2 + i++ / n * 6.5; pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]); } close(pts); } };
    step();
  }

  const at = (e) => { const r = area.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let down = null;
  area.addEventListener("pointerdown", (e) => { if (e.button > 0) return; clearTimeout(auto); down = { id: e.pointerId, p: at(e), touch: e.pointerType === "touch" }; line = [down.p]; });
  area.addEventListener("pointermove", (e) => {
    if (!down || e.pointerId !== down.id) return; const p = at(e), l = line.at(-1); if (!drawing) { if (Math.hypot(p[0] - down.p[0], p[1] - down.p[1]) < 7) return; drawing = true; run++; veil.style.clipPath = ""; hint.classList.remove("on"); try { area.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } }
    if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 3) { line.push(p); ink(line); }
  });
  const up = (e) => { if (!down || e.pointerId !== down.id) return; const was = drawing; drawing = false; down = null; if (was) { area.dataset.drawn = "1"; setTimeout(() => delete area.dataset.drawn, 60); if (e.type === "pointerup") close(line); else ink([]); } };
  area.addEventListener("pointerup", up); area.addEventListener("pointercancel", up);
  area.addEventListener("click", (e) => { if (area.dataset.drawn) return; const s = e.target.closest(".scrap") || scraps.find((b) => { const r = b.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; }); if (s) ring(s); });
  area.addEventListener("dragstart", (e) => e.preventDefault());

  timetable(); size(); addEventListener("resize", size);
  if (matchMedia("(hover: none)").matches) hint.textContent = T.tap;
  new IntersectionObserver(([e], ob) => { if (!e.isIntersecting) return; ob.disconnect(); timetable(); hint.classList.add("on"); auto = setTimeout(() => { if (!used && !drawing) { ring(scraps[0]); setTimeout(() => { if (line.length < 2) hint.classList.add("on"); }, 5200); } }, 2600); }, { threshold: .5 }).observe(area);
}
