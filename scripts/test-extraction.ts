// scripts/test-extraction.ts
// Offline tests for the extraction pipeline's pure logic (module 4.4):
// HTML to passages, relevance filtering, chunking, schema validation, and
// verbatim quote verification, using an injected fake model so no network
// or API key is needed. Run with: npx tsx scripts/test-extraction.ts

import { strict as assert } from "assert";
import {
  htmlToParagraphs,
  passagesFromHtml,
  passagesFromTurns,
  selectRelevantPassages,
  chunkPassages,
  renderChunk,
  verifyQuote,
  findQuote,
  MAX_QUOTE_SPAN,
  normalizeForMatch,
} from "@/lib/extraction/text";
import { extractChunk, userPrompt, type ModelCaller } from "@/lib/extraction/extract";
import { ExtractionOutputSchema, extractionToolInputSchema, coerceExtractionOutput } from "@/lib/extraction/schema";
import { dedupeMentionRows } from "@/lib/extraction/run";
import { dropLogKey } from "@/lib/extraction/drop-log";

let failures = 0;
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`ok    ${name}`))
    .catch((err) => {
      failures++;
      console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
    });
}

async function main() {
const EXHIBIT_HTML = `
<html><body>
<p><b>Alphabet Announces Second Quarter 2026 Results</b></p>
<p>MOUNTAIN VIEW, Calif. &#8211; July 22, 2026 &#8211; Alphabet Inc. (NASDAQ: GOOG, GOOGL) today announced financial results.</p>
<table><tr><td>Other Bets revenues</td><td>$382</td></tr>
<tr><td>Other Bets operating loss</td><td>$(1,800)</td></tr></table>
<p>&#8220;Waymo is now serving more than 250,000 paid rides per week,&#8221; said Sundar Pichai, CEO. &#8220;We continue to expand.&#8221;</p>
<p>Waymo also began fully autonomous rides for employees in Denver and Nashville, and expects to open to the public later this year.</p>
<p>Google Cloud revenue grew 34% year over year.</p>
<p>YouTube ads revenue was $9.8 billion.</p>
<ix:header><p>hidden xbrl junk Waymo</p></ix:header>
</body></html>`;

const TURNS = [
  { index: 0, speaker: "Operator", text: "Welcome to the Alphabet first quarter 2026 earnings conference call." },
  { index: 1, speaker: "Sundar Pichai", text: "Turning to Other Bets. Waymo is now averaging over 250,000 paid rides per week across its markets. It has driven more than 100 million fully autonomous miles." },
  { index: 2, speaker: "Sundar Pichai", text: "We are on track to launch in Miami and Washington, D.C. in 2026." },
  { index: 3, speaker: "Anat Ashkenazi", text: "Other Bets revenues were $450 million and the operating loss was $1.2 billion." },
  { index: 4, speaker: "Analyst", text: "Thanks. Can you talk about YouTube Shorts monetization?" },
  { index: 5, speaker: "Philipp Schindler", text: "Sure, Shorts monetization continues to close the gap." },
];

await test("htmlToParagraphs drops ix:header, keeps table rows joined, decodes entities", () => {
  const paras = htmlToParagraphs(EXHIBIT_HTML);
  assert.ok(paras.some((p) => p.startsWith("Other Bets revenues $382")), JSON.stringify(paras));
  assert.ok(!paras.some((p) => p.includes("hidden xbrl junk")));
  assert.ok(paras.some((p) => p.includes("“Waymo is now serving")));
  assert.ok(paras.some((p) => p.includes("July 22, 2026 – Alphabet")));
});

await test("annotateTableRows prefixes data rows with caption, header, and section", () => {
  const html = `<p>Segment results (in millions; unaudited)</p><table>
<tr><td></td><td colspan=2>Quarter Ended March 31,</td></tr><tr><td></td><td>2025</td><td>2026</td></tr>
<tr><td>Revenues:</td><td></td><td></td></tr><tr><td>Other Bets</td><td>450</td><td>411</td></tr>
<tr><td>Operating income (loss):</td><td></td><td></td></tr><tr><td>Other Bets</td><td>(1,226)</td><td>(2,100)</td></tr></table>`;
  const paras = htmlToParagraphs(html);
  assert.ok(paras.includes("[Segment results (in millions; unaudited) Quarter Ended March 31, 2025 2026 | Revenues:] Other Bets 450 411"), JSON.stringify(paras));
  assert.ok(paras.includes("[Segment results (in millions; unaudited) Quarter Ended March 31, 2025 2026 | Operating income (loss):] Other Bets (1,226) (2,100)"));
  // A table with no empty-stub header rows is left alone.
  assert.ok(htmlToParagraphs(EXHIBIT_HTML).some((p) => p === "Other Bets revenues $382"));
});

await test("selectRelevantPassages keeps Waymo/Other Bets passages plus one neighbour each side", () => {
  const passages = passagesFromHtml(EXHIBIT_HTML);
  const rel = selectRelevantPassages(passages);
  const texts = rel.map((p) => p.text);
  assert.ok(texts.some((t) => t.includes("Waymo is now serving")));
  assert.ok(texts.some((t) => t.includes("Denver and Nashville")));
  assert.ok(texts.some((t) => t.startsWith("Other Bets revenues")));
  // Google Cloud is the neighbour of the Denver passage: kept as context.
  assert.ok(texts.some((t) => t.startsWith("Google Cloud")));
  // YouTube is two away from any hit: dropped.
  assert.ok(!texts.some((t) => t.startsWith("YouTube")));
});

await test("passagesFromTurns labels t{index} and keeps speaker; filter keeps context turn", () => {
  const passages = passagesFromTurns(TURNS);
  assert.equal(passages[1].id, "t1");
  assert.equal(passages[1].speaker, "Sundar Pichai");
  const rel = selectRelevantPassages(passages);
  const ids = rel.map((p) => p.id);
  assert.deepEqual(ids, ["t0", "t1", "t2", "t3", "t4"]);
});

await test("chunkPassages packs to target and never splits a passage", () => {
  const passages = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, speaker: null, text: "Waymo ".repeat(200) }));
  const chunks = chunkPassages(passages, 5000);
  assert.ok(chunks.length > 1);
  const total = chunks.reduce((n, c) => n + c.passages.length, 0);
  assert.equal(total, 30);
  for (const c of chunks) assert.ok(renderChunk(c).length <= 5000 + 1300);
  // one oversize passage still gets its own chunk
  const big = chunkPassages([{ id: "p0", speaker: null, text: "x".repeat(20000) }], 5000);
  assert.equal(big.length, 1);
});

