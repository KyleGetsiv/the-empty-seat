// After leaving. Says the same thing whether or not the link matched a
// subscriber. Spec: plans/lane-41-subscribe.md.

import { Notice, STEP_ROBOTS } from "@/components/subscribe/Notice";

export const metadata = { title: "Unsubscribed | The Empty Seat", robots: STEP_ROBOTS };

export default async function UnsubscribedPage({ searchParams }: { searchParams: Promise<{ problem?: string | string[] }> }) {
  const { problem } = await searchParams;
  if (problem === "later") {
    return (
      <Notice title="That did not go through">
        <p role="alert">The request could not be completed just now. Open the link again in a few minutes, or use the contact link below and you will be removed by hand.</p>
      </Notice>
    );
  }
  return (
    <Notice title="You are unsubscribed">
      <p>No further email will be sent to this address.</p>
    </Notice>
  );
}
