// scripts/ingest-ir-transcript.ts
// Module 4.13: ingest an earnings call transcript from a page saved by hand
// from Alphabet Investor Relations, for a quarter Motley Fool never published.
// abc.xyz blocks non-browser requests, so this script reads a local file and
// makes no request to abc.xyz (see lib/scrapers/transcripts-ir.ts).
//
// 1. Open the event page on abc.xyz/investor in a browser, press Cmd+S,
//    Format "Webpage, Complete", and save it.
// 2. Check what would be stored (writes nothing):
//      npx tsx scripts/ingest-ir-transcript.ts --file <saved.html> \
//        --url <event page address> --period "Q2 2026" --date 2026-07-22
// 3. Same command with --write to store it and create the pending event.
// 4. npx tsx scripts/run-extraction.ts --event <id printed by step 3>
//
// Idempotent: a second --write for a period that already has a call event
// changes nothing.

import { readFileSync } from "fs";
import { resolve } from "path";
import { checkIrIngest, ingestIrTranscript, parseIrTranscript } from "@/lib/scrapers/transcripts-ir";

try {
  const envFile = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
  for (const line of envFile.split("\n")) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
} catch {
  // env vars may already be set in the shell
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const file = arg("--file");
  const url = arg("--url");
  const fiscalPeriod = arg("--period");
  const eventDate = arg("--date");
  if (!file || !url || !fiscalPeriod || !eventDate) {
    throw new Error('usage: --file <saved.html> --url <event page> --period "Q2 2026" --date YYYY-MM-DD [--write]');
  }
  const html = readFileSync(resolve(process.cwd(), file), "utf8");
  const input = { html, url, fiscalPeriod, eventDate };
  const turns = parseIrTranscript(html);
  const { problems, warnings } = checkIrIngest(input, turns);

  if (turns) {
    const speakers = [...new Set(turns.map((t) => t.speaker))];
    const words = turns.reduce((n, t) => n + t.text.split(/\s+/).length, 0);
    console.log(`[ir-ingest] ${fiscalPeriod}: ${turns.length} turns, ${speakers.length} speakers, about ${words} words`);
    console.log(`[ir-ingest] speakers: ${speakers.join(", ")}`);
    const subject = turns.filter((t) => /Waymo|Other Bets/i.test(t.text));
    console.log(`[ir-ingest] ${subject.length} turn(s) mention Waymo or Other Bets: ${subject.map((t) => `t${t.index} ${t.speaker}`).join("; ")}`);
  }
  for (const w of warnings) console.warn(`[ir-ingest] WARNING: ${w}`);
  if (problems.length > 0) {
    for (const p of problems) console.error(`[ir-ingest] PROBLEM: ${p}`);
    process.exit(1);
  }
  if (!process.argv.includes("--write")) {
    console.log("[ir-ingest] check only, nothing written. Re-run with --write to store it.");
    return;
  }
  const result = await ingestIrTranscript(input);
  if (result.status === "exists") {
    console.log(`[ir-ingest] a call event for ${fiscalPeriod} already exists (${result.eventId}); nothing written.`);
  } else {
    console.log(`[ir-ingest] created event ${result.eventId} (${result.turns} turns, ${result.storageKey}), status pending.`);
    console.log(`[ir-ingest] next: npx tsx scripts/run-extraction.ts --event ${result.eventId}`);
  }
}

main().catch((err) => {
  console.error(`[ir-ingest] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