await test("renderChunk labels passages with id and speaker", () => {
  const chunks = chunkPassages(passagesFromTurns(TURNS));
  const text = renderChunk(chunks[0]);
  assert.ok(text.includes("[t1] Sundar Pichai: Turning to Other Bets."));
  assert.ok(userPrompt(chunks[0], { fiscal_period: "Q1 2026", event_type: "earnings_call", event_date: "2026-04-29" }).includes("fiscal period Q1 2026"));
});

await test("verifyQuote: verbatim passes, curly quotes tolerated, paraphrase fails, wrong locator recovers", () => {
  const chunk = chunkPassages(passagesFromTurns(TURNS))[0];
  assert.equal(verifyQuote("Waymo is now averaging over 250,000 paid rides per week across its markets.", "t1", chunk), "t1");
  assert.equal(verifyQuote("Waymo is now averaging over 250,000 paid rides per week", "t2", chunk), "t1");
  assert.equal(verifyQuote("Waymo averages 250K rides weekly across markets today.", "t1", chunk), null);
  assert.equal(normalizeForMatch("“Waymo’s”"), '"waymo\'s"');
  const html = chunkPassages(selectRelevantPassages(passagesFromHtml(EXHIBIT_HTML)))[0];
  const cited = html.passages.find((p) => p.text.includes("Waymo is now serving"))!.id;
  assert.equal(verifyQuote('"Waymo is now serving more than 250,000 paid rides per week," said Sundar Pichai', cited, html), cited);
});

