// 一位小人：画、走、被拎起来、被甩出去、落地、在落脚的地方做自己的事。
// 首页桌面上的三位和每一页跟着你的那位用的都是它。位置以「脚」为准，单位是她所在那块地方的 CSS 像素。

export const DATA = JSON.parse(document.getElementById("pet-data")?.textContent || "{}");
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
const V = DATA.v ? `?v=${DATA.v}` : "";
const NATIVE = { claude: -1, codex: 1, deepseek: 1, gemini: 1 };        // 原画朝哪边：-1 左，1 右
const G = 2500;                                               // 重力
const within = (v, a, b) => Math.max(a, Math.min(b, v));

// 桌上那位是谁。记两份：tmi-desk 是真正选的那位；pet 只记三位主角，给还没有哈吉米台词的几页（下载、常见问题、好友、404）用。
export const MAIN = Object.keys(DATA.frames || {}), CORE = ["claude", "codex", "deepseek"];
const ls = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };      // 无痕窗口不记
export const remembered = () => [ls("tmi-desk"), ls("pet")].find((w) => MAIN.includes(w)) || "";
export const remember = (who) => { ls("tmi-desk", who); if (CORE.includes(who)) ls("pet", who); };
export const face = (who) => `/tmi/img/avatars/${who === "gemini" ? "hajimi" : who}.webp`;

const cache = new Map();
/** 取一帧。先要两倍大的，没有就用 App 里那张。 */
export function art(who, name) {
  const key = `${who}_${name}`;
  if (!cache.has(key)) cache.set(key, (async () => {
    for (const dir of who === "gemini" ? ["big"] : DATA.big?.[who]?.includes(name) ? ["big", "chars"] : ["chars"]) {      // 哈吉米的图都在 big
      const im = new Image(); im.decoding = "async"; im.src = `/tmi/img/${dir}/${key}.webp${V}`;
      try { await im.decode(); return (cache.get(key).done = im); } catch { /* 换下一个 */ }
    }
    return null;
  })());
  return cache.get(key);
}
export const ready = (who, name) => cache.get(`${who}_${name}`)?.done;
const sheet = (who) => {
  const key = `sheet_${who}`;
  if (!cache.has(key)) cache.set(key, (async () => {
    const im = new Image(); im.src = `/tmi/img/pet/${who}_amble.webp${V}`;
    try { await im.decode(); return (cache.get(key).done = im); } catch { return null; }
  })());
  return cache.get(key).done;
};

