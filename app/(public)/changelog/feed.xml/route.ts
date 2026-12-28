// The change log as an Atom feed. Same read and same hourly refresh as the
// /changelog page. Spec: plans/lane-40-changelog.md, part 40c.

import { LOG_BEGAN, buildChangelog } from "@/lib/changelog";
import { getChangelog } from "@/lib/changelog-data";
import { changelogAtom } from "@/lib/changelog-feed";
import { siteOrigin } from "@/lib/site";

export const revalidate = 3600;

export async function GET() {
  const { rows, lookups } = await getChangelog();
  const body = changelogAtom({
    origin: siteOrigin(),
    days: buildChangelog(rows, lookups),
    changedAt: new Map(rows.map((r) => [r.id, r.changed_at])),
    began: LOG_BEGAN,
  });
  return new Response(body, { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } });
}
