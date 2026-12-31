// The Waymo models as an Excel workbook: the revenue build and the unit
// economics, with every formula live and every input in blue
// (lib/waymo-model-workbook.ts, plans/lane-72-excel-model.md). It is worked
// from the same reads and the same starting values as the financials page.

import { DEFAULT_FARE } from "@/lib/waymo-revenue";
import { getWaymoRevenueBuild } from "@/lib/waymo-revenue-data";
import { getWaymoUtilization } from "@/lib/waymo-utilization-data";
import { unitRides, unitVehicles } from "@/lib/waymo-unit-economics";
import { getVehiclesForCompanySlug } from "@/lib/vehicles";
import { MODEL_WORKBOOK_NAME, modelSheets } from "@/lib/waymo-model-workbook";
import { XLSX_CONTENT_TYPE, writeWorkbook } from "@/lib/xlsx";

export const revalidate = 3600;

export async function GET() {
  const [build, vehicles] = await Promise.all([getWaymoRevenueBuild(), getVehiclesForCompanySlug("waymo")]);
  const use = await getWaymoUtilization(build.used);
  const bytes = writeWorkbook(modelSheets(build.used, DEFAULT_FARE, unitVehicles(vehicles), unitRides(use.points)));
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": XLSX_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="${MODEL_WORKBOOK_NAME}"`,
    },
  });
}