// The Hong Kong filing format puts each line of a sentence in its own block.
const P = (n: number, text: string, speaker: string | null = null) => ({ id: `p${n}`, speaker, text });
const BROKEN = [
  P(86, "Global L4 fleet of approximately 4,100 vehicles; Robotaxi fleet up 26% quarter over quarter."),
  P(87, "As of October 31, 2026, the Company’s global L4 fleet comprised"),
  P(88, "approximately 4,100 vehicles, including more than"),
  P(89, "1,500 Robotaxis in service."),
  P(91, "Middle East fleet reached approximately 600 vehicles."),
];
const SENTENCE = "As of October 31, 2026, the Company's global L4 fleet comprised approximately 4,100 vehicles, including more than 1,500 Robotaxis in service.";

await test("a quote running across neighbouring filing paragraphs verifies, at the paragraph it starts in", () => {
  const chunk = { index: 0, passages: BROKEN };
  assert.equal(verifyQuote(SENTENCE, "p88", chunk), "p87", "found from its first line, whichever line the model cited");
  assert.equal(verifyQuote("approximately 4,100 vehicles, including more than 1,500 Robotaxis in service.", "p88", chunk), "p88");
  const found = findQuote(SENTENCE, "p87", BROKEN)!;
  assert.equal(found.text, "As of October 31, 2026, the Company’s global L4 fleet comprised approximately 4,100 vehicles, including more than 1,500 Robotaxis in service.", "the text a second reader is given is the whole sentence");
  // A quote inside one paragraph is found there, as before.
  assert.deepEqual(findQuote("Middle East fleet reached approximately 600 vehicles.", "p91", BROKEN), { id: "p91", text: BROKEN[4].text });
});

await test("joining never forgives a paraphrase, a skipped paragraph, reordering, or a change of speaker", () => {
  const chunk = { index: 0, passages: BROKEN };
  // Words changed.
  assert.equal(verifyQuote("As of October 31, 2026, the Company's global L4 fleet comprised about 4,100 vehicles, including more than 1,500 Robotaxis in service.", "p87", chunk), null);
  // A line left out of the middle.
  assert.equal(verifyQuote("As of October 31, 2026, the Company's global L4 fleet comprised 1,500 Robotaxis in service.", "p87", chunk), null);
  // p89 and p91 are not neighbours in the document: p90 was not kept.
  assert.equal(verifyQuote("1,500 Robotaxis in service. Middle East fleet reached approximately 600 vehicles.", "p89", chunk), null);
  // Lines in the wrong order.
  assert.equal(verifyQuote("approximately 4,100 vehicles, including more than As of October 31, 2026, the Company's global L4 fleet comprised", "p87", chunk), null);
  // Transcript turns are never joined, and neither is a filing paragraph that carries a speaker.
  const turns = [{ id: "t1", speaker: "A", text: "We now operate 1,500 Robotaxis" }, { id: "t2", speaker: "B", text: "in service across ten cities." }];
  assert.equal(verifyQuote("We now operate 1,500 Robotaxis in service across ten cities.", "t1", { index: 0, passages: turns }), null);
  assert.equal(verifyQuote("We now operate 1,500 Robotaxis in service across ten cities.", "p1", { index: 0, passages: [P(1, turns[0].text, "A"), P(2, turns[1].text, "A")] }), null);
  // No more than MAX_QUOTE_SPAN paragraphs.
  const words = ["alpha one", "bravo two", "charlie three", "delta four", "echo five", "foxtrot six", "golf seven"];
  const many = words.map((w, i) => P(i + 1, w));
  assert.equal(MAX_QUOTE_SPAN, 6);
  assert.equal(verifyQuote(words.slice(0, 6).join(" "), "p1", { index: 0, passages: many }), "p1");
  assert.equal(verifyQuote(words.join(" "), "p1", { index: 0, passages: many }), null);
});

