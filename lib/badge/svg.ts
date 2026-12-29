import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compactTokens } from "../leaderboard-format.ts";

type Player = {
  username: string | null;
  rank: number;
  score: number;
  main_chan?: string | null;
  ring_stage?: number | null;
};

const INK = "#201e1c";
const PAPER = "#faf5eb";
const MONO = "Menlo, Consolas, 'Liberation Mono', monospace";

// TMI portraits from claude_wave, codex_cheer, deepseek_idle and gemini_cheer.
// Embed a single PNG so the README works without secondary requests. Literal
// paths let Next trace these local assets into the route's server bundle.
const cast = {
  claude: {
    name: "Claudy",
    tint: "#f59a6c",
    accent: "#b6441e",
    art: readFileSync(join(process.cwd(), "lib/badge/art/claude.png")).toString("base64"),
  },
  codex: {
    name: "Codexy",
    tint: "#b7a6f4",
    accent: "#6145b1",
    art: readFileSync(join(process.cwd(), "lib/badge/art/codex.png")).toString("base64"),
  },
  deepseek: {
    name: "BlueGiantFish",
    tint: "#829fff",
    accent: "#294cc5",
    art: readFileSync(join(process.cwd(), "lib/badge/art/deepseek.png")).toString("base64"),
  },
  gemini: {
    name: "Hajimi",
    tint: "#ffbec5",
    accent: "#ae3755",
    art: readFileSync(join(process.cwd(), "lib/badge/art/gemini.png")).toString("base64"),
  },
  trio: {
    name: "",
    tint: "#f59a6c",
    accent: "#b6441e",
    art: readFileSync(join(process.cwd(), "lib/badge/art/trio.png")).toString("base64"),
  },
};

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// The TMI lettering, traced from the app mark. Keep the hard offset ink shadow
// and the three separate inks legible at the badge's small display size.
const wordmark = `<g transform="translate(157 12) scale(.175)" stroke-linejoin="round" stroke-linecap="round">
  <path d="M5 101L19 116L39 109L23 187L28 198L77 179L84 182L133 168L141 129L155 164L174 157L185 143L187 160L194 171L225 160L230 166L306 147L315 111L302 101L298 101L304 56L317 51L323 14L310 2L188 76L114 57Z" fill="#110f0e"/>
  <g stroke="#110f0e" stroke-width="6">
    <path fill="#28479b" d="M226 25Q303 -2 310 3L304 39L288 44Q282 73 280 102L301 99L294 137Q248 147 224 156L227 119L241 114L244 54L224 60Z"/>
    <path fill="#a6a2be" d="M103 48L155 30L172 76L195 26Q229 14 234 16L237 112L228 116L224 145L186 158L192 108L167 147L153 152L137 112L124 161L74 176Z"/>
    <path fill="#ed692e" d="M11 51Q35 40 127 24L116 70L86 78Q78 111 75 168L23 188Q26 145 43 88L3 102Q3 76 11 51Z"/>
  </g>
</g>`;

function illustration(who: keyof typeof cast) {
  const { art, tint } = cast[who];
  const frame = who === "gemini" ? 'x="-38" y="-1" width="188" height="202"' : 'width="155" height="134"';
  return `<g clip-path="url(#panel)">
    <path fill="${tint}" d="M0 0H160V136H0Z"/>
    <path fill="url(#tone)" d="M0 0H160V136H0Z"/>
    <path fill="${PAPER}" opacity=".62" d="M68 72L-5 25V13Z M68 72L24 0H37Z M68 72L80 0H95Z M68 72L144 0H160Z M68 72L157 44V56Z M68 72L155 100V110Z M68 72L111 140H92Z M68 72L8 140H-8Z M68 72L0 97V85Z M68 72L0 62V58Z"/>
    <image ${frame} xlink:href="data:image/png;base64,${art}"/>
    <g stroke="${INK}" stroke-width="1.5" fill="#fffdf5" stroke-linejoin="round">
      <path d="M24 19Q25 32 34 33Q25 35 23 47Q22 35 13 34Q22 31 24 19Z"/>
      <path d="M123 69Q123 77 130 78Q123 79 122 88Q121 79 115 79Q121 77 123 69Z"/>
      <path fill="${INK}" d="M37 17L38 21L42 22L38 23L36 28L35 23L32 22L36 21Z"/>
    </g>
    <path d="M8 68L19 75L10 65Z M8 79L17 80L8 76Z M117 26L136 12L132 20Z M125 34L143 26L140 31Z"/>
  </g>
  <path d="M155 3L124 134" stroke="${INK}" stroke-width="3"/>`;
}

// Tilted round rank stamp, with a folded ribbon over the lower rim.
function seal(rank: number | undefined, color: string) {
  const size = rank ? Math.min(39, Math.floor(138 / (String(rank).length + 1))) : 46;
  return `<g transform="translate(389 67) rotate(-8)" text-anchor="middle" fill="${color}" font-weight="900">
    <circle r="52" fill="${PAPER}" stroke="${color}" stroke-width="2.8"/>
    <circle r="47.5" fill="none" stroke="${color}" stroke-width="1"/>
    <path d="M0 -43L2 -38L8 -37L3.5 -33L5 -27L0 -30L-5 -27L-3.5 -33L-8 -37L-2 -38Z
      M-17 -38L-15 -34L-11 -34L-14 -31L-13 -27L-17 -29L-21 -26L-20 -31L-23 -33L-19 -34Z
      M17 -38L19 -34L23 -33L20 -31L21 -26L17 -29L13 -27L14 -31L11 -34L15 -34Z"/>
    <text y="${size * 0.36 - 4}" font-size="${size}" letter-spacing="-1.2">${rank ? "#" + rank : "∞"}</text>
    <path d="M-43 23H-57L-51 32L-57 41H-33L-32 30H32L33 41H57L51 32L57 23H43Z"/>
    <path d="M-44 35L-33 41V35H33V41L44 35Z" fill="${INK}"/>
    <rect x="-44" y="15" width="88" height="21" stroke="${PAPER}" stroke-width="1.4"/>
    <text y="29.5" fill="white" font-size="10.5" font-weight="700" letter-spacing=".6" ${rank ? 'textLength="76" lengthAdjust="spacingAndGlyphs"' : ""}>${rank ? "GLOBAL RANK" : "TMI"}</text>
  </g>`;
}

