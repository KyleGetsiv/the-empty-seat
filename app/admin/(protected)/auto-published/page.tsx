// /admin/auto-published: everything approved or published by rule, with an
// undo on each. Spec: plans/lane-10-auto-review.md, part 4. Under the admin
// gate in ../layout.tsx; reads and writes with the service role on the server.

import Link from "next/link";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { revalidateOperatorPages } from "@/lib/revalidate-figures";
import { WINDOWS, arrange, getAutoApplied, getAutoPublished, undoAutoApplied, undoAutoApproval, windowDays, type AutoRow } from "@/lib/auto-published";

// Always read at request time: this page is the owner's check on the rule.
export const dynamic = "force-dynamic";

const METRIC_LABEL: Record<string, string> = {
  weekly_rides: "paid rides per week",
  cumulative_trips: "cumulative trips",
  fleet_size: "fleet size",
  cities_count: "cities live",
  autonomous_miles_cumulative: "driverless miles (cumulative)",
};

function day(iso: string): string {
  return iso.slice(0, 10);
}

export default async function AutoPublishedPage({ searchParams }: { searchParams: Promise<{ days?: string | string[] }> }) {
  const days = windowDays((await searchParams).days);
  const rows = await getAutoPublished(supabaseAdmin, new Date(), days);
  const { figures, quoteGroups } = arrange(rows);
  const quoteCount = rows.length - figures.length;
  const applied = await getAutoApplied(supabaseAdmin, new Date(), days);

  async function undoApplied(formData: FormData) {
    "use server";
    await undoAutoApplied(supabaseAdmin, formData.get("proposal_id") as string);
    revalidatePath("/");
    revalidateOperatorPages();
    revalidatePath("/admin/auto-published");
    revalidatePath("/admin/review");
  }

  async function undo(formData: FormData) {
    "use server";
    const id = formData.get("mention_id") as string;
    await undoAutoApproval(supabaseAdmin, id);
    revalidatePath("/");
    revalidatePath("/earnings");
    revalidatePath("/earnings/[slug]", "page");
    revalidateOperatorPages();
    revalidatePath("/admin/auto-published");
    revalidatePath("/admin/earnings");
  }

  const UndoButton = ({ row }: { row: AutoRow }) => (
    <form action={undo}>
      <input type="hidden" name="mention_id" value={row.id} />
      <button type="submit" className="rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100">
        Undo
      </button>
    </form>
  );

  return (
    <div className="max-w-4xl">
      <h1 className="text-xl font-semibold text-gray-900">Published without your click</h1>
      <p className="mt-2 text-sm text-gray-600">
        Everything the rules approved in the last {days} days. A quote is listed when it was verified word for word against its document. A figure is
        listed when two models agreed on it and its quote verified. Undo takes an item off the site and stops it from being approved again.
      </p>
      <p className="mt-3 flex gap-3 text-sm">
        {WINDOWS.map((w) => (
          <Link key={w} href={`/admin/auto-published?days=${w}`} className={w === days ? "font-semibold text-gray-900" : "text-blue-700 hover:underline"}>
            Last {w} days
          </Link>
        ))}
      </p>

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wider text-gray-500">Figures published ({figures.length})</h2>
      {figures.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">None in this period.</p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-200 rounded border border-gray-200 bg-white">
          {figures.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-4 p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">
                  {r.subject ?? "Unknown operator"}: {r.figure!.value.toLocaleString("en-US")} {METRIC_LABEL[r.figure!.metric] ?? r.figure!.metric}, as of {r.figure!.as_of}
                </p>
                <p className="mt-1 text-sm text-gray-700">&ldquo;{r.quote_text}&rdquo;</p>
                <p className="mt-1 text-xs text-gray-500">
                  {r.event.filer ?? "Unknown filer"}, {r.event.event_type.replace(/_/g, " ")} for {r.event.fiscal_period} ({r.event.event_date}). Published {day(r.auto_approved_at)}.{" "}
                  {r.event.source_url ? (
                    <a href={r.event.source_url} className="text-blue-700 hover:underline" target="_blank" rel="noreferrer">
                      Source
                    </a>
                  ) : null}
                </p>
              </div>
              <UndoButton row={r} />
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wider text-gray-500">Scoreboard figures from research ({applied.length})</h2>
      <p className="mt-1 text-xs text-gray-500">
        A researched figure from a company or regulator page, published when a second model read the same number from the passage. Undo removes the
        figure, unless an approved earnings statement also supports it.
      </p>
      {applied.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">None in this period.</p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-200 rounded border border-gray-200 bg-white">
          {applied.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-4 p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">
                  {r.company ?? "Unknown operator"}: {r.value.toLocaleString("en-US")} {METRIC_LABEL[r.metric] ?? r.metric}, as of {r.as_of}
                </p>
                <p className="mt-1 text-sm text-gray-700">&ldquo;{r.quote_text}&rdquo;</p>
                <p className="mt-1 text-xs text-gray-500">
                  Published {day(r.applied_at)}.{" "}
                  {r.source_url ? (
                    <a href={r.source_url} className="text-blue-700 hover:underline" target="_blank" rel="noreferrer">
                      Source
                    </a>
                  ) : null}
                </p>
              </div>
              <form action={undoApplied}>
                <input type="hidden" name="proposal_id" value={r.id} />
                <button type="submit" className="rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100">
                  Undo
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wider text-gray-500">Quotes approved ({quoteCount})</h2>
      {quoteGroups.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">None in this period.</p>
      ) : (
        quoteGroups.map((g) => (
          <details key={g.event.id} className="mt-2 rounded border border-gray-200 bg-white">
            <summary className="cursor-pointer p-3 text-sm text-gray-900">
              {g.event.filer ?? "Unknown filer"}, {g.event.event_type.replace(/_/g, " ")} for {g.event.fiscal_period} ({g.event.event_date}): {g.rows.length}{" "}
              {g.rows.length === 1 ? "quote" : "quotes"}
            </summary>
            <p className="px-3 text-xs text-gray-500">
              <Link href={`/admin/earnings/${g.event.id}`} className="text-blue-700 hover:underline">
                Open this document in the review queue
              </Link>
              {g.event.source_url ? (
                <>
                  {" "}
                  or read the{" "}
                  <a href={g.event.source_url} className="text-blue-700 hover:underline" target="_blank" rel="noreferrer">
                    source
                  </a>
                </>
              ) : null}
            </p>
            <ul className="mt-2 divide-y divide-gray-100">
              {g.rows.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-4 p-3">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-800">&ldquo;{r.quote_text}&rdquo;</p>
                    <p className="mt-1 text-xs text-gray-500">
                      About {r.subject ?? "an unnamed operator"}; {r.mention_type.replace(/_/g, " ")}.
                    </p>
                  </div>
                  <UndoButton row={r} />
                </li>
              ))}
            </ul>
          </details>
        ))
      )}
    </div>
  );
}
