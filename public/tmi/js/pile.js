// 排行榜上面那幅：把每个人用掉的 token 印成稿纸摞起来，按真实比例画。
// 先站在第三名脚下看，往后退到看得见第一名；再往后退，是太空、空间站、卫星、月球。拖画面、拉滑杆、点名字都行。
// 高度全按比例；天上飞的和月球画大了，不然看不见。参照物的图在 img/sights（黑白线稿，里面涂白，放在夜空上也看得清）。
import { rest, stats, partners, fmt, COLORS, LANG } from "./data.js?v=fcabea8e00e0";
import { put, wake } from "./stage.js?v=fcabea8e00e0";
import { art, ready, calm, DATA } from "./girl.js?v=fcabea8e00e0";

const box = document.querySelector("[data-pile]"), T = JSON.parse(box.querySelector("[data-copy]").textContent), view = box.querySelector(".pile-view"), cv = view.querySelector("canvas"), g = cv.getContext("2d"), stage = box.querySelector(".pile-girls"), range = box.querySelector("input"), lead = box.querySelector("[data-lead]"), stops = [...box.querySelectorAll("[data-stop]")];
const INK = "#1F1E1D", PAPER = "#F4EFE6", SHEET = "#FCFAF5", PER_METRE = 500 * 100 * 100, metres = (tokens) => tokens / PER_METRE;       // 一页 500 个，一厘米 100 页
const EARTH = 6371e3, GOAL = [0, 0, T.marks.space[1], T.marks.station[1], T.marks.tv[1], T.marks.moon[1]], END = GOAL.length - 1;
const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif', V = DATA.v ? `?v=${DATA.v}` : "";
const comma = (n) => Math.round(n).toLocaleString("en-US");
const long = (m) => (m >= 1e6 ? `${comma(m / 1000)}\u00a0${T.km}` : m >= 1000 ? `${(m / 1000).toFixed(m >= 1e4 ? 1 : 2).replace(/\.?0+$/, "")}\u00a0${T.km}` : `${m >= 10 ? Math.round(m) : m.toFixed(m >= 1 ? 1 : 2)}\u00a0${T.m}`);
const lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
let rows = [], cols = [], girls = [], W = 0, H = 0, D = 1, G = 0, small = false, z = 0, scales = [], feet = [], tiles = [], words = [], put_ = [], play = null, seen = false, dirty = 0, said = 0, shown = -1, sum = "";
// 这一帧的比例：S 一米多少像素，base 第一名脚下的地面，R 地球半径，xc、cy 地心
let S = 1, base = 0, R = 1, xc = 0, cy = 0;

/** 二十一档网点，从白纸到全黑：先是纸上的黑点越来越大、越来越方，正好一半时是棋盘格，过半以后换成黑底上的白点越来越小。 */
function patterns() {
  tiles = Array.from({ length: 21 }, (_, i) => { const c = document.createElement("canvas"), q = Math.round(10 * D), k = i < 10 ? .5 * (i / 10) ** 1.5 : i / 20, night = k >= .5; c.width = c.height = q; const x = c.getContext("2d"), m = night ? 1 - k : k, round = 1 - sm(.3, .5, m), s = Math.sqrt(m / 2 / (1 - (4 - Math.PI) / 4 * round ** 2)) * q; x.fillStyle = night ? INK : PAPER; x.fillRect(0, 0, q, q); x.fillStyle = night ? PAPER : INK;
    for (const [a, b] of night ? [[.75, .25], [.25, .75]] : [[.25, .25], [.75, .75]]) { x.beginPath(); if (round < .98 && x.roundRect) x.roundRect(a * q - s / 2, b * q - s / 2, s, s, s / 2 * round); else x.arc(a * q, b * q, s / 2, 0, 7); x.fill(); } return g.createPattern(c, "repeat"); });
}

