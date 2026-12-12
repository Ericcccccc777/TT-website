// 玩家页:?id=<排行榜那一行的 id>。昵称、项目说明这些是玩家自己填的字,一律 textContent。
import { rest, partners, el, fmt, avatar, region, vendorOf, COLORS, LANG, SUPABASE, STAGES, ringLabel, MAIN } from "./data.js";
import { fullNum } from "./format.js";
import { stars } from "./ring.js";

const root = document.querySelector("[data-player-page]");
const S = JSON.parse(root.dataset.strings);
const $ = (q) => root.querySelector(q);
const id = new URLSearchParams(location.search).get("id") || "";

const baseTitle = document.title;
const date = (iso) => {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleDateString(LANG === "zh" ? "zh-CN" : LANG);
};

function pageState(active) {
  for (const key of ["loading", "player", "missing", "failed"]) $(`[data-${key}]`).hidden = key !== active;
}

async function main() {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) {
    pageState("missing");
    return;
  }
  pageState("loading");
  let row;
  try {
    const { data } = await rest(`rpc/tmi_player?player_id=${id}&select=id,username,score,recent_score,region,created_at,updated_at,main_chan,ring_stage,project_name,project_desc,project_url,project_image`);
    if (!Array.isArray(data)) throw new Error("Invalid player list");
    row = data[0];
  } catch {
    pageState("failed");
    return;
  }
  if (!row) { pageState("missing"); return; }
  const name = (row.username || "").trim() || "—";
  document.title = `${name} · ${baseTitle}`;
  $("[data-name]").textContent = name;
  $("[data-total]").textContent = fmt(row.score);
  $("[data-total]").title = fullNum(row.score);
  $("[data-recent]").textContent = fmt(row.recent_score || 0);
  showProject(row);
  pageState("player");
  showMeta(row);
  showCompanion(row);
  loadModels(row.id);
}

async function rank(field, score) {
  try {
    const { total } = await rest(`leaderboard_public?select=id&${field}=gt.${Number(score) || 0}&limit=1`, { count: true });
    return Number.isSafeInteger(total) && total >= 0 ? total + 1 : null;
  } catch { return null; }
}

async function showMeta(row) {
  const [rankAll, rankRecent] = await Promise.all([rank("score", row.score),
    Number(row.recent_score) > 0 ? rank("recent_score", row.recent_score) : null]);
  const joined = row.created_at && date(row.created_at);
  $("[data-meta]").replaceChildren(...[
    region(row.region),
    rankAll ? el("span", { class: "cap", text: S.rankLifetime.replace("{n}", rankAll) }) : null,
    rankRecent ? el("span", { class: "cap", text: S.rankRecent.replace("{n}", rankRecent) }) : null,
    joined ? el("span", { text: S.joined.replace("{date}", joined) }) : null,
  ].filter(Boolean));
}

async function showCompanion(row) {
  const who = (await partners([row])).get(row.id);
  const w = who?.who || "claude";
  // 大立绘只有三位主角有(slide_a 和它的尺寸):旧版游客按用量分到小月、智狐、哈基米时,立绘和台词退回 cLAudE,
  // 下面的名牌和头像照样写分到的那一位。
  const figWho = MAIN.includes(w) ? w : "claude";
  const art = S.boxes[figWho];
  $("[data-fig]").style.setProperty("--c", COLORS[figWho]);
  $("[data-fig]").replaceChildren(el("img", { class: "fig", src: `/tmi/img/chars/${figWho}_slide_a.webp`, width: art.w, height: art.h,
    style: `--nw:${art.width};--nb:${art.below};--body-shift:${art.shift}`, alt: S.latin[figWho] }));
  const say = S.say?.[figWho];
  if (say) {
    $("[data-say]").textContent = say.replace("{total}", fmt(row.score)).replace("{recent}", fmt(row.recent_score || 0));
    $("[data-say]").hidden = false;
  }
  const partner = $("[data-partner]");
  partner.replaceChildren(avatar(w, { size: 56, lot: who?.lot }), el("div", {},
    el("small", { class: "muted", text: S.partner }),
    el("div", {}, el("b", { style: `font-family:var(--serif);font-size:22px;color:${COLORS[w]}`, text: S.latin[w] }), (S.names[w] !== S.latin[w] ? el("span", { class: "muted", text: ` ${S.names[w]}` }) : null)),
    el("small", { class: "fine", text: who?.chosen ? S.partnerChosen : who?.lot ? S.partnerLot : S.partnerBy.replace("{ai}", S.ai[w]) })));

  palace(row, w);
}

