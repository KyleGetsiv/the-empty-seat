// lib/extraction/subjects.ts
// Which operators the earnings extraction can attribute a statement to, and
// which words make a passage worth reading.
// Spec: plans/lane-3-earnings-eight-companies.md, part A.
//
// One list. The passage filter is built from it here, and the model's
// closed list of subjects will be built from it too, so a term that lets a
// passage through always has a subject it can be attributed to.
//
// Scope is a switch that defaults to "waymo", today's behaviour, unchanged.
// "all" is for the eight-speaker tracker. The plan's sequencing rule: the
// wider scope must not run against production until the public pages show
// each mention's subject (part A2, live 2026-12-22) and the owner turns it
// on. Until then nothing reads the wider list in production.

export type ExtractionScope = "waymo" | "all";

// EXTRACTION_SCOPE=all turns the wider filter on. Anything else, including
// unset or a typo, is today's behaviour: the safe direction to fail in.
// Filers whose whole business is robotaxis. Nearly every paragraph of their
// releases is about a robotaxi operator, so one filing gave 40 to 60
// mentions. For these, only a mention that states a figure or is forward
// guidance is kept (owner, 2026-12-24).
export const PURE_PLAY_FILERS: ReadonlySet<string> = new Set(["pony-ai", "weride"]);

export function keptForPurePlay(mention: { mention_type: string; extracted_metric: unknown }): boolean {
  return mention.extracted_metric != null || mention.mention_type === "forward_guidance";
}

export function extractionScope(env: Record<string, string | undefined> = process.env): ExtractionScope {
  return env.EXTRACTION_SCOPE === "all" ? "all" : "waymo";
}

export interface Subject {
  // companies.slug of the operator a statement is about.
  slug: string;
  // How the prompt names it.
  label: string;
  // Words that mean this operator's robotaxi business. Deliberately NOT the
  // bare name of a company that is also a speaker: "Tesla" appears in every
  // passage of a Tesla call, and matching it would send the whole call to
  // the model. Such operators are found by what they call the service.
  terms: string[];
}

export const SUBJECTS: readonly Subject[] = [
  { slug: "waymo", label: "Waymo", terms: ["waymo"] },
  { slug: "tesla", label: "Tesla Robotaxi", terms: ["cybercab", "tesla robotaxi"] },
  { slug: "zoox", label: "Zoox", terms: ["zoox"] },
  { slug: "baidu-apollo", label: "Baidu Apollo Go", terms: ["apollo go", "luobo kuaipao"] },
  { slug: "pony-ai", label: "Pony.ai", terms: ["pony.ai", "pony ai"] },
  { slug: "weride", label: "WeRide", terms: ["weride"] },
  { slug: "nuro", label: "Nuro", terms: ["nuro"] },
  { slug: "avride", label: "Avride", terms: ["avride"] },
  { slug: "may-mobility", label: "May Mobility", terms: ["may mobility"] },
  { slug: "motional", label: "Motional", terms: ["motional"] },
];

// Words that mean the subject matter without naming an operator. A passage
// matching only these still has to be attributed by the model, from context.
// "self-driving" is left out on purpose: it matches "Full Self-Driving",
// Tesla's driver-assistance product, in most passages of a Tesla call. This
// list has not been tuned against real non-Alphabet documents yet.
export const GENERIC_TERMS: readonly string[] = [
  "robotaxi",
  "robotaxis",
  "robo-taxi",
  "robo-taxis",
  "autonomous ride-hailing",
  "autonomous ride hailing",
  "autonomous ridehailing",
  "driverless",
  "autonomous vehicle",
  "autonomous vehicles",
  "autonomous driving",
];

// Alphabet reports Waymo inside this segment; kept in both scopes.
const SEGMENT_TERMS: readonly string[] = ["other bets"];

function escape(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function patternFor(terms: readonly string[]): RegExp {
  // Longest first so "tesla robotaxi" is tried before "robotaxi". Word
  // boundaries on both sides; a term ending in a non-word character
  // ("pony.ai" does not) would need care, none does.
  const alternatives = [...terms].sort((a, b) => b.length - a.length).map((t) => `\\b${escape(t)}\\b`);
  return new RegExp(alternatives.join("|"), "i");
}

// Today's filter, exactly: the pattern lib/extraction/text.ts has always used.
export const WAYMO_RELEVANCE_PATTERN = /\bwaymo\b|\bother bets\b/i;

export const ALL_RELEVANCE_PATTERN = patternFor([...SUBJECTS.flatMap((s) => s.terms), ...GENERIC_TERMS, ...SEGMENT_TERMS]);

export function relevancePatternFor(scope: ExtractionScope): RegExp {
  return scope === "all" ? ALL_RELEVANCE_PATTERN : WAYMO_RELEVANCE_PATTERN;
}
