// 书架：点一本，它转过来，下面翻到那一本，封面上那位也出来说一句。没画完的那本不给看。
import { put } from "./stage.js?v=fcabea8e00e0";
import { calm } from "./girl.js?v=fcabea8e00e0";

const shelf = document.querySelector("[data-shelf]"), T = JSON.parse(document.querySelector("[data-copy]").textContent), vols = [...shelf.querySelectorAll("[data-vol]")], next = shelf.querySelector("[data-next]");
const pages = [...document.querySelectorAll(".spread")], small = matchMedia("(max-width: 759px)"), PLAY = { claude: "read", codex: "surf", deepseek: "snack" }; let her = null, turn = 0;

/** 封面上那位：桌面上坐在书架空出来的右边，手机上坐在书顶上。 */
function star(who, line) {
  if (her?.g.who !== who) {
    her?.off(); her = put(shelf, who, { act: PLAY[who] });
    her.lay = () => {
      const h = shelf.clientHeight, w = shelf.clientWidth, books = next.offsetLeft + next.offsetWidth;
      if (small.matches) { her.g.unit = .3; her.g.x = w * .84; her.g.y = h - parseFloat(getComputedStyle(vols[0]).height) + 3; }
      else { her.g.unit = Math.min(1.22, (w - books) / 300, h / 330); her.g.x = books + (w - books) * .54; her.g.y = h - 2; }
      her.g.place();
    };
    her.lay();
  }
  if (!line) return; const g = her.g, my = ++turn; g.do({ f: [["wave", 1300], ["happy", 1300]] }, { then: () => my === turn && g.do(PLAY[who]) }); g.say(line, 3000);
}
function open(id, by = true) {
  const v = vols.find((x) => x.dataset.vol === id); if (!v) return; const same = v.getAttribute("aria-expanded") === "true";
  if (!same) for (const x of vols) x.setAttribute("aria-expanded", String(x === v));
  if (!same) for (const p of pages) { const on = p.id === id; p.classList.toggle("is-on", on); p.classList.toggle("is-turn", on && !calm.matches); }
  if (by) history.replaceState(null, "", `#${id}`);
  star(T.books[id][0], by ? T.books[id][1] : "");
}
for (const v of vols) v.addEventListener("click", () => open(v.dataset.vol));
shelf.addEventListener("keydown", (e) => { const all = [...vols, next], i = all.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (i < 0 || !d) return; e.preventDefault(); all[(i + d + all.length) % all.length].focus(); });
shelf.addEventListener("transitionend", (e) => { if (e.propertyName === "width" && !her?.away) her?.lay(); });
next.addEventListener("click", () => { const g = her.g, my = ++turn; g.do({ f: [["oops", 800], ["sulk", 2000]] }, { then: () => my === turn && g.do(PLAY[g.who]) }); g.say(T.nextSay, 2600); });
const at = () => { const id = location.hash.slice(1); if (T.books[id]) open(id, false); }; addEventListener("hashchange", at);
star(T.books[vols.at(-1).dataset.vol][0], ""); at(); document.fonts?.ready.then(() => { if (!her?.away) her?.lay(); });