// ── 线稿。缩得很小时先挑一张差不多大的再缩，线才不会断 ──
const pics = {}, NEAR = ["town1", "town2", "town3", "liberty", "pyramid", "eiffel", "pearl", "khalifa", "fuji", "everest", "plane", "balloon"], HIGH = ["jump", "station", "satellite", "tvsat", "earth", "moon"];
function load(names) {
  for (const name of names) {
    if (pics[name]) continue; const p = pics[name] = {}, im = new Image(); im.src = `/tmi/img/sights/${name}.webp${V}`;
    im.decode().then(() => { let src = im, w = im.naturalWidth, h = im.naturalHeight; p.mips = [im]; p.ratio = w / h; while (w > 80) { const c = document.createElement("canvas"); c.width = w = Math.round(w / 2); c.height = h = Math.max(1, Math.round(h / 2)); const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, w, h); p.mips.push(c); src = c; } ask(); }).catch(() => { delete pics[name]; });
  }
}
function pic(name, x, y, w, h) { const m = pics[name]?.mips; if (!m) return false; let i = 0; while (i < m.length - 1 && m[i + 1].width >= w * D) i++; g.drawImage(m[i], x, y, w, h); return true; }

// ── 一站一站的比例 ──
function lay() {
  W = view.clientWidth; H = view.clientHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = W * D; cv.height = H * D; small = W < 760; G = H - (small ? 98 : 116); g.imageSmoothingQuality = "high"; measure(); patterns(); if (!rows.length) { ask(); return; }
  const n = small ? 5 : W < 1100 ? 6 : 7, list = rows.slice(0, n), order = []; list.forEach((r, i) => (i % 2 ? order.unshift(r) : order.push(r)));       // 第一名在中间，两边依次矮下去
  const x0 = small ? 6 : Math.max(W * .37, 480), x1 = W - (small ? 6 : 44), cw = (x1 - x0) / order.length; cols = order.map((r, i) => ({ r, x: x0 + cw * (i + .5), w: Math.min(86, cw * .6), cw })); xc = cols.find((c) => c.r.rank === 1).x;
  scales = [G * .66 / Math.max(1, (list[2] || list.at(-1)).h)]; scales[1] = Math.min(scales[0], G * .72 / list[0].h);
  [0, 0, G * .6, G * .62, H * .54, H * .69].forEach((px, i) => { if (i > 1) scales[i] = Math.min(scales[i - 1] / 1.6, px / GOAL[i]); });
  feet = [G, G, G, G, H - 2 * EARTH * scales[4] - (small ? 34 : 56), H - (small ? 104 : 132)];
  for (const q of girls) { q.unit = small ? .26 : Math.min(.5, H / 1500); q.s.lay(); } ask();
}
function camera() {
  const i = Math.min(END - 1, Math.floor(z)), t = z - i; S = scales[i] * (scales[i + 1] / scales[i]) ** t; base = lerp(feet[i], feet[i + 1], sm(0, 1, t));
  R = ((EARTH * S) ** 4 + (small ? 30 : 46) ** 4) ** .25; cy = base + R;      // 地球缩到一定大小就不再缩
}
/** 某个 x 上，离地 m 米的那一点在第几个像素。退远了地面是弯的。 */
const yAt = (x, m = 0) => { const r = R + m * S, d = x - xc; return Math.abs(d) < r ? cy - Math.sqrt(r * r - d * d) : 1e5; };
/** 天有多黑，0–1。离地两公里半开始暗，八十公里往上全黑。近处左边留给标题，不暗；退得很远时那层空气比一个网点还薄，不画。 */
function dark(x, y) {
  const m = (R > 4e4 ? base - y : Math.hypot(x - xc, y - cy) - R) / S, k = lerp(.34 * sm(2500, 21000, m) + .66 * sm(20000, 82000, m), 1, sm(3.1, 3.45, z));
  return small ? k : k * lerp(sm(W * .3, W * .56, x), 1, sm(1.12, 1.7, z));
}

