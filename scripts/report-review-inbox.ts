// scripts/report-review-inbox.ts
// Prints what is waiting in the two review queues, each with a
// recommendation (lib/review/triage.ts). Reads only: this script contains
// no insert, update, delete or database function call.
//
//   npx tsx scripts/report-review-inbox.ts
//
// Run from .github/workflows/report-review-inbox.yml.

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { ADVICE_LABEL, groupByAdvice, recommendMention, recommendProposal, type Recommendation } from "@/lib/review/triage";
import type { StoredReading } from "@/lib/review/mention-flags";
import { readingColumnProblem } from "@/lib/review/reading-audit";
import { notifySlack } from "@/lib/notify";

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t).replace(/\s+/g, " ");

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  const db = createClient<Database>(url, key, { auth: { persistSession: false } });

  const companies = await db.from("companies").select("id, slug, display_name");
  if (companies.error || !companies.data) throw new Error(`companies read failed: ${companies.error?.message ?? "no data"}`);
  const co = new Map(companies.data.map((c) => [c.id, c]));

  const mentions = await db
    .from("waymo_mentions")
    .select("id, quote_text, mention_type, extracted_metric, subject_company_id, event:earnings_events(company_id, subject_company_id, fiscal_period, event_type)")
    .eq("review_status", "pending")
    .order("created_at", { ascending: true })
    .limit(1000);
  if (mentions.error || !mentions.data) throw new Error(`waymo_mentions read failed: ${mentions.error?.message ?? "no data"}`);

  const proposals = await db
    .from("proposed_changes")
    .select("id, payload, company_id, quote_text, gate_reasons, origin, source:sources(url)")
    .eq("status", "pending")
    .eq("target_table", "disclosed_metrics")
    .order("created_at", { ascending: true })
    .limit(1000);
  if (proposals.error || !proposals.data) throw new Error(`proposed_changes read failed: ${proposals.error?.message ?? "no data"}`);

  // Published table readings: is each figure under the period its label
  // claims (plans/lane-29-reading-audit.md)? A report; nothing is changed.
  const published = await db
    .from("waymo_mentions")
    .select("id, quote_text, extracted_metric, event:earnings_events(company_id, fiscal_period, event_type)")
    .eq("review_status", "approved")
    .like("quote_text", "[%")
    .order("created_at", { ascending: true })
    .limit(2000);
  if (published.error || !published.data) throw new Error(`published readings read failed: ${published.error?.message ?? "no data"}`);
  const columnProblems = published.data.flatMap((m) => {
    const reading = (m.extracted_metric ?? null) as StoredReading | null;
    const problem = readingColumnProblem({ quote_text: m.quote_text, value: reading?.value, period: reading?.period });
    if (!problem) return [];
    const e = m.event as unknown as { company_id: string | null; fiscal_period: string; event_type: string } | null;
    const filer = e?.company_id ? co.get(e.company_id) : undefined;
    return [`${m.id.slice(0, 8)} | ${filer?.display_name ?? "?"} ${e?.event_type ?? ""} ${e?.fiscal_period ?? ""} | ${reading?.metric ?? "figure"} ${Number(reading?.value).toLocaleString("en-US")} | ${problem} | "${clip(m.quote_text.replace(/^\[[^\]]*\]\s*/, ""), 120)}"`];
  });

  const mentionItems = mentions.data.map((m) => {
    const e = m.event as unknown as { company_id: string | null; subject_company_id: string | null; fiscal_period: string; event_type: string } | null;
    const filer = e?.company_id ? co.get(e.company_id) : undefined;
    const subject = co.get(m.subject_company_id ?? e?.subject_company_id ?? "") ?? undefined;
    const reading = (m.extracted_metric ?? null) as StoredReading | null;
    const rec: Recommendation = recommendMention({ quote_text: m.quote_text, mention_type: m.mention_type, reading, filerSlug: filer?.slug ?? null, subjectSlug: subject?.slug ?? null });
    const figure = reading && typeof reading.value === "number" ? ` | ${reading.metric ?? "figure"} ${reading.value.toLocaleString("en-US")}${reading.period ? ` (${reading.period})` : ""}` : "";
    return { rec, line: `${m.id.slice(0, 8)} | ${filer?.display_name ?? "?"} ${e?.event_type ?? ""} ${e?.fiscal_period ?? ""} about ${subject?.display_name ?? "?"}${figure} | "${clip(m.quote_text, 170)}"` };
  });

  const proposalItems = proposals.data.map((p) => {
    const row = (p.payload ?? {}) as { metric?: string; value?: number | string; as_of?: string; source_tier?: string };
    const rec = recommendProposal({ tier: row.source_tier ?? null, gate_reasons: p.gate_reasons ?? [], hasQuote: !!p.quote_text && p.quote_text.trim() !== "" });
    const src = (p.source as unknown as { url: string } | null)?.url ?? "";
    return {
      rec,
      line: `${p.id.slice(0, 8)} | ${co.get(p.company_id)?.display_name ?? "?"} ${row.metric ?? "?"} ${Number(row.value).toLocaleString("en-US")} as of ${String(row.as_of ?? "").slice(0, 10)} | ${row.source_tier ?? "?"} | ${clip(src, 90)} | "${clip(p.quote_text ?? "", 140)}"`,
    };
  });

  const print = (title: string, items: { rec: Recommendation; line: string }[]) => {
    console.log(`\n[triage] ${title}: ${items.length} waiting`);
    for (const g of groupByAdvice(items)) {
      console.log(`[triage] ${ADVICE_LABEL[g.advice]} (${g.items.length})`);
      for (const i of g.items) console.log(`[triage]   ${i.line}\n[triage]     why: ${i.rec.why}`);
    }
  };
  print("Scoreboard proposals", proposalItems);
  print("Earnings mentions", mentionItems);

  console.log(`\n[triage] Published table readings: ${published.data.length} checked, ${columnProblems.length} with a figure under another period's column`);
  for (const line of columnProblems) console.log(`[triage]   ${line}`);

  const count = (items: { rec: Recommendation }[]) => groupByAdvice(items).map((g) => `${g.items.length} ${ADVICE_LABEL[g.advice].toLowerCase()}`).join(", ") || "none";
  const summary = `Review inbox: ${proposalItems.length} scoreboard proposal(s) (${count(proposalItems)}); ${mentionItems.length} earnings mention(s) (${count(mentionItems)}).${columnProblems.length > 0 ? ` ${columnProblems.length} published table figure(s) sit under another period's column than their label says; see the log.` : ""}`;
  console.log(`\n[triage] ${summary}`);
  await notifySlack(summary, "info");
}

main().catch((err) => {
  console.error(`[triage] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
