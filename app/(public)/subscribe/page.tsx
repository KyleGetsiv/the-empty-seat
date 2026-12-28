// /subscribe: the form on a page of its own, and where a sign-up that did
// not go through is explained. 404 while the box is closed.
// Spec: plans/lane-41-subscribe.md.

import { notFound } from "next/navigation";
import { subscribeAction } from "@/app/(public)/subscribe/actions";
import { Notice } from "@/components/subscribe/Notice";
import { SubscribeForm } from "@/components/subscribe/SubscribeForm";
import { SUBSCRIBE_PROBLEMS } from "@/lib/subscribe";
import { isSubscribeOpen } from "@/lib/subscribe-env";

export const metadata = {
  title: "Subscribe | The Empty Seat",
  // TODO: user to replace with final copy
  description: "Get a record of what changed on The Empty Seat by email, about once a month. Free.",
};

export default async function SubscribePage({ searchParams }: { searchParams: Promise<{ problem?: string | string[] }> }) {
  if (!isSubscribeOpen()) notFound();
  const { problem } = await searchParams;
  const message = typeof problem === "string" ? SUBSCRIBE_PROBLEMS[problem] : undefined;
  return (
    <Notice title="Subscribe">
      {message && (
        <p role="alert" className="border-l-2 border-accent pl-4 text-foreground">
          {message}
        </p>
      )}
      {/* TODO: user to replace with final copy */}
      <p>
        One email about once a month: the figures that were added or corrected, the cities that opened, and what the
        companies said on their earnings calls. It is assembled from the same reviewed data as the site.
      </p>
      <SubscribeForm idPrefix="page" action={subscribeAction} />
    </Notice>
  );
}
