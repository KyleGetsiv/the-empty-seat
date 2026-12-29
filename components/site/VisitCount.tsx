"use client";

// Sends one page view per page to Vercel Web Analytics (lib/visits.ts).
// A client component only because the filter below is a function, and a
// server layout cannot hand a function to the analytics component.

import { Analytics } from "@vercel/analytics/next";
import { isCountedPath } from "@/lib/visits";

export function VisitCount() {
  return <Analytics beforeSend={(event) => (isCountedPath(event.url) ? event : null)} />;
}
