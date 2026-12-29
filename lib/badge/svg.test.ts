import assert from "node:assert/strict";
import { test } from "node:test";
import { badgeSvg } from "./svg.ts";

const player = { username: "Username", score: 1_200_000_000, rank: 12 };

test("each chosen companion has distinct self-contained art at the original README size", () => {
  const art = new Set<string>();
  for (const main_chan of ["claude", "codex", "deepseek", "gemini"]) {
    const svg = badgeSvg({ ...player, main_chan, ring_stage: 6 });
    assert.match(svg, /width="460" height="140" viewBox="0 0 460 140"/);
    if (main_chan === "gemini") {
      assert.match(svg, /<title>Username · 1\.2B tokens · #12 on TMI · Hajimi<\/title>/);
      assert.doesNotMatch(svg, /∞|\/9</);
    } else {
      assert.match(svg, /Username · 1\.2B tokens · #12 on TMI · .+ · ∞ 6\/9/);
    }
    assert.doesNotMatch(svg, /Token Forest|<script|<foreignObject|href="https?:/i);
    const png = svg.match(/data:image\/png;base64,([\w+/=]+)/);
    assert.ok(png);
    assert.equal(Buffer.from(png[1], "base64").subarray(1, 4).toString(), "PNG");
    art.add(png[1]);
  }
  assert.equal(art.size, 4);
});

test("public entries without companion data keep their stats without a made-up stage", () => {
  const legacy = badgeSvg(player);
  assert.match(legacy, /<title>Username · 1\.2B tokens · #12 on TMI<\/title>/);
  assert.equal(badgeSvg({ ...player, main_chan: null, ring_stage: null }), legacy);
  assert.equal(badgeSvg({ ...player, main_chan: "__proto__", ring_stage: 4 }), legacy);
  for (const ring_stage of [null, 0, -1, 1.5, 10]) {
    assert.doesNotMatch(badgeSvg({ ...player, main_chan: "codex", ring_stage }), /∞|\/9</);
  }
});

test("public name remains text and a long name never splits an emoji", () => {
  const svg = badgeSvg({ ...player, username: 'A&"\u0001</text><script>👩‍💻' });
  assert.match(svg, /A&amp;&quot;&lt;\/text&gt;&lt;script&gt;👩‍💻/);
  assert.doesNotMatch(svg, /<script>|\u0001|�/);
  const long = badgeSvg({ ...player, username: "榜".repeat(14) + "👩‍💻🇯🇵🌊" });
  assert.match(long, /👩‍💻🇯🇵🌊 · 1\.2B tokens/);
  assert.match(long, /👩‍💻…<\/text>/);
});

test("wide 16-character names fit the space before the rank stamp", () => {
  for (const username of ["m".repeat(16), "w".repeat(16), "墨".repeat(16), "🌠".repeat(16)]) {
    const svg = badgeSvg({ ...player, username });
    assert.match(svg, /lengthAdjust="spacingAndGlyphs" clip-path="url\(#name\)"/);
    assert.ok(svg.includes(`>${username}</text>`));
  }
});

test("a neutral badge has no leaderboard details, unlike a real zero score", () => {
  assert.match(badgeSvg(), /<title>TMI · Token-Made Intelligence<\/title>/);
  assert.doesNotMatch(badgeSvg(), /Token Forest/i);
  assert.doesNotMatch(badgeSvg(), /Username|Anonymous|GLOBAL RANK|TOKENS|#\d+ on TMI/);
  const zero = badgeSvg({ ...player, score: 0, rank: 12345, main_chan: "claude", ring_stage: 1 });
  assert.match(zero, /0 tokens · #12345 on TMI · Claudy · ∞ 1\/9/);
});