/** 每件事是一串 [帧, 毫秒]。loop 从第几格开始循环；没有 loop 就做完一遍停在最后一格。 */
export const ACTS = {
  idle: { f: [["idle", 2600], ["blink_half", 60], ["blink", 90], ["blink_half", 50], ["idle", 3200], ["look", 1500], ["idle", 1900], ["blink_half", 60], ["blink", 90], ["blink_half", 50]], loop: 0 },
  stand: { f: [["stand", 1e9]] },
  wave: { f: [["wave", 1500], ["happy", 900], ["idle", 400]] },
  nap: { f: [["yawn", 1100], ["sleep", 1e9]], mark: "zzz" },
  read: { f: [["read_a", 1700], ["read_b", 1300]], loop: 0, mark: "read" },
  tea: { f: [["tea_a", 1200], ["tea_b", 1000], ["tea_c", 1700]], loop: 0 },
  draw: { f: [["draw_a", 420], ["draw_b", 420], ["draw_a", 420], ["draw_b", 420], ["draw_a", 420], ["draw_b", 420], ["draw_reveal", 2800]], loop: 0, mark: "draw" },
  code: { f: [["code_a", 620], ["code_b", 620]], loop: 0, mark: "edit" },
  surf: { f: [["surf_a", 1100], ["surf_b", 900], ["surf_a", 1100], ["surf_wow", 1500]], loop: 0 },
  snack: { f: [["snack", 1300], ["happy", 900]], loop: 0 },
  look: { f: [["glance_up", 2200], ["idle", 900]], loop: 0 },
  write: { f: [["write_a", 520], ["write_b", 520]], loop: 0, mark: "doc" },
  test: { f: [["test_a", 700], ["test_b", 700], ["test_c", 900]], loop: 0, mark: "test" },
  build: { f: [["build_a", 700], ["build_b", 700], ["build_c", 900]], loop: 0, mark: "build" },
  net: { f: [["net_a", 700], ["net_b", 700]], loop: 0, mark: "web" },
  think: { f: [["deep_a", 1100], ["deep_b", 1100]], loop: 0, mark: "think" },
  stamp: { f: [["stamp_a", 520], ["stamp_b", 240], ["stamp_c", 900]] , mark: "commit" },
  game: { f: [["game_a", 700], ["game_b", 700]], loop: 0 },
  cheer: { f: [["cheer", 1500], ["happy", 1100]] },
  sulk: { f: [["sulk", 2600]] },
  oops: { f: [["oops", 1500]] },
  poke: { f: [["poke", 900]] },
  sing: { f: [["sing_a", 620], ["sing_b", 620]], loop: 0, mark: "note" },
  scroll: { f: [["scroll_a", 900], ["scroll_b", 900], ["scroll_a", 900], ["scroll_lol", 1500]], loop: 0 },
};
// 没事干就看报纸。a 在看，b 翻页，c 喝一口、扒一口或者笑出来，d 是各人自己的一出：填字、打嗝烧掉一角、看见打折、报纸上抠两个洞
const paper = (s) => ({ f: s.split(" ").map((q) => { const [n, ms] = q.split(":"); return [`paper_${n}`, +ms]; }), loop: 0 });
const OWN = {
  claude: { paper: paper("a:2300 blink:110 a:1900 eyes:1000 a:1500 b:420 a:2200 c:1700 a:1500 blink:110 a:900 d:4200") },
  deepseek: { paper: paper("a:1700 c:950 a:420 c:950 a:1900 blink:110 a:1300 b:420 a:1500 d:2300 a:900 eyes:900"), snack: { f: [["ricebite_a", 420], ["ricebite_b", 320], ["ricebite_c", 420], ["ricebite_d", 620]], loop: 0 }, write: { f: [["doc_a", 520], ["doc_b", 520]], loop: 0, mark: "doc" } },
  gemini: { nap: { f: [["yawn", 1100], ["knead_c", 1e9]], mark: "zzz" }, paper: paper("a:1800 blink:110 a:1300 c:1500 a:1100 eyes:800 a:900 b:420 a:1500 d:2900 a:600"), idle: { f: [["idle", 2300], ["flick", 120], ["idle", 80], ["flick", 100], ["idle", 1700], ["blink_half", 60], ["blink", 90], ["blink_half", 50], ["idle", 1500], ["swish_a", 300], ["swish_b", 340], ["swish_a", 260], ["idle", 1300], ["look", 1400], ["blink_half", 60], ["blink", 90], ["blink_half", 50]], loop: 0 }, write: { f: [["doc_a", 520], ["doc_b", 520]], loop: 0, mark: "doc" }, snack: { f: [["snack", 1300], ["happy", 900]], loop: 0 } },
  codex: { paper: paper("a:2500 blink:110 a:2100 c:1900 a:1700 b:420 a:2300 eyes:1100 a:1200 d:2100 a:700"), write: { f: [["type_a", 190], ["type_b", 190], ["type_a", 170], ["type_b", 240]], loop: 0, mark: "edit" }, keys: { f: [["type_a", 170], ["type_b", 170]], loop: 0, mark: "edit" } },
};
export { OWN };
export const actOf = (who, name) => OWN[who]?.[name] || ACTS[name] || ACTS.idle;

/** 气泡里的字有没有顶出内边距（一句话比气泡宽）。 */
function spills(b) {
  const cs = getComputedStyle(b), r = document.createRange(); r.selectNodeContents(b); const k = b.getBoundingClientRect().width / (b.offsetWidth || 1) || 1;
  return r.getBoundingClientRect().width / k > b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1;
}

/** 气泡往旁边挪了 sh 像素：尾巴还指着她，顺着椭圆的边往上提一点、转一点，两条线都接在边线上，不会脱开。 */
export function tail(b, sh, w = b.offsetWidth, h = b.offsetHeight) {
  const at = Math.max(.16, Math.min(.84, .5 - sh / w)) + 4.5 / w, right = at > .5, u = Math.min(.95, Math.abs(at - .5) * 2), k = Math.sqrt(1 - u * u), ry = h * (right ? .42 : .38);
  for (const [n, v] of [["--sh", `${sh.toFixed(1)}px`], ["--tl", `${(ry * (1 - k)).toFixed(1)}px`], ["--tr", `${((right ? -1 : 1) * Math.atan(ry * 2 / w * u / k)).toFixed(3)}rad`]]) b.style.setProperty(n, v);
}

