// 她掉下来时，自己的一点小意外。落地、晕、挠头、坐好，和 App 里一样；多出来的那一样东西在这里。
// 大肥鱼：落地一震，一整坨饭弹上天，她捧着空碗晕着，过一会儿饭原样掉回碗里，有一粒粘在脸上。
// 哈吉米：掉到一半误按了快门，照片左右飘着慢慢下来，糊在她脸上；她一挠头，照片滑到脚边，就留在桌上了。
// 长度是原画的像素：她脚底正中是 (0, 0)，往上为负，x 朝她脸的那一侧为正。u 是着地以后多少秒，着地以前是负的。
import { DATA, art } from "./girl.js?v=fcabea8e00e0";

const V = DATA.v ? `?v=${DATA.v}` : "", PI = Math.PI, sin = Math.sin, cos = Math.cos;
const clamp = (v) => Math.max(0, Math.min(1, v)), io = (v) => { v = clamp(v); return v * v * (3 - 2 * v); }, mix = (a, b, u) => a + (b - a) * u;
const AFTER = [["blink", 100], ["scratch_up", 110], ["scratch_a", 160], ["scratch_b", 140], ["scratch_a", 140], ["scratch_b", 140], ["scratch_a", 140], ["scratch_b", 140], ["scratch_a", 300], ["scratch_up", 110], ["blink", 90], ["blink_half", 60], ["idle", 9e8]];
const DAZE = 1.4, SPEAK = 3.1, STILL = new Set(["idle", "blink", "blink_half", "daze", "daze_bare", "scratch_up", "scratch_a", "scratch_b"]);      // 这几张的头在同一个位置，脸上粘的东西才跟得住
const sway = (u) => { const k = (u - .24) / (DAZE - .24); return k > 0 && k < 1 ? .056 * sin(3 * PI * k) * sin(PI * k) : 0; };                    // 晕着的时候头晃多少，脚不动

const RIM = [48, -110], SIT = -10, UP = 214, BACK = .8, CHEEK = [30, -148];                                 // 碗口、饭落回去时高出碗口多少、弹多高、几秒掉回来、粘在脸上那一粒
const GRAINS = [[-250, 640, .9], [-140, 800, 1], [-48, 700, .8], [70, 760, 1], [190, 830, 1.1], [300, 600, .9]], SPILL = [[-200, 330, .9], [-120, 430, 1], [110, 440, .9], [220, 340, 1]], FALL = 2400;
const LENS = [24, -109], FLASH = .33, FACE = [17, -181], STUCK = 1.24, PEEL = 1.7, DOWN = 2.14, FLOOR = [104, -37], PRINT = 70;      // 镜头、落地前多久误按、脸、几秒糊上去、几秒松开、几秒滑到脚边、靠在哪儿、照片多宽
const SHOTS = ["nose", "thumb", "tail", "tilt"];

