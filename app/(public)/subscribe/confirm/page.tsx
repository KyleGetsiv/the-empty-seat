// The page a confirmation link opens. Opening it does nothing: the reader
// presses a button. Mail scanners open every link in an email, and a link
// that confirmed by being opened would let a scanner confirm for someone
// who never asked. Spec: plans/lane-41-subscribe.md.

import { notFound } from "next/navigation";
import { confirmAction } from "@/app/(public)/subscribe/actions";
import { Notice, STEP_ROBOTS, noticeLink } from "@/components/subscribe/Notice";
import { isToken } from "@/lib/subscribe";
import { isSubscribeOpen } from "@/lib/subscribe-env";

export const metadata = { title: "Confirm your subscription | The Empty Seat", robots: STEP_ROBOTS };

export default async function SubscribeConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  if (!isSubscribeOpen()) notFound();
  const { token } = await searchParams;
  if (!isToken(token)) {
    return (
      <Notice title="This link is not valid">
        <p>
          The confirmation link is incomplete. Open it again from the email, or{" "}
          <a href="/subscribe" className={noticeLink}>
            enter your address again
          </a>{" "}
          to get a new one.
        </p>
      </Notice>
    );
  }
  return (
    <Notice title="Confirm your subscription">
      {/* TODO: user to replace with final copy */}
      <p>Press the button to start receiving The Empty Seat by email, about once a month.</p>
      <form action={confirmAction}>
        <input type="hidden" name="token" value={token} />
        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-sm bg-accent px-5 py-2.5 text-sm font-medium leading-none tracking-wide text-white transition-colors hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Confirm
        </button>
      </form>
    </Notice>
  );
}
