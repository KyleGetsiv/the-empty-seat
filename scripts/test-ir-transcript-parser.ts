// scripts/test-ir-transcript-parser.ts
// Fixture tests for the Alphabet IR transcript parser (module 4.13). Each
// fixture reproduces the real markup of one saved event page, trimmed: the
// plain layout (2024 Q3), the span-wrapped layout (2025 Q1), and the layout
// with &nbsp; inside the label and U+2011 hyphens (2026 Q2).
// Run with: npx tsx scripts/test-ir-transcript-parser.ts

import { strict as assert } from "assert";
import { checkIrIngest, irSpeakerName, irTranscriptBody, parseFiscalPeriod, parseIrTranscript, savedFromUrl } from "@/lib/scrapers/transcripts-ir";

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`ok    ${name}`); }
  catch (err) { failures++; console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`); }
}

const SPAN = `<span style="font-size: 1.6rem; font-style: inherit;">`;
const page = (savedFrom: string, title: string, body: string) => `<!DOCTYPE html>
<!-- saved from url=(0073)${savedFrom} -->
<html><head><title>
	${title}
</title></head><body>
<div class="evergreen-event-attachments"><ul><li><strong>Not a speaker:</strong> <a href="x.pdf">For a PDF version of the transcript, please click here</a></li></ul></div>
<div id="_ctrl0_ctl36_divBody" class="evergreen-event-body">${body}</div>
</div></div>
<script>q4EvergreenHelpers.addToCalendar();</script>
<footer><p><strong>Footer:</strong> not part of the call</p></footer></body></html>`;

const URL_2024 = "https://abc.xyz/investor/events/event-details/2024/2024-q3-earnings-call/";
const URL_2025 = "https://abc.xyz/investor/events/event-details/2025/2025-Q1-Earnings-Call/";
const URL_2026 = "https://abc.xyz/investor/events/event-details/2026/2026-Q2-Earnings-Call-2026-GgTAq7Is0z/default.aspx";

const F2024 = page(URL_2024, "Alphabet Investor Relations - 2024 Q3 Earnings Call", `<div class="EventPage-transcript RichTextBody"><div class="EventPage-transcriptHeading">Transcript</div><p>For a PDF version of the transcript, please click <a href="x.pdf">here</a>.</p><p><i>This transcript is provided for the convenience of investors only, for a full recording please see the&nbsp;</i><a href="y"><i><u>Q3 2024 Earnings Call webcast</u></i></a><i>. </i></p><p><strong>Operator:</strong> Welcome, everyone.</p><p>At this time, all participants are in a listen-only mode.</p><p><strong>Jim Friedland, Senior Director Investor Relations:</strong> Thank you.</p><p><strong>Sundar Pichai, CEO Alphabet and Google:</strong> Thank you, Jim.</p><p>Turning to Other Bets, I want to highlight Waymo, the biggest part of our portfolio.</p><p>Now, each week, Waymo is driving more than one million fully autonomous miles, and serves over one hundred and fifty thousand paid rides -- the first time any AV company has reached this kind of mainstream use.</p><p><strong>Anat Ashkenazi, SVP &amp; CFO, Alphabet and Google:</strong> Thank you, Philipp.</p><p><strong>Stephen Ju (UBS):</strong> Thank you.</p><p><strong>Operator: </strong>Thank you, everyone. You may now disconnect.<br></p></div>`);

const F2025 = page(URL_2025, "Alphabet Investor Relations - 2025 Q1 Earnings Call", `<div class="EventPage-transcriptHeading">Transcript</div><p><i>This transcript is provided for the convenience of investors only.</i></p><p><span><strong>Operator:</strong>&nbsp;</span>Welcome, everyone.</p><p>${SPAN}At this time, all participants are in a listen-only mode.</span></p><p>${SPAN}<strong>Jim Friedland, Senior Director, Investor Relations:</strong>&nbsp;</span>${SPAN}Thank you. Good afternoon, everyone, and welcome to Alphabet’s First Quarter 2025 Earnings Conference Call.</span></p><p>${SPAN}<strong>Ron Josey (Citi):&nbsp;</strong></span>${SPAN}<strong>Great. </strong>Thanks for taking the question.</span></p><p>${SPAN}Philipp, I wanted to touch a little bit more on your comments.</span></p><p>${SPAN}<strong>Philipp Schindler, SVP and CBO, Google:</strong>&nbsp;</span>${SPAN}Thanks, Ron.</span></p><p>${SPAN}<strong>Operator:&nbsp;</strong></span>${SPAN}Thank you, everyone. You may now disconnect.</span></p><br>`);

const F2026 = page(URL_2026, "Alphabet Investor Relations - 2026 Q2 Earnings Call", `<p><em>This transcript is provided for the convenience of investors only, for a full recording please see the </em><a href="y"><em>Q2 2026 Earnings Call webcast</em></a><em>.</em></p>
<p><strong>Operator:&nbsp;</strong>Welcome, everyone.</p>
<p>At this time, all participants are in listen‑only mode.</p>
<p><strong>Sundar Pichai, CEO, Alphabet and Google:&nbsp;</strong>Hi, everyone.</p>
<p>We saw 17% revenue growth in Search &amp; Other.</p>
<p>Waymo introduced its newest vehicle, Ojai, to public riders. This is the first vehicle powered by the sixth‑generation Waymo Driver and will welcome more riders in the coming months.</p>
<p><strong>Ken Gawrelski (Wells Fargo):&nbsp;</strong>Thank you very much. Two questions, please.</p>
<p>First, how would you assess the forecasted returns on compute capacity investments in '27?</p>
<p><strong>Operator:&nbsp;</strong>Thank you, everyone. You may now disconnect.</p>`);

test("irSpeakerName strips titles and firms", () => {
  assert.equal(irSpeakerName("Sundar Pichai, CEO, Alphabet and Google:"), "Sundar Pichai");
  assert.equal(irSpeakerName("Sundar Pichai, CEO Alphabet and Google:"), "Sundar Pichai");
  assert.equal(irSpeakerName("Anat Ashkenazi, SVP & CFO, Alphabet and Google:"), "Anat Ashkenazi");
  assert.equal(irSpeakerName("Brian Nowak (Morgan Stanley):"), "Brian Nowak");
  assert.equal(irSpeakerName("Operator: "), "Operator");
});

test("irTranscriptBody takes the transcript container only", () => {
  const body = irTranscriptBody(F2026)!;
  assert.ok(body.startsWith("<p><em>This transcript"));
  assert.ok(!body.includes("Not a speaker"), "attachments list above the body is excluded");
  assert.ok(!body.includes("Footer"), "content after the body is excluded");
  assert.equal(irTranscriptBody("<div class='other'><p><strong>Operator:</strong> hi</p></div>"), null);
});

test("irTranscriptBody stops at the container's own closing tag", () => {
  // Trailing paragraphs with no <script> between: the first version cut at
  // the next script, so this footer was appended to the last speaker.
  const page =
    '<div class="evergreen-event-body"><p><strong>Operator:</strong> Welcome.</p>' +
    '<div class="note"><p>Inside a nested div.</p></div>' +
    '<p><strong>Sundar Pichai, CEO:</strong> Thanks.</p></div>' +
    '<p>Footer links</p><div><p><strong>Related:</strong> not a speaker</p></div>';
  const body = irTranscriptBody(page)!;
  assert.ok(body.includes("Inside a nested div."), "a nested div stays inside the body");
  assert.ok(body.endsWith("Thanks.</p>"), "the body ends at its own closing tag");
  assert.ok(!body.includes("Footer") && !body.includes("Related"), "nothing after the container is included");
  const turns = parseIrTranscript(page)!;
  assert.deepEqual(turns.map((t) => t.speaker), ["Operator", "Sundar Pichai"]);
  assert.equal(turns[1].text, "Thanks.");
  // A truncated save whose divs never balance falls back, it does not return null.
  assert.ok(irTranscriptBody('<div class="evergreen-event-body"><p>cut off')!.includes("cut off"));
});

test("plain layout (2024 Q3): turns, continuation paragraphs, preamble dropped", () => {
  const turns = parseIrTranscript(F2024)!;
  assert.deepEqual(turns.map((t) => t.speaker), ["Operator", "Jim Friedland", "Sundar Pichai", "Anat Ashkenazi", "Stephen Ju", "Operator"]);
  assert.deepEqual(turns.map((t) => t.index), [0, 1, 2, 3, 4, 5]);
  assert.equal(turns[0].text, "Welcome, everyone.\n\nAt this time, all participants are in a listen-only mode.");
  assert.ok(turns[2].text.includes("serves over one hundred and fifty thousand paid rides"));
  assert.ok(!turns.some((t) => /convenience of investors|PDF version/.test(t.text)), "preamble is not part of the call");
  assert.equal(turns[5].text, "Thank you, everyone. You may now disconnect.");
});

test("span-wrapped layout (2025 Q1): label inside spans; bold non-label stays text", () => {
  const turns = parseIrTranscript(F2025)!;
  assert.deepEqual(turns.map((t) => t.speaker), ["Operator", "Jim Friedland", "Ron Josey", "Philipp Schindler", "Operator"]);
  assert.ok(turns[1].text.startsWith("Thank you. Good afternoon"));
  assert.ok(turns[1].text.includes("Alphabet’s First Quarter"), "typographic apostrophe kept as published");
  assert.equal(turns[2].text, "Great. Thanks for taking the question.\n\nPhilipp, I wanted to touch a little bit more on your comments.");
  assert.ok(!turns.some((t) => t.speaker === "Great."));
});

test("2026 Q2 layout: nbsp inside the label, entities decoded, U+2011 folded", () => {
  const turns = parseIrTranscript(F2026)!;
  assert.deepEqual(turns.map((t) => t.speaker), ["Operator", "Sundar Pichai", "Ken Gawrelski", "Operator"]);
  assert.ok(turns[0].text.includes("listen-only mode"));
  assert.ok(turns[1].text.includes("Search & Other"));
  assert.ok(turns[1].text.includes("sixth-generation Waymo Driver"));
  assert.ok(!turns.some((t) => /[‐‑]/.test(t.text)));
  // "First, how would you..." is a continuation, not a speaker.
  assert.ok(turns[2].text.includes("First, how would you assess"));
});

test("parseIrTranscript returns null without the container or without labels", () => {
  assert.equal(parseIrTranscript("<html><body><p><strong>Operator:</strong> hi</p></body></html>"), null);
  assert.equal(parseIrTranscript(page(URL_2026, "t", "<p>No labels here.</p>")), null);
  assert.equal(parseIrTranscript("<html><head><title>Just a moment...</title></head><body></body></html>"), null);
});

test("savedFromUrl and parseFiscalPeriod", () => {
  assert.equal(savedFromUrl(F2026), URL_2026);
  assert.equal(savedFromUrl("<html></html>"), null);
  assert.deepEqual(parseFiscalPeriod("Q2 2026"), { q: 2, year: 2026 });
  assert.equal(parseFiscalPeriod("2026 Q2"), null);
  assert.equal(parseFiscalPeriod("Q5 2026"), null);
});

const full = (html: string, n: number) => {
  // pad a fixture to a plausible call length so the turn-count check passes
  const t = parseIrTranscript(html)!;
  const out = [...t];
  while (out.length < n) out.splice(1, 0, { speaker: "Sundar Pichai", text: "x", index: 0 });
  return out;
};

test("checkIrIngest accepts a matching file and inputs", () => {
  const r = checkIrIngest({ html: F2026, url: URL_2026, fiscalPeriod: "Q2 2026", eventDate: "2026-07-22" }, full(F2026, 40));
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.warnings, []);
});

test("checkIrIngest refuses the wrong quarter, the wrong url, bad inputs, a short parse", () => {
  const wrongQ = checkIrIngest({ html: F2025, url: URL_2025, fiscalPeriod: "Q2 2026", eventDate: "2026-07-22" }, full(F2025, 40));
  assert.ok(wrongQ.problems.some((p) => /does not name the 2026 Q2/.test(p)));
  const wrongUrl = checkIrIngest({ html: F2026, url: URL_2025, fiscalPeriod: "Q2 2026", eventDate: "2026-07-22" }, full(F2026, 40));
  assert.ok(wrongUrl.problems.some((p) => /saved from/.test(p)));
  const bad = checkIrIngest({ html: F2026, url: "https://example.com/x", fiscalPeriod: "2026 Q2", eventDate: "July 22" }, full(F2026, 40));
  assert.equal(bad.problems.length, 4);
  const short = checkIrIngest({ html: F2026, url: URL_2026, fiscalPeriod: "Q2 2026", eventDate: "2026-07-22" }, parseIrTranscript(F2026));
  assert.ok(short.problems.some((p) => /only 4 speaker turns/.test(p)));
});

test("checkIrIngest names the Cloudflare challenge page", () => {
  const html = "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body></body></html>";
  const r = checkIrIngest({ html, url: URL_2026, fiscalPeriod: "Q2 2026", eventDate: "2026-07-22" }, parseIrTranscript(html));
  assert.ok(r.problems.some((p) => /challenge page/.test(p)));
  assert.ok(r.problems.some((p) => /no transcript found/.test(p)));
});

test("checkIrIngest warns on a truncated transcript", () => {
  const cut = full(F2026, 40).slice(0, -1);
  const r = checkIrIngest({ html: F2026, url: URL_2026, fiscalPeriod: "Q2 2026", eventDate: "2026-07-22" }, cut);
  assert.ok(r.warnings.some((w) => /cut short/.test(w)));
});

if (failures > 0) { console.error(`\n${failures} test(s) failed`); process.exit(1); }
console.log("\nall IR transcript parser tests passed");
