// lib/admin-health-view.ts
// Pure display helpers for /admin/health. No database, no clock.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part B.

import type { JobHealth } from "@/lib/job-health";

export type HealthTone = "good" | "warn" | "bad" | "muted";

// What the status column says. A job with no rows is "Never run", whatever
// else is true of it: it must never read as healthy.
export function jobStatusLabel(j: Pick<JobHealth, "status" | "neverRun">): { label: string; tone: HealthTone } {
  if (j.neverRun) return { label: "Never run", tone: "warn" };
  switch (j.status) {
    case "healthy":
      return { label: "Healthy", tone: "good" };
    case "late":
      return { label: "Late", tone: "warn" };
    case "empty_streak":
      return { label: "Fetching nothing", tone: "warn" };
    case "failing":
      return { label: "Failing", tone: "bad" };
  }
}

const SEVERITY: Record<JobHealth["status"], number> = { failing: 0, empty_streak: 1, late: 2, healthy: 3 };

// Unhealthy rows first, most serious first; otherwise the given order.
export function sortJobsForDisplay<T extends Pick<JobHealth, "status">>(jobs: readonly T[]): T[] {
  return jobs
    .map((j, i) => ({ j, i }))
    .sort((a, b) => SEVERITY[a.j.status] - SEVERITY[b.j.status] || a.i - b.i)
    .map((x) => x.j);
}

// "3 hours ago", "2 days ago". `now` is a parameter.
export function ago(iso: string | null | undefined, now: Date): string {
  if (!iso) return "never";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const minutes = Math.floor((now.getTime() - t) / 60_000);
  if (minutes < 0) return "in the future";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} days ago`;
}

export function countOrDash(n: number | null | undefined): string {
  return n === null || n === undefined ? "not recorded" : n.toLocaleString("en-US");
}
