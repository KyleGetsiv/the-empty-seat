// lib/sources-page.ts
// How the sources page groups its entries. Pure.
//
// `sources.publisher` is typed by whoever entered the row, so one publisher
// arrived under several names: "Waymo" and "waymo.com"; "Pony AI
// (GlobeNewswire)", "Pony AI Inc. (Form 6-K, exhibit 99.1)" and "Pony.ai (PR
// Newswire)"; "Baidu" and "Baidu, Inc. (PR Newswire release, Finviz copy)".
// The page showed each as its own heading (found 2026-12-26). The stored
// value is not changed: the heading is the publisher's name, and whatever
// stood in brackets, which says how the document reached us, moves beside
// the entry so it is not lost.

const SAME_PUBLISHER: Record<string, string> = {
  "waymo.com": "Waymo",
  "waymo help": "Waymo",
  "pony ai": "Pony.ai",
  "pony.ai": "Pony.ai",
  "nhtsa.gov": "NHTSA",
  "alphabet investor relations": "Alphabet",
};

function split(publisher: string): { name: string; note: string | null } {
  const m = publisher.trim().match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  return m ? { name: m[1], note: m[2].trim() || null } : { name: publisher.trim(), note: null };
}

// The heading an entry is listed under.
export function publisherGroup(publisher: string): string {
  const name = split(publisher).name.replace(/,?\s+(?:Inc|Corp|Ltd)\.?$/i, "").trim();
  return SAME_PUBLISHER[name.toLowerCase()] ?? name;
}

// What the stored publisher said in brackets ("PR Newswire release, Finviz
// copy"), shown beside the entry. Null when it said nothing.
export function publisherNote(publisher: string): string | null {
  return split(publisher).note;
}
