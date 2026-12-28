// What changed on the site, newest first. Spec: plans/lane-40-changelog.md.

import { ChangelogBody } from "@/components/changelog/ChangelogBody";
import { buildChangelog } from "@/lib/changelog";
import { CHANGELOG_LIMIT, getChangelog } from "@/lib/changelog-data";
import { FEED_PATH, FEED_TITLE } from "@/lib/changelog-feed";

export const revalidate = 3600;

export const metadata = {
  title: "Changelog | The Empty Seat",
  // TODO: user to replace with final copy
  description: "Every figure added, updated, corrected or removed on The Empty Seat, each city status that moved and each set of earnings quotes published, newest first.",
  // A feed reader given the page's address finds the feed from this.
  alternates: { types: { "application/atom+xml": [{ url: FEED_PATH, title: FEED_TITLE }] } },
};

export default async function ChangelogPage() {
  const { rows, lookups } = await getChangelog();
  return <ChangelogBody days={buildChangelog(rows, lookups)} truncated={rows.length >= CHANGELOG_LIMIT} />;
}
