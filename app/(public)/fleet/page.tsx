// Fleet comparison. Spec: plans/lane-13-fleet-comparison.md.

import { FleetView } from "@/components/fleet/FleetView";
import { getFleetRows } from "@/lib/fleet-page";
import { PAGE_COPY } from "@/lib/page-copy";
import { getTexasMatrix } from "@/lib/texas-authorized-data";

export const revalidate = 3600;

export const metadata = {
  title: "Fleet | The Empty Seat",
  description: PAGE_COPY.fleet.description,
};

export default async function FleetPage() {
  const [rows, texas] = await Promise.all([getFleetRows(), getTexasMatrix()]);
  return <FleetView rows={rows} texas={texas} />;
}