// ── 天 ──
function sky() {
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H); const runs = tiles.map(() => []), q = 10, px = (n) => Math.round(n * D);
  for (let y = 0; y < H; y += q) { let from = 0, was = -1; for (let x = 0; x <= W + q; x += q) { const k = x > W ? -1 : Math.round(dark(x + 5, y + 5) * 20); if (k !== was) { if (was > 0) runs[was].push([from, y, Math.min(W, x) - from]); from = x; was = k; } } }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); runs.forEach((list, k) => { if (!list.length) return; g.fillStyle = tiles[k]; g.beginPath(); for (const [x, y, w] of list) g.rect(px(x), px(y), px(x + w) - px(x), px(y + q) - px(y)); g.fill(); }); g.restore();
  if (z < 1.2) return; g.fillStyle = PAPER;
  for (let i = 0; i < (small ? 90 : 190); i++) {
    const x = hash(i * 3 + 1) * W, y = hash(i * 3 + 2) * H * .97, a = sm(.86, .99, dark(x, y)); if (a <= 0) continue; const r = .7 + hash(i * 3) ** 3 * 1.5; g.globalAlpha = a * (.5 + hash(i * 7) * .5); g.beginPath();
    if (i % 13) g.arc(x, y, r, 0, 7); else { const l = 6 + hash(i) * 6; g.moveTo(x, y - l); g.quadraticCurveTo(x, y, x + l, y); g.quadraticCurveTo(x, y, x, y + l); g.quadraticCurveTo(x, y, x - l, y); g.quadraticCurveTo(x, y, x, y - l); } g.fill();
  }
  g.globalAlpha = 1;
}

