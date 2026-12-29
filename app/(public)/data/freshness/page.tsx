// When each outside source was last read successfully.
// Spec: plans/lane-51-freshness.md.

import { FreshnessBody } from "@/components/data/FreshnessBody";
import { PAGE_COPY } from "@/lib/page-copy";
import { checkDay } from "@/lib/source-checks";
import { getSourceLines } from "@/lib/source-checks-data";

// Rebuilt at least hourly, so "late" is judged against a clock no more than
// an hour old. The page prints the day it was built.
export const revalidate = 3600;

export const metadata = {
  title: "Data freshness | The Empty Seat",
  description: PAGE_COPY.freshness.description,
};

export default async function FreshnessPage() {
  const now = new Date();
  const lines = await getSourceLines(now);
  return <FreshnessBody lines={lines} asOf={checkDay(now.toISOString())} />;
}
