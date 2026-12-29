// 「干活」：一张漫画原稿纸。派一件活，六格当场画出来；旁白框就是终端里的那一行。第五格等你点头。
import { Girl, DATA, calm, art, ready, actOf } from "./girl.js?v=fcabea8e00e0";
import * as her from "./her.js?v=fcabea8e00e0";

const box = document.querySelector("[data-work]");
if (box) {
  const T = JSON.parse(box.querySelector("[data-copy]").textContent), page = box.querySelector(".gen"), komas = [...page.querySelectorAll(".koma")], slips = [...box.querySelectorAll(".slip")];
  const lang = document.body.dataset.lang, pick = (a) => a[Math.floor(Math.random() * a.length)];
  const RATE = location.hash === "#lab" ? .3 : 1;
  let run = 0, seen = false, picked = false, girls = [], raf = 0, last = 0, state = "", at = 0;
  const small = () => innerWidth < 760;

  /** 等一会儿再演下一拍。手机上一格占半屏，你已经翻到下一格了，这一格就快点收尾，不让你对着空格子等。 */
  const sleep = (ms, id) => new Promise((ok, no) => { const late = small() && komas[at + 1]?.getBoundingClientRect().top < innerHeight * .45; setTimeout(() => id === run ? ok() : no(new Error("换活了")), calm.matches ? Math.min(ms, 60) : ms * (late ? .3 : RATE)); });
  function clear() {
    girls.forEach((g) => g.el.remove()); girls = [];
    for (const k of komas) { k.className = "koma"; k.querySelector(".koma-log").textContent = ""; const c = k.querySelector(".koma-more"); if (c) { c.className = "koma-more"; c.replaceChildren(); } k.querySelectorAll(".sfx-img").forEach((x) => x.remove()); }
  }
  // 她的头往左往右各伸多宽，从图上量。手里举着的东西不算，超过 90 就按 90
  const wide = new Map();
  function reach(who, f) {
    const key = `${who}_${f}`, im = ready(who, f), b = DATA.frames[who]?.[f]; if (wide.has(key)) return wide.get(key); if (!im || !b) return [72, 78];
    const W = 120, H = Math.round(W * im.naturalHeight / im.naturalWidth), cv = document.createElement("canvas"); cv.width = W; cv.height = H; const x = cv.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, q = b[0] / W; let top = -1, l = W, r = 0; for (let y = 0; y < H && (top < 0 || (y - top) * q < 118); y++) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] > 110) { if (top < 0) top = y; l = Math.min(l, i); r = Math.max(r, i); }
    const v = [b[3] - l * q, (r + 1) * q - b[3]].map((n) => Math.min(90, n)); wide.set(key, v); return v;
  }
  /** 一格里怎么摆：旁白贴角，她在旁白下面；状态牌、图标、气泡排在她脸旁边的空当里，谁也不压谁。 */
  function lay(k, g) {
    const s = small(), d = k.dataset, w = k.offsetWidth, h = k.offsetHeight, log = k.querySelector(".koma-log"), card = k.querySelector(".koma-more"), toR = (s ? d.ptext : d.text) === "r", low = !s && d.low !== undefined, crop = +d.crop, flip = g.face !== g.native;
    let foot = h - (s ? 9 : 16); const [l0, l1, r0, r1] = s ? [0, 0, 1, 1] : d.edge.split(" ").map(Number), edge = (a, b, y) => w * (a + (b - a) * Math.min(1, y / h)), x = w * (s ? d.px : d.x), gap = s ? 7 : 9;
    const high = Math.max(...g.uses.map((f) => DATA.frames[g.who]?.[f]?.[4] || 240)), half = Math.max(...g.uses.map((f) => reach(g.who, f)[toR === flip ? 0 : 1])), cap = Math.min(s ? .78 : 1.06, h / 318) * +(s ? d.pbig : d.big);
    k.classList.toggle("txt-l", !toR); k.classList.toggle("txt-r", toR);
    const fit = (top) => Math.min(cap, crop ? (h - top) / high / (1 - crop) : (foot - top) / high), size = (max) => { log.style.maxWidth = max ? `${max}px` : ""; const was = log.textContent; log.textContent = g.log; const r = [log.offsetWidth, log.offsetHeight, log.offsetTop, log.offsetLeft]; log.textContent = was; return r; };
    log.style.left = log.style.right = ""; let u = fit(s || low ? 12 : 58), top = 12, a, b;
    const col = (y) => { a = toR ? x + half * u + gap : edge(l0, l1, y) + 12; b = toR ? Math.min(edge(r0, r1, y), edge(r0, r1, y + 120)) - 12 : x - half * u - gap; };
    if (s) { col(0); if (toR) log.style.left = `${a}px`; const [, lh, lt] = size(b - a); top = lt + lh + 8; }      // 手机上旁白也放进空当，她在旁边站满一格
    else if (!low) { const [, lh, lt] = size(); top = lt + lh + 12; u = fit(top); }
    if (low) { const [lw, lh, , ll] = size(); if (ll + lw > x - 58 * u) { foot -= lh + 6; u = fit(12); } }      // 旁白在脚底下又伸到她那儿：她浮高一点
    if (crop) for (const u0 = u, need = s ? 150 : 128; col(top), b - a < need && u > u0 * .78;) u *= .95;      // 近景脸太大、话没处放的时候，退后一点
    g.unit = u; g.x = x; g.y = crop ? top + high * u : foot; if (low) top = Math.max(12, g.y - high * u); col(top);
    const at = g.el.style; at.setProperty("--tx", `${(toR ? a : b) - x}px`); at.setProperty("--ty", `${g.y - top}px`); at.setProperty("--room", `${b - a}px`); if (card) { card.style.left = s ? `${a}px` : ""; card.style.top = s ? `${top}px` : ""; } g.place();
  }
  async function draw(i, beat, who, id) {
    const k = komas[i], acts = [beat.act === "wait" ? "wave" : beat.act, beat.hit, beat.act === "stamp" && "cheer", beat.act === "wait" && "look"].filter(Boolean), uses = [...new Set(acts.flatMap((q) => actOf(who, q).f.map(([f]) => f)))];
    await Promise.race([Promise.all(uses.map((f) => art(who, f))), new Promise((ok) => setTimeout(ok, 1600))]); if (id !== run) throw new Error("换活了");
    const log = k.querySelector(".koma-log"), g = new Girl(who, { parent: k.querySelector(".koma-girl") }); g.el.tabIndex = -1; g.el.removeAttribute("role"); girls.push(g); g.native = g.face; g.uses = uses; g.log = beat.log; if (i === 1 || i === 4) g.face = -g.face;
    k.classList.add("is-on"); lay(k, g); let n = 0; const type = () => { if (id !== run) return; log.textContent = beat.log.slice(0, n); if (n++ < beat.log.length) setTimeout(type, calm.matches ? 0 : 16); }; type();
    g.do(acts[0]); if (beat.mark) g.setMark(beat.mark); if (beat.act === "wait") g.act.then = () => g.do("look");
    g.sx = .8; g.sy = 1.2; if (DATA.words[who]?.work && !["wait", "stamp", "sulk"].includes(beat.act)) g.status(pick(beat.act === "think" ? DATA.words[who].think : DATA.words[who].work));
    if (beat.act === "stamp") g.act.then = () => { g.do("cheer", { then: () => g.do("idle") }); };
    go(); return g;
  }
  function boom(k, name) { if (calm.matches) return; const im = new Image(); im.className = "sfx-img"; im.alt = ""; im.src = `/tmi/img/sfx/${lang}/${name}.webp`; im.style.setProperty("--r", "-7deg"); k.querySelector(".koma-girl").append(im); im.addEventListener("animationend", () => im.remove()); }

  const warm = (j) => { const who = her.lead(); for (const b of T.jobs[j].beats) for (const q of [b.act === "wait" ? "wave" : b.act, b.hit]) if (q) for (const [f] of actOf(who, q).f) art(who, f); };
  async function start(j) {
    const id = ++run, job = T.jobs[j], who = her.lead(); picked = true; her.answered(); clear(); state = "run";
    slips.forEach((s, i) => s.setAttribute("aria-pressed", String(i === j))); page.classList.add("is-busy");
    warm(j);
    try {
      for (let i = 0; i < job.beats.length; i++) {
        const b = job.beats[i]; at = i; await sleep(i ? 260 : 350, id); const g = await draw(i, b, who, id), k = komas[i];
        if (b.act === "wait") {
          const ok = await ask(k, job, id, g); await sleep(900, id); if (!ok) { const e = await draw(5, { act: "sulk", log: T.no_.log }, who, id); await sleep(500, id); e.say(T.no_[who], 6000); state = "no"; break; }
          continue;
        }
        if (b.hit) { await sleep(1500, id); g.status(""); g.do(b.hit); k.classList.add("is-hit"); if (b.sfx) boom(k, b.sfx); await sleep(300, id); }
        else if (b.sfx) { await sleep(b.act === "stamp" ? 760 : 300, id); boom(k, b.sfx); if (b.act === "stamp") k.classList.add("is-done"); }
        if (b[who]) { await sleep(b.sfx ? 800 : 700, id); g.status(""); g.say(b[who], i === 5 ? 8000 : 3000); await sleep(i === 5 ? 0 : 2100, id); } else { await sleep(1900, id); g.status(""); }
      }
      if (state !== "no") { state = "done"; if (!seen) her.call(T.callDone, there, T.tabDone, "done"); }
    } catch { return; }
    page.classList.remove("is-busy");
  }
  /** 她叫你、你点了她：漫画比屏幕高（手机上）就直接回到要你点头的那一格。 */
  const there = () => page.offsetHeight > innerHeight ? komas[at].scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" }) : back();
  const back = () => page.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: page.offsetHeight > innerHeight ? "start" : "center" });
  /** 等你点头。点完那张纸不收走：盖上章留在那儿，她扭头看着。 */
  function ask(k, job, id, g) {
    state = "ask"; const card = k.querySelector(".koma-more"), q = document.createElement("strong"), code = document.createElement("code"), row = document.createElement("span"); q.textContent = job.ask; code.textContent = job.code; card.replaceChildren(q, code, row);
    if (!seen) her.call(T.callAsk, there, T.tabAsk);
    return new Promise((ok) => { for (const [label, v] of [[T.yes, true], [T.no, false]]) { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.className = v ? "yes" : ""; b.onclick = () => { if (id !== run) return; her.answered(); state = "run"; const seal = document.createElement("em"); seal.textContent = label; row.replaceWith(seal); card.classList.add("is-sealed", v ? "is-yes" : "is-no"); g.do({ f: v ? [["happy", 1500], ["look", 9e8]] : [["look", 9e8]] }); go(); ok(v); }; row.append(b); } });
  }

  function loop(t) {
    raf = 0; const dt = Math.min(.1, (t - (last || t)) / 1000); last = t; let hot = false;
    for (const g of girls) { g.tick(dt, { ledges: [], left: 0, right: 1e4, top: -1e4, floor: 1e4 }); if (g.moving) hot = true; }
    if (seen && !document.hidden) raf = hot ? requestAnimationFrame(loop) : setTimeout(() => { raf = requestAnimationFrame(loop); }, 55); else last = 0;
  }
  const go = () => { if (!raf && seen && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } };
  slips.forEach((s, i) => s.addEventListener("click", () => { start(i); if (small()) back(); }));
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting; if (seen) { go(); if (state === "ask" || state === "done") her.answered(); }
    else if (state === "ask") her.call(T.callAsk, there, T.tabAsk);
  }, { threshold: [0, .15, .25, .35, .45, .7] }).observe(page);
  // 没人派活也自己开演：快翻到了先把图备好，第一格露出小半就动笔
  new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); warm(0); } }, { rootMargin: "900px" }).observe(page);
  new IntersectionObserver(([e], ob) => { if (!e.isIntersecting) return; ob.disconnect(); setTimeout(() => { if (!picked) start(0); }, 300); }, { threshold: .4 }).observe(komas[0]);
  document.addEventListener("visibilitychange", go);
  addEventListener("resize", () => girls.forEach((g) => { const k = g.el.closest(".koma"); if (k) lay(k, g); }));
}
