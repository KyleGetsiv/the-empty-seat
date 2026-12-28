// After a confirmation. Spec: plans/lane-41-subscribe.md.

import { notFound } from "next/navigation";
import { Notice, STEP_ROBOTS, noticeLink } from "@/components/subscribe/Notice";
import { isSubscribeOpen } from "@/lib/subscribe-env";

export const metadata = { title: "You are subscribed | The Empty Seat", robots: STEP_ROBOTS };

export default function SubscribeConfirmedPage() {
  if (!isSubscribeOpen()) notFound();
  return (
    <Notice title="You are subscribed">
      {/* TODO: user to replace with final copy */}
      <p>Your address is confirmed. The next email goes out with the next monthly record.</p>
      <p className="text-sm text-muted">
        Every email carries a link to leave in one click. Until then, the{" "}
        <a href="/changelog" className={noticeLink}>
          changelog
        </a>{" "}
        lists each change as it happens.
      </p>
    </Notice>
  );
}
