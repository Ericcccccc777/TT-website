const one = selector => document.querySelector(selector);
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const hello = one("[data-hello]");
const say = one(".hi");
const cards = [...document.querySelectorAll("[data-companion]")];
let timer, turn = 0;
hello.hidden = false;
hello.addEventListener("click", () => {
  const card = cards[turn++ % cards.length].closest(".pal");
  say.textContent = card.querySelector("q").textContent;
  say.classList.remove("hello-on");
  requestAnimationFrame(() => say.classList.add("hello-on"));
  clearTimeout(timer);
  timer = setTimeout(() => say.classList.remove("hello-on"), 3200);
});
const tabs = [...document.querySelectorAll("[data-scene]")];
const scenes = [...document.querySelectorAll("[data-moment]")];
const player = one("[data-play]");
let current = 0, clock;
function show(index) {
  current = (index + scenes.length) % scenes.length;
  scenes.forEach((scene,i) => {
    scene.hidden = i !== current;
    tabs[i].setAttribute("aria-pressed", String(i === current));
  });
  player.textContent = clock ? player.dataset.pause : current === scenes.length-1 ? player.dataset.again : player.dataset.run;
}
function stop() {
  clearInterval(clock);
  clock = null;
  show(current);
}
function play() {
  if (clock) return stop();
  if (current === scenes.length-1) show(0);
  clock = setInterval(() => {
    show(current+1);
    if (current === scenes.length-1) stop();
  }, 5600);
  show(current);
}
player.addEventListener("click",play);
one("[data-tour-link]").addEventListener("click",() => { stop(); show(0); if (!motion.matches) play(); });
tabs.forEach((tab,i) => tab.addEventListener("click",()=> {stop();show(i);}));
document.querySelectorAll("[data-step]").forEach(b=>b.addEventListener("click",()=> {stop();show(current+Number(b.dataset.step));}));
document.addEventListener("visibilitychange",()=>{if(document.hidden) stop();});
one(".scene-tabs").hidden = one(".film-strip").hidden = false;
show(0);

const signal = one("[data-signal]");
const hint = one("[data-hint]");
const original = hint.textContent;
signal.hidden = false;
signal.addEventListener("click",()=>{
  const on = signal.parentElement.classList.toggle("lit");
  signal.setAttribute("aria-pressed",String(on));
  hint.textContent = on ? hint.dataset.hint : original;
});
