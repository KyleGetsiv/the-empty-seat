// The admin health page, from data already read. No clock, no data access,
// so it renders from a fixture as well as the database.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part B.

import Link from "next/link";
import type { AdminHealth } from "@/lib/admin-health";
import { ago, countOrDash, jobStatusLabel, sortJobsForDisplay, type HealthTone } from "@/lib/admin-health-view";

const TONE: Record<HealthTone, string> = {
  good: "bg-green-50 text-green-800 border-green-200",
  warn: "bg-amber-50 text-amber-800 border-amber-200",
  bad: "bg-red-50 text-red-800 border-red-200",
  muted: "bg-gray-50 text-gray-600 border-gray-200",
};

function formatDay(iso: string | null): string {
  if (!iso) return "none on file";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function quarterOf(periodStart: string | null): string {
  if (!periodStart) return "none on file";
  const [y, m] = periodStart.split("-").map(Number);
  return `${y} Q${Math.floor((m - 1) / 3) + 1}`;
}

export function HealthView({ health, now }: { health: AdminHealth; now: Date }) {
  const jobs = sortJobsForDisplay(health.assessment.jobs);
  const unhealthy = jobs.filter((j) => j.status !== "healthy").length;
  const f = health.freshness;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-semibold text-gray-900">Health</h1>
      <p className="mb-8 text-sm text-gray-500">
        {unhealthy === 0
          ? `All ${jobs.length} scheduled jobs are running on schedule.`
          : `${unhealthy} of ${jobs.length} scheduled jobs need attention.`}
      </p>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">Scheduled jobs</h2>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Job</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
              <th scope="col" className="px-4 py-3 font-medium">Last run</th>
              <th scope="col" className="px-4 py-3 font-medium">Last clean run</th>
              <th scope="col" className="px-4 py-3 font-medium">Fetched / changed</th>
              <th scope="col" className="px-4 py-3 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {jobs.map((j) => {
              const s = jobStatusLabel(j);
              return (
                <tr key={j.job} className="align-top">
                  <th scope="row" className="px-4 py-3 font-normal">
                    <span className="block font-medium text-gray-900">{j.label}</span>
                    <span className="block text-xs text-gray-400">{j.job}</span>
                  </th>
                  <td className="px-4 py-3">
                    <span className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${TONE[s.tone]}`}>{s.label}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-gray-700">
                    {ago(j.lastRun?.started_at, now)}
                    {j.lastRun && <span className="block text-xs text-gray-400">ended {j.lastRun.status}</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-gray-700">{ago(j.lastSuccess?.started_at, now)}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-gray-700">
                    {j.lastRun ? `${countOrDash(j.lastRun.rows_fetched)} / ${countOrDash(j.lastRun.rows_changed)}` : "no runs"}
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    <span className="block">{j.reason}</span>
                    {j.lastRun?.detail && <span className="mt-1 block text-xs text-gray-400">Last run: {j.lastRun.detail}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {health.assessment.unknownJobs.length > 0 && (
        <p className="mt-3 text-sm text-amber-800">
          Runs are being recorded under a name nothing is watching: {health.assessment.unknownJobs.join(", ")}.
        </p>
      )}

      <h2 className="mb-3 mt-10 text-sm font-semibold uppercase tracking-wider text-gray-500">Data freshness</h2>
      <p className="mb-3 text-sm text-gray-500">Read from the data itself, whatever the jobs report.</p>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-gray-200 bg-white p-5">
          <dt className="text-sm text-gray-500">Newest CPUC quarter</dt>
          <dd className="mt-1 text-xl font-semibold text-gray-900">{quarterOf(f.newestCpucQuarterStart)}</dd>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-5">
          <dt className="text-sm text-gray-500">Newest reviewed earnings event</dt>
          <dd className="mt-1 text-xl font-semibold text-gray-900">{f.newestReviewedEvent ? formatDay(f.newestReviewedEvent.date) : "none on file"}</dd>
          {f.newestReviewedEvent && <dd className="mt-1 text-xs text-gray-400">{f.newestReviewedEvent.label}</dd>}
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-5">
          <dt className="text-sm text-gray-500">Earnings mentions waiting for review</dt>
          <dd className="mt-1 text-xl font-semibold text-gray-900">{f.pendingMentions.toLocaleString("en-US")}</dd>
          <dd className="mt-1 text-xs">
            <Link href="/admin/earnings" className="text-blue-600 hover:underline">Open the queue</Link>
          </dd>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-5">
          <dt className="text-sm text-gray-500">Proposed changes waiting for review</dt>
          <dd className="mt-1 text-xl font-semibold text-gray-900">{f.pendingProposals.toLocaleString("en-US")}</dd>
        </div>
      </dl>

      <h3 className="mb-2 mt-8 text-sm font-medium text-gray-700">Newest snapshot per operator</h3>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <tbody className="divide-y divide-gray-100">
            {f.snapshots.map((s) => (
              <tr key={s.program}>
                <th scope="row" className="px-4 py-2 font-normal text-gray-900">{s.program}</th>
                <td className="px-4 py-2 text-gray-700">{formatDay(s.newest)}</td>
                <td className="px-4 py-2 text-gray-400">{s.newest ? ago(s.newest, now) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