// ── 参照物 ──
function measure() {      // 标题和那段话实际占的地方，一行一块
  const o = view.getBoundingClientRect(), t = document.createRange(); words = [];
  if (!small) for (const el of document.querySelectorAll(".pile-copy h1, .pile-copy .lead")) { t.selectNodeContents(el); for (const q of t.getClientRects()) words.push([q.left - o.left, q.top - o.top, q.right - o.left, q.bottom - o.top]); }
}
/** 名字和高度，写在 (x, y) 上面；side：1 从 x 往右写，-1 往左写。手机上窄，名字一行、高度一行；旁边的纸堆比它高，就往空的那边让；碰到标题往右让；碰到别的名字往上让。 */
function flag([name, m, text], x, y, a, { side: way = 0 } = {}) {
  const lines = small ? [name, text || long(m)] : [`${name} ${text || long(m)}`]; if (y < (small ? 34 : 18) || a < .3) return;
  g.save(); g.globalAlpha = sm(.3, .8, a); g.font = `700 ${small ? 15 : 17}px ${FONT}`; const half = Math.max(...lines.map((t) => g.measureText(t).width)) / 2 + 5; x += way * half;
  if (small && z < 1.6) for (const c of cols) if (yAt(c.x, c.r.h) < y + 4 && Math.abs(c.x - x) < half + c.w / 2) x = c.x + (x < c.x ? -1 : 1) * (half + c.w / 2 - 3);
  for (const [l, t, e, b] of words) if (y > t - 4 && y - 20 < b && x - half < e + 14 && x + half > l) x = e + 14 + half;
  const side = small ? 2 : 14; x = Math.max(half + side, Math.min(W - half - side, x)); const tall = lines.length * 19; for (let k = 0; k < 3; k++) { const hit = put_.find((p) => Math.abs(p[0] - x) < p[2] + half && Math.abs(p[1] - y) < (p[3] + tall) / 2 + 2); if (!hit) break; y = hit[1] - (hit[3] + tall) / 2 - 3; } put_.push([x, y, half, tall]);
  const k = dark(x, y - 8), night = k > .5; g.textAlign = "center"; g.lineWidth = 6; g.lineJoin = "round"; g.fillStyle = g.strokeStyle = night ? INK : PAPER; const mid = k > .01 && k < .99; if (mid) g.fillRect(x - half - 2, y - 17 - (lines.length - 1) * 18, half * 2 + 4, 23 + (lines.length - 1) * 18);
  lines.forEach((t, i) => { const yy = y - (lines.length - 1 - i) * 18; if (!mid) g.strokeText(t, x, yy); }); g.fillStyle = night ? PAPER : INK; lines.forEach((t, i) => g.fillText(t, x, y - (lines.length - 1 - i) * 18)); g.restore();
}
/** 站在地上的：按真高画。太小看不清、太大放不下，都淡出去。over 是图高比真高多出来的那一点（山顶的雪烟）。 */
function stand(name, x, { min = 26, max = G * 1.12, over = 1, say = 44 } = {}) {
  const mark = T.marks[name], h = mark[1] * S, a = sm(min, min * 2, h) * (1 - sm(max, max * 1.35, h)); if (a <= .01 || !pics[name]?.mips) return; const y = yAt(x) + 1, k = h * over, w = k * pics[name].ratio;
  g.globalAlpha = a; pic(name, x - w / 2, y - k, w, k); g.globalAlpha = 1; const out = y - h < (small ? 48 : 30), way = !out || small ? 0 : W - x > 230 ? 1 : -1; flag(out ? [`↑ ${mark[0]}`, mark[1], mark[2]] : mark, x + way * 16, out ? 34 : y - h - 12, a * sm(say, say * 1.4, h), { side: way });      // 塔尖伸出画外，名字写在旁边
}
/** 天上的：高度按比例，个头是画大的。 */
function fly(name, key, x, w, { fade = 1, deg = 0, over = false, from = 110 } = {}) {
  const mark = T.marks[key], up = mark[1] * S, a = sm(from, from * 1.55, up) * fade; if (a <= .01 || !pics[name]?.mips) return; const y = yAt(x, mark[1]), h = w / pics[name].ratio; if (y < -h) return;
  g.save(); g.globalAlpha = a; g.translate(x, y); if (deg) g.rotate(deg * Math.PI / 180); pic(name, -w / 2, -h / 2, w, h); g.restore(); flag(mark, x, over ? y - h / 2 - 10 : y + h / 2 + 27 + (small ? 18 : 0), a * sm(-h * .1, h * .4, y));      // 图露出一半了才写名字
}
function town() {
  const h = 28 * S, a = sm(8, 18, h) * .5; if (a <= .01 || !pics.town1?.mips) return; g.globalAlpha = a; let x = -hash(3) * h * 4, i = 0;
  while (x < W && i < 60) { const n = `town${1 + (i * 2 + (i >> 2)) % 3}`, w = h * (pics[n]?.ratio || 5); pic(n, x, G - h + 1, w + .5, h); x += w; i++; } g.globalAlpha = 1;
}
/** 一朵云先画好存着：淡出淡进时整张一起淡，不会露出底下的墨。 */
function cloud() {
  if (pics.cloud) return; const mips = []; for (const w of [420, 210, 105, 52]) {
    const c = document.createElement("canvas"), x = c.getContext("2d"), l = Math.max(1.6, w / 90), at = (px) => px * w + w / 2, h = Math.round(w * .4), y = h - l; c.width = w; c.height = h; const puff = [[-.32, 0, .14], [-.13, -.09, .2], [.1, -.12, .22], [.32, -.01, .15]];
    for (const [ink, d] of [[INK, 0], [SHEET, -l]]) { x.fillStyle = ink; x.beginPath(); for (const [px, py, r] of puff) { x.moveTo(at(px + r) + d, y + py * w); x.arc(at(px), y + py * w, r * w + d, 0, 7); } x.fill(); }
    x.clearRect(0, y, w, h); x.strokeStyle = INK; x.lineWidth = l; x.lineCap = "round"; x.beginPath(); x.moveTo(at(-.475), y); x.lineTo(at(.475), y); x.stroke(); mips.push(c);
  } pics.cloud = { mips, ratio: 2.5 };
}
function clouds() {
  cloud(); for (const [at, m, wide] of [[.12, 1500, 1500], [.47, 2350, 1900], [.72, 1750, 1300], [.95, 2700, 1700]]) {
    const w = wide * S, a = sm(16, 40, w) * (1 - sm(W * (small ? .5 : .24), W * (small ? .8 : .42), w)); if (a <= .01) continue; g.globalAlpha = a; pic("cloud", at * W - w / 2, G - m * S - w * .4, w, w * .4); g.globalAlpha = 1;
  }
}
function sights() {
  const L = cols[0], E = cols.at(-1), mid = xc + (W - xc) * .3;
  if (!small) stand("fuji", W * .2, { max: G * .38, min: 22, say: 44 });      // 手机上放不下两座山，只留珠峰
  stand("everest", small ? W * .76 : mid, { max: G * .62, min: 20, over: 1.045, say: small ? 78 : 130 }); clouds(); town();
  if (!small) { stand("liberty", W * .105, { max: G * .5 }); stand("pyramid", W * .235, { max: G * .28 }); stand("pearl", E.x - 4, { max: G * 1.36, say: 90 }); } stand("khalifa", small ? W * .2 : cols.at(-2).x + 4, { say: small ? 60 : 90 }); stand("eiffel", small ? W * .84 : L.x - L.cw * .4, { say: 70 });
  // 飞机后面拖一道虚线
  const px = small ? W * .2 : cols[1].x, pw = (small ? 84 : 132) * Math.exp((1 - Math.max(1, z)) * .5), py = yAt(px, T.marks.plane[1]), pa = sm(110, 170, T.marks.plane[1] * S); if (pa > .01 && py > 0) { g.save(); g.globalAlpha = pa; g.strokeStyle = dark(px + 120, py) > .5 ? PAPER : INK; g.lineWidth = 2; g.setLineDash([12, 7]); g.beginPath(); g.moveTo(px + pw * .55, py); g.lineTo(px + pw * .55 + W * .3, py); g.stroke(); g.restore(); } fly("plane", "plane", px, pw, { over: small });
  fly("balloon", "balloon", small ? W * .87 : W - 104, small ? 34 : 50); fly("jump", "jump", small ? W * .24 : L.x - 24, small ? 40 : 58, { over: true, from: small ? 60 : 76 });
  // 太空从一百公里算起：一条虚线；底下是划过去的流星
  const high = T.marks.space[1] * S, la = sm(44, 96, high) * (1 - sm(3.05, 3.4, z)); if (la > .01) {
    g.save(); g.globalAlpha = la; g.strokeStyle = PAPER; g.lineWidth = 2.5; g.setLineDash([3, 9]); g.lineCap = "round"; const from = small ? 0 : W * .37; g.beginPath(); for (let x = from; x <= W + 20; x += 20) g[x === from ? "moveTo" : "lineTo"](x, yAt(x, T.marks.space[1])); g.stroke(); g.setLineDash([]);
    for (let i = 0; i < 6; i++) { const x = lerp(small ? 20 : W * .42, W - 40, hash(i * 5 + 2)), m = 78e3 + hash(i * 5 + 3) * 16e3, y = yAt(x, m), l = (18 + hash(i) * 34) * Math.min(1, high / 300); g.lineWidth = 2; g.globalAlpha = la * .85; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y - l * .55); g.stroke(); } g.restore();
    const x = small ? W * .74 : W - 150; flag(T.marks.space, x, yAt(x, T.marks.space[1]) - 14, la);
  }
  if (z > 2) fly("station", "station", small ? W * .7 : xc + Math.min(215, W * .15), (small ? 176 : 330) * Math.exp((3 - z) * .5), { fade: 1 - sm(3.25, 3.6, z), deg: -6 });
}
/** 地球外面的几圈：卫星和月球。 */
function orbits() {
  if (z < 3.3) return; const left = small ? -9 : W * .37;
  const ring = (key, a) => { const r = R + T.marks[key][1] * S, edge = (xc - left) / r; if (a <= .01 || r > W * 3) return; const t = edge < 1 ? Math.asin(edge) : Math.PI; g.save(); g.globalAlpha = a; g.strokeStyle = PAPER; g.lineWidth = 2; g.setLineDash([2, 9]); g.lineCap = "round"; g.beginPath(); g.arc(xc, cy, r, -Math.PI / 2 - t, Math.PI * 1.5 - (edge < 1 ? Math.PI - t : 0) - (edge < 1 ? 0 : .001)); g.stroke(); g.restore(); };
  const on = (name, key, deg, w, a, turnBy = 0, over = false) => { const r = R + T.marks[key][1] * S, t = Math.min(deg * Math.PI / 180, Math.asin(Math.min(1, Math.max(0, (W - w * .55 - 8 - xc) / r)))), x = xc + Math.sin(t) * r, y = cy - Math.cos(t) * r; if (a <= .01 || !pics[name]?.mips) return; const h = w / pics[name].ratio; if (y < -h || x > W + w) return; g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(turnBy * Math.PI / 180); pic(name, -w / 2, -h / 2, w, h); g.restore(); flag(T.marks[key], x, over ? y - h / 2 - 16 : y + h / 2 + 27 + (small ? 18 : 0), a); };
  const far = sm(4.08, 4.42, z), k = Math.exp((4 - z) * .7); ring("gps", .75 * sm(3.4, 3.8, z) * (1 - far * .45)); ring("tv", .75 * sm(3.4, 3.8, z) * (1 - far * .45)); ring("moon", .8 * sm(4.3, 4.7, z));
  on("satellite", "gps", small ? -40 : -46, (small ? 84 : 128) * k, 1 - far, -10, true); on("tvsat", "tv", small ? 15 : 36, (small ? 104 : 158) * k, 1 - far, 12); on("moon", "moon", small ? 12 : 16, (small ? 84 : 136) * (1 + (END - z) * .5), 1);
}

