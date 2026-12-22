// /admin/review: everything waiting for the owner, in one list.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part C. Under the admin
// gate in ../layout.tsx. The rules for what an approval may do live in
// lib/review/apply-plan.ts; this file only wires forms to them.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ReviewInboxView } from "@/components/admin/ReviewInboxView";
import { approveProposal, getInbox, rejectProposal } from "@/lib/review/inbox";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// A server action is a public endpoint whatever page renders its form, so
// each one checks the session itself and does not rely on the layout.
async function requireSession() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
}

function back(params: Record<string, string>): never {
  redirect(`/admin/review?${new URLSearchParams(params).toString()}`);
}

async function approve(formData: FormData) {
  "use server";
  await requireSession();
  const id = String(formData.get("id") ?? "");
  // Only these three fields can be edited here. A blank note clears it.
  const edits = {
    value: String(formData.get("value") ?? ""),
    as_of: String(formData.get("as_of") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  };
  const result = await approveProposal(id, edits, new Date().toISOString().slice(0, 10));
  if (!result.ok) back({ refused: JSON.stringify(result.problems) });
  // The figure is public now: refresh every page that can show it.
  revalidatePath("/", "layout");
  back({ done: result.note ? "approved_unlinked" : "approved" });
}

async function reject(formData: FormData) {
  "use server";
  await requireSession();
  const result = await rejectProposal(String(formData.get("id") ?? ""));
  if (!result.ok) back({ refused: JSON.stringify(result.problems) });
  back({ done: "rejected" });
}

// The banner text comes from this list, never from the address bar.
const DONE_TEXT: Record<string, string> = {
  approved: "Approved and published.",
  approved_unlinked: "Published. The link from the proposal to the published figure could not be recorded.",
  rejected: "Rejected. Nothing was published.",
};

function parseRefused(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 10) : undefined;
  } catch {
    return undefined;
  }
}

export default async function AdminReviewPage({ searchParams }: { searchParams: Promise<{ refused?: string; done?: string }> }) {
  const sp = await searchParams;
  const inbox = await getInbox();
  return <ReviewInboxView inbox={inbox} approve={approve} reject={reject} refused={parseRefused(sp.refused)} done={sp.done ? DONE_TEXT[sp.done] : undefined} />;
}
