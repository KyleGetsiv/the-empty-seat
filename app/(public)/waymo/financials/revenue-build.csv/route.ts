// The Waymo revenue build as a CSV file, at the default fare. Every column
// that holds a model value or the assumption says so in its name.
// Spec: plans/lane-43-maps-and-financials.md (43d).

import { DEFAULT_FARE, revenueCsv } from "@/lib/waymo-revenue";
import { getWaymoRevenueBuild } from "@/lib/waymo-revenue-data";

export const revalidate = 3600;

export async function GET() {
  const { quarters } = await getWaymoRevenueBuild();
  return new Response(revenueCsv(quarters, DEFAULT_FARE), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="the-empty-seat-waymo-revenue-build.csv"',
    },
  });
}
