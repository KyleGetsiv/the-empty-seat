// Fleet comparison. Spec: plans/lane-13-fleet-comparison.md.

import { FleetView } from "@/components/fleet/FleetView";
import { getFleetRows } from "@/lib/fleet-page";
import { getTexasMatrix } from "@/lib/texas-authorized-data";

export const revalidate = 3600;

export const metadata = {
  title: "Fleet | The Empty Seat",
  // TODO: user to replace with final copy
  description: "Robotaxi fleet sizes as each operator states them: every figure on file, with its date, source and kind of evidence.",
};

export default async function FleetPage() {
  const [rows, texas] = await Promise.all([getFleetRows(), getTexasMatrix()]);
  return <FleetView rows={rows} texas={texas} />;
}
