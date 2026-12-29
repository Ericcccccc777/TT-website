// 好友页：把她扔到对面朋友家。落地的地方洇开颜色，她带一样东西回来，夹在两家中间的晾衣绳上。
// 扔歪了：掉在绳上会弹起来，掉到街上自己爬。五样挂满，换对面那位过来。
import { mountInk } from "./ink.js?v=fcabea8e00e0";
import { Girl, DATA, calm, grabbable, art } from "./girl.js?v=fcabea8e00e0";
import { put, wake } from "./stage.js?v=fcabea8e00e0";

const read = (el) => JSON.parse(el.querySelector("[data-copy]").textContent), LAB = location.hash === "#lab", wait = (ms) => new Promise((r) => setTimeout(r, LAB ? ms * .2 : calm.matches ? Math.min(ms, 400) : ms));
let lead = "claude"; try { lead = localStorage.getItem("pet") || lead; } catch { /* 无痕窗口 */ }
if (!DATA.frames?.[lead]) lead = "claude";
// 对面住的是哈吉米；你自己带的就是她，对面换成 Codexy
const host = lead !== "gemini" && DATA.frames?.gemini ? "gemini" : lead === "codex" ? "claude" : "codex";

const box = document.querySelector("[data-street]");
if (box) {
  // 位置都按原图的像素记：我家窗台、对面窗台、绳子两头、街面、我家窗洞
  const WIDE = { size: [1672, 941], dir: "street", unit: 1, me: [340, 657], mine: [72, 610], pal: [1478, 541], land: 1226, far: [1056, 1598], rope: [[626, 574], [1032, 442]], sag: 1.1, ground: 908, hole: [148, 390, 404, 258], sign: [340, 744] };
  const TALL = { size: [1024, 1536], dir: "street_tall", unit: 1.24, me: [206, 1166], mine: [14, 412], pal: [904, 621], land: 712, far: [580, 1018], rope: [[-20, 548], [574, 470]], sag: 1.07, ground: 1476, hole: [62, 906, 310, 252], sign: [206, 1262] };
  const T = read(box), view = box.querySelector(".street-view"), cv = view.querySelector("canvas"), still = view.querySelector("img"), stage = box.querySelector(".street-girls"), svg = box.querySelector(".rope"), line = svg.querySelector(".rope-line"), aim = svg.querySelector(".rope-aim"), hung = box.querySelector(".hung"), blind = box.querySelector(".blind"), sign = box.querySelector(".sign"), hint = box.querySelector(".street-hint"), note = box.querySelector(".street-note");
  let M = null, k = 1, ox = 0, oy = 0, W = 0, H = 0, ink = null, world = null, home, far, shut = false, busy = false, got = 0, trips = 0, seen = false, raf = 0, slow = 0, last = 0, ride = null, carry = null, touched = false, noteT = 0, ready = false;
  const px = (x, y) => [ox + x * k, oy + y * k], pick = (l, n) => l[n % l.length];
  const me = new Girl(lead, { parent: stage, label: T.girl.replace("{name}", DATA.names[lead]) }), pal = new Girl(host, { parent: stage, bw: true, label: DATA.names[host] });
  me.do("idle"); pal.do("tea"); me.el.style.zIndex = 5; for (const f of ["fly", "tuck", "lift", "land", "cheer", "happy"]) art(lead, f);

  // ── 绳子：二十几个点，一根一根拉住 ──
  const N = 24, rope = []; let segL = 1; const slots = [.14, .32, .5, .68, .86], gifts = [];
  function strung() {
    const [a, b] = M.rope.map((p) => px(...p)), L = Math.hypot(b[0] - a[0], b[1] - a[1]) * M.sag; segL = L / N; rope.length = 0;
    for (let i = 0; i <= N; i++) { const t = i / N, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * L * .13; rope.push({ x, y, px: x, py: y, pin: i === 0 || i === N }); }
    for (let i = 0; i < 90; i++) swing(1 / 60);
  }
  function swing(dt) {
    let e = 0; const g = 2100 * dt * dt;
    for (const p of rope) { if (p.pin) continue; const vx = (p.x - p.px) * .986, vy = (p.y - p.py) * .986; p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + g; e = Math.max(e, Math.abs(vx) + Math.abs(vy)); }
    if (ride) for (const p of rope) { const q = Math.max(0, 1 - Math.abs(p.x - ride.x) / (90 * k + 30)); if (!p.pin) p.y += q * ride.push; }
    for (let j = 0; j < 14; j++) for (let i = 0; i < N; i++) { const a = rope[i], b = rope[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - segL) / d * .5; if (a.pin && b.pin) continue; const s = a.pin || b.pin ? 2 : 1; if (!a.pin) { a.x += dx * f * s; a.y += dy * f * s; } if (!b.pin) { b.x -= dx * f * s; b.y -= dy * f * s; } }
    for (const q of gifts) { if (q.t === undefined) continue; const p = rope[Math.round(q.t * N)], ax = (p.x - p.px) - (q.ox || 0); q.ox = p.x - p.px; q.va += (-(q.a - q.rest) * 60 - q.va * 1.5) * dt - ax * .05; q.a += q.va * dt; e = Math.max(e, Math.abs(q.va) * 1.4); }
    return e;
  }
  const kick = (x, v, r = 90) => { for (const p of rope) if (!p.pin) { const q = Math.max(0, 1 - Math.abs(p.x - x) / (r * k + 30)); p.py -= v * q; } go(); };
  const ropeAt = (x) => { for (let i = 0; i < N; i++) { const a = rope[i], b = rope[i + 1]; if (x >= a.x && x <= b.x) return a.y + (b.y - a.y) * (x - a.x) / Math.max(1, b.x - a.x); } return null; };
  function drawRope() {
    let d = `M${rope[0].x.toFixed(1)} ${rope[0].y.toFixed(1)}`; for (let i = 1; i < N; i++) { const a = rope[i], b = rope[i + 1]; d += `Q${a.x.toFixed(1)} ${a.y.toFixed(1)} ${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)}`; } line.setAttribute("d", `${d}L${rope[N].x.toFixed(1)} ${rope[N].y.toFixed(1)}`);
    for (const q of gifts) if (q.t !== undefined) { const p = rope[Math.round(q.t * N)]; q.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${q.a.toFixed(3)}rad)`; }
  }

  // ── 摆位置 ──
  // 牌子和提示别伸出画面：英文长，手机上会被左边切掉
  const inside = (el, x) => { const h = el.offsetWidth / 2 + 10; return `${Math.max(h, Math.min(W - h, x))}px`; };
  function layout() {
    const small = innerWidth < 760, want = small ? TALL : WIDE; W = view.clientWidth; H = view.clientHeight; k = Math.max(W / want.size[0], H / want.size[1]); ox = (W - want.size[0] * k) / 2; oy = H - want.size[1] * k;
    const changed = M !== want; M = want; view.dataset.shape = want.dir; svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const seat = (r, y) => ({ x: ox + (r[0] + r[1]) / 2 * k, hw: (r[1] - r[0]) / 2 * k, y: oy + y * k }); home = Object.assign(seat(M.mine, M.me[1]), { id: "home" }); far = Object.assign(seat(M.far, M.pal[1]), { id: "far" });
    world = { ledges: [home, far], left: 0, right: W, top: -H * .6, floor: oy + M.ground * k, ground: { id: "street", x: W / 2, hw: W, y: oy + M.ground * k } };
    for (const g of [me, pal]) g.unit = k * M.unit; if (!busy || changed) { [me.x, me.y] = px(...M.me); me.place(); [pal.x, pal.y] = px(...M.pal); pal.face = -1; pal.place(); }
    const [bx, by] = px(M.hole[0], M.hole[1]); Object.assign(blind.style, { left: `${bx}px`, top: `${by}px`, width: `${M.hole[2] * k}px`, height: `${M.hole[3] * k}px` }); const [sx, sy] = px(...M.sign); Object.assign(sign.style, { left: inside(sign, sx), top: `${sy}px` });
    box.style.setProperty("--k", k * (small ? 1.5 : 1)); const [hx, hy] = small ? px(M.me[0] + 60, M.me[1] - 262 * M.unit) : px(M.me[0] + 262, M.me[1] - 292); Object.assign(hint.style, { left: inside(hint, hx), top: `${hy}px` });
    const [ax, ay] = px(M.me[0] + 60, M.me[1] - 170 * M.unit), [zx, zy] = px(M.land, M.pal[1] - 210); aim.setAttribute("d", `M${ax} ${ay}Q${(ax + zx) / 2} ${Math.min(ay, zy) - (small ? 40 : 190) * k} ${zx} ${zy}`);
    strung(); if (ink) { ink.resize(W, H); ink.fit({ x: ox, y: oy, w: M.size[0] * k, h: M.size[1] * k }); if (changed) load(true); } drawRope(); go();
  }

  // ── 上色 ──
  const dab = (x, y, r, o) => { if (!ink) return; const [u, v] = ink.toUv(x, y); ink.splash(u, v, r, o); };
  let shape = "", loading = 0;
  async function load(force) {
    if (shape === M.dir && !force) return; shape = M.dir; const turn = ++loading; if (ink) { ink.stop(); ink = null; }
    let made = null; try { made = await mountInk(cv, `/tmi/img/scene/${M.dir}/`, { v: box.dataset.v, night: false, cell: innerWidth < 760 ? 4.4 : 5, her: DATA.tones[lead][0] }); } catch (e) { console.warn("ink", e); }
    if (turn !== loading) return; ink = made; if (!ink) return; box.classList.add("has-ink"); cv.addEventListener("inklost", () => { ink = null; box.classList.remove("has-ink"); });
    ink.resize(W, H); ink.fit({ x: ox, y: oy, w: M.size[0] * k, h: M.size[1] * k }); if (seen) ink.start();
    if (got >= 5) ink.all(1); else { dab(me.x, home.y - 90 * k, .26, { ms: 1500 }); for (let i = 0; i < got; i++) dab(far.x, far.y - 80 * k, .3 + i * .1, { ms: 400 }); }
    ready = true;
  }

  // ── 一趟 ──
  const lock = (on) => { busy = on; me.el.classList.toggle("is-busy", on); };
  function told(text, ms = 4600) { clearTimeout(noteT); note.textContent = text; note.hidden = !text; note.classList.remove("on"); void note.offsetWidth; note.classList.add("on"); if (text) noteT = setTimeout(() => { note.hidden = true; }, Math.max(ms, text.length * 190)); }
  const start = () => { touched = true; hint.classList.add("off"); aim.classList.add("off"); };
  function cross() { if (busy) return; start(); if (shut) { me.do("sulk", { then: () => me.do("idle") }); me.say(T.shut[lead]); return; } lock(true); me.leap(far, px(M.land, 0)[0]); go(); }
  async function visit() {
    lock(true); const n = trips++; dab(me.x, far.y - 60 * k, .3 + Math.min(4, n) * .12, { ms: 1500 }); if (ink) { const [u, v] = ink.toUv(me.x, far.y); ink.wave(u, v, .6); } if (!ink) box.classList.add("is-plain");
    pal.color(true); pal.face = -1; me.face = 1; pal.do("wave", { then: () => pal.do("tea") }); await wait(260); pal.say(pick(T.host[host], n), 2300); go();
    await wait(1900); me.do("happy", { then: () => me.do("idle") }); pal.say(""); me.say(pick(T.guest[lead], n), 2300); go(); await wait(2300);
    if (got < 5 && !carry) { pal.do("cheer", { then: () => pal.do("tea") }); await give(); }
    me.say(""); pal.say(""); const edge = far.x - far.hw + 40 * k; me.walkTo(edge, () => { me.leap(home, px(...M.me)[0]); go(); }); go();
  }
  /** 从对面那位手里递过来，抱在她头顶。 */
  async function give() {
    const [id, name, text] = T.gifts[got], el = document.createElement("button"); el.type = "button"; el.className = "gift"; el.setAttribute("aria-label", name); el.innerHTML = `<img src="/tmi/img/gifts/${id}.webp?v=${box.dataset.v}" alt="" draggable="false"><i></i>`; hung.append(el);
    carry = { el, id, text, a: 0, va: 0, rest: (got % 2 ? 1 : -1) * .05, x: pal.x, y: pal.y - pal.tall * .55 }; place(carry); const t0 = performance.now(), from = [carry.x, carry.y];
    await new Promise((done) => { carry.fly = () => { const u = Math.min(1, (performance.now() - t0) / 520), q = 1 - (1 - u) ** 3; carry.x = from[0] + (me.x - from[0]) * q; carry.y = from[1] + (me.y - me.tall * 1.02 - from[1]) * q - Math.sin(u * Math.PI) * 60 * k; place(carry); if (u >= 1) { carry.fly = null; done(); } }; go(); setTimeout(() => { if (carry?.fly) { carry.fly = null; done(); } }, 1200); });
    me.do("cheer", { then: () => me.do("idle") }); await wait(900);
  }
  const place = (c) => { c.el.style.transform = `translate3d(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px, 0) rotate(${c.a}rad)`; };
  async function hang() {
    const c = carry; carry = null; if (!c) { me.do("happy", { then: () => me.do("idle") }); lock(false); return; }
    const n = got, p = rope[Math.round(slots[n] * N)], from = [c.x, c.y], t0 = performance.now(); me.do("happy", { then: () => me.do("idle") });
    await new Promise((done) => { flying = () => { const u = Math.min(1, (performance.now() - t0) / 560), q = u * u * (3 - 2 * u); c.x = from[0] + (p.x - from[0]) * q; c.y = from[1] + (p.y - from[1]) * q - Math.sin(u * Math.PI) * 90 * k; place(c); if (u >= 1) { flying = null; done(); } }; go(); setTimeout(() => { if (flying) { flying = null; done(); } }, 1300); });
    c.t = slots[n]; c.va = 5; gifts.push(c); got++; c.el.classList.add("is-hung"); kick(p.x, 7 * k + 2); dab(p.x, p.y + 40 * k, .15, { ms: 900 }); me.say(T.back[lead][T.gifts.findIndex((g) => g[0] === c.id)], 3000); told(`${DATA.names[host]}${T.by}${c.text}`);
    c.el.addEventListener("click", () => { c.va += 7; kick(rope[Math.round(c.t * N)].x, 4); told(`${DATA.names[host]}${T.by}${c.text}`); }); lock(false); if (got === 5) setTimeout(full, 3400);
  }
  let flying = null;
  /** 挂满：整条街上色，对面那位过来坐一会儿。 */
  async function full() {
    lock(true); if (ink) { ink.splash(.5, .4, 2.6, { ms: 2600 }); ink.wave(.5, .4, 1); } box.classList.add("is-full"); me.say(T.full[lead], 2600); me.do("cheer", { then: () => me.do("idle") }); go(); await wait(2200);
    const spot = home.x + home.hw * .52; pal.walkTo(far.x - far.hw + 40 * k, () => { palGoal = spot; pal.leap(home, spot); go(); }); go();
  }
  let palGoal = null;

  // ── 推时间 ──
  function step(dt) {
    let hot = false; const e = swing(Math.min(dt, 1 / 50)); if (e > .05) hot = true;
    const py = me.y, ev = me.tick(dt, world), ep = pal.tick(dt, world);
    if (me.state === "air" && me.vy > 0 && !me.goal && !ride) { const ry = ropeAt(me.x); if (ry !== null && py <= ry + 3 && me.y >= ry) { ride = { x: me.x, t: 0, push: 2.2 * k + 1 }; me.state = "act"; me.act = null; me.show("land"); me.tilt = 0; me.say(T.rope[lead], 1500); lock(true); } }
    if (ride) { hot = true; ride.t += dt; const ry = ropeAt(ride.x); if (ry !== null) me.y = ry; me.sx = 1.12; me.sy = .86; me.place(); if (ride.t > .26) { const x = ride.x; ride = null; kick(x, -13 * k - 3); me.sx = .9; me.sy = 1.14; if (shut) me.leap(home, px(...M.me)[0]); else me.leap(far, px(M.land, 0)[0]); } }
    if (ev.includes("bonk")) me.do({ f: [["oops", 1e9]] }), me.state = "air", me.setMark("");
    if (ev.includes("land")) landed();
    if (ep.includes("land")) { pal.do("happy", { then: () => pal.do("idle") }); if (palGoal !== null) { palGoal = null; pal.face = -1; me.face = 1; pal.say(T.swap[host], 3200); setTimeout(() => { pal.walkTo(home.x + home.hw * .82, () => { pal.leap(far, px(...M.pal)[0]); go(); }); go(); lock(false); }, 5200); } else { pal.face = -1; pal.do("tea"); } }
    if (carry && !flying) { if (carry.fly) carry.fly(); else { carry.x = me.x; carry.y = me.y - me.tall * 1.02; carry.a += ((me.state === "air" ? -me.vx * .0005 : 0) - carry.a) * Math.min(1, dt * 9); place(carry); } } if (flying) flying();
    if (me.moving || pal.moving || carry || flying) hot = true;
    drawRope(); return hot;
  }
  function landed() {
    const id = me.ledge?.id; me.do(me.impact > 1250 ? { f: [["land", 420], ["idle", 300]] } : "idle", { then: () => me.do("idle") });
    if (id === "far") { if (shut) { me.leap(home, px(...M.me)[0]); return; } visit(); return; }
    if (id === "home") { if (Math.abs(me.x - px(...M.me)[0]) > 90 * k) me.walkTo(px(...M.me)[0], () => { me.do("idle"); hang(); }); else if (carry) hang(); else { if (touched && !busy && !shut) me.say(T.over[lead], 2200); lock(false); } return; }
    lock(true); me.do("oops"); me.say(T.down[lead], 2400); setTimeout(() => { me.leap(shut ? home : far, shut ? px(...M.me)[0] : px(M.land, 0)[0]); go(); }, calm.matches ? 100 : 1700);
  }
  function loop(t) { raf = 0; const dt = Math.min(.034, (t - (last || t)) / 1000); last = t; const hot = step(dt); if (!seen || document.hidden) { last = 0; return; } if (hot) raf = requestAnimationFrame(loop); else { raf = -1; slow = setTimeout(() => { raf = requestAnimationFrame(loop); }, 60); } }
  const go = () => { if (raf === -1) { clearTimeout(slow); raf = 0; } if (!raf && seen && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } };
  document.addEventListener("visibilitychange", go);

  // ── 拎、扔、点、键盘 ──
  grabbable(me, { toLocal: (x, y) => { const r = view.getBoundingClientRect(); return [x - r.left, y - r.top]; }, onTap: cross, onLift: () => { start(); if (shut) me.say(T.shut[lead]); go(); }, onDrag: go,
    onDrop: () => {
      go(); if (shut) { me.leap(home, px(...M.me)[0]); return; } const tx = px(M.land, 0)[0], dy = far.y - me.y, d = me.vy * me.vy + 5000 * dy, small = M === TALL;
      if (me.vx > 180 || (small && me.vy < -500)) { // 方向对就帮一把：落点差不多就让她刚好落在窗台上，差太多就照实掉
        const t = d > 0 ? (me.vy * -1 + Math.sqrt(d)) / 2500 : 0, x = me.x + me.vx * t; if (t > .15 && Math.abs(x - tx) < W * (small ? .7 : .3)) { me.vx = (tx - me.x) / t; me.goal = far; lock(true); } else if (small && t <= .15 && me.vy < -300) { me.leap(far, tx); lock(true); }
      } } });
  me.el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") { e.preventDefault(); cross(); } });
  pal.el.addEventListener("click", () => { pal.color(true); pal.do("poke", { then: () => pal.do("tea") }); pal.say(pick(T.host[host], Math.floor(Math.random() * 5))); go(); });
  sign.addEventListener("click", () => { shut = !shut; sign.textContent = T.sign[+shut]; sign.style.left = inside(sign, px(...M.sign)[0]); sign.setAttribute("aria-pressed", String(!shut)); sign.classList.remove("on"); void sign.offsetWidth; sign.classList.add("on"); box.classList.toggle("is-closed", shut); if (!busy) { me.do(shut ? "sulk" : "cheer", { then: () => me.do("idle") }); me.say(shut ? T.shut[lead] : T.open[lead]); } go(); });
  let lx = null; view.addEventListener("pointermove", (e) => { const r = view.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (lx && performance.now() - lx[2] < 120) { const ry = ropeAt(x); if (ry !== null && y > ry - 26 && y < ry + 92 * k) { const vx = Math.max(-14, Math.min(14, x - lx[0])); for (const p of rope) if (!p.pin) { const q = Math.max(0, 1 - Math.abs(p.x - x) / (70 * k + 20)); p.px -= vx * .16 * q; p.py -= (y - lx[1]) * .1 * q; } go(); } } lx = [x, y, performance.now()]; }, { passive: true });

  layout(); addEventListener("resize", layout); document.fonts?.ready.then(layout); new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); load(); } }, { rootMargin: "600px" }).observe(view);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; seen ? (ink?.start(), go()) : ink?.stop(); }, { rootMargin: "40px" }).observe(view);
  setTimeout(() => { if (!touched) { me.do("wave", { then: () => me.do("idle") }); go(); } }, 2600); setTimeout(() => { if (!touched && seen && !document.hidden) cross(); }, 11000);
  if (LAB) window.lab = { me, pal, cross, rope, get got() { return got; }, get busy() { return busy; }, view, throw(vx, vy) { start(); me.launch(vx, vy); go(); } };
}

// ── 敲门 ──
const door = document.querySelector("[data-door]");
if (door) {
  const T = read(door), leaf = door.querySelector(".door-leaf"), [yes, no, again] = ["open", "busy", "again"].map((n) => door.querySelector(`[data-${n}]`)); let g = null, t = 0;
  const reset = () => { clearTimeout(t); door.className = "door is-knock"; yes.hidden = no.hidden = false; again.hidden = true; g?.off(); g = null; };
  const answer = (ok) => { if (!door.classList.contains("is-knock")) return; door.className = `door ${ok ? "is-open" : "is-no"}`; yes.hidden = no.hidden = true; if (ok) { g = put(door.querySelector(".door-in"), host, { act: "idle", tall: .74, foot: 10 }); wake(); setTimeout(() => { g?.g.do("wave", { then: () => g?.g.do("idle") }); g?.g.say(T.in[host], 4200); wake(); }, calm.matches ? 0 : 620); } t = setTimeout(() => { again.hidden = false; }, 1500); };
  leaf.addEventListener("click", () => answer(true)); yes.addEventListener("click", () => answer(true)); no.addEventListener("click", () => answer(false)); again.addEventListener("click", reset);
  new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); reset(); } }, { threshold: .35 }).observe(door);
}

// ── 邀请卡：歪一歪，撕掉就作废 ──
const desk = document.querySelector("[data-card]");
if (desk) {
  const lean = desk.querySelector(".card-lean"), tear = desk.querySelector("[data-tear]"), fresh = desk.querySelector("[data-new]");
  desk.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" || calm.matches) return; const r = desk.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; lean.style.setProperty("--rx", `${-y * 16}deg`); lean.style.setProperty("--ry", `${x * 22}deg`); lean.style.setProperty("--sx", `${-x * 26}px`); lean.style.setProperty("--sy", `${-y * 20}px`); }); desk.addEventListener("pointerleave", () => lean.removeAttribute("style"));
  tear.addEventListener("click", () => { desk.classList.remove("is-new"); desk.classList.add("is-torn"); tear.hidden = true; setTimeout(() => { fresh.hidden = false; }, 700); }); fresh.addEventListener("click", () => { desk.classList.remove("is-torn"); desk.classList.add("is-new"); fresh.hidden = true; tear.hidden = false; });
}