// ── 纸堆 ──
function tower(c) {
  const y0 = yAt(c.x), h = c.r.h * S, top = Math.max(-40, y0 - h), step = [1, 2, 5].flatMap((k) => [.001, .01, .1, 1, 10, 100, 1000].map((e) => k * e)).sort((a, b) => a - b).find((m) => m * S >= (c.w > 60 ? 11 : 8)) || 1e4, n = Math.ceil(c.r.h / step), from = Math.max(0, Math.floor((y0 - H - 20) / (step * S))), to = Math.min(n, Math.ceil((y0 + 40) / (step * S)));
  g.lineWidth = 2; g.strokeStyle = INK;
  for (let i = from; i < to; i++) {
    const y1 = y0 - i * step * S, y2 = Math.max(top, y0 - Math.min(c.r.h, (i + 1) * step) * S), dx = (hash(i + c.r.rank * 57) - .5) * c.w * .075, w = c.w * (1 - hash(i * 3 + c.r.rank) * .04), x = c.x - w / 2 + dx; if (y1 - y2 < .4) continue;
    g.fillStyle = SHEET; g.fillRect(x, y2, w, y1 - y2); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = tiles[4]; g.fillRect(Math.round((x + w * .74) * D), Math.round(y2 * D), Math.round(w * .26 * D), Math.max(1, Math.round((y1 - y2) * D))); g.restore();
    g.beginPath(); g.moveTo(x, y1); g.lineTo(x, y2); g.moveTo(x + w, y1); g.lineTo(x + w, y2); g.stroke(); g.lineWidth = i % 5 ? 1 : 2; g.beginPath(); g.moveTo(x, y2 + .5); g.lineTo(x + w, y2 + .5); g.stroke(); g.lineWidth = 2;
  }
  if (h < 3) { g.fillStyle = INK; g.fillRect(c.x - c.w / 2, y0 - Math.max(2, h), c.w, Math.max(2, h)); }
  else if (y0 - h > -30) {      // 她坐过的那几页染了颜色
    const y = y0 - h, dep = Math.min(h, 46); g.save(); g.beginPath(); g.moveTo(c.x - c.w / 2 - 3, y - 2); g.lineTo(c.x + c.w / 2 + 3, y - 2); for (let i = 8; i >= 0; i--) g.lineTo(c.x - c.w / 2 - 3 + (c.w + 6) * i / 8, y + dep * (.35 + hash(i * 7 + c.r.rank * 13) * .65)); g.closePath(); g.globalCompositeOperation = "multiply"; g.fillStyle = COLORS[c.r.who] || COLORS.claude; g.fill(); g.restore();
  }
}
const cut = (t, w) => { if (g.measureText(t).width <= w) return t; let s = [...t]; while (s.length > 1 && g.measureText(`${s.join("")}…`).width > w) s.pop(); return `${s.join("")}…`; };
/** 地面。近处是一条平线，退远了弯下去，再退就是一个地球。 */
function ground() {
  g.fillStyle = PAPER; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath();
  if (R > 2500) { g.moveTo(-9, H + 9); for (let x = -9; x <= W + 24; x += 24) g.lineTo(x, Math.min(H + 9, yAt(x))); g.lineTo(W + 33, H + 9); g.closePath(); } else g.arc(xc, cy, R, 0, 7);
  g.fill(); g.stroke(); const a = 1 - sm(420, 1500, R); if (a > .01) { g.globalAlpha = a; pic("earth", xc - R * 1.004, cy - R * 1.004, R * 2.008, R * 2.008); g.globalAlpha = 1; }
}
function names() {
  const a = 1 - sm(3.02, 3.3, z); if (a <= .01) return; g.globalAlpha = a; g.fillStyle = INK; g.textAlign = "center";
  for (const c of cols) { g.font = `900 ${small ? 24 : 32}px "TMI Title", ${FONT}`; g.fillText(c.r.rank, c.x, G + (small ? 30 : 38)); g.font = `600 ${small ? 14 : 16}px ${FONT}`; g.fillText(cut(c.r.name, c.cw - 8), c.x, G + (small ? 51 : 64)); g.font = `700 ${small ? 13 : 16}px "JetBrains Mono", ${FONT}`; g.fillText(cut(long(c.r.h), c.cw), c.x, G + (small ? 73 : 90)); } g.globalAlpha = 1;
}
function people() {
  const little = lerp(1, .66, sm(1.7, 3, z)) * lerp(1, .62, sm(3, 4, z)), others = 1 - sm(3, 3.3, z);
  if (others > .01) for (const c of cols) if (c.r.rank > 3) { const im = ready(c.r.who, "idle"), f = DATA.frames[c.r.who]?.idle; if (!im || !f) continue; const u = (small ? .16 : .24) * little, y = yAt(c.x, c.r.h); if (y < -90) continue; g.globalAlpha = others; g.drawImage(im, c.x - f[3] * u, y - (f[1] - f[2]) * u + 2, f[0] * u, f[1] * u); g.globalAlpha = 1; }
  for (const q of girls) { const c = cols.find((k) => k.r === q.r), el = q.s.g.el; if (!c) { el.hidden = true; continue; } const y = yAt(c.x, q.r.h), first = q.r.rank === 1; q.s.g.unit = q.unit * little; q.s.g.x = c.x; q.s.g.y = y + 1; el.hidden = y < -40 || (!first && others <= .01); el.style.opacity = first ? "" : others; q.s.g.place(); }
}

