// The data files and how to use them. Spec: plans/lane-38-data-download.md.

import { DataPageBody } from "@/components/data/DataPageBody";
import { DatasetJsonLd } from "@/components/data/DatasetJsonLd";
import { datasetCitation } from "@/lib/data-export";
import { getScoreboardExport } from "@/lib/data-export-data";

export const revalidate = 3600;

export const metadata = {
  title: "Data | The Empty Seat",
  // TODO: user to replace with final copy
  description:
    "The robotaxi scoreboard as CSV and JSON files: every figure with its date, who stated it, its source and its note. Free to use with credit under CC BY 4.0.",
};

export default async function DataPage() {
  const { rows, range, origin, generatedAt } = await getScoreboardExport();
  return (
    <>
      <DatasetJsonLd origin={origin} range={range} />
      <DataPageBody rows={rows} range={range} citation={datasetCitation(range, origin)} generatedAt={generatedAt} />
    </>
  );
}
