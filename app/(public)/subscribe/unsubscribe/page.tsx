// The page an unsubscribe link opens: one button. It works with no login,
// and whether or not the subscribe box is open, because leaving must always
// work. Mail programs that support one-click unsubscribe post to
// /api/unsubscribe and never show this page.
// Spec: plans/lane-41-subscribe.md.

import { unsubscribeAction } from "@/app/(public)/subscribe/actions";
import { Notice, STEP_ROBOTS } from "@/components/subscribe/Notice";
import { isToken } from "@/lib/subscribe";

export const metadata = { title: "Unsubscribe | The Empty Seat", robots: STEP_ROBOTS };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  if (!isToken(token)) {
    return (
      <Notice title="This link is not valid">
        <p>The unsubscribe link is incomplete. Open it again from any email you were sent, or use the contact link below and you will be removed by hand.</p>
      </Notice>
    );
  }
  return (
    <Notice title="Unsubscribe">
      <p>Press the button and no further email will be sent to this address.</p>
      <form action={unsubscribeAction}>
        <input type="hidden" name="token" value={token} />
        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-sm bg-accent px-5 py-2.5 text-sm font-medium leading-none tracking-wide text-white transition-colors hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Unsubscribe
        </button>
      </form>
    </Notice>
  );
}