export class Girl {
  constructor(who, { parent, unit = .7, label = "", bw = false } = {}) {
    Object.assign(this, { who, unit, x: 0, y: 0, vx: 0, vy: 0, face: NATIVE[who], state: "act", tilt: 0, swing: 0, sx: 1, sy: 1, floor: 0, ledge: null, steps: 0 });
    const el = this.el = document.createElement("div"); el.className = `girl girl-${who}${bw ? " is-bw" : ""}`; el.dataset.who = who;
    el.tabIndex = 0; el.setAttribute("role", "button"); if (label) el.setAttribute("aria-label", label);
    this.cv = document.createElement("canvas"); this.cv.setAttribute("aria-hidden", "true"); this.cx = this.cv.getContext("2d");
    this.hit = document.createElement("i"); this.hit.className = "girl-hit";
    this.mark = document.createElement("img"); this.mark.className = "girl-mark"; this.mark.alt = ""; this.mark.hidden = true;
    this.bubble = document.createElement("span"); this.bubble.className = "say"; this.bubble.hidden = true; this.bubble.setAttribute("role", "status");
    this.tag = document.createElement("span"); this.tag.className = "tag"; this.tag.hidden = true;
    el.append(this.cv, this.hit, this.mark, this.tag, this.bubble); parent.append(el);
    this.do("idle");
  }
  box(name) { return DATA.frames?.[this.who]?.[name] || DATA.frames?.[this.who]?.idle; }