function growth(stage: number | null) {
  if (!stage) return '<path d="M222 29H327" stroke="#938677" stroke-width="1.2"/>';
  const bars = Array.from(
    { length: 9 },
    (_, i) =>
      `<path fill="${i < stage ? "currentColor" : "#dcd2c3"}" d="M${222 + i * 5.4} 34l3 -11h4l-3 11Z"/>`,
  ).join("");
  return `${bars}
  <path d="M287 28.5C274 11 274 46 287 28.5C300 11 300 46 287 28.5Z" fill="none" stroke="${INK}" stroke-width="2.2"/>
  <text x="302" y="33.5" font-size="14" font-family="${MONO}" font-weight="700">${stage}/9</text>`;
}

// Allow for full-width CJK glyphs and wide Latin names. Keep the full name in
// the accessible title, even if a legacy name needs to be shortened visually.
function nameText(name: string) {
  const glyphs = Array.from(new Intl.Segmenter().segment(name), (g) => g.segment);
  const visible = glyphs.length <= 16 ? glyphs : [...glyphs.slice(0, 15), "…"];
  // Estimate advances in em, allowing for platform emoji fonts. Only constrain
  // textLength for wide names that still overflow at the minimum font size.
  let width = 0;
  for (const glyph of visible) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(glyph)) width += 1.4;
    else if (/[MWmw@%]/.test(glyph)) width += 1;
    else if (/[ilI.,'! ]/.test(glyph)) width += 0.35;
    else if (/[A-Z&]/.test(glyph)) width += 0.8;
    else if (/[ -~]/.test(glyph)) width += 0.64;
    else width += 1.05;
  }
  const size = Math.max(15, Math.min(26, Math.floor(178 / width)));
  const fit = width * size > 178 ? 'textLength="178" lengthAdjust="spacingAndGlyphs"' : "";
  return `<text x="149" y="${68 + Math.floor(size / 3)}" font-weight="800" font-size="${size}" ${fit} clip-path="url(#name)">${escapeXml(visible.join(""))}</text>`;
}

export function badgeSvg(player?: Player): string {
  const key = player?.main_chan;
  const who = key === "claude" || key === "codex" || key === "deepseek" || key === "gemini" ? key : "trio";
  const level = who === "gemini" ? null : player?.ring_stage;
  const stage =
    who !== "trio" && level && Number.isInteger(level) && level >= 1 && level <= 9 ? level : null;
  const accent = cast[who].accent;
  const name =
    player?.username
      ?.toWellFormed()
      .replace(/\p{Cc}|[\ufffe\uffff]/gu, "")
      .trim() || "Anonymous";
  const score = player ? compactTokens(player.score, "en") : "";
  const label = escapeXml(
    player
      ? [name, `${score} tokens`, `#${player.rank} on TMI`, cast[who].name, stage && `∞ ${stage}/9`]
          .filter(Boolean)
          .join(" · ")
      : "TMI · Token-Made Intelligence",
  );
  const stats = player
    ? `${nameText(name)}
    <path d="M147 88H325" stroke="#a3998c" stroke-dasharray="3 3"/>
    <text x="142" y="121" font-weight="900" fill="${accent}" font-size="${Math.min(32, Math.floor(171 / score.length))}" letter-spacing="-1">${score}<tspan dx="8" font-size="13.5" font-weight="700" fill="${INK}" font-family="${MONO}" letter-spacing="1.3">TOKENS</tspan></text>`
    : `<text x="150" y="77" font-size="27" font-weight="bold" font-family="Georgia,serif">Token-Made<tspan x="144" dy="30">Intelligence</tspan></text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="460" height="140" viewBox="0 0 460 140" role="img" aria-label="${label}" fill="${INK}" color="${accent}" font-family="Arial, 'Helvetica Neue', system-ui, sans-serif">
  <title>${label}</title>
  <defs>
    <pattern id="tone" patternUnits="userSpaceOnUse" width="6" height="6">
      <g opacity=".28"><circle cx="1.5" cy="1.5" r=".94"/><circle cx="4.5" cy="4.5" r=".94"/></g>
    </pattern>
    <clipPath id="panel"><path d="M3 3H155L124 134H3Z"/></clipPath>
    <clipPath id="name"><rect x="148" y="48" width="182" height="38"/></clipPath>
  </defs>
  <rect x="5" y="5" width="454" height="134"/>
  <rect x="2" y="2" width="453" height="132" fill="${PAPER}" stroke="${PAPER}" stroke-width="4"/>
  <path d="M407 3H455V134H289Z" fill="url(#tone)" opacity=".55"/>
  ${illustration(who)}
  ${wordmark}
  ${growth(stage)}
  ${stats}
  ${seal(player?.rank, accent)}
  <rect x="2.5" y="2.5" width="452" height="131" fill="none" stroke="${INK}" stroke-width="2.5"/>
</svg>`;
}
