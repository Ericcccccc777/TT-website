// 首页第一屏：一张黑白的桌子，她掉下来，颜色从她脚下洇开。
// 拎着她走，她就是一支画笔；放到哪儿，她就在哪儿做自己的事。整张桌子上了色，天就黑了，灯亮起来。
import { mountInk } from "./ink.js?v=fcabea8e00e0";
import { Girl, Rings, grabbable, DATA, calm, art, MAIN, remembered, remember } from "./girl.js?v=fcabea8e00e0";
import { mishap } from "./bits.js?v=fcabea8e00e0";
import * as said from "./said.js?v=fcabea8e00e0";

// 图上的坐标（原图 1672×941）。x 中心，y 脚踩的线，hw 半宽
const SPOTS = [
  { id: "cushion", x: 182, y: 752, hw: 118, act: "nap" },
  { id: "books", x: 480, y: 578, hw: 128, act: "read" },
  { id: "bottle", x: 778, y: 662, hw: 34, act: "oops" },
  { id: "monitor", x: 1015, y: 372, hw: 172, act: "code" },
  { id: "keys", x: 1025, y: 796, hw: 196, act: "keys" },
  { id: "mug", x: 1298, y: 622, hw: 58, act: "tea" },
  { id: "bowl", x: 1456, y: 716, hw: 72, act: "snack" },
  { id: "lamp", x: 1474, y: 204, hw: 40, act: "look" },
];
const FLOOR = 874, IMG = [1672, 941], LAMP = [1424 / 1672, 318 / 941], SCREEN = [858, 408, 316, 214];
const HOME = { claude: [184, "cushion"], codex: [1040, "monitor"], deepseek: [1530, "desk"] }, FALL = 648;      // 没轮到的在哪儿睡，主角从哪儿掉下来
const HOME_S = [[1000, "monitor"], [1405, "desk"]], FALL_S = 1140;      // 手机上只摆得下两位
const TURNS = ["claude", "deepseek", "gemini", "codex"].filter((w) => MAIN.includes(w));
const pick = (a) => Array.isArray(a) ? a[Math.floor(Math.random() * a.length)] : a;
/** 谁掉下来。挑过人的就是那位；没挑过，每来一次、每刷新一次换一位，在站里点来点去不换。地址后面加 ?who=deepseek 可以指名。 */
function whose() {
  let picked = "", fresh = performance.getEntriesByType?.("navigation")[0]?.type === "reload"; const asked = new URLSearchParams(location.search).get("who"), was = remembered();
  try { picked = localStorage.getItem("tmi-picked"); fresh ||= !sessionStorage.getItem("tmi-here"); sessionStorage.setItem("tmi-here", "1"); } catch { /* 无痕窗口 */ }
  if (MAIN.includes(asked)) return asked; if (MAIN.includes(picked)) return picked; if (!was) return "claude";
  return fresh ? TURNS[(TURNS.indexOf(was) + 1) % TURNS.length] : was;
}