const tag = (cls, layer, name = "i") => { const el = document.createElement(name); el.className = `bit ${cls}`; layer.append(el); return el; };
const pic = (src) => { const im = new Image(); im.src = `/tmi/img/bits/${src}.webp${V}`; im.alt = ""; im.draggable = false; return im; };
const at = (el, x, y, deg = 0, sx = 1, sy = 1) => { el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${deg.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`; };

/** 有小意外的那位，掉下来之前先要一份。tick 每帧推一次；land 在着地那一刻叫，回她几毫秒以后开口（0 = 没得演）；stop 是半路被拎起来了。 */
export function mishap(g, layer) {
  const kind = { deepseek: rice, gemini: photo }[g.who]; if (!kind || !DATA.big?.[g.who]?.includes("daze")) return null;
  for (const [f] of [["daze"], ["daze_bare"], ...AFTER]) if (DATA.frames[g.who][f]) art(g.who, f);
  const dir = () => g.face, spot = ([x, y], u = 0) => [g.x + (x - Math.tan(sway(u)) * y) * g.unit * dir(), g.y + y * g.unit], own = kind(g, layer, spot, dir);
  let u = null, round = null; const me = {
    who: g.who, on: true,
    tick(dt) {
      if (!me.on) return; if (u === null) { own.falling?.(dt); return; } u += dt;
      if (g.state !== "act") { me.stop(); return; } g.skew = -sway(u) * dir(); if (own.landed(u, dt, g.act === round) === false) { me.on = false; g.skew = 0; }
    },
    land() { if (!me.on) return 0; u = 0; round = null; g.do({ f: [...own.daze, ...AFTER] }); round = g.act; own.landed(0, 0, true); return SPEAK * 1e3; },
    stop() { if (!me.on) return; me.on = false; g.skew = 0; own.gone(); },
    off() { me.on = false; own.gone(true); },
  };
  return me;
}

// ── 饭比她晚到 ──
function rice(g, layer, spot, dir) {
  const heap = tag("bit-heap", layer, "span"); heap.append(pic("heap")); heap.hidden = true; const bits = []; let stuck = null, back = false;
  const throwUp = (table, wide, u0) => table.forEach(([vx, vy, s], i) => { const el = tag("bit-grain", layer); bits.push({ el, u0, x: wide * (i / (table.length - 1) - .5), vx, vy, s, r: i * 53 }); });
  const loose = (u) => { for (let i = bits.length; i--;) { const b = bits[i], t = u - b.u0, y = RIM[1] - 8 - b.vy * t + FALL * t * t / 2, [x, yy] = spot([RIM[0] + b.x + b.vx * t, y]); if (y > -3 && t > .1) { b.el.remove(); bits.splice(i, 1); } else { b.el.style.width = `${11 * b.s * g.unit}px`; b.el.style.height = `${7.6 * b.s * g.unit}px`; at(b.el, x, yy, b.r + t * 420 * Math.sign(b.vx)); } } };
  return {
    daze: [["daze_bare", BACK * 1e3], ["daze", (DAZE - BACK) * 1e3]],
    landed(u, dt, mine) {
      if (u === 0) { throwUp(GRAINS, 60, 0); heap.hidden = false; }
      if (u < BACK) {
        const k = u / BACK, a = Math.abs(2 * k - 1), up = 1 - a ** 2.4, fast = a ** 1.4, tall = 1 + .13 * fast - .05 * (1 - fast), [x, y] = spot([RIM[0] + 10 * sin(PI * k), RIM[1] + SIT - UP * up], u);      // 顶上比抛物线平一点，像漫画里悬了一下
        heap.style.width = `${92 * g.unit}px`; at(heap, x, y, -9 * sin(2 * PI * k) * dir(), 2 - tall, tall);
      } else if (!back) { back = true; heap.hidden = true; g.sx = 1.07; g.sy = .92; throwUp(SPILL, 52, u); stuck = tag("bit-grain", layer); }
      loose(u);
      if (stuck) { if (u > 7.4 || !mine && !STILL.has(g.frame)) { stuck.remove(); stuck = null; } else { const [x, y] = spot(CHEEK, u); stuck.style.width = `${11 * g.unit}px`; stuck.style.height = `${7.6 * g.unit}px`; at(stuck, x, y, 34 * dir()); } }
      return u < 1.5 || !!stuck || bits.length > 0;
    },
    gone() { heap.remove(); stuck?.remove(); bits.forEach((b) => b.el.remove()); bits.length = 0; },
  };
}

// ── 照片比她晚到 ──
function photo(g, layer, spot, dir) {
  let seen = 0; try { seen = +localStorage.getItem("tmi-shots") || 0; localStorage.setItem("tmi-shots", seen + 1); } catch { /* 无痕窗口 */ }
  const flash = tag("bit-flash", layer), print = tag("bit-photo", layer, "span"), im = pic(`shot-${SHOTS[seen % SHOTS.length]}`); print.append(im); print.hidden = flash.hidden = true; let t = 0, shot = null, floor = 0, done = false;
  const size = (s = 1) => { print.style.width = `${PRINT * s * g.unit}px`; print.style.fontSize = `${g.unit}px`; }, show = (u) => { im.style.opacity = io((u + FLASH - .3) / 1.1).toFixed(2); };
  function lit(age) { if (age > .3) { flash.hidden = true; return; } const [x, y] = spot(LENS), k = age / .3; flash.hidden = false; flash.style.opacity = 1 - k * k; at(flash, x, y, 0, .5 + .5 * k, .5 + .5 * k); }
  function drift(u) {                                      // 像一片叶子：左右荡着下来，越荡越小，最后一下贴到脸上
    const k = clamp((u + FLASH) / (STUCK + FLASH)), w = 3 * PI * k ** .92, wide = 150 * (1 - k) ** .75 * g.unit, [fx, fy] = spot(FACE, u), y1 = floor + FACE[1] * g.unit; void fy;
    const x = mix(shot[0], fx, io((k - .1) / .9)) + wide * sin(w) * dir(), y = mix(shot[1], y1, .16 * k + .84 * k ** 1.18) - 26 * (1 - k) * (1 - cos(2 * w)) * g.unit;
    size(); print.hidden = false; show(u); at(print, x, y, (-34 * cos(w) * (1 - k) ** .5 * Math.min(1, k / .08) - 7 * io((k - .8) / .2)) * dir(), 1 - .3 * (1 - k) * Math.abs(sin(w * 1.5)));
  }
  return {
    daze: [["daze", DAZE * 1e3]],
    falling(dt) {
      const left = g.goal && g.state === "air" ? (Math.sqrt(g.vy * g.vy + 5000 * Math.max(0, g.goal.y - g.y)) - g.vy) / 2500 : 9; floor = g.goal?.y ?? floor;
      if (shot === null) { if (left > FLASH) return; shot = spot(LENS); } t += dt; lit(t); drift(t - FLASH);
    },
    landed(u, dt, mine) {
      if (shot === null) return false; if (!flash.hidden) { t += dt; lit(t); }
      if (u < STUCK) { floor = g.y; drift(u); return true; }
      if (u < PEEL) { const [x, y] = spot(FACE, u), k = clamp((u - STUCK) / .16), s = 1 + .13 * sin(PI * k); if (!done) { done = true; g.sx = 1.03; g.sy = .965; } show(u); at(print, x, y + 7 * io((u - 1.52) / .18) * g.unit, (-7 - 5 * io((u - 1.52) / .16)) * dir(), s, s); return true; }
      if (!mine && u < DOWN) { this.gone(); return false; }
      const k = clamp((u - PEEL) / (DOWN - PEEL)), a = spot(FACE), b = spot(FLOOR); show(9);
      if (k < 1) { at(print, mix(a[0], b[0], io(k)) + 18 * sin(PI * k) * g.unit * dir(), mix(a[1] + 7 * g.unit, b[1], k * k * (1.1 - .1 * k)), (-12 + 60 * k * k - 34 * k ** 3) * dir()); return true; }
      const rock = Math.exp(-(u - DOWN) * 7) * sin((u - DOWN) * 21); at(print, b[0], b[1], (14 + 9 * rock) * dir()); return u < DOWN + .7;      // 停稳了，照片就是桌上的一样东西
    },
    gone(all) { flash.remove(); if (all || print.hidden) { print.remove(); return; } const el = print; el.classList.add("is-gone"); setTimeout(() => el.remove(), 320); },
  };
}
