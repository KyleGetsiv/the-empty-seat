// Schema.org Dataset markup for the scoreboard, as a script tag. A server
// component; every value comes from data already on the page.
// Spec: plans/lane-39-machine-readable.md.

import { datasetJsonLd, jsonLdText } from "@/lib/site-map";

export function DatasetJsonLd({ origin, range }: { origin: string; range: { oldest: string; newest: string } | null }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(datasetJsonLd(origin, range)) }} />;
}
