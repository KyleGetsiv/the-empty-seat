// scripts/apply-data-fixes.ts
// Applies a reviewed file of owner-directed corrections (lib/data-fixes.ts).
//
//   npx tsx scripts/apply-data-fixes.ts --file data/fixes/<name>.json           (checks the file, reads and writes nothing)
//   npx tsx scripts/apply-data-fixes.ts --file data/fixes/<name>.json --write   (needs the database key; GitHub Actions only)
//
// Runs only from .github/workflows/apply-data-fixes.yml. Idempotent: an
// operation already applied is reported and skipped.

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { resolve } from "path";
import type { Database, Json } from "@/lib/supabase/types";
import { decideText, describeFix, fileProblems, fixRunFailed, type FixFile, type FixOp } from "@/lib/data-fixes";
import { notifySlack } from "@/lib/notify";

async function main() {
  const at = process.argv.indexOf("--file");
  const path = at > 0 ? process.argv[at + 1] : "";
  if (!/^data\/fixes\/[A-Za-z0-9._-]+\.json$/.test(path)) throw new Error("--file must be data/fixes/<name>.json");
  const write = process.argv.includes("--write");
  const file = JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8")) as FixFile;
  const problems = fileProblems(file);
  if (problems.length > 0) throw new Error(`the file is not valid:\n  ${problems.join("\n  ")}`);
  console.log(`[fixes] ${path}: ${file.fixes.length} operation(s), owner's yes of ${file.approved_by_owner_on}`);
  if (!write) {
    for (const f of file.fixes) console.log(`[fixes] would apply: ${describeFix(f)}`);
    console.log("[fixes] dry run: the file is valid. Nothing was read from or written to the database.");
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required with --write");
  const db = createClient<Database>(url, key, { auth: { persistSession: false } });

  const programs = await db.from("operator_programs").select("id, slug, lead_company_id");
  if (programs.error || !programs.data) throw new Error(`operator_programs read failed: ${programs.error?.message ?? "no data"}`);
  const bySlug = new Map(programs.data.map((p) => [p.slug, p]));

  const done: string[] = [];
  const already: string[] = [];
  const refused: string[] = [];
  const apply = async (f: FixOp): Promise<"done" | "already" | string> => {
    const program = bySlug.get(f.program);
    if (!program) return "no such program";
    if (f.op === "set_program_summary") {
      // The summary shown at the top of a profile is the lead company's.
      const co = await db.from("companies").select("id, status_summary").eq("id", program.lead_company_id);
      if (co.error || !co.data) return `read failed: ${co.error?.message ?? "no data"}`;
      const d = decideText(co.data.map((r) => ({ current: r.status_summary })), f.expect_contains, f.new_summary);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      const w = await db.from("companies").update({ status_summary: f.new_summary }).eq("id", program.lead_company_id).eq("status_summary", d.before).select("id");
      if (w.error || !w.data?.length) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
      console.log(`[fixes]   before: ${d.before}\n[fixes]   after:  ${f.new_summary}`);
      return "done";
    }
    if (f.op === "set_metric_note") {
      const rows = await db.from("disclosed_metrics").select("id, notes").eq("company_id", program.lead_company_id).eq("metric", f.metric).eq("value", f.value).eq("as_of", f.as_of);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const d = decideText(rows.data.map((r) => ({ current: r.notes })), f.expect_contains, f.new_note);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      const w = await db.from("disclosed_metrics").update({ notes: f.new_note }).eq("id", rows.data[0].id).eq("notes", d.before).select("id");
      if (w.error || !w.data?.length) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
      console.log(`[fixes]   before: ${d.before}\n[fixes]   after:  ${f.new_note}`);
      return "done";
    }
    // approve_proposal: the owner's approve button, pressed for him. Exactly
    // one pending proposal for this company, quantity, value and date.
    const live = await db.from("disclosed_metrics").select("id").eq("company_id", program.lead_company_id).eq("metric", f.metric).eq("value", f.value).eq("as_of", f.as_of);
    if (live.error) return `read failed: ${live.error.message}`;
    if ((live.data ?? []).length > 0) return "already";
    const pending = await db.from("proposed_changes").select("id, payload").eq("target_table", "disclosed_metrics").eq("status", "pending").eq("company_id", program.lead_company_id);
    if (pending.error || !pending.data) return `read failed: ${pending.error?.message ?? "no data"}`;
    const match = pending.data.filter((r) => {
      const p = r.payload as { metric?: string; value?: number | string; as_of?: string } | null;
      return p?.metric === f.metric && Number(p.value) === f.value && String(p.as_of ?? "").slice(0, 10) === f.as_of;
    });
    if (match.length !== 1) return match.length === 0 ? "no pending proposal matches" : `${match.length} pending proposals match; a fix must name exactly one`;
    const ok = await db.rpc("approve_proposed_metric", { p_id: match[0].id, p_row: match[0].payload as Json });
    if (ok.error || !ok.data) return `the approve function refused: ${ok.error?.message ?? "no confirmation"}`;
    return "done";
  };

  for (const f of file.fixes) {
    const what = describeFix(f);
    const r = await apply(f);
    if (r === "done") (done.push(what), console.log(`[fixes] DONE     ${what}`));
    else if (r === "already") (already.push(what), console.log(`[fixes] ALREADY  ${what}`));
    else (refused.push(`${what}: ${r}`), console.log(`[fixes] REFUSED  ${what}: ${r}`));
  }
  const summary = `Data fixes (${path}): ${done.length} applied, ${already.length} already in place, ${refused.length} refused.${refused.length ? `\nRefused: ${refused.join("; ")}` : ""}`;
  console.log(`[fixes] ${summary}`);
  const failed = fixRunFailed(refused.length);
  await notifySlack(summary, failed ? "warn" : "info");
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(`[fixes] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