  /** 换一帧。图还没到就先留着上一帧，到了再换，不会闪。 */
  show(name, cel = -1) {
    if (this.frame === name && this.cel === cel) return;
    const walk = cel >= 0 && DATA.walks?.[this.who];
    const im = walk ? sheet(this.who) : ready(this.who, name);
    if (!im) { if (!walk) art(this.who, name).then((got) => { if (got && this.want === name) this.show(name); }); this.want = name; return; }
    this.frame = this.want = name; this.cel = cel;
    const [w, h, below, axis, head] = walk ? [...walk.box] : this.box(name);
    const s = walk ? im.naturalWidth / walk.columns / w : im.naturalWidth / w, W = Math.round(w * s), H = Math.round(h * s);
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } else this.cx.clearRect(0, 0, W, H);
    if (walk) this.cx.drawImage(im, (cel % walk.columns) * W, Math.floor(cel / walk.columns) * H, W, H, 0, 0, W, H);
    else this.cx.drawImage(im, 0, 0, W, H);
    const first = !this.dim; this.dim = { w, h, below, axis, head }; this.drawn = (this.drawn || 0) + 1; this.place(); if (first) this.fit(); this.onframe?.(name);
  }
  /** 气泡和图标从多高开始：真头顶。一件事里几帧高矮不一，按最高的那帧算，气泡不会跟着一跳一跳；演到停住不动的那帧（睡着了），就按那一帧。走路的那张大图没量过，按图高估。
      this.roof 给了天花板时（离舞台顶多少像素），坐得高的那几张就把气泡压低一点，不顶到外面去。 */
  get tall() {
    const d = this.dim, high = (this.state === "act" && this.act?.high || d?.head || (d ? d.h - d.below : 300) * .88) * this.unit; if (this.roof === undefined || this.bubble.hidden) return high;
    return high - Math.min(64, Math.max(0, this.roof - (this.y - high - 20 - this.bubble.offsetHeight)));
  }
  /** 坐着时的个头，不随动作变。 */
  get stature() { return (this.box("idle")?.[4] || 240) * this.unit; }
  place() {
    if (!this.dim) return; this.el.classList.toggle("is-down", this.state === "act" || this.state === "walk");
    const { w, h, below, axis } = this.dim, u = this.unit, native = this.cel >= 0 ? (DATA.walks[this.who].facesLeft ? -1 : 1) : NATIVE[this.who];
    const flip = this.face !== native, ax = (flip ? w - axis : axis) * u, oy = (h - below) * u;
    this.el.style.transform = `translate3d(${(this.x - ax).toFixed(2)}px, ${(this.y - oy).toFixed(2)}px, 0)`;
    this.el.style.width = `${w * u}px`; this.el.style.height = `${h * u}px`;
    this.el.style.setProperty("--ax", `${ax}px`); this.el.style.setProperty("--foot", `${oy}px`); this.el.style.setProperty("--top", `${oy - this.tall}px`);
    this.cv.style.transformOrigin = this.state === "held" ? `${ax}px ${h * u * .12}px` : `${ax}px ${oy}px`;
    const spin = this.state === "air" ? `translateY(${-h * u * .3}px) rotate(${this.tilt}rad) translateY(${h * u * .3}px)` : `rotate(${this.tilt}rad)`;
    this.ax = ax; this.oy = oy; if (this.edge) this.el.classList.toggle("mark-l", this.x + w * u * .12 + 42 > innerWidth);      // 贴着屏幕右边时，头顶的图标换到左边
    this.cv.style.transform = `${spin} scale(${(flip ? -1 : 1) * this.sx}, ${this.sy})${this.skew ? ` skewX(${this.skew * (flip ? -1 : 1)}rad)` : ""}`;
  }

  // ── 做事 ──
  do(name, { then, times = 1 } = {}) {
    const a = typeof name === "object" ? name : actOf(this.who, name); this.act = { name, a, i: 0, left: a.f[0][1], then, times, high: Math.max(0, ...a.f.map(([f]) => this.box(f)?.[4] || 0)) }; this.state = "act"; this.tilt = 0; this.skew = 0;
    for (const [f] of a.f) art(this.who, f);
    this.show(a.f[0][0]); this.setMark(a.mark || this.pin);
  }
  /** 鼠标过来，她抬眼看你一下。闲着、看报的时候才理人。 */
  notice(then) { const n = this.act?.name; if (this.state !== "act" || n !== "idle" && n !== "paper") return false; this.do({ f: [[n === "paper" ? "paper_peek" : "glance_up", 1100]] }, { then }); return true; }
  /** 头顶的图标。this.pin 是她心里挂着的那件事：手上这件没有自己的图标时，就一直顶着它。 */
  setMark(m) { this.mark.hidden = !m; if (m) this.mark.src = `/tmi/img/marks/${this.who}/${m}.webp`; this.mark.dataset.m = m || ""; }
  say(text, ms = 3200) {
    clearTimeout(this.sayT); this.el.classList.toggle("is-saying", !!text); if (!text) { this.bubble.hidden = true; return; }      // 说话的时候图标让开
    const b = this.bubble; b.classList.remove("on"); b.textContent = text; b.hidden = false; b.style.setProperty("--sh", "0px"); b.classList.add("by-phrase"); if (spills(b)) b.classList.remove("by-phrase");
    if (this.roof !== undefined) this.place(); this.fit(); void this.bubble.offsetWidth; this.bubble.classList.add("on");
    this.sayT = setTimeout(() => { this.bubble.hidden = true; this.el.classList.remove("is-saying"); }, Math.max(ms, text.length * 170));
  }
  /** 气泡贴着屏幕边时往里挪；手里举着照片时（this.lean）往另一边让；this.clear 给一块不能挡的地方时，也往右让开它；this.wall 是右边不能越过的线。第一帧还没画出来时先不量，画出来再量。 */
  fit() {
    if (!this.dim || this.bubble.hidden) return; const was = this.bubble.classList.contains("on"), c = this.clear?.(), side = !!(c && this.lean < 0); if (was) this.bubble.classList.remove("on"); this.bubble.style.setProperty("--sh", "0px"); this.bubble.classList.toggle("is-side", side);
    if (side) {      // 右手举着照片，左上角又有一块不能挡：气泡挪到她脸旁边、那一块下面
      const r = this.el.getBoundingClientRect(), x = this.ax - 40 * this.unit, y = Math.max(this.oy - this.tall - 6 * this.unit, c.bottom + 12 - r.top);
      for (const [k, v] of [["--sx", x], ["--sy", y], ["--sw", r.left + x - 10]]) this.bubble.style.setProperty(k, `${v.toFixed(1)}px`); if (was) this.bubble.classList.add("on"); return;
    }
    const b = this.bubble.getBoundingClientRect(), w = Math.min(document.documentElement.clientWidth - 10, this.wall?.() ?? 1e9); let sh = this.lean ? this.lean * Math.max(0, b.width / 2 - 46 * this.unit) : 0; sh += b.left + sh < 10 ? 10 - b.left - sh : b.right + sh > w ? w - b.right - sh : 0;
    if (c && b.top < c.bottom + 70 && b.bottom > c.top - 70 && b.left + sh < c.right + 16) sh = Math.min(c.right + 16 - b.left, w - b.right);
    const q = this.shun?.(); if (q && b.top < q.bottom + 8 && b.bottom > q.top - 8 && b.left + sh < q.right + 10 && b.right + sh > q.left) { const to = q.right + 10 - b.left; if (to < b.width * .34 + 60 * this.unit && b.right + to < w) sh = to; }      // 首屏的下载按钮：挪得动就往右让开；要挪太远，尾巴就指不着她了，不挪
    tail(this.bubble, sh, b.width, b.height); if (was) this.bubble.classList.add("on");
  }
  /** 头顶的状态牌，字一个个敲出来，和 App 里一样。 */
  status(text) {
    clearInterval(this.tagT); if (!text) { this.tag.hidden = true; return; }
    this.tag.hidden = false; let i = 0; const type = () => { this.tag.textContent = text.slice(0, i) + (i < text.length ? "▍" : "…"); if (i++ >= text.length) clearInterval(this.tagT); };
    type(); this.tagT = setInterval(type, 46);
  }
  color(on = true) { this.el.classList.toggle("is-bw", !on); }
  /** 压扁、拉长以后弹回来。 */
  settleDown(dt) {
    for (let t = Math.min(dt, .12); t > 0; t -= .016) { const h = Math.min(t, .016); this.give = (this.give || 0) + ((1 - this.sy) * 620 - (this.give || 0) * 30) * h; this.sy += this.give * h; this.sx += (1 + (1 - this.sy) * .8 - this.sx) * Math.min(1, h * 26); }
    if (Math.abs(1 - this.sy) < .002 && Math.abs(this.give) < .02) { this.sx = this.sy = 1; this.give = 0; }
  }
  /** 还在动：循环按这个决定全速画还是歇着。 */
  get moving() { return this.state !== "act" || !!this.walk || !!this.slide || this.sy !== 1 || Math.abs(1 - this.sx) > .004; }
  /** 碰到她、按住她时那一下。 */
  nudge(sy) { if (this.state !== "act" || calm.matches) return; this.sy = sy; this.sx = 1 + (1 - sy) * .8; }
  /** 换成另一位，位置不动。 */
  become(who) { this.el.classList.replace(`girl-${this.who}`, `girl-${who}`); this.who = this.el.dataset.who = who; this.frame = this.want = ""; this.cel = -1; this.do("idle"); }

  // ── 走路。步子和鞋底对着地面走，不打滑 ──
  walkTo(x, then) {
    const d = x - this.x; if (Math.abs(d) < 4 || calm.matches) { this.x = x; this.place(); then?.(); return; }
    sheet(this.who); this.face = Math.sign(d); this.state = "walk"; this.setMark("");
    const g = DATA.walks?.[this.who] || { stride: 150, speed: 130, count: 4 }, k = this.unit;
    this.walk = { from: this.x, d: Math.abs(d), t: 0, stride: g.stride * k, span: Math.abs(d) / (g.speed * k * 1.25) + .2, then, n: g.count, mark: 0 };
  }
  // ── 拎起来、松手 ──
  hold(x, y) {
    this.state = "held"; this.walk = null; this.slide = 0; this.setMark(""); this.say(""); this.status(""); this.ledge = null; this.skew = 0; art(this.who, "fly"); art(this.who, "tuck"); art(this.who, "land");
    const g = this.grab = { x, y, vx: 0, vy: 0, t: performance.now(), ox: 0, oy: 0, wx: 0, wy: 0 }; this.show("lift");
    if (!calm.matches) { const [hx, hy] = this.hang(); g.ox = this.x - hx; g.oy = this.y - hy; }      // 从她站着的地方提到手里，不是一下跳过去
  }
  /** 手捏着她后颈的时候，脚在哪。 */
  hang() { const g = this.grab; return [g.x, g.y + (this.dim ? (this.dim.h - this.dim.below) * this.unit * .82 : 0)]; }
  /** 这会儿松手，会落到哪个台面：脚下最近的那个。脚已经低过台面一点点也算，不然往键盘上放总差一口气。 */
  under(world = this.world) {
    if (!world) return null; let hit = null; const give = 72 * this.unit;
    for (const l of world.ledges) if (Math.abs(this.x - l.x) <= l.hw && l.y >= this.y - give && (!hit || l.y < hit.y)) hit = l;
    return hit || world.ground;
  }
  drag(x, y) {
    const g = this.grab; if (!g) return; const t = performance.now(), dt = Math.max(8, t - g.t) / 1000;
    g.vx = g.vx * .55 + (x - g.x) / dt * .45; g.vy = g.vy * .55 + (y - g.y) / dt * .45; g.x = x; g.y = y; g.t = t;
  }
  drop() {
    const g = this.grab; this.grab = null; if (!g) return; const stale = performance.now() - g.t > 90;
    const cap = (v) => within(v, -2200, 2200), vx = stale ? 0 : cap(g.vx * .9), vy = stale ? 0 : cap(g.vy * .9); this.goal = null;
    const to = this.world?.soft && Math.hypot(vx, vy) < 420 && this.under(); if (to && to.y < this.y - 1) { this.leap(to, this.x); return; }      // 轻轻放下、脚低了一点：自己蹬一下站上去
    this.launch(vx, vy);
  }
  launch(vx, vy) { this.state = "air"; this.walk = null; this.slide = 0; this.vx = vx; this.vy = vy; this.ledge = null; this.setMark(""); this.spin = Math.max(-9, Math.min(9, vx / 160)); this.sx = this.sy = 1; this.fell = 0; this.fromY = this.y; if (vx) this.face = Math.sign(vx); this.show(Math.abs(vx) > 700 ? "tuck" : "fly"); }

  /** 跳到某个台面的 x：先算好滞空时间，再给起跳速度。 */
  leap(ledge, x) {
    if (calm.matches) { this.x = x; this.y = ledge.y; this.ledge = ledge; this.impact = 400; this.place(); this.landed = true; return; }
    const dx = x - this.x, dy = ledge.y - this.y, up = Math.max(70, -dy + 90) * 1.02, t1 = Math.sqrt(2 * up / G), t2 = Math.sqrt(2 * Math.max(10, up + dy) / G);
    this.launch(dx / (t1 + t2), -Math.sqrt(2 * G * up)); this.spin = 0; this.goal = ledge; this.face = Math.sign(dx) || this.face; this.show("fly"); this.sx = .92; this.sy = 1.1;
  }

  /** 每帧推一次。world 给出台面、墙和地；回一个事件：land、step、bonk。 */
  tick(dt, world) {
    const ev = []; this.world = world;
    if (this.landed) { this.landed = false; this.state = "act"; ev.push("land"); }
    if (this.state === "act" && this.act) {
      const A = this.act; A.left -= dt * 1000;
      if (A.left <= 0) {
        if (++A.i >= A.a.f.length) {
          if (A.a.loop !== undefined) A.i = A.a.loop; else { A.i = A.a.f.length - 1; A.left = 1e9; const th = A.then; A.then = null; if (th) th(); else this.do("idle"); return ev; }
        }
        A.left = A.a.f[A.i][1]; if (A.left >= 1e8) A.high = this.box(A.a.f[A.i][0])?.[4] || A.high; this.show(A.a.f[A.i][0]); A.a.at?.(A.i);
      }
      this.settleDown(dt);
      if (this.slide) {
        const l = this.ledge, half = 60 * this.unit; this.x = within(this.x + this.slide * dt, Math.max(world.left + half, l ? l.x - l.hw : -1e9), Math.min(world.right - half, l ? l.x + l.hw : 1e9));
        this.slide *= Math.exp(-dt * 6.5); this.skew = -this.slide / 4200; if (Math.abs(this.slide) < 24) { this.slide = this.skew = 0; ev.push("slid"); }
      }
      this.place();
    } else if (this.state === "walk") {
      const w = this.walk; w.t += dt; const g = DATA.walks?.[this.who];
      if (w.t >= w.span) { this.x = w.from + this.face * w.d; this.skew = 0; this.state = "act"; this.cel = -1; this.show("stand"); this.walk = null; w.then?.(); this.place(); return ev; }
      const r = Math.min(.22, w.span / 3), t = w.t, s = t < r ? t * t / (2 * r) : t > w.span - r ? w.span - r - (w.span - t) ** 2 / (2 * r) : t - r / 2, u = s / (w.span - r);
      const moved = w.d * u; this.x = w.from + this.face * moved;
      const ph = moved / w.stride + .25, idx = Math.round(ph * w.n);
      if (g && sheet(this.who)) { this.show("amble", ((idx % w.n) + w.n) % w.n); const foot = this.face * (idx / w.n - ph) * w.stride; this.skew = -foot / Math.max(1, (this.dim.h - this.dim.below) * this.unit); }
      else { const leg = ["walk_a", "walk_b", "walk_c", "walk_b"][Math.floor(ph * 4) % 4]; this.show(this.box(leg) === this.box("idle") ? "stand" : leg); }
      const st = Math.floor(ph * 2); if (st !== w.mark) { w.mark = st; this.steps++; ev.push("step"); }
      this.place();
    } else if (this.state === "held" && this.grab) {
      const g = this.grab, aim = within((g.vx + g.wx * .5) / 1500, -.62, .62); g.vx *= Math.exp(-dt * 7); g.vy *= Math.exp(-dt * 7);
      this.swing += ((aim - this.tilt) * 90 - this.swing * 7) * dt; this.tilt += this.swing * dt;
      g.wx -= (g.ox * 430 + g.wx * 29) * dt; g.wy -= (g.oy * 430 + g.wy * 29) * dt; g.ox += g.wx * dt; g.oy += g.wy * dt;      // 差不多五分之一秒到手里，带一点点回弹
      const pull = calm.matches ? 0 : within(-(g.wy + g.vy * .4) / 6500, -.08, .11), q = Math.min(1, dt * 18); this.sy += (1.045 + pull - this.sy) * q; this.sx += (.968 - pull * .7 - this.sx) * q;      // 往上提就拉长一点，往下放就缩一点
      const [hx, hy] = this.hang(); this.x = hx + g.ox; this.y = hy + g.oy;
      this.place();
    } else if (this.state === "air") {
      const py = this.y; this.vy += G * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.fell += Math.max(0, this.y - py);
      this.tilt += (this.vy < 0 ? this.spin : this.spin * .35) * dt; const half = 60 * this.unit;
      if (this.x < world.left + half) { this.x = world.left + half; if (this.vx < -300) ev.push("bonk"); this.vx = Math.abs(this.vx) * .5; this.face = 1; this.spin *= -.6; }
      if (this.x > world.right - half) { this.x = world.right - half; if (this.vx > 300) ev.push("bonk"); this.vx = -Math.abs(this.vx) * .5; this.face = -1; this.spin *= -.6; }
      if (this.y < world.top + this.tall && this.vy < 0) { this.y = world.top + this.tall; this.vy = Math.abs(this.vy) * .2; ev.push("bonk"); }
      if (this.vy > 0) {
        let hit = null;
        for (const l of this.goal ? [this.goal] : world.ledges) if (py <= l.y + 1 && this.y >= l.y && Math.abs(this.x - l.x) <= l.hw && (!hit || l.y < hit.y)) hit = l;
        if (!hit && this.y >= world.floor) hit = world.ground;
        if (hit) {
          const q = Math.min(1, this.vy / 1300); this.slide = world.soft && !this.goal && !calm.matches && Math.abs(this.vx) > 260 ? this.vx * .5 : 0;
          this.y = hit.y; this.impact = this.vy; this.ledge = hit; this.vx = this.vy = 0; this.tilt = 0; this.goal = null; this.state = "act"; this.sx = 1.05 + .13 * q; this.sy = .93 - .15 * q; this.give = 0;
          this.act = null; this.show(this.impact > 1250 ? "land" : "idle"); ev.push("land");
        } else if (this.vy > 500 && Math.abs(this.vx) < 500) this.show("fly");
      }
      this.place();
    }
    return ev;
  }
}

