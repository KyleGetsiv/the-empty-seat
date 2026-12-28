// /admin/subscribers: how many, by status, and whether the box is set up.
// Counts only. No address is shown or sent to the browser.
// Spec: plans/lane-41-subscribe.md. Under the admin gate in ../layout.tsx;
// reads with the service role on the server.

import { currentSubscribeMissing, isSubscribeOpen } from "@/lib/subscribe-env";
import { getSubscriberCounts } from "@/lib/subscribe-store";

export const dynamic = "force-dynamic";

function Count({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="rounded border border-gray-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">{value.toLocaleString("en-US")}</p>
      <p className="mt-1 text-xs text-gray-500">{note}</p>
    </div>
  );
}

export default async function AdminSubscribersPage() {
  const open = isSubscribeOpen();
  const missing = currentSubscribeMissing();
  const counts = await getSubscriberCounts(new Date());
  return (
    <div className="max-w-3xl p-8">
      <h1 className="text-xl font-semibold text-gray-900">Subscribers</h1>
      <p className="mt-1 text-sm text-gray-600">Counts only. Addresses are never shown here or sent to the browser.</p>

      <div className={`mt-6 rounded border p-4 text-sm ${open ? "border-green-200 bg-green-50 text-green-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
        {open ? (
          <p>The subscribe form is showing on the site.</p>
        ) : (
          <>
            <p className="font-medium">The subscribe form is hidden.</p>
            <p className="mt-1">It shows once all of these are set in Vercel (Settings, Environment Variables), followed by a redeploy:</p>
            <ul className="mt-2 list-disc pl-5">
              {missing.map((m) => (
                <li key={m}>
                  <code>{m}</code>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {"error" in counts ? (
        <p className="mt-6 rounded border border-red-200 bg-red-50 p-4 text-sm text-red-900">The counts could not be read: {counts.error}</p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Count label="Confirmed" value={counts.confirmed} note="will receive email" />
          <Count label="This week" value={counts.confirmedThisWeek} note="confirmed in 7 days" />
          <Count label="Pending" value={counts.pending} note="asked, not confirmed" />
          <Count label="Left" value={counts.unsubscribed} note="unsubscribed" />
        </div>
      )}

      <p className="mt-6 text-xs text-gray-500">
        Nothing is sent to anyone except the one confirmation email a person asks for. The email service&apos;s free plan
        sends 100 emails a day; past that, a new sign-up is told to try again later and no address is lost.
      </p>
    </div>
  );
}
