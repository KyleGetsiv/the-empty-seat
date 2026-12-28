// One-click unsubscribe (RFC 8058). A mail program that shows its own
// "Unsubscribe" button posts here, using the address in the List-Unsubscribe
// header of an email. No login, no page. Spec: plans/lane-41-subscribe.md.
//
// POST does the work. GET only forwards a person to the page with the
// button, so a scanner that opens the address unsubscribes no one.

import { NextResponse, type NextRequest } from "next/server";
import { isToken, unsubscribe } from "@/lib/subscribe";
import { subscribeDeps } from "@/lib/subscribe-store";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  try {
    await unsubscribe(token, subscribeDeps());
  } catch (err) {
    console.error(`[subscribe] one-click unsubscribe failed: ${err instanceof Error ? err.message : "unknown error"}`);
    // A failure the mail program can see and try again.
    return new NextResponse("Not completed. Try again.\n", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  // The same answer whether or not the token matched anyone.
  return new NextResponse("Unsubscribed.\n", { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const to = new URL("/subscribe/unsubscribe", request.url);
  if (isToken(token)) to.searchParams.set("token", token);
  return NextResponse.redirect(to, 303);
}
