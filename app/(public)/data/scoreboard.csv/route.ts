// The scoreboard as a CSV file. Same read and same hourly refresh as the
// homepage. Spec: plans/lane-38-data-download.md.

import { getScoreboardExport } from "@/lib/data-export-data";
import { toCsv } from "@/lib/data-export";

export const revalidate = 3600;

export async function GET() {
  const { rows } = await getScoreboardExport();
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="the-empty-seat-scoreboard.csv"',
    },
  });
}