async function loadModels(rowId) {
  const box = $("[data-models]");
  box.replaceChildren(el("p", { class: "muted", text: S.common.loading }));
  try {
    const { data: models } = await rest(`rpc/tmi_player_models?player_id=${rowId}&select=provider,model,tokens&order=tokens.desc&limit=30`);
    if (!models.length) box.replaceChildren(el("p", { class: "muted", text: S.noModels }));
    else {
      const max = Math.max(1, ...models.map((m) => Number(m.tokens)));
      box.replaceChildren(...models.map((m) => el("div", { class: `ubar ${vendorOf(m.provider, m.model)}` },
        el("span", { title: m.model, text: m.model }),
        el("i", { style: `--w:${Math.max(0.5, Number(m.tokens) / max * 100).toFixed(1)}%` }),
        el("span", { class: "num", text: fmt(m.tokens) }))));
    }
  } catch {
    const retry = el("button", { class: "btn btn-sm", type: "button", text: S.common.retry });
    retry.addEventListener("click", () => loadModels(rowId));
    box.replaceChildren(el("p", { class: "muted", text: S.modelsFailed }), retry);
  }
}

function httpsAddress(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function showProject(row) {
  if ((row.project_name || "").trim()) {
    const image = httpsAddress(row.project_image);
    const address = httpsAddress(row.project_url);
    const img = image && image.origin === httpsAddress(SUPABASE)?.origin
      ? el("img", { src: image.href, width: 120, height: 120, alt: "", loading: "lazy" }) : el("span");
    const link = address ? el("a", { href: address.href, rel: "noopener nofollow ugc", target: "_blank", text: address.href.slice(8) }) : null;
    $("[data-project]").replaceChildren(el("div", { class: "panel project" }, img, el("div", {},
      el("small", { class: "muted", text: S.project }), el("h3", { style: "font-size:22px", text: row.project_name }),
      row.project_desc ? el("p", { class: "muted", text: row.project_desc }) : null, link)));
  }

}
$("[data-retry]").addEventListener("click", main);
$("[data-share]").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  try { await navigator.clipboard.writeText(location.href); button.textContent = S.copied; }
  catch { prompt(S.share, location.href); }
});

async function compareStage(who, level, note) {
  if (!["claude", "codex", "deepseek"].includes(who) || level < 6) return;
  try {
    const { total } = await rest(`leaderboard_public?select=id&main_chan=eq.${who}&ring_stage=gte.${level}&limit=1`, { count: true });
    if (!Number.isInteger(total) || total < 1) return;
    const label = LANG === "zh"
      ? `公开榜中，同一主角有 ${total} 人达到第 ${level} 阶及以上。`
      : `${total} on the public board reached stage ${level} or higher with this companion.`;
    note.append(document.createElement("br"), label);
  } catch { /* Stage details remain usable if the optional count is unavailable. */ }
}

function palace(row, w) {
  const box = $("[data-palace]");
  if (!box) return;
  const level = ringLabel(row.ring_stage) ? row.ring_stage : null;
  const canvas = box.querySelector("canvas");
  const caption = $("[data-preview-label]");
  const list = $("[data-journey]");
  const atlas = new Image();
  atlas.decoding = "async";
  let selected = level;
  function render() {
    stars(canvas, { seed: row.id, level: selected, color: COLORS[w], atlas });
    box.classList.toggle("is-empty", selected === null);
    caption.textContent = selected === level ? S.mem.tryStages : S.mem.preview + " · " + ringLabel(selected);
    list.querySelectorAll("button").forEach((button, i) => {
      button.setAttribute("aria-pressed", String(i + 1 === selected));
    });
  }
  $("[data-mem-level]").textContent = ringLabel(level) || "—";
  const note = $("[data-mem-note]");
  note.textContent = level === null ? S.mem.pending : S.mem.note;
  if (level !== null) {
    note.append(document.createElement("br"), LANG === "zh" ? "阶段由客户端同步。" : "Stage synced from the app.");
    compareStage(row.main_chan, level, note);
  }
  list.replaceChildren(...STAGES.map((name, i) => {
    const button = el("button", { type: "button" }, el("span", { text: String(i+1).padStart(2, "0") }), name);
    button.addEventListener("click", () => { selected = selected === i + 1 ? level : i + 1; render(); });
    return el("li", { class: i < level ? "reached" : "", "aria-current": i + 1 === level ? "step" : null }, button);
  }));
  render();
  new ResizeObserver(render).observe(canvas);
  atlas.onload = render;
  const who = ["claude", "codex", "deepseek"].includes(w) ? w : "claude";
  atlas.src = `/tmi/img/journey/${who}.webp?v=aurora2`;
}

main();