/** 拎和点分开：动得少、时间短算点。鼠标靠近、按下去她都有反应。still：只能点。
    pan：她待的地方正好是拇指翻页的地方（跟着你的那位），上下划还是翻页，横着拖、或者按住一下才拎起来。 */
export function grabbable(girl, { toLocal, onTap, onLift, onDrag, onDrop, onNear, pan = false, still = false }) {
  const el = girl.el, root = document.documentElement; let id = null, sx = 0, sy = 0, lifted = false, press = 0, touch = false; if (pan) el.classList.add("is-pan"); if (still) el.classList.add("is-still");
  const lift = (cx, cy) => { clearTimeout(press); if (still) return; lifted = true; el.classList.add("is-held"); root.classList.add("is-grabbing"); const [x, y] = toLocal(cx, cy); girl.hold(x, y); onLift?.(); if (touch) navigator.vibrate?.(8); };
  el.addEventListener("pointerenter", (e) => { if (e.pointerType !== "mouse" || id !== null || e.buttons) return; girl.nudge(1.03); onNear?.(); });
  el.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || id !== null) return; id = e.pointerId; sx = e.clientX; sy = e.clientY; lifted = false; touch = e.pointerType !== "mouse"; art(girl.who, "lift"); girl.nudge(.94); onNear?.(true);
    try { el.setPointerCapture(id); } catch { /* 合成事件没有指针 */ } if (!(pan && touch)) e.preventDefault(); el.classList.add("by-hand"); el.focus({ preventScroll: true });
    clearTimeout(press); if (pan && touch) press = setTimeout(() => { if (id !== null && !lifted) lift(sx, sy); }, 260);
  });
  el.addEventListener("keydown", () => el.classList.remove("by-hand"));      // 虚线框只给用键盘的人看
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    if (!lifted) { const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.hypot(dx, dy) < (touch ? 9 : 5)) return; if (pan && touch && Math.abs(dy) > Math.abs(dx)) { clearTimeout(press); return; } lift(e.clientX, e.clientY); if (still) return; }
    const [x, y] = toLocal(e.clientX, e.clientY); girl.drag(x, y); onDrag?.(x, y);
  });
  el.addEventListener("touchmove", (e) => { if (lifted && e.cancelable) e.preventDefault(); }, { passive: false });      // 拎着她的时候，页面别跟着翻
  const end = (e) => {
    if (e.pointerId !== id) return; id = null; clearTimeout(press); el.classList.remove("is-held"); root.classList.remove("is-grabbing");
    if (lifted) { girl.drop(); onDrop?.(); } else if (e.type === "pointerup") onTap?.();
  };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end); el.addEventListener("lostpointercapture", end);
  el.addEventListener("dragstart", (e) => e.preventDefault()); el.addEventListener("contextmenu", (e) => { if (touch) e.preventDefault(); });
}