function draw() {
  dirty = 0; if (!rows.length || !W) return; camera(); put_ = []; g.setTransform(D, 0, 0, D, 0, 0); if (z > .7) load(HIGH);
  sky(); if (z > 3.3) orbits(); sights(); const piles = 1 - sm(3.1, 3.5, z); if (piles > .01) { g.globalAlpha = piles; for (const c of cols) tower(c); g.globalAlpha = 1; }
  ground(); names(); people(); const me = sm(3.35, 3.75, z); if (me > .01) flag([T.first, rows[0].h], xc + (small ? 16 : 26), base - 8, me, { side: 1 });
  range.value = Math.round(z * 1000); range.style.setProperty("--v", z / END); box.classList.toggle("is-dark", !small && dark(W * .15, H * .2) > .5); tell();
}
const ask = () => { if (!dirty) dirty = requestAnimationFrame(draw); };
/** 退到哪一站，上面那句话跟着换。 */
function tell() {
  const n = Math.round(z); if (n === shown) return; shown = n; stops.forEach((b, i) => b.setAttribute("aria-pressed", String(i === n))); range.setAttribute("aria-valuetext", T.stops[n]);
  if (n < 2) lead.textContent = sum; else { const k = GOAL[n] / rows[0].h, t = GOAL[n] * PER_METRE; lead.textContent = (k <= 1 ? T.past : T.far).replace("{place}", T.places[n]).replace("{tokens}", t >= 1e12 ? `${comma(t / 1e12)}${LANG === "en" ? "T" : "\u00a0万亿"}` : fmt(t)).replace("{n}", k < 10 ? k.toFixed(1).replace(/\.0$/, "") : comma(k)); }
  measure(); if (n >= 4 && said === 1 && girls[0]) { said = 2; girls[0].s.g.say(T.say.far, 3200); wake(); }
}

