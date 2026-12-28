// The scoreboard as one JSON document: the rows, and what a reader needs
// to read them (license, measures, rules). Same read and same hourly
// refresh as the homepage. Spec: plans/lane-38-data-download.md.

import { getScoreboardExport } from "@/lib/data-export-data";

export const revalidate = 3600;

export async function GET() {
  const { document } = await getScoreboardExport();
  return new Response(JSON.stringify(document, null, 2) + "\n", {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
