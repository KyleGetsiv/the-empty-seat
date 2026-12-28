// lib/voice.ts
// The mechanical half of the voice guide (plans/voice.md), as a checker.
// Pure. It cannot tell whether a sentence is good. It tells whether a
// sentence breaks a rule that can be stated exactly.

export type CopyKind =
  // A page's first sentences, computed from data.
  | "takeaway"
  // A fixed line under them, or any other short piece of page wording.
  | "line"
  | "heading"
  | "description"
  // A long draft the owner can replace (methodology, deep dive notes).
  | "long";

export const LIMITS = {
  sentenceWords: 28,
  takeaway: { sentences: 3, words: 40 },
  line: { sentences: 3, words: 40 },
  headingWords: 6,
  descriptionChars: 160,
} as const;

// Words that add emphasis or hedge and carry nothing. "May" is left out: it
// is the month, a company's name, and the plain word for permission.
export const UNUSED_WORDS = [
  "very", "really", "simply", "actually", "indeed", "of course", "in fact", "arguably", "somewhat", "quite", "perhaps", "might",
  "robust", "leverage", "journey", "delve", "unlock", "it is worth noting", "needless to say", "not only", "not just",
] as const;

// Markdown and markup removed, so a link's address or a bold mark is not
// counted as wording.
export function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function words(text: string): number {
  return plain(text).split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
}

// Sentences, split after a full stop, question mark or exclamation mark
// that is followed by a space and a capital or a quote. A stop inside a
// number ("171.5%") or before a lower-case letter does not end one.
export function sentences(text: string): string[] {
  // A heading or a list item is its own block: it has no full stop to end
  // on and would otherwise run into the next sentence. A line break inside
  // a paragraph or a list item is only a soft wrap, and the lines are read
  // as one (Codex review, pull request 142: splitting on every line break
  // let a long sentence pass by being wrapped).
  const blocks: string[] = [];
  let open = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") {
      open = false;
    } else if (/^#{1,6}\s/.test(line)) {
      blocks.push(line);
      open = false;
    } else if (/^(?:[-*]|\d+\.)\s/.test(line) || !open) {
      blocks.push(line);
      open = true;
    } else {
      blocks[blocks.length - 1] += ` ${line}`;
    }
  }
  return blocks
    .flatMap((block) => plain(block).split(/(?<=[.!?])["')\]]?\s+(?=["'(\[]?[A-Z0-9])/))
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

// "I-PACE" is a car and "U.S." a country, so a hyphen or a stop beside the
// word rules it out.
const SPEAKER = /(?<![A-Za-z'’.-])(I|We|we|Our|our|My|my|me|us)(?![A-Za-z'’-])/;

// "It is not X, it is Y" and its relatives. A plain negation ("authorized,
// not in service") is a label and is allowed; these are a turn of phrase.
const REVERSALS: RegExp[] = [
  /\b(?:is|are|was|were|does|do|did) not [^.;:!?]{1,80}?[,;] (?:it|they|this|that) (?:is|are|was|were|does|do)\b/i,
  /\bnot [^.;:!?,]{1,60},? but (?!not\b)/i,
  /\bno longer [^.;:!?]{1,60},? but\b/i,
  /\b(?:is|are|was|were)n['’]t [^.;:!?]{1,80}?[,;] (?:it|they)['’]?s?\b/i,
  /\brather than\b[^.]{0,40}\b(?:it|they) (?:is|are)\b/i,
];

export function voiceProblems(text: string, kind: CopyKind): string[] {
  const out: string[] = [];
  const flat = plain(text);
  if (/[\u2014\u2013]/.test(text)) out.push("has a dash used as punctuation");
  const speaker = flat.match(SPEAKER);
  if (speaker) out.push(`has a speaker ("${speaker[1]}")`);
  for (const w of UNUSED_WORDS) {
    if (new RegExp(`(?<![A-Za-z])${w}(?![A-Za-z])`, "i").test(flat)) out.push(`uses "${w}"`);
  }
  for (const r of REVERSALS) {
    const m = flat.match(r);
    if (m) {
      out.push(`has a reversal ("${m[0].slice(0, 60)}")`);
      break;
    }
  }
  if (/\?/.test(flat)) out.push("asks the reader a question");
  if (/\bTODO\b|undefined|\bNaN\b/.test(flat)) out.push("holds a placeholder");

  if (kind === "heading") {
    if (words(flat) > LIMITS.headingWords) out.push(`heading is ${words(flat)} words; the limit is ${LIMITS.headingWords}`);
    return out;
  }
  if (kind === "description") {
    if (flat.length > LIMITS.descriptionChars) out.push(`description is ${flat.length} characters; the limit is ${LIMITS.descriptionChars}`);
    return out;
  }
  const all = sentences(text);
  for (const s of all) {
    if (words(s) > LIMITS.sentenceWords) out.push(`a sentence is ${words(s)} words; the limit is ${LIMITS.sentenceWords}: "${s.slice(0, 50)}..."`);
  }
  if (kind === "takeaway" || kind === "line") {
    const limit = LIMITS[kind];
    if (all.length > limit.sentences) out.push(`${all.length} sentences; the limit is ${limit.sentences}`);
    if (words(flat) > limit.words) out.push(`${words(flat)} words; the limit is ${limit.words}`);
  }
  return out;
}