/** 拎着她的时候：能放的地方亮一圈，正下方那处是实的，松手就落在那儿。 */
export class Rings {
  constructor(parent) { this.el = document.createElement("div"); this.el.className = "rings"; this.el.hidden = true; this.el.setAttribute("aria-hidden", "true"); this.shade = document.createElement("b"); this.el.append(this.shade); parent.prepend(this.el); this.pads = new Map(); }
  show(world) { clearTimeout(this.t); this.at = null; this.pads.forEach((i) => i.remove()); this.pads.clear(); for (const l of world.ledges) { const i = document.createElement("i"); i.style.cssText = `left:${l.x.toFixed(1)}px;top:${l.y.toFixed(1)}px;width:${Math.max(56, l.hw * 2).toFixed(1)}px`; this.pads.set(l.id, i); this.el.append(i); } this.el.hidden = false; this.el.classList.remove("off"); }
  /** 影子跟着她走：离得越远越小越淡。 */
  aim(girl, world) { const l = girl.under(world); if (!l) return; if (this.at !== l.id) { this.pads.get(this.at)?.classList.remove("on"); this.pads.get(l.id)?.classList.add("on"); this.at = l.id; } const far = Math.min(1, Math.max(0, l.y - girl.y) / (620 * girl.unit)); this.shade.style.width = `${(150 * girl.unit).toFixed(1)}px`; this.shade.style.transform = `translate(${girl.x.toFixed(1)}px, ${l.y.toFixed(1)}px) translate(-50%, -50%) scale(${(1 - far * .5).toFixed(3)})`; this.shade.style.opacity = (.95 - far * .5).toFixed(2); }
  hide() { this.el.classList.add("off"); clearTimeout(this.t); this.t = setTimeout(() => { this.el.hidden = true; }, 200); }
}
