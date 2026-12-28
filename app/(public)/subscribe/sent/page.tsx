// Where every accepted sign-up lands. It says the same thing whether or not
// an email went out, so it cannot be used to find out who is on the list.
// Spec: plans/lane-41-subscribe.md.

import { notFound } from "next/navigation";
import { Notice, STEP_ROBOTS } from "@/components/subscribe/Notice";
import { isSubscribeOpen } from "@/lib/subscribe-env";

export const metadata = { title: "Check your inbox | The Empty Seat", robots: STEP_ROBOTS };

export default function SubscribeSentPage() {
  if (!isSubscribeOpen()) notFound();
  return (
    <Notice title="Check your inbox">
      {/* TODO: user to replace with final copy */}
      <p>
        If that address is not already subscribed, a confirmation email is on its way. Open it and confirm to finish.
        Nothing is sent to you until you do.
      </p>
      <p className="text-sm text-muted">
        It can take a few minutes, and it may be in your spam folder. A second confirmation is not sent to the same
        address within an hour.
      </p>
    </Notice>
  );
}