await test("schema: valid output parses, bad enum and short quote rejected, tool schema is an object schema", () => {
  const ok = ExtractionOutputSchema.safeParse({
    mentions: [{ locator: "t1", quote_text: "Waymo is now averaging over 250,000 paid rides per week across its markets.", speaker: "Sundar Pichai", mention_type: "ride_count", extracted_metric: { metric: "weekly_rides", value: 250000, unit: "paid rides per week", period: "Q1 2026", scope: "waymo" }, confidence: "high" }],
  });
  assert.ok(ok.success);
  assert.ok(!ExtractionOutputSchema.safeParse({ mentions: [{ locator: "t1", quote_text: "short", speaker: null, mention_type: "ride_count", extracted_metric: null, confidence: "high" }] }).success);
  assert.ok(!ExtractionOutputSchema.safeParse({ mentions: [{ locator: "t1", quote_text: "Waymo is now averaging over 250,000 paid rides per week", speaker: null, mention_type: "rides", extracted_metric: null, confidence: "high" }] }).success);
  const js = extractionToolInputSchema() as { type: string; properties: Record<string, unknown> };
  assert.equal(js.type, "object");
  assert.ok("mentions" in js.properties);
});

await test("extractChunk: keeps verified mentions, drops paraphrase, speaker comes from passage, usage summed", async () => {
  const chunk = chunkPassages(selectRelevantPassages(passagesFromTurns(TURNS)))[0];
  const fake: ModelCaller = async () => ({
    toolInput: {
      mentions: [
        { locator: "t1", quote_text: "Waymo is now averaging over 250,000 paid rides per week across its markets.", speaker: "Wrong Name", mention_type: "ride_count", extracted_metric: { metric: "weekly_rides", value: 250000, unit: "paid rides per week", period: null, scope: "waymo" }, confidence: "high" },
        { locator: "t3", quote_text: "Other Bets revenues were $450 million and the operating loss was $1.2 billion.", speaker: "Anat Ashkenazi", mention_type: "operating_loss", extracted_metric: { metric: "operating_loss_usd", value: 1200000000, unit: "USD", period: "Q1 2026", scope: "other_bets" }, confidence: "high" },
        { locator: "t2", quote_text: "Waymo will launch in Miami and DC next year according to management.", speaker: "Sundar Pichai", mention_type: "forward_guidance", extracted_metric: null, confidence: "medium" },
      ],
    },
    usage: { input_tokens: 1200, output_tokens: 300 },
  });
  const r = await extractChunk(chunk, { fiscal_period: "Q1 2026", event_type: "earnings_call", event_date: "2026-04-29" }, fake);
  assert.equal(r.mentions.length, 2);
  assert.equal(r.dropped.length, 1);
  assert.equal(r.mentions[0].speaker, "Sundar Pichai");
  assert.equal(r.mentions[0].verified_locator, "t1");
  assert.equal(r.usage.input_tokens, 1200);
  // 4.5: the drop is described, not just counted, so the review queue can show
  // what the model claimed and why it was refused.
  assert.equal(r.dropped[0].reason, "unverified");
  assert.equal(r.dropped[0].locator, "t2");
  assert.equal(r.dropped[0].chunk, 1);
  assert.ok(r.dropped[0].quote_text.includes("Miami and DC"));
});

