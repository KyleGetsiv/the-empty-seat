"use server";

// The subscribe box's three form posts. Each one does its work on the
// server and then sends the browser to a page that says what happened, so
// the forms work with no JavaScript. Spec: plans/lane-41-subscribe.md.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { siteOrigin } from "@/lib/site";
import { confirmSubscription, requestSubscription, sourcePathFrom, unsubscribe, type SubscribeOutcome } from "@/lib/subscribe";
import { clientAddress, clientHash, subscribeDeps } from "@/lib/subscribe-store";

// Where each outcome sends the reader. "accepted" goes to the same page
// whether a confirmation was sent or not, so the page cannot be used to
// find out who is on the list.
export async function subscribeAction(formData: FormData): Promise<void> {
  const requestHeaders = await headers();
  let outcome: SubscribeOutcome;
  try {
    outcome = await requestSubscription(
      {
        email: formData.get("email"),
        website: formData.get("website"),
        clientHash: clientHash(clientAddress(requestHeaders)),
        sourcePath: sourcePathFrom(requestHeaders.get("referer"), siteOrigin()),
      },
      subscribeDeps(),
    );
  } catch (err) {
    // The reason is for the server log only, and never includes the address.
    console.error(`[subscribe] request failed: ${err instanceof Error ? err.message : "unknown error"}`);
    redirect("/subscribe?problem=later");
  }
  if (outcome.result === "accepted") redirect("/subscribe/sent");
  if (outcome.result === "invalid") redirect("/subscribe?problem=address");
  if (outcome.result === "limited") redirect("/subscribe?problem=limit");
  if (outcome.result === "send_failed") redirect("/subscribe?problem=later");
  redirect("/");
}

export async function confirmAction(formData: FormData): Promise<void> {
  let outcome: Awaited<ReturnType<typeof confirmSubscription>>;
  try {
    outcome = await confirmSubscription(formData.get("token"), subscribeDeps());
  } catch (err) {
    console.error(`[subscribe] confirm failed: ${err instanceof Error ? err.message : "unknown error"}`);
    redirect("/subscribe?problem=later");
  }
  if (outcome === "confirmed") redirect("/subscribe/confirmed");
  if (outcome === "invalid") redirect("/subscribe?problem=link");
  redirect("/");
}

export async function unsubscribeAction(formData: FormData): Promise<void> {
  try {
    await unsubscribe(formData.get("token"), subscribeDeps());
  } catch (err) {
    console.error(`[subscribe] unsubscribe failed: ${err instanceof Error ? err.message : "unknown error"}`);
    redirect("/subscribe/unsubscribed?problem=later");
  }
  redirect("/subscribe/unsubscribed");
}
