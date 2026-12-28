// /llms.txt: a plain-text guide to the site for a language model.
// Spec: plans/lane-39-machine-readable.md.

import { getScoreboardLiveInput } from "@/lib/scoreboard-data";
import { siteOrigin } from "@/lib/site";
import { llmsText } from "@/lib/site-map";

export const revalidate = 3600;

export async function GET() {
  const input = await getScoreboardLiveInput();
  const body = llmsText(siteOrigin(), input.ranked.map((o) => ({ slug: o.slug, name: o.name })));
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
