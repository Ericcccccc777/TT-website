// 角色页：挑一件事，她们先后接话；下面两位搭一段小剧场。
import { calm, art, DATA } from "./girl.js?v=fcabea8e00e0";
import { put, wake, acting } from "./stage.js?v=fcabea8e00e0";
import { print } from "./print.js?v=fcabea8e00e0";

const trio = document.querySelector("[data-trio]");
if (trio) {
  const T = JSON.parse(trio.querySelector("[data-copy]").textContent), chips = [...trio.querySelectorAll(".slip")], mates = [...trio.querySelectorAll(".mate")]; let run = 0, touched = false, at = -1;
  const cast = Object.fromEntries(mates.map((m) => [m.dataset.who, put(m.querySelector(".mate-stage"), m.dataset.who, { act: "stand", tall: .66, foot: 26, bw: true })]));
  const order = Object.keys(cast); order.forEach((w, n) => { const g = cast[w].g; g.do("idle"); if (n > 1 && g.face > 0) g.face = -1; });      // 右边两位朝里坐
  function play(i) {
    const id = ++run, e = T.events[i]; at = i; chips.forEach((c, j) => c.setAttribute("aria-pressed", String(i === j))); for (const w in cast) { cast[w].g.say(""); print(cast[w].g); }
    order.forEach((w, n) => { for (const q of e[w].f) art(w, q.split(":")[0]); setTimeout(() => {
      if (id !== run) return; const g = cast[w].g; g.color(true); mates[n].classList.add("is-lit"); print(g, e[w].shot); g.do(acting(e[w])); g.sx = .82; g.sy = 1.18; setTimeout(() => { if (id === run) g.say(e[w].say, 9e5); }, calm.matches ? 0 : 420); wake();
    }, calm.matches ? 0 : 160 + n * 760); });
  }
  chips.forEach((c, i) => c.addEventListener("click", () => { touched = true; play(i); }));
  mates.forEach((m) => m.querySelector(".mate-stage").addEventListener("click", () => { touched = true; play((at + 1) % T.events.length); }));
  new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); setTimeout(() => { if (!touched) play(0); }, 900); } }, { threshold: .3 }).observe(trio.querySelector(".trio"));
}

const show = document.querySelector("[data-play]");
if (show) {
  const plays = JSON.parse(show.querySelector("[data-copy]").textContent), row = show.querySelector(".play"), more = show.querySelector(".play-more"); let n = -1, run = 0, on = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, calm.matches ? 0 : ms));
  async function next() {
    const id = ++run; n = (n + 1) % plays.length; const beats = plays[n]; on.forEach((s) => s.off()); on = []; row.replaceChildren(); row.dataset.n = beats.length;
    const boxes = beats.map((b) => { const k = document.createElement("div"); k.className = "play-koma"; const [c, ct] = DATA.tones[b.who]; k.style.setProperty("--c", c); k.style.setProperty("--ct", ct); row.append(k); return k; });
    for (const b of beats) for (const f of b.f) art(b.who, f);
    for (let i = 0; i < beats.length; i++) {
      await wait(i ? 1500 : 200); if (id !== run) return; const b = beats[i], len = 1500, cuts = [0, ...b.at.map((x) => x * len), len], f = b.f.map((x, j) => [x, j === b.f.length - 1 ? 9e8 : Math.max(90, cuts[j + 1] - cuts[j])]);
      boxes[i].classList.add("is-on"); const s = put(boxes[i], b.who, { act: { f }, tall: .62, foot: 18, x: .5 }); s.g.sx = .8; s.g.sy = 1.2; on.push(s); wake(); setTimeout(() => { if (id === run) s.g.say(b.say, 9e6); }, calm.matches ? 0 : 380);
    }
  }
  more.addEventListener("click", next);
  new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); next(); } }, { threshold: .4 }).observe(row);
}