await test("dedupeMentionRows keeps first of identical metric/value/period, and of identical quote without metric", () => {
  const base = { earnings_event_id: "e", confidence: "high", review_status: "pending" as const };
  const rows = [
    { ...base, mention_type: "revenue_reference", quote_text: "[A] Other Bets 450 411", extracted_metric: { metric: "revenue_usd", value: 411000000, period: "Q1 2026", scope: "other_bets" } },
    { ...base, mention_type: "revenue_reference", quote_text: "[B | Revenues:] Other Bets 450 411", extracted_metric: { metric: "revenue_usd", value: 411000000, period: "Q1 2026", scope: "other_bets" } },
    { ...base, mention_type: "operating_loss", quote_text: "[B] Other Bets (1,226) (2,100)", extracted_metric: { metric: "operating_loss_usd", value: 2100000000, period: "Q1 2026", scope: "other_bets" } },
    { ...base, mention_type: "strategic_commentary", quote_text: "Waymo is on a great trajectory.", extracted_metric: null },
    { ...base, mention_type: "strategic_commentary", quote_text: "Waymo is on a great  trajectory.", extracted_metric: null },
  ];
  const out = dedupeMentionRows(rows);
  assert.equal(out.length, 3);
  assert.equal(out[0].quote_text, "[A] Other Bets 450 411");
});

await test("extractChunk: no mentions array at all throws (caller marks event failed)", async () => {
  const chunk = chunkPassages(passagesFromTurns(TURNS))[0];
  const bad: ModelCaller = async () => ({ toolInput: { mentions: "nope" }, usage: { input_tokens: 1, output_tokens: 1 } });
  await assert.rejects(() => extractChunk(chunk, { fiscal_period: "Q1 2026", event_type: "earnings_call", event_date: "2026-04-29" }, bad), /schema validation/);
});

await test("coerceExtractionOutput repairs the shapes seen in the first backfill", () => {
  // stringified mentions array
  const a = coerceExtractionOutput({ mentions: JSON.stringify([{ locator: "t1", quote_text: "Waymo is now averaging over 250,000 paid rides per week", speaker: null, mention_type: "ride_count", extracted_metric: null, confidence: "high" }]) });
  assert.equal(a?.mentions.length, 1);
  // unknown metric slug -> other; unknown mention_type -> other; string value -> number
  const b = coerceExtractionOutput({ mentions: [{ locator: "t1", quote_text: "It has driven more than 100 million fully autonomous miles.", mention_type: "milestone", extracted_metric: { metric: "autonomous_miles", value: "100,000,000", unit: "miles", period: null, scope: "waymo" }, confidence: "high" }] });
  const m = b!.mentions[0] as { mention_type: string; extracted_metric: { metric: string; value: number } };
  assert.equal(m.mention_type, "other");
  assert.equal(m.extracted_metric.metric, "other");
  assert.equal(m.extracted_metric.value, 100000000);
  assert.equal(coerceExtractionOutput("garbage"), null);
});

await test("extractChunk: one malformed mention is dropped, the rest survive", async () => {
  const chunk = chunkPassages(selectRelevantPassages(passagesFromTurns(TURNS)))[0];
  const fake: ModelCaller = async () => ({
    toolInput: {
      mentions: [
        { locator: "t1", quote_text: "Waymo is now averaging over 250,000 paid rides per week across its markets.", speaker: null, mention_type: "ride_count", extracted_metric: null, confidence: "high" },
        { locator: "t3", quote_text: "Other", speaker: null, mention_type: "operating_loss", extracted_metric: null, confidence: "high" },
      ],
    },
    usage: { input_tokens: 10, output_tokens: 10 },
  });
  const r = await extractChunk(chunk, { fiscal_period: "Q1 2026", event_type: "earnings_call", event_date: "2026-04-29" }, fake);
  assert.equal(r.mentions.length, 1);
  assert.equal(r.dropped.length, 1);
  // A schema failure and an unverifiable quote are different problems and the
  // drop log has to tell them apart.
  assert.equal(r.dropped[0].reason, "invalid_schema");
  assert.equal(r.dropped[0].quote_text, "Other");
  assert.ok(r.dropped[0].detail?.includes("quote_text"));
});

await test("drop log key is stable per event and extraction version", () => {
  assert.equal(dropLogKey("abc-123", 1), "extraction-logs/abc-123/v1.json");
  assert.equal(dropLogKey("abc-123", 2), "extraction-logs/abc-123/v2.json");
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nAll extraction tests passed");
}
main();