// ── 往后退 ──
const ease = (q) => (q < .5 ? 4 * q ** 3 : 1 - (-2 * q + 2) ** 3 / 2);
function run(keys, then) {      // [[毫秒, 退到哪], …]
  const t0 = performance.now(), my = play = {};
  (function step() { if (play !== my) return; const t = performance.now() - t0, i = keys.findIndex((k) => k[0] > t); if (i < 0) { z = keys.at(-1)[1]; draw(); play = null; then?.(); return; } const [a, u] = keys[i - 1], [b, v] = keys[i]; z = lerp(u, v, ease((t - a) / (b - a))); draw(); requestAnimationFrame(step); })();
}
function tour() {
  if (calm.matches) { z = 1; ask(); return; } const two = rows[1] ? Math.min(.96, Math.log(Math.min(scales[0], scales[1] * rows[0].h / rows[1].h) / scales[0]) / Math.log(scales[1] / scales[0])) || 0 : .5;
  run([[0, 0], [1500, 0], [3900, two], [5000, two], [7600, 1]], talk);
}
function go(to) { said ||= 1; if (calm.matches) { play = null; z = to; ask(); return; } if (Math.abs(to - z) > .001) run([[0, z], [900 + 460 * Math.abs(to - z), to]]); }
function talk() { if (said) return; said = 1; const at = (h) => (h > 9000 ? "high" : h > 700 ? "mid" : "low"); girls.forEach((q, i) => setTimeout(() => { if (z > 2) return; q.s.g.do({ f: [[i ? "glance_up" : "oops", 1500], ["happy", 900]] }, { then: () => q.s.g.do("idle") }); q.s.g.say(T.say[at(q.r.h)], 2600); wake(); }, i * 2900)); }
range.addEventListener("input", () => { play = null; said ||= 1; z = range.value / 1000; ask(); });
range.addEventListener("keydown", (e) => { const n = { ArrowRight: Math.floor(z + 1.001), ArrowUp: Math.floor(z + 1.001), ArrowLeft: Math.ceil(z - 1.001), ArrowDown: Math.ceil(z - 1.001), Home: 0, End: END }[e.key]; if (n === undefined) return; e.preventDefault(); go(Math.max(0, Math.min(END, n))); });
stops.forEach((b, i) => b.addEventListener("click", () => go(i)));
let drag = null; cv.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") return; play = null; said ||= 1; drag = [e.clientY, z]; cv.setPointerCapture(e.pointerId); });
cv.addEventListener("pointermove", (e) => { if (!drag) return; z = Math.max(0, Math.min(END, drag[1] + (e.clientY - drag[0]) / (H * .42))); ask(); }); for (const ev of ["pointerup", "pointercancel"]) cv.addEventListener(ev, () => { drag = null; });

