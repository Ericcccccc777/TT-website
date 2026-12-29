// ∞：App「成长」窗口里的同一个引擎（ring3.js）。你说的那句会从输入框飞进去。
import * as her from "./her.js?v=fcabea8e00e0";
import * as said from "./said.js?v=fcabea8e00e0";
import { calm } from "./girl.js?v=fcabea8e00e0";

const box = document.querySelector("[data-memory]");
if (box) {
  const T = JSON.parse(box.querySelector("[data-copy]").textContent), cv = box.querySelector("canvas"), stage = box.querySelector(".ring"), form = box.querySelector("form"), input = form.elements.line, out = box.querySelector(".told"), text = out.querySelector("p"), wipe = out.querySelector("button");
  let ring = null, on = false, mine = said.get()?.text || "", level = 1;
  const streams = () => { const s = structuredClone(T.streams); for (const k in s) s[k] = s[k].map((r, i) => [r[0], r[1], `${k}${i}`]); if (mine) s.long.unshift(["", mine, "mine"]); return s; };
  const show = (grow) => { RING3.styleStage(stage, her.lead()); ring.show({ who: her.lead(), streams: streams(), axes: { talk: 5200 + level * 900, mem: 210 + level * 40, firm: 34 + level, think: 460, read: 260, draw: 40, days: 260 }, growMs: grow }); };
  function load() {
    const s = document.createElement("script"); s.src = box.dataset.ring; s.onload = () => {
      try { ring = RING3.mount(cv, { ambient: true, hover: true }); } catch (e) { console.warn("ring", e); } if (!ring) { box.classList.add("no-ring"); return; }
      show(calm.matches ? 1 : 2400); ring.active(on); box.classList.add("is-live"); if (mine) tell(mine, true);
    }; document.head.append(s);
  }
  // 滚轮留给页面；放大在 App 里再玩
  stage.addEventListener("wheel", (e) => e.stopPropagation(), { capture: true, passive: true });
  new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); load(); } }, { rootMargin: "900px" }).observe(box);
  new IntersectionObserver(([e]) => { on = e.isIntersecting; ring?.active(on); }, { rootMargin: "80px" }).observe(stage);
  addEventListener("lead", () => { if (ring) show(900); if (mine && !out.hidden) text.textContent = T.got[her.lead()].replace("{text}", mine); });

  function tell(line, quiet) { out.hidden = false; text.textContent = T.got[her.lead()].replace("{text}", line); wipe.hidden = false; box.querySelector(".keep").hidden = false; if (!quiet) out.classList.add("is-new"); }
  form.addEventListener("submit", (e) => {
    e.preventDefault(); const line = input.value.trim().replace(/\s+/g, " ").slice(0, 40) || input.placeholder; mine = line; input.value = ""; input.blur(); said.keep(line); level++;
    const r = form.getBoundingClientRect(), c = cv.getBoundingClientRect(), from = [r.left - c.left + r.width * .4, r.top - c.top];
    const done = () => { show(1400); ring?.fx("firm", { id: "mine" }); her.tell(T.got[her.lead()].replace("{text}", line)); }; tell(line);
    if (ring) { ring.inflow({ kind: "talkU", text: line, from, onArrive: (site) => { ring.fx("new", { id: "mine", site }); done(); } }); for (let i = 0; i < 3; i++) setTimeout(() => ring.inflow({ kind: i ? "mem" : "think", text: line, from }), 260 + i * 240); }
  });
  wipe.addEventListener("click", () => { said.forget(); mine = ""; her.tell(T.forgot); text.textContent = T.forgot; wipe.hidden = true; box.querySelector(".keep").hidden = true; if (ring) { ring.fx("forget", { id: "mine" }); ring.inflow({ kind: "forget", text: "…" }); setTimeout(() => show(900), 900); } });
  let n = 0; setInterval(() => { if (on && document.activeElement !== input && !input.value) input.placeholder = T.places[++n % T.places.length]; }, 3200);
}
