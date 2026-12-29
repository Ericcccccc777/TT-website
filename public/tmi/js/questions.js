// 问她：打几个字，她翻书，留下对得上的那几条；只剩一条就直接翻开。
import { put } from "./stage.js?v=fcabea8e00e0";
import { DATA } from "./girl.js?v=fcabea8e00e0";

const box = document.querySelector("[data-ask]"), T = JSON.parse(box.querySelector("[data-copy]").textContent), input = box.querySelector("input"), items = [...box.querySelectorAll(".faq details")], status = box.querySelector("[data-no-match]"), side = box.querySelector(".ask-side");
let lead = "claude"; try { lead = localStorage.getItem("pet") || lead; } catch { /* 无痕窗口 */ } if (!DATA.frames?.[lead]) lead = "claude";
const her = put(side, lead, { act: "read", tall: .74, x: .5, foot: 14, max: 1.5 }), REST = { claude: "read", codex: "surf", deepseek: "snack" }[lead]; her.g.do(REST); her.g.face = -1; her.g.place();
const flat = (s) => s.toLowerCase().replace(/[\s，。？！、：；“”‘’"'?!.,;:()（）「」]+/g, " ").trim(), book = items.map((el) => ({ el, q: flat(el.querySelector("summary").textContent), all: flat(el.textContent) }));
/** 整串找得到算中；中文找不到整串时，两字两字地比，六成对得上也算。 */
function score(b, term) {
  const words = term.split(" ").filter(Boolean); if (words.every((w) => b.all.includes(w))) return words.every((w) => b.q.includes(w)) ? 3 : 2;
  const s = term.replaceAll(" ", ""), pairs = [...s].slice(1).map((c, i) => s[i] + c); if (!/[^\x00-\x7f]/.test(s) || pairs.length < 2) return 0; const hit = pairs.filter((p) => b.q.includes(p)).length / pairs.length; return hit >= .5 ? 1 + hit * .5 : 0;
}
let timer = 0, turn = 0;
function find() {
  const term = flat(input.value), got = book.map((b) => [b, term ? score(b, term) : 1]), best = Math.max(...got.map((g) => g[1])), hits = got.filter(([, n]) => n > 0 && (best < 2 || n >= 2)); for (const [b] of got) b.el.hidden = !hits.some(([h]) => h === b);
  const say = !term ? T.all.replace("{n}", items.length) : !hits.length ? T.none : hits.length === 1 ? T.one : T.found.replace("{n}", hits.length); status.textContent = say; if (term) for (const b of book) b.el.open = hits.length === 1 && b === hits[0][0];
  const my = ++turn, back = () => my === turn && her.g.do(REST); her.g.say(say, 2600); her.g.do(!term ? REST : hits.length ? { f: [["show", 1500], ["happy", 900]] } : { f: [["oops", 1300], ["look", 1300]] }, term ? { then: back } : {});
}
input.addEventListener("input", () => { clearTimeout(timer); her.g.do("read"); timer = setTimeout(find, 420); });
for (const b of box.querySelectorAll("[data-q]")) b.addEventListener("click", () => { input.value = b.dataset.q; find(); });
for (const el of items) el.addEventListener("toggle", () => { if (el.open && document.activeElement === el.querySelector("summary")) { const my = ++turn; her.g.do({ f: [["glance_back", 1200], ["poke", 700]] }, { then: () => my === turn && her.g.do(REST) }); } });