async function start(root, T) {
  const cv = root.querySelector("canvas"), stage = root.querySelector(".desk-actors"), view = root.querySelector(".desk-view"), still = root.querySelector(".desk-still");
  const screen = root.querySelector(".desk-screen"), hint = root.querySelector(".desk-hint"), sfx = root.querySelector(".desk-sfx"), copy = root.querySelector(".desk-copy");
  const hour = new Date().getHours(), night = hour >= 19 || hour < 6;
  let lead = whose();
  const small = () => innerWidth < 760, first0 = lead;
  let W = 0, H = 0, k = 1, ox = 0, oy = 0;
  const px = (x, y) => [ox + x * k, oy + y * k], world = { soft: true, ledges: [], left: 0, right: 0, top: -600, floor: 0, ground: null };

  // 没有显卡加速时，用整张彩图顶上；人照样能玩
  const plain = () => { let d = night; const at = new Uint8Array(1); still.src = still.dataset[d ? "night" : "day"]; root.classList.add("no-ink"); return { toUv: (x, y) => [(x - ox) / (IMG[0] * k), (y - oy) / (IMG[1] * k)], resize() {}, fit() {}, splash() {}, stroke() {}, wave() {}, rush() {}, wash: (_, f) => f?.(), all() {}, deep() {}, open: 0, color() {}, start() {}, stop() {}, at: () => true, coverage: () => at[0], get isDusk() { return d; }, dusk(on) { d = on; still.src = still.dataset[on ? "night" : "day"]; } }; };
  let ink = null; try { ink = await mountInk(cv, "/tmi/img/scene/desk/", { v: root.dataset.v, dusk: night, cell: small() ? 4.4 : 5 }); } catch (e) { console.warn("ink", e); }
  if (!ink) ink = plain(); else cv.addEventListener("inklost", () => { ink = plain(); layout(); }, { once: true });
  root.classList.toggle("is-dusk", ink.isDusk);

  const girls = (small() ? [lead, ...MAIN.filter((w) => w !== lead).slice(0, 2)] : MAIN).map((who) => new Girl(who, { parent: stage, bw: true, label: T.girl.replace("{name}", DATA.names[who]) }));
  for (const g of girls) { g.roof = 8; g.shun = () => small() ? null : copy.querySelector(".cta").getBoundingClientRect(); }      // 坐在显示器上说话时，气泡不顶到导航条底下去；也别挡下载按钮
  const G = Object.fromEntries(girls.map((g) => [g.who, g]));

  function layout(first) {
    const r = root.getBoundingClientRect(); W = r.width; H = small() ? view.clientHeight : r.height;
    stage.style.top = sfx.style.top = `${small() ? view.offsetTop + view.clientTop : 0}px`;
    const old = { k, ox, oy };
    if (small()) { k = Math.max(W / 700, H / 760); ox = Math.min(0, Math.max(W - IMG[0] * k, W / 2 - 1130 * k)); }
    else { k = Math.max(W / IMG[0], H / (IMG[1] - 34)); ox = Math.min(0, (W - IMG[0] * k) * .52); }
    oy = H - (IMG[1] - (small() ? 0 : 34)) * k;
    ink.resize(W, H); ink.fit({ x: ox, y: oy, w: IMG[0] * k, h: IMG[1] * k });
    Object.assign(world, { left: 0, right: W, floor: oy + FLOOR * k, ground: { id: "desk", x: W / 2, hw: W, y: oy + FLOOR * k } });
    const room = 100 * k;      // 她坐上去要整个人都在画面里，不然这个地方就不算
    world.ledges = SPOTS.map((s) => { const [x, y] = px(s.x, s.y); return { ...s, x, y, hw: s.hw * k }; }).filter((l) => l.x + l.hw * .7 > room && l.x - l.hw * .7 < W - room);
    const s0 = stage.getBoundingClientRect(); for (const [id, act] of [["narr", "sulk"], ["cta", "stand"]]) {      // 字框和按钮也站得住人
      const b = copy.querySelector(`.${id}`).getBoundingClientRect(); world.ledges.push({ id, act, ui: true, x: b.left - s0.left + b.width / 2, y: b.top - s0.top + 1, hw: b.width / 2 - 8, h: b.height });
    }
    // 窗口矮的时候，软垫、书堆就在下载按钮底下。坐上去会挡住按钮的地方记个 under：拎她上去可以，她自己不往那儿去，睡着的也挪开
    const boxes = world.ledges.filter((l) => l.ui), dl = boxes.find((l) => l.id === "cta"), tall = k * (small() ? .94 : .84) * 240, covers = (x, y, high) => !small() && boxes.some((b) => y > b.y && y - high < b.y + b.h && Math.abs(x - b.x) < b.hw + 66 * k);
    for (const l of world.ledges) l.under = !l.ui && covers(l.x, l.y, l.act === "nap" ? 150 * k + 42 : tall);
    world.near = covers(dl.x, world.floor, tall) ? dl.x + dl.hw + 78 * k : 0;      // 桌面上走，左边最远走到哪儿
    for (const g of girls) if (g.ledge) g.ledge = g.ledge.id === "desk" ? world.ground : world.ledges.find((l) => l.id === g.ledge.id) || g.ledge;
    const [sx, sy] = px(SCREEN[0], SCREEN[1]); Object.assign(screen.style, { left: `${sx}px`, top: `${sy}px`, width: `${SCREEN[2] * k}px`, height: `${SCREEN[3] * k}px`, fontSize: `${Math.max(12, 19 * k)}px` });
    for (const b of root.querySelectorAll("[data-spot]")) { const [x, y, w, h] = b.dataset.spot.split(" ").map(Number), [a, c] = px(x, y); Object.assign(b.style, { left: `${a}px`, top: `${c}px`, width: `${w * k}px`, height: `${h * k}px` }); }
    for (const g of girls) {
      g.unit = k * (small() ? .94 : .84);
      if (!first && g.y) { g.x = ox + (g.x - old.ox) / old.k * k; g.y = oy + (g.y - old.oy) / old.k * k; g.dim = g.dim && { ...g.dim }; if (g.state === "act") g.x = inside(g, g.x); if (!awake.has(g.who)) { put(g); continue; } }
      g.place();
    }
  }
  // 窗口窄的时候画的两边裁掉了，坐在边上的往里挪，整个人都看得见
  const inside = (g, x) => { const half = (small() ? 108 : 118) * g.unit + (small() ? 2 : 6); return Math.max(half, Math.min(W - half, x)); };
  // 矮屏上显示器顶着标题，睡着的那位就趴键盘；软垫顶着下载按钮，就下来靠着软垫睡
  // 哈吉米没有自己的位子：谁掉下来了，她就睡谁的
  function put(g) {
    let [x, where] = g.who === first0 ? !small() && HOME[g.who] || [small() ? FALL_S : FALL, "desk"] : small() ? HOME_S[girls.filter((o) => o.who !== first0).indexOf(g)] : HOME[g.who] || (calm.matches ? [FALL, "desk"] : HOME[first0]);
    if (small() && where === "monitor" && H < 430) [x, where] = [950, "keys"]; if (world.ledges.some((s) => s.id === where && s.under)) where = "desk"; let l = world.ledges.find((s) => s.id === where) || world.ground; g.x = inside(g, px(x, 0)[0]); if (l !== world.ground && Math.abs(g.x - l.x) > l.hw) l = world.ground; g.y = l.y; g.ledge = l; g.place(); }

  // ── 颜色跟着她 ──
  const awake = new Set();
  function setLead(who) {
    lead = who; remember(who); const [c, t] = DATA.tones[who];
    document.documentElement.style.setProperty("--her", c); document.documentElement.style.setProperty("--her-text", t); ink.color(c);
    root.dispatchEvent(new CustomEvent("lead", { bubbles: true, detail: { who } }));
    for (const g of girls) g.el.style.zIndex = g.who === who ? 6 : 4;
  }
  function wake(g, quiet) {
    if (awake.has(g.who)) return; awake.add(g.who); g.color(true); if (quiet) return;
    g.do("poke", { then: () => settle(g) }); setTimeout(() => { if (g.state === "act") talk(g, T.say[g.who].first); }, Math.max(0, busyTalk - performance.now()) + 200);
  }
  const paint = (g, r, opt) => { const [u, v] = ink.toUv(g.x, g.y - g.tall * .1); ink.splash(u, v, r, opt); g.wet = [u, v]; };
  const drag = (g, r, opt) => { const [u, v] = ink.toUv(g.x, g.y - g.tall * .42); g.wet ||= [u, v]; const [a, b] = g.wet; if (Math.hypot(u - a, v - b) < .012) return; ink.stroke(a, b, u, v, r, opt); g.wet = [u, v]; };
  function boom(name, x, y, size, tilt = 0) {
    if (calm.matches) return; const im = new Image(); im.src = `/tmi/img/sfx/${root.dataset.lang}/${name}.webp`; im.alt = "";
    im.style.cssText = `left:${x}px;top:${y}px;width:${size}px;--r:${tilt}deg`; sfx.append(im); im.addEventListener("animationend", () => im.remove());
  }

  // ── 落在哪儿，做什么 ──
  let busyTalk = 0;                                       // 一次只有一个人说话
  const talk = (g, text, ms) => { hint.classList.remove("on"); for (const o of girls) if (o !== g) o.say(""); g.say(text, ms); busyTalk = performance.now() + Math.max(ms || 3200, text.length * 170); };
  let typer = 0;
  const line = screen.appendChild(document.createElement("span")), mini = screen.appendChild(document.createElement("div")); mini.className = "desk-mini";
  function print(text, slow = 70) {
    clearInterval(typer); clearTimeout(print.off); let i = 0; screen.classList.add("is-typing");
    typer = setInterval(() => { i++; line.textContent = `> ${text.slice(0, i)}▍`; if (i >= text.length) { clearInterval(typer); print.off = setTimeout(() => { screen.classList.remove("is-typing"); line.textContent = ""; }, 3800); } }, slow);
  }
  // 显示器里也是这张桌子，桌上也有她们
  const dolls = girls.map((g) => { const c = mini.appendChild(document.createElement("canvas")); return { g, c, x: c.getContext("2d"), n: -1 }; });
  function mirror() {
    if (!ink.open) return; mini.style.setProperty("--open", ink.open.toFixed(3)); const [sx, sy] = [SCREEN[0] / IMG[0], SCREEN[1] / IMG[1]], sc = ink.inner(0, 1)[1] - ink.inner(0, 0)[1];
    for (const d of dolls) {
      const { g, c } = d; if (!g.dim) continue;
      if (d.n !== g.drawn) { d.n = g.drawn; const q = Math.min(1, g.dim.w * g.unit * sc * Math.min(2, devicePixelRatio || 1) * 1.15 / g.cv.width); c.width = Math.round(g.cv.width * q); c.height = Math.round(g.cv.height * q); d.x.imageSmoothingQuality = "high"; d.x.drawImage(g.cv, 0, 0, c.width, c.height); }
      c.className = g.el.classList.contains("is-bw") ? "is-bw" : ""; c.style.zIndex = g.who === lead ? 2 : 1; c.style.visibility = g.el.style.visibility;
      const [u, v] = ink.toUv(g.x - g.ax, g.y - g.oy), [a, b] = ink.inner(u, v); c.style.width = `${g.dim.w * g.unit}px`; c.style.height = `${g.dim.h * g.unit}px`;
      c.style.transform = `translate(${(a - sx) * IMG[0] * k}px, ${(b - sy) * IMG[1] * k}px) scale(${sc}) ${`translate(${g.cv.style.transformOrigin.split(" ").slice(0, 2).join(",")}) ${g.cv.style.transform} translate(${g.cv.style.transformOrigin.split(" ").slice(0, 2).map((q) => `-${q}`).join(",")})`}`;
    }
  }
  function settle(g) {
    const id = g.ledge?.id || "desk"; clearTimeout(g.later);
    if (id === "desk") {                                    // 坐一会儿，拿出报纸看一会儿，再换个地方
      g.do("idle"); const paper = Math.random() < .6; art(g.who, "paper_a"); g.later = setTimeout(() => {
        if (!paper || g.state !== "act" || g.act?.name !== "idle") { stroll(g); return; } g.do("paper"); g.later = setTimeout(() => stroll(g), 12000 + Math.random() * 7000);
      }, (paper ? 2600 : 4200) + Math.random() * 3200); return;
    }
    const s = world.ledges.find((x) => x.id === id) || { act: "idle" };
    if (id === "monitor") g.do(g.who === "codex" ? "code" : g.who === "claude" ? "write" : "snack");
    else if (id === "keys") { g.do(g.who === "codex" ? "keys" : g.who === "claude" ? "oops" : "nap"); if (g.who === "claude") g.act.then = () => g.do("idle"); }
    else if (id === "bottle") g.do("oops"); else g.do(g.who === "codex" && id === "books" ? "think" : s.act);
  }
  // 没人理她的时候，她自己一处一处逛过去，桌子就一处一处有了颜色
  const todo = () => world.ledges.filter((l) => !l.ui && !l.under && l.id !== "bottle" && l.id !== "lamp" && !girls.some((g) => g.ledge === l)).filter((l) => { const [u, v] = ink.toUv(l.x, l.y + 24 * k); return !ink.at(u, v); });
  function roam() {
    const g = G[lead]; if (!visible || document.hidden || g.state !== "act" || performance.now() - touched < 9000) return;
    const left = todo(); if (full && Math.random() < .5) { const l = world.ledges[Math.floor(Math.random() * world.ledges.length)]; if (!l.under && l.id !== "bottle" && l.id !== "lamp" && !girls.some((o) => o.ledge === l)) { hop(g, l, l.ui ? l.x + l.hw * .82 : l.x + (Math.random() - .5) * l.hw * .8); return; } }
    if (left.length) { left.sort((a, b) => Math.abs(a.x - g.x) - Math.abs(b.x - g.x)); hop(g, left[0], left[0].x); return; }
    if (g.ledge?.id !== "desk") hop(g, world.ground, g.x + (g.x < W / 2 ? 1 : -1) * 240 * k); else if (!full && ink.coverage() > .5) finish(g);
  }
  if (!calm.matches) setInterval(roam, 6500);
  function stroll(g) {
    if (g.state !== "act" || g.ledge?.id !== "desk" || !visible || document.hidden || g.act?.name !== "idle" && g.act?.name !== "paper") return;
    // 走过去坐下的地方要离别人远一点，不然两位会叠在一起；一时找不到空位就再坐一会儿
    const lo = Math.max(world.near, inside(g, px(60, 0)[0])), hi = inside(g, px(1610, 0)[0]), at = (o) => (o.state === "walk" ? o.walk.from + o.face * o.walk.d : o.x), free = (x) => !girls.some((o) => o !== g && Math.abs(o.y - g.y) < 14 && Math.abs(at(o) - x) < 170 * g.unit);
    let x = null; for (let i = 0; i < 12 && x === null; i++) { let q = lo + Math.random() * (hi - lo); if (Math.abs(q - g.x) > 420 * k) q = g.x + Math.sign(q - g.x) * 420 * k; if (free(q)) x = q; }
    if (x === null) { g.later = setTimeout(() => stroll(g), 5000); return; } hint.classList.remove("on"); g.walkTo(x, () => settle(g));
  }
  // 那儿已经坐了人，就请她挪一挪；挪不开的就下到桌面上
  function shove(g) {
    const wide = 178 * g.unit; for (const o of girls) {
      if (o === g || o.state !== "act" || Math.abs(o.y - g.y) > 12 || Math.abs(o.x - g.x) > wide * .86) continue;
      const side = o.x >= g.x ? 1 : -1, l = o.ledge, on = l && l.id !== "desk", ok = (x) => x > wide * .4 && x < W - wide * .4 && (!on || Math.abs(x - l.x) < l.hw + wide * .2);
      const to = [g.x + side * wide, g.x - side * wide].find(ok); clearTimeout(o.later); wake(o, true); o.moved = true;
      if (to !== undefined) o.leap(on ? l : world.ground, to); else o.leap(world.ground, Math.min(W - wide * .5, Math.max(wide * .5, g.x + side * wide * 1.1)));
      return;
    }
  }
  function arrive(g) {
    g.wet = null; const id = g.ledge.id, p = Math.min(1, Math.max(.16, (g.impact - 300) / 1500)), [u, v] = ink.toUv(g.x, g.y);
    if (g.moved) { g.moved = false; ink.splash(u, v, .13, { ms: 1300 }); settle(g); return; }
    shove(g);
    wake(g, true); if (g.who !== lead) setLead(g.who);
    ink.splash(u, v, .16 + .24 * p, { ms: 1700 }); ink.wave(u, v, .35 + p * .8);
    if (p > .55) { ink.rush(u, v - .12, .5 + p * .5); boom("thud", g.x + (g.x > W * .7 ? -190 : 60) * Math.min(1, k + .1), g.y - g.tall * 1.25, (small() ? 120 : 210) * (.7 + p * .4), g.x > W * .7 ? -8 : 7); if (!calm.matches) root.animate([{ transform: "translateY(0)" }, { transform: `translateY(${7 * p}px)` }, { transform: "translateY(-3px)" }, { transform: "none" }], 260); }
    clearTimeout(g.later); if (next && !first && g.who === lead) { const to = next; next = null; g.do("idle"); g.later = setTimeout(() => hop(g, ...to), 90); return; }
    const late = first && g.impact > 1250 && act?.who === g.who ? act.land() : 0, open = () => { if (!first) return; first = false; setTimeout(() => { line.textContent = ""; ink.deep([SCREEN[0] / IMG[0], SCREEN[1] / IMG[1], SCREEN[2] / IMG[0], SCREEN[3] / IMG[1]]); }, 900); }, fresh = first;
    if (late) setTimeout(open, 640);                       // 她还晕着，显示器先亮
    if (fresh) busyTalk = performance.now() + (late || 640) + 3300;      // 第一句话留给她，旁边的醒了也先等着
    g.later = setTimeout(() => {
      if (g.state !== "act") return; const S = T.say[g.who];
      if (id === "lamp") { const on = !ink.isDusk; lamp(on); g.do("look"); talk(g, pick(on ? S.lamp : S.lampOff)); return; }
      if (id === "bottle") { spill(g); return; }
      if (id === "keys") { print(T.screen.typed[g.who], g.who === "codex" ? 60 : 110); if (!calm.matches) boom("clack", g.x + 40, g.y - g.tall - 40, small() ? 84 : 130, -6); }
      settle(g); const old = fresh && said.get(); talk(g, old && Date.now() - old.at > 6e5 ? S.back.replace("{text}", old.text) : fresh ? late && S.fall || S.first : pick(S[id]));
      open();
    }, late || (g.impact > 1250 ? 640 : 260));
    if (!full && ink.coverage() > .74) finish(g);
  }
  function lamp(on) { ink.dusk(on, LAMP); root.classList.toggle("is-dusk", on); boom("ding", px(1330, 0)[0], px(0, 150)[1], small() ? 84 : 128, 6); }
  function spill(g) {
    const [x, y] = px(778, 690); boom("splash", x - 40, y - 190 * k, small() ? 150 : 270, -4); full = false;
    ink.wash([778 / IMG[0], 700 / IMG[1]], () => { for (const o of girls) if (awake.has(o.who)) paint(o, .15); });
    if (g) { g.do("oops", { then: () => { const d = world.ground; g.leap(d, g.x + (Math.random() < .5 ? -1 : 1) * 130 * k); } }); talk(g, pick(T.say[g.who].bottle)); }
    else { const o = G[lead]; talk(o, pick(T.say[lead].bottle)); }
  }
  let full = false, first = true;
  function finish(g) {
    full = true; setTimeout(() => {
      if (!full) return; const [u, v] = ink.toUv(g.x, g.y); ink.splash(u, v, 2.4, { ms: 2600 }); ink.wave(u, v, 1.2);
      for (const o of girls) { wake(o, true); if (o.state === "act") o.do("cheer", { then: () => settle(o) }); }
      talk(g, T.say[g.who].all, 4200);
      setTimeout(() => { if (full && !ink.isDusk) { lamp(true); talk(G[lead], pick(T.say[lead].lamp)); } }, 5200);
    }, 1500);
  }

  // ── 手 ──
  let touched = 0, wet = null, act = null, next = null;    // act：掉下来时的那点小意外；next：她还在半空，你又点了别处
  const rings = new Rings(stage);
  for (const g of girls) {
    grabbable(g, {
      toLocal: (x, y) => { const r = stage.getBoundingClientRect(); return [x - r.left, y - r.top]; },
      onNear(press) { if (press) { go(); return; } if (first || !awake.has(g.who) || performance.now() - (g.saw || 0) < 4000) return; const was = g.act?.name; if (g.notice(() => was === "paper" ? g.do("paper") : settle(g))) g.saw = performance.now(); },
      onLift() { touched = performance.now(); next = null; rings.show(world); go(); g.wet = null; if (act?.who === g.who) act.stop(); clearTimeout(g.later); hint.classList.remove("on"); root.classList.add("is-lifting"); wake(g, true); if (g.who !== lead) setLead(g.who); if (Math.random() < .75) talk(g, pick(T.say[g.who].lift)); },
      onDrop() { rings.hide(); touched = performance.now() + 11000; root.classList.remove("is-lifting"); if (Math.hypot(g.vx, g.vy) > 1100) boom("whoosh", g.x - Math.sign(g.vx) * 150, g.y - g.tall, small() ? 120 : 190, g.vx > 0 ? 4 : -4); },
      onTap() { touched = performance.now(); hint.classList.remove("on"); if (!awake.has(g.who)) { paint(g, .24); wake(g); setLead(g.who); return; } setLead(g.who); if (g.state === "act" || g.state === "walk") { g.walk = null; clearTimeout(g.later); g.do("poke", { then: () => settle(g) }); talk(g, pick(T.say[g.who].poke)); paint(g, .14); } },
    });
    g.el.addEventListener("keydown", (e) => {
      const dir = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (dir && g.state === "act") { e.preventDefault(); const all = [...world.ledges, { ...world.ground, x: px(640, 0)[0] }].sort((a, b) => a.x - b.x); const i = all.findIndex((l) => l.id === g.ledge?.id); const to = all[(i + dir + all.length) % all.length]; hop(g, to, to.x); }
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); wake(g, true); setLead(g.who); g.do("wave", { then: () => settle(g) }); talk(g, pick(T.say[g.who].poke)); paint(g, .2); }
    });
  }
  function hop(g, ledge, x) { x = inside(g, x); clearTimeout(g.later); g.wet = null; hint.classList.remove("on"); g.leap(ledge.id === "desk" ? world.ground : world.ledges.find((l) => l.id === ledge.id), x); }
  // 点桌上哪儿，她就跳过去；鼠标划过的地方会湿一下，过会儿干掉
  root.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || root.classList.contains("is-lifting")) return;
    const r = stage.getBoundingClientRect(), [u, v] = ink.toUv(e.clientX - r.left, e.clientY - r.top), t = performance.now(), [a, b, at] = wet || [u, v, 0];
    if (t - at < 24 || Math.hypot(u - a, v - b) < .006) return; if (t - at < 220) ink.stroke(a, b, u, v, .058, { keep: false, ms: 420 }); wet = [u, v, t];
  }, { passive: true });
  view.addEventListener("click", (e) => {
    if (e.target.closest("button")) return; const g = G[lead]; if (g.state === "held" || first && g.state !== "act") return;
    const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = world.ground, d = Math.abs(y - world.floor) + 60; for (const l of world.ledges) { const q = Math.hypot(Math.max(0, Math.abs(x - l.x) - l.hw), y - l.y + 40); if (q < d) { d = q; best = l; } }
    touched = performance.now(); hint.classList.remove("on"); const to = [best, best.id === "desk" ? x : Math.max(best.x - best.hw * .6, Math.min(best.x + best.hw * .6, x))];
    if (g.state === "air") { next = to; const [u, v] = ink.toUv(to[1], best.y); ink.wave(u, v, .3); return; } next = null; hop(g, ...to);
  });
  root.querySelector("[data-lamp]")?.addEventListener("click", () => { const on = !ink.isDusk; lamp(on); talk(G[lead], pick(on ? T.say[lead].lamp : T.say[lead].lampOff)); });
  root.querySelector("[data-bottle]")?.addEventListener("click", () => spill());

  // ── 转起来 ──
  let raf = 0, last = 0, visible = true;
  let slow = 0;
  function loop(t) {
    raf = 0; const dt = Math.min(.04, (t - (last || t)) / 1000); last = t; act?.tick(dt);
    for (const g of girls) for (const ev of g.tick(dt, world)) {
      if (ev === "land") arrive(g);
      else if (ev === "step") paint(g, .07, { ms: 700 });
      else if (ev === "slid") shove(g);
      else if (ev === "bonk") { const [u, v] = ink.toUv(g.x, g.y - g.tall * .5); ink.splash(u, v, .2); ink.wave(u, v, .5); }
    }
    for (const g of girls) { if (g.state === "air" || g.state === "held") drag(g, g.state === "held" ? .085 : .06, { ms: 900 }); if (g.state === "held") rings.aim(g, world); }
    for (const g of girls) if (!awake.has(g.who) && begun && g.state === "act") { const [u, v] = ink.toUv(g.x, g.y - g.tall * .3); if (ink.at(u, v)) wake(g); }
    mirror(); if (!visible || document.hidden) { last = 0; return; }
    const hot = girls.some((g) => g.moving) || ink.open > 0 && ink.open < 1 || act?.on;
    if (hot) raf = requestAnimationFrame(loop); else { raf = -1; slow = setTimeout(() => { last = performance.now() - 34; raf = requestAnimationFrame(loop); }, 66); }
  }
  let begun = false, g0 = G[lead];
  root.addEventListener("lead", (e) => { g0 = G[e.detail.who]; });
  addEventListener("lead", (e) => {                         // 在下面换了人，回到桌上也是那位。手机上桌子只摆得下三位，她不在桌上就跟一位换
    const w = e.detail.who; if (e.target !== window || w === lead) return;
    if (!G[w]) { const o = girls.find((g) => g.who !== lead && !awake.has(g.who)) || girls.find((g) => g.who !== lead); delete G[o.who]; awake.delete(o.who); clearTimeout(o.later); o.say(""); o.become(w); G[w] = o; wake(o, true); }
    setLead(w);
  });
  const go = () => { if (raf === -1) { clearTimeout(slow); raf = 0; } if (!raf && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? (ink.start(), go()) : ink.stop(); }, { rootMargin: "60px" }).observe(root);
  document.addEventListener("visibilitychange", go);
  function aim() {      // 提示条不压着左边的字框和按钮，往右让，尖儿还指着她
    const half = hint.offsetWidth / 2 + 8, y = g0.y - g0.tall - 24, by = small() ? [] : world.ledges.filter((l) => l.ui && l.y < y + 8 && l.y + l.h > y - hint.offsetHeight - 8).map((l) => l.x + l.hw + 10 + half);
    const x = Math.max(half, Math.min(W - half, g0.x + half - 34, Math.max(g0.x, ...by))); hint.style.left = `${x}px`; hint.style.top = `${y}px`; hint.style.setProperty("--tip", `${g0.x - x}px`);
  }
  let rt = 0; addEventListener("resize", () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => { act?.off(); layout(); if (hint.classList.contains("on")) aim(); }); });

  if (location.hash === "#lab") window.lab = { arrive, hop, girls, G, world, ink, layout, finish, spill, lamp };
  layout(true); setLead(lead);
  const others = girls.filter((g) => g !== g0);
  for (const g of others) { put(g); g.do("nap"); }
  line.textContent = T.screen.hello; root.classList.add("is-live");
  g0.el.style.visibility = "hidden";
  await Promise.all(["fly", "land", "idle", "wave", "lift", "tuck"].map((f) => art(lead, f)));
  ink.start(); go();
  if (calm.matches) { g0.el.style.visibility = ""; put(g0); ink.deep([SCREEN[0] / IMG[0], SCREEN[1] / IMG[1], SCREEN[2] / IMG[0], SCREEN[3] / IMG[1]]); for (const g of girls) wake(g, true); ink.all(1); begun = true; root.classList.add("is-in"); return; }
  setTimeout(() => {                                         // 她掉下来
    g0.x = small() ? px(FALL_S, 0)[0] : Math.max(px(FALL, 0)[0], 380 * g0.unit); g0.y = Math.min(-30, 40 - stage.getBoundingClientRect().top); g0.el.style.visibility = ""; begun = true; wake(g0, true); g0.launch(20, 260); g0.goal = world.ground; act = mishap(g0, stage);
    boom("whoosh", g0.x + 30, 60, small() ? 120 : 190, 78);
    setTimeout(() => root.classList.add("is-in"), 620);
    const nudge = () => {      // 等她落地坐好、旁边也没人在说话了再提示；贴着屏幕边时往里挪，尖儿还指着她
      if (touched || g0.state === "held") return; if (g0.state !== "act" || girls.some((g) => !g.bubble.hidden)) { setTimeout(nudge, 900); return; }
      aim(); hint.classList.add("on");
    };
    setTimeout(nudge, act ? 8800 : 5400);
  }, 700);
}

const root = document.querySelector("[data-desk]");
if (root) start(root, JSON.parse(root.querySelector("[data-copy]").textContent));
