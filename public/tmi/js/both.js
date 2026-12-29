// 账号页。上面：两台电脑各记各的，落在同一本账上，两边屏幕上的余额一起变。下面：照着登一遍。
import { put, wake } from "./stage.js?v=fcabea8e00e0";
import { calm } from "./girl.js?v=fcabea8e00e0";
import { bigNum } from "./format.js?v=fcabea8e00e0";

const read = (el) => JSON.parse(el.querySelector(":scope > [data-copy]").textContent), wait = (ms) => new Promise((r) => setTimeout(r, calm.matches ? Math.min(120, ms) : ms));

const box = document.querySelector("[data-both]");
if (box) {
  const T = read(box), W = 1e4, PRICE = 1000 * W, GIFT = 1000 * W, uses = [120, 340, 90, 260, 480, 150, 700].map((n) => n * W), list = box.querySelector("[data-lines]"), inner = box.querySelector(".both-in"), buy = box.querySelector("[data-buy]"), gift = box.querySelector("[data-gift]"), f = (n) => bigNum(n, T.lang);
  let total = 0, given = 0, spent = 0, k = 0, owned = false, touched = false, talk = 0; const left = () => total + given - spent;
  const keys = [...box.querySelectorAll("[data-use]")], homes = box.querySelectorAll(".pc-home");
  const girls = { mac: put(box.querySelector('[data-pc="mac"] .pc-girl'), "claude", { tall: .8, x: .66, foot: 5, max: 1.2 }), win: put(box.querySelector('[data-pc="win"] .pc-girl'), "codex", { tall: .8, x: .36, foot: 5, max: 1.2 }) };
  const act = (id, name, line) => { const g = girls[id].g; g.do(name === "work" ? { f: id === "mac" ? [["write_a", 260], ["write_b", 260], ["write_a", 260], ["write_b", 260], ["happy", 700]] : [["type_a", 170], ["type_b", 170], ["type_a", 170], ["type_b", 170], ["happy", 700]] } : name, { then: () => g.do("idle") }); if (line) g.say(line, 2100); wake(); };
  const label = () => keys.forEach((b) => { b.firstElementChild.textContent = T.use.replace("{n}", f(uses[k % uses.length])); });
  const show = () => { for (const el of box.querySelectorAll('[data-show="total"]')) el.textContent = f(total); for (const el of box.querySelectorAll('[data-show="left"]')) { const t = f(left()); if (el.textContent !== t) { el.textContent = t; el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); } } buy.classList.toggle("is-ready", !owned && left() >= PRICE); };
  function line(id, n) { list.querySelector(".empty")?.remove(); const li = document.createElement("li"), a = document.createElement("span"), b = document.createElement("b"); a.textContent = T.lines[id]; b.className = "num"; b.textContent = `${n < 0 ? "−" : "+"}${f(Math.abs(n))}`; li.className = `by-${id}`; li.append(a, b); list.append(li); while (list.children.length > 6) list.firstElementChild.remove(); show(); }
  async function fly(from, text) {
    if (calm.matches) return; const c = document.createElement("i"), r = inner.getBoundingClientRect(), a = from.getBoundingClientRect(), q = (list.lastElementChild || list).getBoundingClientRect(); c.className = "chip num"; c.textContent = text; inner.append(c); const p = [a.left - r.left + a.width / 2, a.top - r.top + a.height / 2], z = [q.right - r.left - 60, Math.min(q.bottom, list.getBoundingClientRect().bottom - 20) - r.top], m = [(p[0] + z[0]) / 2, Math.min(p[1], z[1]) - 70];
    const at = (x, y, s, rot) => ({ transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rot}deg) scale(${s})` }); await c.animate([at(...p, .7, 0), at(...m, 1.25, -9), at(...z, .8, 0)], { duration: 520, easing: "cubic-bezier(.4, 0, .5, 1)" }).finished.catch(() => {}); c.remove();
  }
  async function use(id) { const n = uses[k++ % uses.length]; label(); act(id, "work", n >= 400 * W ? T.say.big : talk++ % 3 === 0 ? T.say.use[(talk / 3 | 0) % T.say.use.length] : ""); await fly(box.querySelector(`[data-use="${id}"]`), `+${f(n)}`); total += n; line(id, n); }
  for (const b of keys) b.addEventListener("click", () => { touched = true; use(b.dataset.use); });
  gift.addEventListener("click", async () => { touched = true; act("mac", "happy", T.say.gift); await fly(gift, `+${f(GIFT)}`); given += GIFT; line("gift", GIFT); });
  buy.addEventListener("click", async () => {
    touched = true; if (owned) { act("win", "happy", T.owned); return; }
    if (left() < PRICE) { act("mac", "sulk", T.say.poor); buy.classList.remove("no"); void buy.offsetWidth; buy.classList.add("no"); return; }
    owned = true; spent += PRICE; line("buy", -PRICE); homes.forEach((h) => { h.hidden = false; }); act("mac", "cheer", T.say.buy); act("win", "cheer", "");
  });
  label(); show();
  new IntersectionObserver((es, io) => { if (!es[0].isIntersecting) return; io.disconnect(); setTimeout(() => { if (!touched) use("mac"); }, 1300); setTimeout(() => { if (!touched) use("win"); }, 2900); }, { threshold: .3 }).observe(inner);
}

const sign = document.querySelector("[data-sign]");
if (sign) {
  const T = read(sign), panes = [...sign.querySelectorAll("[data-pane]")], steps = [...sign.querySelectorAll(".sign-in > ol > li")], letter = sign.querySelector("[data-letter]"), cells = [...sign.querySelectorAll(".cells input")], login = sign.querySelector("[data-login]"), send = sign.querySelector("[data-send]"), note = sign.querySelector(".sign-note"), CODE = [...T.digits]; let at = 0;
  const tell = (t) => { note.hidden = !t; note.textContent = t; }, step = (n) => { at = n; steps.forEach((li, i) => li.classList.toggle("is-on", i === n)); panes.forEach((p, i) => { p.hidden = i !== n; }); };
  const check = () => { const v = cells.map((c) => c.value).join(""); login.disabled = v !== T.digits; if (v.length === 6 && login.disabled) { const b = cells[0].parentElement; b.classList.remove("no"); void b.offsetWidth; b.classList.add("no"); } };
  send.addEventListener("click", async () => { step(1); await wait(500); letter.hidden = false; letter.className = "letter is-in"; tell(T.mail); });
  letter.addEventListener("click", async () => {
    if (letter.classList.contains("is-open")) return; letter.classList.add("is-open"); tell(""); await wait(1750); letter.classList.add("is-out"); await wait(420);
    for (let i = 0; i < 6; i++) { if (at !== 1) return; cells[i].value = CODE[i]; cells[i].classList.remove("hit"); void cells[i].offsetWidth; cells[i].classList.add("hit"); await wait(130); } check(); tell(T.type.replace("{code}", T.digits)); login.classList.add("is-ready"); });
  cells.forEach((c, i) => { c.addEventListener("input", () => { c.value = c.value.replace(/\D/g, "").slice(-1); if (c.value) cells[i + 1]?.focus(); check(); }); c.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !c.value) cells[i - 1]?.focus(); }); c.addEventListener("focus", () => c.select()); c.addEventListener("paste", (e) => { const v = (e.clipboardData?.getData("text") || "").replace(/\D/g, "").slice(0, 6); if (v.length < 2) return; e.preventDefault(); [...v].forEach((d, j) => { if (cells[j]) cells[j].value = d; }); check(); }); });
  login.addEventListener("click", () => { step(2); letter.hidden = true; note.hidden = false; note.textContent = T.done; const b = document.createElement("button"); b.type = "button"; b.className = "lnk again"; b.textContent = T.again; b.addEventListener("click", () => { step(0); tell(""); letter.className = "letter"; letter.hidden = true; login.disabled = true; login.classList.remove("is-ready"); cells.forEach((c) => { c.value = ""; }); }); note.append(document.createElement("br"), b); });
}

// 从外面带着 #id 来的，直接翻开那一条
const open = () => { const d = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d?.tagName === "DETAILS") { d.open = true; d.scrollIntoView({ block: "start" }); } }; addEventListener("hashchange", open); setTimeout(open, 60);
