// The review inbox, from data already read. Forms post to server actions
// passed in as props, so this renders from a fixture as well.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part C.

import Link from "next/link";
import type { Inbox, InboxProposal } from "@/lib/review/inbox";
import { reasonText } from "@/lib/review/apply-plan";

type Action = (formData: FormData) => Promise<void>;

const TIER_WORDS: Record<string, string> = {
  company_disclosed: "Company disclosed",
  regulatory: "Regulator",
  press_reported: "Press reported",
  community_tracked: "Community tracked",
};

function field(payload: unknown, key: string): string {
  if (typeof payload !== "object" || payload === null) return "";
  const v = (payload as Record<string, unknown>)[key];
  return v === null || v === undefined ? "" : String(v);
}

const input = "w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none";

function ProposalCard({ p, approve, reject }: { p: InboxProposal; approve: Action; reject: Action }) {
  const tier = field(p.payload, "source_tier");
  return (
    <li className="rounded-lg border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-gray-900">
          {p.company}: {p.canApply ? field(p.payload, "metric").replaceAll("_", " ") : p.target_table}
        </h3>
        <span className="text-xs text-gray-400">
          {p.operation === "update" ? "Changes a published figure" : "New figure"} · drafted {p.created_at.slice(0, 10)} · {p.origin}
        </span>
      </div>

      {p.quote_text && (
        <blockquote className="mt-3 border-l-2 border-gray-300 pl-3 text-sm text-gray-700">&ldquo;{p.quote_text}&rdquo;</blockquote>
      )}
      <p className="mt-2 text-xs text-gray-500">
        Source:{" "}
        {p.source ? (
          <a href={p.source.url} className="text-blue-600 hover:underline" target="_blank" rel="noopener noreferrer">
            {p.source.publisher ? `${p.source.publisher}: ` : ""}
            {p.source.title ?? p.source.url}
          </a>
        ) : (
          "missing"
        )}
        {tier && <> · {TIER_WORDS[tier] ?? tier}</>}
        {(p.model || p.second_model) && <> · read by {[p.model, p.second_model].filter(Boolean).join(" and ")}</>}
      </p>

      {p.gate_reasons.length > 0 && (
        <div className="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="font-medium">Why this needs you</p>
          <ul className="mt-1 list-disc pl-5">
            {p.gate_reasons.map((r) => (
              <li key={r}>{reasonText(r)}</li>
            ))}
          </ul>
        </div>
      )}

      {p.canApply ? (
        <form action={approve} className="mt-4">
          <input type="hidden" name="id" value={p.id} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-xs text-gray-500">
              Figure
              <input name="value" defaultValue={field(p.payload, "value")} inputMode="decimal" required className={`${input} mt-1 text-gray-900`} />
            </label>
            <label className="block text-xs text-gray-500">
              As of
              <input name="as_of" type="date" defaultValue={field(p.payload, "as_of")} required className={`${input} mt-1 text-gray-900`} />
            </label>
            <label className="col-span-2 block text-xs text-gray-500">
              Note shown with the figure
              <input name="notes" defaultValue={field(p.payload, "notes")} className={`${input} mt-1 text-gray-900`} />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Approve and publish
            </button>
            <button type="submit" formAction={reject} formNoValidate className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              Reject
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-400">Change the figure, date or note above before approving if the draft is off.</p>
        </form>
      ) : (
        <form action={reject} className="mt-4">
          <input type="hidden" name="id" value={p.id} />
          <pre className="overflow-x-auto rounded bg-gray-50 p-3 text-xs text-gray-700">{JSON.stringify(p.payload, null, 2)}</pre>
          <p className="mt-2 text-sm text-gray-600">Changes to this table cannot be approved from here yet. You can reject it or leave it waiting.</p>
          <button type="submit" className="mt-3 rounded border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
            Reject
          </button>
        </form>
      )}
    </li>
  );
}

export function ReviewInboxView({
  inbox,
  approve,
  reject,
  refused,
  done,
}: {
  inbox: Inbox;
  approve: Action;
  reject: Action;
  // Problems from the last action, if it was refused.
  refused?: string[];
  done?: string;
}) {
  const total = inbox.proposals.length + inbox.events.length;
  return (
    <div className="max-w-4xl">
      <h1 className="mb-1 text-2xl font-semibold text-gray-900">Review</h1>
      <p className="mb-6 text-sm text-gray-500">
        {total === 0
          ? "Nothing is waiting for you."
          : `${inbox.proposals.length} proposed ${inbox.proposals.length === 1 ? "change" : "changes"} and ${inbox.events.length} earnings ${inbox.events.length === 1 ? "document" : "documents"} are waiting.`}{" "}
        Nothing here is public until you approve it.
      </p>

      {refused && refused.length > 0 && (
        <div role="alert" className="mb-6 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <p className="font-medium">Not approved</p>
          <ul className="mt-1 list-disc pl-5">
            {refused.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {done && (
        <div role="status" className="mb-6 rounded border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          {done}
        </div>
      )}

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">Proposed changes</h2>
      {inbox.proposals.length === 0 ? (
        <p className="mb-10 text-sm text-gray-500">None waiting.</p>
      ) : (
        <ul className="mb-10 space-y-4">
          {inbox.proposals.map((p) => (
            <ProposalCard key={p.id} p={p} approve={approve} reject={reject} />
          ))}
        </ul>
      )}

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">Earnings mentions</h2>
      {inbox.events.length === 0 ? (
        <p className="text-sm text-gray-500">None waiting.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
          {inbox.events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm">
              <span className="text-gray-900">
                {e.label} <span className="text-gray-400">({e.eventDate})</span>
              </span>
              <Link href={`/admin/earnings/${e.id}`} className="text-blue-600 hover:underline">
                {e.pendingMentions}
                {inbox.mentionsCapped ? " or more" : ""} to review
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
