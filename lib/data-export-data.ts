// lib/data-export-data.ts
// The database side of the data files: the same read the homepage makes,
// plus one read of source titles. Spec: plans/lane-38-data-download.md.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import { buildScoreboard, type Scoreboard } from "@/lib/scoreboard";
import { asOfRange, getScoreboardLiveInput, type ScoreboardLiveInput } from "@/lib/scoreboard-data";
import { scoreboardExportRows, toExportDocument, type ExportDocument, type ExportRow, type SourceInfo } from "@/lib/data-export";
import { siteOrigin } from "@/lib/site";

export interface ScoreboardExport {
  input: ScoreboardLiveInput;
  board: Scoreboard;
  rows: ExportRow[];
  document: ExportDocument;
  range: { oldest: string; newest: string } | null;
  origin: string;
  generatedAt: string;
}

// Titles and publishers for the source links on the scoreboard. A URL the
// sources table does not hold is left out, and its row's title stays blank.
async function readSources(urls: readonly string[]): Promise<Map<string, SourceInfo>> {
  const out = new Map<string, SourceInfo>();
  if (urls.length === 0) return out;
  const supabase = createSupabasePublicClient();
  const res = await supabase.from("sources").select("url, title, publisher").in("url", [...urls]);
  if (res.error) throw new Error(`data export: sources read failed: ${res.error.message}`);
  for (const s of res.data ?? []) out.set(s.url, { title: s.title, publisher: s.publisher });
  return out;
}

export async function getScoreboardExport(now = new Date()): Promise<ScoreboardExport> {
  const today = now.toISOString().slice(0, 10);
  const input = await getScoreboardLiveInput(today);
  const board = buildScoreboard(input.ranked);
  const urls = new Set<string>();
  for (const op of input.ranked) for (const cell of Object.values(op.cells)) if (cell?.sourceUrl) urls.add(cell.sourceUrl);
  for (const lines of Object.values(input.partials)) for (const line of Object.values(lines)) if (line) urls.add(line.sourceUrl);
  for (const point of Object.values(input.authorized)) urls.add(point.sourceUrl);
  const sources = await readSources([...urls]);
  const rows = scoreboardExportRows(input, board, today, sources);
  const origin = siteOrigin();
  const generatedAt = now.toISOString();
  return { input, board, rows, document: toExportDocument(input, board, rows, generatedAt, origin), range: asOfRange(input.ranked), origin, generatedAt };
}