(async () => {
  try {
    const [{ data }, st] = await Promise.all([rest("leaderboard_public?select=id,username,score,region,updated_at,main_chan,ring_stage&order=score.desc,id.asc&limit=7"), stats()]), who = await partners(data);
    rows = data.map((r, i) => { const w = who.get(r.id)?.who; return { rank: i + 1, name: (r.username || "").trim() || "—", h: Math.max(.001, metres(Number(r.score) || 0)), who: DATA.frames[w] ? w : "claude" }; }).filter((r) => r.h > .001); if (rows.length < 3) throw new Error("few");
    sum = T.lead.replace("{players}", st.players).replace("{tokens}", fmt(st.tokens)).replace("{height}", long(metres(st.tokens))); lead.textContent = sum; cv.setAttribute("aria-label", rows.map((r) => `${r.rank} ${r.name} ${long(r.h)}`).join(", "));
    load(NEAR); for (const r of rows) art(r.who, "idle"); girls = rows.slice(0, 3).map((r) => { const s = put(stage, r.who, { act: "idle", still: true }); s.lay = () => {}; return { r, s, unit: .4 }; }); box.classList.add("is-live"); lay();
    for (const r of rows) art(r.who, "idle").then(ask); document.fonts?.ready.then(() => { measure(); ask(); }); new ResizeObserver(lay).observe(view);
    new IntersectionObserver((es, io) => { if (es[0].isIntersecting && !seen) { seen = true; io.disconnect(); tour(); } }, { threshold: .4 }).observe(cv);
  } catch (e) { console.warn("pile", e); box.classList.add("is-off"); }
})();
