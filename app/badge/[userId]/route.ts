import { badgeSvg } from "@/lib/badge/svg";
import { getSupabaseServerClient } from "@/lib/supabase/server-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Content-Type": "image/svg+xml; charset=utf-8",
  "Cache-Control": "public, max-age=0, s-maxage=600, must-revalidate",
  // One stable design revision per image URL. Old READMEs use this renderer too.
  "Netlify-Vary": "query=v",
};

// The desktop app has already put /badge/<public id>.svg into people's READMEs.
// Keep this URL stable and only ask the same anonymous projection as the public board.
export async function GET(_req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const { userId: raw } = await ctx.params;
  const userId = raw.replace(/\.svg$/i, "").trim();
  const neutral = () => new Response(badgeSvg(), { headers });

  if (userId === "demo") {
    const sample = {
      username: "Username",
      rank: 1,
      score: 1_200_000_000,
      main_chan: "claude",
      ring_stage: 6,
    };
    return new Response(badgeSvg(sample), { headers });
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    return neutral();
  }

  try {
    const client = getSupabaseServerClient();
    const profile = (fields: string) =>
      client.from("tmi_rankings").select(fields).eq("user_id", userId).maybeSingle<{
        username: string | null;
        score: number | string | null;
        main_chan?: string | null;
        ring_stage?: number | null;
      }>();
    let result = await profile("username, score, main_chan, ring_stage");
    // Only the old public schema lacks the companion columns. Never look up device rows.
    if (result.error?.code === "42703") result = await profile("username, score");
    const row = result.data;
    if (result.error || !row) return neutral();

    const score = Number(row.score);
    if (row.score == null || !Number.isFinite(score) || score < 0) return neutral();

    // Count strictly higher public scores, so ties share a rank. An absent count
    // is a failed lookup, not evidence that this player is #1.
    const { count, error } = await client
      .from("tmi_rankings")
      .select("user_id", { count: "exact", head: true })
      .gt("score", score);
    if (error || count === null || !Number.isSafeInteger(count) || count < 0) return neutral();

    return new Response(badgeSvg({ ...row, score, rank: count + 1 }), { headers });
  } catch {
    // Hidden, banned, unknown and temporarily unavailable all look identical.
    return neutral();
  }
}
