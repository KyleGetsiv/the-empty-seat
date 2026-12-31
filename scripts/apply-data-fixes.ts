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
import { SNAPSHOT_FIGURES, completeQuote, decideCityOpenSinceLaunch, decideMentionReview, decideMetricSource, decideMilestone, decideProgramName, decideSnapshot, decideSourceTitle, decideText, decideWithdrawFigure, describeFix, rowIsPromotionOf, fileProblems, fixRunFailed, type FigureFromQuote, type FixFile, type FixOp, type MentionForReview, type SnapshotOnFile } from "@/lib/data-fixes";
import { notifySlack } from "@/lib/notify";
import { insertPayload } from "@/lib/earnings-promote";
import { loadPassages } from "@/lib/extraction/run";
import { MAX_QUOTE_SPAN, findQuote, normalizeForMatch } from "@/lib/extraction/text";
import { approvalPublishesFigure, recommendMention, type PendingMention } from "@/lib/review/triage";
import type { StoredReading } from "@/lib/review/mention-flags";
import { checkQuote, isApplyTable, planApply, validateDisclosedMetric, type ApplyContext, type ProposalForApply } from "@/lib/review/apply-plan";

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

  const programs = await db.from("operator_programs").select("id, slug, lead_company_id, display_name");
  if (programs.error || !programs.data) throw new Error(`operator_programs read failed: ${programs.error?.message ?? "no data"}`);
  const bySlug = new Map(programs.data.map((p) => [p.slug, p]));

  const today = new Date().toISOString().slice(0, 10);
  const done: string[] = [];
  const already: string[] = [];
  const refused: string[] = [];
  const apply = async (f: FixOp): Promise<"done" | "already" | string> => {
    if (f.op === "set_source_title") {
      const rows = await db.from("sources").select("id, title").eq("url", f.url);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const d = decideSourceTitle(rows.data, f.expect_title, f.new_title);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      // The title and nothing else, and only while it still holds the old one.
      const w = await db.from("sources").update({ title: f.new_title }).in("id", d.ids).eq("title", f.expect_title).select("id");
      if (w.error || (w.data?.length ?? 0) !== d.ids.length) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
      console.log(`[fixes]   before: ${f.expect_title}\n[fixes]   after:  ${f.new_title}`);
      return "done";
    }
    if (f.op === "review_mention") {
      // ids are uuids; the eight characters the report prints bound a range.
      const rows = await db
        .from("waymo_mentions")
        .select("id, quote_text, mention_type, review_status, extracted_metric, disclosed_metric_id, subject_company_id, earnings_event_id, event:earnings_events(company_id, subject_company_id)")
        .gte("id", `${f.mention}-0000-0000-0000-000000000000`)
        .lte("id", `${f.mention}-ffff-ffff-ffff-ffffffffffff`);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const companies = await db.from("companies").select("id, slug");
      if (companies.error || !companies.data) return `read failed: ${companies.error?.message ?? "no data"}`;
      const slugOf = new Map(companies.data.map((c) => [c.id, c.slug]));
      // The inbox report's advice, worked out again from the row as it is now.
      const forReview: MentionForReview[] = rows.data.map((r) => {
        const e = r.event as unknown as { company_id: string | null; subject_company_id: string | null } | null;
        const pending: PendingMention = {
          quote_text: r.quote_text,
          mention_type: r.mention_type,
          reading: (r.extracted_metric ?? null) as StoredReading | null,
          filerSlug: (e?.company_id ? slugOf.get(e.company_id) : null) ?? null,
          subjectSlug: slugOf.get(r.subject_company_id ?? e?.subject_company_id ?? "") ?? null,
        };
        return { id: r.id, quote_text: r.quote_text, review_status: r.review_status, advice: recommendMention(pending).advice, publishesFigure: approvalPublishesFigure(pending), linkedFigure: r.disclosed_metric_id !== null };
      });
      const d = decideMentionReview(f, forReview);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      // The status, and for an approval the mark of a decision made by rule,
      // so the owner sees it on /admin/auto-published and can undo it there
      // (lib/auto-published.ts lists only rows that carry the mark). Nothing
      // else, and only while the quote is still waiting.
      const w =
        d.status === "approved"
          ? await db.from("waymo_mentions").update({ review_status: "approved", auto_approved_at: new Date().toISOString() }).eq("id", d.id).eq("review_status", "pending").select("id, earnings_event_id")
          : await db.from("waymo_mentions").update({ review_status: "rejected" }).eq("id", d.id).eq("review_status", "pending").select("id, earnings_event_id");
      if (w.error || w.data?.length !== 1) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
      console.log(`[fixes]   ${d.status}: "${rows.data[0].quote_text.replace(/\s+/g, " ").slice(0, 110)}"`);
      // As Admin does: a document with nothing left waiting is marked reviewed.
      const eventId = w.data[0].earnings_event_id;
      const left = await db.from("waymo_mentions").select("id", { count: "exact", head: true }).eq("earnings_event_id", eventId).eq("review_status", "pending");
      if (left.error) return `the quote is ${d.status}, but the document's remaining count could not be read: ${left.error.message}`;
      if ((left.count ?? 0) === 0) {
        const s = await db.from("earnings_events").update({ processing_status: "reviewed" }).eq("id", eventId).select("id");
        if (s.error || s.data?.length !== 1) return `the quote is ${d.status}, but the document could not be marked reviewed: ${s.error?.message ?? "no row"}`;
        console.log("[fixes]   nothing is left waiting in this document; it is marked reviewed");
      }
      return "done";
    }
    const program = bySlug.get(f.program);
    if (!program) return "no such program";
    if (f.op === "set_program_name") {
      const d = decideProgramName(program.display_name, f.expect_name, f.new_name);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      // The display name and nothing else, and only while it still holds the old one.
      const w = await db.from("operator_programs").update({ display_name: f.new_name }).eq("id", program.id).eq("display_name", f.expect_name).select("id");
      if (w.error || w.data?.length !== 1) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
      console.log(`[fixes]   before: ${f.expect_name}\n[fixes]   after:  ${f.new_name}`);
      return "done";
    }
    if (f.op === "city_open_since_launch") {
      // The page that reports it must already be a source here.
      const cited = await db.from("sources").select("id").eq("url", f.source_url).limit(1);
      if (cited.error) return `read failed: ${cited.error.message}`;
      if (!cited.data?.length) return "the page cited is not a source on file";
      const rows = await db.from("cities").select("id, status, launch_date, public_access_date").eq("company_id", program.lead_company_id).eq("name", f.city);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const d = decideCityOpenSinceLaunch(rows.data, f.expect_open_month);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      // The open date and nothing else, and only while the row still holds what was read.
      const w = await db.from("cities").update({ public_access_date: d.date }).eq("id", d.id).eq("public_access_date", d.before).eq("launch_date", d.date).eq("status", "public").select("id");
      if (w.error || w.data?.length !== 1) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
      console.log(`[fixes]   open date before: ${d.before}\n[fixes]   open date after:  ${d.date} (the launch date on file)`);
      return "done";
    }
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
    if (f.op === "add_snapshot") {
      const rows = await db.from("competitor_snapshots").select(`snapshot_date, ${SNAPSHOT_FIGURES.join(", ")}`).eq("program_id", program.id);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const d = decideSnapshot(f, rows.data as unknown as SnapshotOnFile[]);
      if (d.action === "already") return "already";
      if (d.action === "refuse") return d.reason;
      // The source, found or created by its address.
      const found = await db.from("sources").select("id").eq("url", f.source.url).limit(1);
      if (found.error) return `read failed: ${found.error.message}`;
      let sourceId = found.data?.[0]?.id as string | undefined;
      if (!sourceId) {
        const made = await db.from("sources").insert({ url: f.source.url, publisher: f.source.publisher, title: f.source.title, published_at: `${f.source.published}T00:00:00Z` }).select("id");
        if (made.error || !made.data?.length) return `write failed: ${made.error?.message ?? "the source was not created"}`;
        sourceId = made.data[0].id as string;
      }
      const w = await db
        .from("competitor_snapshots")
        .insert({ program_id: program.id, snapshot_date: f.snapshot_date, supervision: f.supervision, disclosure_quality: f.disclosure_quality, notes: f.notes, source_id: sourceId, ...f.figures })
        .select("id");
      if (w.error || !w.data?.length) return `write failed: ${w.error?.message ?? "the row was not created"}`;
      console.log(`[fixes]   new row ${w.data[0].id}; the snapshot of ${f.supersedes.snapshot_date} is kept as history`);
      return "done";
    }
    if (f.op === "add_partner") {
      const partner = await db.from("companies").select("id").eq("slug", f.company).limit(1);
      if (partner.error) return `read failed: ${partner.error.message}`;
      const partnerId = partner.data?.[0]?.id as string | undefined;
      if (!partnerId) return `no company "${f.company}" on file; this route does not create companies`;
      // The page that states the partnership must already be a source here.
      const cited = await db.from("sources").select("id").eq("url", f.source_url).limit(1);
      if (cited.error) return `read failed: ${cited.error.message}`;
      if (!cited.data?.length) return "the page cited for the partnership is not a source on file";
      const roles = await db.from("operator_program_roles").select("role").eq("program_id", program.id).eq("company_id", partnerId);
      if (roles.error || !roles.data) return `read failed: ${roles.error?.message ?? "no data"}`;
      if (roles.data.some((r) => r.role === f.role)) return "already";
      const w = await db.from("operator_program_roles").insert({ program_id: program.id, company_id: partnerId, role: f.role }).select("role");
      if (w.error || !w.data?.length) return `write failed: ${w.error?.message ?? "the row was not created"}`;
      console.log(`[fixes]   ${f.company} is now listed as ${f.role} for ${f.program}`);
      return "done";
    }
    if (f.op === "add_milestone") {
      // A milestone belongs to the program's lead company.
      const rows = await db.from("milestones").select("event_date, headline").eq("company_id", program.lead_company_id);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      if (decideMilestone(f, rows.data).action === "already") return "already";
      const src = await db.from("sources").select("id").eq("url", f.source.url).limit(1);
      if (src.error) return `read failed: ${src.error.message}`;
      let milestoneSourceId = src.data?.[0]?.id as string | undefined;
      if (!milestoneSourceId) {
        const made = await db.from("sources").insert({ url: f.source.url, publisher: f.source.publisher, title: f.source.title, published_at: `${f.source.published}T00:00:00Z` }).select("id");
        if (made.error || !made.data?.length) return `write failed: ${made.error?.message ?? "the source was not created"}`;
        milestoneSourceId = made.data[0].id as string;
      }
      const w = await db
        .from("milestones")
        .insert({ company_id: program.lead_company_id, event_date: f.event_date, headline: f.headline.trim(), body: f.body.trim(), tags: f.tags, source_id: milestoneSourceId, is_published: true })
        .select("id");
      if (w.error || !w.data?.length) return `write failed: ${w.error?.message ?? "the row was not created"}`;
      console.log(`[fixes]   new milestone ${w.data[0].id}`);
      return "done";
    }
    if (f.op === "set_metric_source") {
      const rows = await db.from("disclosed_metrics").select("id, source_id, source:sources(url)").eq("company_id", program.lead_company_id).eq("metric", f.metric).eq("value", f.value).eq("as_of", f.as_of);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const filer = await db.from("companies").select("id").eq("slug", f.filing.company).limit(1);
      if (filer.error) return `read failed: ${filer.error.message}`;
      const filerId = filer.data?.[0]?.id as string | undefined;
      if (!filerId) return `no company "${f.filing.company}" on file`;
      const filings = await db.from("earnings_events").select("source_id, storage_key").eq("company_id", filerId).eq("event_type", f.filing.event_type).eq("fiscal_period", f.filing.fiscal_period);
      if (filings.error || !filings.data) return `read failed: ${filings.error?.message ?? "no data"}`;
      // Does the filing's stored copy state the figure, in the words given?
      let stated: boolean | null = null;
      const key = filings.data.length === 1 ? filings.data[0].storage_key : null;
      if (key) {
        try {
          const passages = await loadPassages(db, key);
          const want = normalizeForMatch(f.document_says);
          stated = want.length >= 10 && normalizeForMatch(passages.map((p) => p.text).join(" ")).includes(want);
        } catch (err) {
          console.log(`[fixes]   the stored copy could not be opened: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      const d = decideMetricSource(rows.data.map((r) => ({ id: r.id, source_id: r.source_id, source_url: (r.source as unknown as { url: string } | null)?.url ?? null })), filings.data, f.expect_source_host, stated);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      // The citation and nothing else, and only while it still points where it did.
      const w = await db.from("disclosed_metrics").update({ source_id: d.to }).eq("id", d.id).eq("source_id", d.from).select("id");
      if (w.error || w.data?.length !== 1) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
      const now = await db.from("sources").select("url").eq("id", d.to).maybeSingle();
      console.log(`[fixes]   before: ${(rows.data[0].source as unknown as { url: string } | null)?.url ?? ""}\n[fixes]   after:  ${now.data?.url ?? d.to}`);
      return "done";
    }
    if (f.op === "withdraw_earnings_figure") {
      const rows = await db.from("disclosed_metrics").select("id, company_id, as_of, source_id, stated_by, scope, attribution, notes, created_at").eq("company_id", program.lead_company_id).eq("metric", f.metric).eq("value", f.value).eq("as_of", f.as_of);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const linked = rows.data.length === 1 ? await db.from("waymo_mentions").select("id, quote_text, review_status, event:earnings_events(event_date, event_type, fiscal_period, source_id)").eq("disclosed_metric_id", rows.data[0].id) : { data: [], error: null };
      if (linked.error || !linked.data) return `read failed: ${linked.error?.message ?? "no data"}`;
      // Which of those quotes, approved in Admin, would have written this
      // very row: the same payload the approve path builds, compared field
      // by field. A figure entered another way matches none.
      const createdBy = (row: (typeof rows.data)[number]) =>
        linked.data
          .filter((q) => {
            const e = q.event as unknown as { event_date: string; event_type: string; fiscal_period: string; source_id: string | null } | null;
            if (!e) return false;
            const written = insertPayload({ subjectId: row.company_id, eventDate: e.event_date, eventType: e.event_type, fiscalPeriod: e.fiscal_period, sourceId: e.source_id }, f.metric, f.value);
            return rowIsPromotionOf(row, { as_of: written.as_of, source_id: written.source_id ?? null, stated_by: written.stated_by ?? null, scope: written.scope ?? "", attribution: written.attribution ?? "", notes: written.notes ?? null });
          })
          .map((q) => q.id);
      // The public log is the record of when a figure went up and came down.
      const removed = await db.from("public_changes").select("id").eq("table_name", "disclosed_metrics").eq("company_id", program.lead_company_id).eq("subject", f.metric).eq("kind", "removed").eq("as_of", f.as_of).eq("old_value", String(f.value)).limit(1);
      if (removed.error) return `read failed: ${removed.error.message}`;
      const figures: FigureFromQuote[] = [];
      for (const r of rows.data) {
        const added = await db.from("public_changes").select("changed_at").eq("table_name", "disclosed_metrics").eq("record_id", r.id).eq("kind", "added").order("changed_at", { ascending: true }).limit(1);
        if (added.error) return `read failed: ${added.error.message}`;
        figures.push({ id: r.id, addedOn: added.data?.[0]?.changed_at?.slice(0, 10) ?? null, createdOn: r.created_at?.slice(0, 10) ?? null, createdByQuoteIds: createdBy(r) });
      }
      const d = decideWithdrawFigure(f, figures, linked.data, (removed.data?.length ?? 0) > 0);
      if (d.action !== "write") return d.action === "already" ? "already" : d.reason;
      for (const q of linked.data.filter((x) => d.quoteIds.includes(x.id))) console.log(`[fixes]   ${f.quotes === "reject" ? "quote rejected" : "quote stays"}: "${q.quote_text.replace(/\s+/g, " ").slice(0, 110)}"`);
      // The link first (the figure cannot be removed while a quote points at
      // it), and only on the quotes that were read as resting on this figure.
      const u =
        f.quotes === "reject"
          ? await db.from("waymo_mentions").update({ disclosed_metric_id: null, review_status: "rejected" }).in("id", d.quoteIds).eq("disclosed_metric_id", d.figureId).select("id")
          : await db.from("waymo_mentions").update({ disclosed_metric_id: null }).in("id", d.quoteIds).eq("disclosed_metric_id", d.figureId).select("id");
      if (u.error || u.data?.length !== d.quoteIds.length) return `write failed: ${u.error?.message ?? "a quote changed while this ran"}`;
      // A quote that is not approved may still point at the row; it is let go
      // too, with its status untouched, or the removal below would be refused.
      const rest = linked.data.filter((x) => !d.quoteIds.includes(x.id)).map((x) => x.id);
      if (rest.length > 0) {
        const r2 = await db.from("waymo_mentions").update({ disclosed_metric_id: null }).in("id", rest).eq("disclosed_metric_id", d.figureId).select("id");
        if (r2.error) return `the quotes were unlinked, but another quote still points at the figure: ${r2.error.message}`;
      }
      // The one row, and only while it still holds the value and date named.
      const w = await db.from("disclosed_metrics").delete().eq("id", d.figureId).eq("value", f.value).eq("as_of", f.as_of).select("id");
      if (w.error || w.data?.length !== 1) return `the quotes were unlinked, but the figure was not removed (remove it in Admin, Disclosed Metrics): ${w.error?.message ?? "the row changed while this ran"}`;
      console.log(`[fixes]   withdrawn: ${f.metric} ${f.value.toLocaleString("en-US")} as of ${f.as_of}`);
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
    if (f.op === "complete_mention_quote") {
      // Approved mentions whose quote ends with this text and that belong to
      // this program's company, as the statement's subject or as its filer.
      const rows = await db
        .from("waymo_mentions")
        .select("id, quote_text, page_or_timestamp, subject_company_id, event:earnings_events(storage_key, company_id, subject_company_id)")
        .eq("review_status", "approved")
        .like("quote_text", `%${f.quote_ends_with}%`);
      if (rows.error || !rows.data) return `read failed: ${rows.error?.message ?? "no data"}`;
      const ours = rows.data.filter((r) => {
        const e = r.event as unknown as { company_id: string | null; subject_company_id: string | null } | null;
        return [r.subject_company_id, e?.subject_company_id, e?.company_id].includes(program.lead_company_id);
      });
      const cut = ours.filter((r) => r.quote_text.trim().endsWith(f.quote_ends_with));
      // Nothing still ends there, but a quote runs on past it: already done.
      if (cut.length === 0) return ours.length > 0 ? "already" : "no approved mention's quote ends with this text for this company";
      if (cut.length > 4) return `${cut.length} mentions end with this text; too many to change in one fix`;
      // Work out every new quote before writing any, so a fix is all or nothing.
      const planned: { id: string; before: string; quote: string }[] = [];
      for (const r of cut) {
        const key = (r.event as unknown as { storage_key: string | null } | null)?.storage_key;
        if (!key) return "the mention's document has no stored copy; nothing is changed without it";
        let passages;
        try {
          passages = await loadPassages(db, key);
        } catch (err) {
          return `the stored copy could not be opened (${err instanceof Error ? err.message : String(err)}); nothing is changed without it`;
        }
        const done = completeQuote(r.quote_text, passages.filter((p) => p.speaker === null).map((p) => p.text), MAX_QUOTE_SPAN);
        if (!done.ok) return done.reason;
        // The completed quote must verify exactly as a new quote would.
        if (!findQuote(done.quote, r.page_or_timestamp ?? "", passages)) return "the completed quote did not verify against the stored document";
        planned.push({ id: r.id, before: r.quote_text, quote: done.quote });
      }
      for (const p of planned) {
        const w = await db.from("waymo_mentions").update({ quote_text: p.quote }).eq("id", p.id).eq("quote_text", p.before).eq("review_status", "approved").select("id");
        if (w.error || !w.data?.length) return `write failed: ${w.error?.message ?? "the row changed while this ran"}`;
        console.log(`[fixes]   before: ${p.before}\n[fixes]   after:  ${p.quote}`);
      }
      return "done";
    }
    // approve_proposal: the owner's approve button, pressed for him, with
    // every check the button makes (lib/review/inbox.ts approveProposal):
    // the quote is verified against the stored copy of the source, and the
    // pure planner decides. Exactly one pending proposal for this company,
    // quantity, value and date.
    const live = await db.from("disclosed_metrics").select("id").eq("company_id", program.lead_company_id).eq("metric", f.metric).eq("value", f.value).eq("as_of", f.as_of);
    if (live.error) return `read failed: ${live.error.message}`;
    if ((live.data ?? []).length > 0) return "already";
    const pending = await db
      .from("proposed_changes")
      .select("id, status, target_table, operation, target_id, payload, company_id, source_id, created_at, quote_text, gate_reasons")
      .eq("target_table", "disclosed_metrics")
      .eq("status", "pending")
      .eq("operation", "insert")
      .eq("company_id", program.lead_company_id);
    if (pending.error || !pending.data) return `read failed: ${pending.error?.message ?? "no data"}`;
    const match = pending.data.filter((r) => {
      const p = r.payload as { metric?: string; value?: number | string; as_of?: string } | null;
      return p?.metric === f.metric && Number(p.value) === f.value && String(p.as_of ?? "").slice(0, 10) === f.as_of;
    });
    if (match.length !== 1) return match.length === 0 ? "no pending proposal matches" : `${match.length} pending proposals match; a fix must name exactly one`;
    const proposal: ProposalForApply = { ...match[0], gate_reasons: match[0].gate_reasons ?? [] };
    if (!isApplyTable(proposal.target_table)) return "not a figure proposal";

    const ctx: ApplyContext = { today, existing: null, target: null, quote: { notVerified: "it was not checked." } };
    const src = await db.from("sources").select("storage_key").eq("id", proposal.source_id).maybeSingle();
    if (src.error || !src.data?.storage_key) return `the stored copy of the source could not be found (${src.error?.message ?? "no storage key"}); nothing is approved without it`;
    try {
      const passages = await loadPassages(db, src.data.storage_key);
      ctx.quote = checkQuote(proposal.quote_text, passages.map((p) => p.text), normalizeForMatch);
    } catch (err) {
      return `the stored copy of the source could not be opened (${err instanceof Error ? err.message : String(err)}); nothing is approved without it`;
    }
    const pre = validateDisclosedMetric(proposal.payload, today);
    if (pre.ok) {
      const clash = await db.from("disclosed_metrics").select("id").eq("company_id", proposal.company_id).eq("metric", pre.row.metric).eq("as_of", pre.row.as_of).limit(1);
      if (clash.error || !clash.data) return `could not check for an existing figure: ${clash.error?.message ?? "no data"}`;
      ctx.existing = clash.data[0] ?? null;
    }
    const plan = planApply(proposal, proposal.payload, ctx);
    if (plan.kind === "refuse") return `the approval checks refused it: ${plan.problems.join(" ")}`;
    if (plan.kind !== "insert") return "only a new figure can be approved by a fix";
    const ok = await db.rpc("approve_proposed_metric", { p_id: proposal.id, p_row: plan.row as unknown as Json });
    if (ok.error || !ok.data) return `the approve function refused: ${ok.error?.message ?? "no confirmation"}`;
    return "done";
  };

  for (const f of file.fixes) {
    const what = describeFix(f);
    const r = await apply(f);
    if (r === "done") {
      done.push(what);
      console.log(`[fixes] DONE     ${what}`);
    } else if (r === "already") {
      already.push(what);
      console.log(`[fixes] ALREADY  ${what}`);
    } else {
      refused.push(`${what}: ${r}`);
      console.log(`[fixes] REFUSED  ${what}: ${r}`);
    }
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
