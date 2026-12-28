// The two "latest" lists under the homepage's scoreboard (lib/home-latest.ts).
// Its own component, apart from the scoreboard: the scoreboard's "changed"
// marks must read every figure change in their window, and this reads the
// changelog page's capped list, which is right for a list of the newest five
// and wrong for the marks. Spec: plans/lane-49-home-latest.md.

import { Container } from "@/components/ui/Container";
import { LatestChanges } from "@/components/home/LatestChanges";
import { LatestDisclosures } from "@/components/home/LatestDisclosures";
import { buildChangelog } from "@/lib/changelog";
import { CHANGELOG_LIMIT, getChangelog } from "@/lib/changelog-data";
import { getEarningsTimeline } from "@/lib/earnings-public";
import { latestChanges, latestDisclosures, moreChanges } from "@/lib/home-latest";

export async function HomeLatest() {
  // A failed read throws, like every other read on this page: the last good
  // render stays up, and a list never goes missing without a word.
  const [timeline, changelog] = await Promise.all([getEarningsTimeline(), getChangelog()]);
  const disclosures = latestDisclosures(timeline);
  const days = buildChangelog(changelog.rows, changelog.lookups);
  const complete = changelog.rows.length < CHANGELOG_LIMIT;
  const changes = latestChanges(days, complete);
  if (disclosures.length === 0 && changes.length === 0) return null;
  return (
    <Container className="flex flex-col gap-16 pb-16">
      <LatestDisclosures items={disclosures} />
      <LatestChanges items={changes} more={moreChanges(days, complete, changes.length)} />
    </Container>
  );
}
