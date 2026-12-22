// /admin/health: is every scheduled job alive, and how fresh is the data.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part B. Under the admin
// gate in ../layout.tsx; reads with the service role on the server.

import { HealthView } from "@/components/admin/HealthView";
import { getAdminHealth } from "@/lib/admin-health";

// Always read at request time: a cached health page is a stale one.
export const dynamic = "force-dynamic";

export default async function AdminHealthPage() {
  const now = new Date();
  const health = await getAdminHealth(now);
  return <HealthView health={health} now={now} />;
}
