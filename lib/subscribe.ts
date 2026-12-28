// lib/subscribe.ts
// The subscribe box: what happens when someone leaves an address, confirms
// it, or leaves. Spec: plans/lane-41-subscribe.md.
//
// No I/O here. The database, the sender and the clock arrive as arguments,
// so every path is tested with fakes (scripts/test-subscribe.ts). The real
// ones are in lib/subscribe-store.ts and lib/email/resend.ts.
//
// Rules this file holds:
//  - Double opt-in. A row is "pending" until its confirm link is used.
//  - The only email ever sent from here is the confirmation a person just
//    asked for. Anything else is on the owner-yes list (AGENTS.md).
//  - The answer to "subscribe" never says whether an address was already on
//    the list.
//  - Nothing happens at all unless the box is fully set up and switched on.

export type SubscriberStatus = "pending" | "confirmed" | "unsubscribed";

export interface Subscriber {
  id: string;
  email: string;
  status: SubscriberStatus;
  confirm_token: string;
  unsubscribe_token: string;
  confirmation_sent_at: string | null;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface SubscribeEnv {
  SUBSCRIBE_OPEN?: string;
  RESEND_API_KEY?: string;
  SUBSCRIBE_FROM?: string;
  SUBSCRIBE_MAILING_ADDRESS?: string;
}

export interface SubscribeSettings {
  apiKey: string;
  // "The Empty Seat <hello@example.com>"
  from: string;
  // The postal address printed in every email.
  mailingAddress: string;
}

// The box is open only when the switch is exactly "true" AND everything a
// confirmation needs is present. A switch thrown early, before the key or
// the address exists, shows no form: a form that cannot send is worse than
// no form.
export function subscribeSettings(env: SubscribeEnv): SubscribeSettings | null {
  if (env.SUBSCRIBE_OPEN !== "true") return null;
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.SUBSCRIBE_FROM?.trim();
  const mailingAddress = env.SUBSCRIBE_MAILING_ADDRESS?.trim();
  if (!apiKey || !from || !mailingAddress) return null;
  // The sender must carry a real address: "Name <a@b.c>" or "a@b.c".
  const address = from.match(/<([^<>]+)>\s*$/)?.[1] ?? from;
  if (normalizeEmail(address) === null) return null;
  return { apiKey, from, mailingAddress };
}

// What is missing, for the admin page. Names only, never values.
export function subscribeMissing(env: SubscribeEnv): string[] {
  const missing: string[] = [];
  if (!env.RESEND_API_KEY?.trim()) missing.push("RESEND_API_KEY");
  if (!env.SUBSCRIBE_FROM?.trim()) missing.push("SUBSCRIBE_FROM");
  else {
    const address = env.SUBSCRIBE_FROM.trim().match(/<([^<>]+)>\s*$/)?.[1] ?? env.SUBSCRIBE_FROM.trim();
    if (normalizeEmail(address) === null) missing.push("SUBSCRIBE_FROM (not a valid sender address)");
  }
  if (!env.SUBSCRIBE_MAILING_ADDRESS?.trim()) missing.push("SUBSCRIBE_MAILING_ADDRESS");
  if (env.SUBSCRIBE_OPEN !== "true") missing.push("SUBSCRIBE_OPEN (set to true to show the form)");
  return missing;
}

// ---------------------------------------------------------------------------
// Addresses and tokens
// ---------------------------------------------------------------------------

// Lowercased and trimmed, the form the table requires (migration 0024). Null
// when it is not an address. Deliberately plain: one "@", a dot in the
// domain, no spaces or control characters, no angle brackets, quotes or
// commas (which have no place in an address typed into a form and every
// place in a header injection).
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;
  if (!/^[^\s@<>"',;:\\()[\]\u0000-\u001f\u007f]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) return null;
  const [local, domain] = email.split("@");
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (domain.split(".").some((part) => part === "" || part.startsWith("-") || part.endsWith("-"))) return null;
  if (!/[a-z]/.test(domain.split(".").pop() ?? "")) return null;
  return email;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isToken(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

// The page a form was on, from the Referer header: a path on this site with
// no query string, or null. Never stored if it is anything else.
export function sourcePathFrom(referer: string | null | undefined, origin: string): string | null {
  if (!referer) return null;
  try {
    const url = new URL(referer);
    if (url.origin !== new URL(origin).origin) return null;
    const path = url.pathname;
    return path.startsWith("/") && path.length <= 200 ? path : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The confirmation email
// ---------------------------------------------------------------------------

export interface EmailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

function join(origin: string, path: string): string {
  return `${origin.replace(/\/+$/, "")}${path}`;
}

function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function confirmUrl(origin: string, token: string): string {
  return join(origin, `/subscribe/confirm?token=${token}`);
}

export function unsubscribeUrl(origin: string, token: string): string {
  return join(origin, `/subscribe/unsubscribe?token=${token}`);
}

// The address a mail program posts to for one-click unsubscribe (RFC 8058).
export function oneClickUrl(origin: string, token: string): string {
  return join(origin, `/api/unsubscribe?token=${token}`);
}

// TODO: user to replace with final copy
export function confirmationEmail(args: { origin: string; settings: Pick<SubscribeSettings, "from" | "mailingAddress">; subscriber: Pick<Subscriber, "email" | "confirm_token" | "unsubscribe_token"> }): EmailMessage {
  const { origin, settings, subscriber } = args;
  const confirm = confirmUrl(origin, subscriber.confirm_token);
  const leave = unsubscribeUrl(origin, subscriber.unsubscribe_token);
  const address = settings.mailingAddress.replace(/\s*\n\s*/g, ", ");
  const text = [
    "You asked to subscribe to The Empty Seat.",
    "",
    "Confirm your address by opening this link:",
    confirm,
    "",
    "What you will get: a record of what changed on the site (new figures, corrections, city launches), about once a month. It is free.",
    "",
    "If you did not ask for this, ignore this email and nothing more will be sent. To make sure, open this link:",
    leave,
    "",
    "The Empty Seat",
    address,
    "",
  ].join("\n");
  const html = [
    "<!doctype html>",
    '<html lang="en"><body style="margin:0;padding:24px;background:#FAFAF7;color:#0A0A0A;font-family:Georgia,serif;font-size:16px;line-height:1.5">',
    '<div style="max-width:520px;margin:0 auto">',
    "<p>You asked to subscribe to The Empty Seat.</p>",
    `<p><a href="${esc(confirm)}" style="display:inline-block;padding:10px 18px;background:#1E3A5F;color:#ffffff;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-size:15px">Confirm your address</a></p>`,
    `<p style="font-size:14px;color:#555555">Or open this link: <a href="${esc(confirm)}" style="color:#1E3A5F">${esc(confirm)}</a></p>`,
    "<p>What you will get: a record of what changed on the site (new figures, corrections, city launches), about once a month. It is free.</p>",
    `<p style="font-size:14px;color:#555555">If you did not ask for this, ignore this email and nothing more will be sent. To make sure, <a href="${esc(leave)}" style="color:#1E3A5F">unsubscribe here</a>.</p>`,
    `<p style="font-size:13px;color:#777777;border-top:1px solid #dddddd;padding-top:12px">The Empty Seat<br>${esc(address)}</p>`,
    "</div></body></html>",
  ].join("\n");
  return {
    from: settings.from,
    to: subscriber.email,
    subject: "Confirm your subscription to The Empty Seat",
    text,
    html,
    headers: {
      "List-Unsubscribe": `<${oneClickUrl(origin, subscriber.unsubscribe_token)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// What /subscribe says when a sign-up did not go through.
// TODO: user to replace with final copy
export const SUBSCRIBE_PROBLEMS: Record<string, string> = {
  address: "That does not look like an email address. Check it and try again.",
  limit: "Too many sign-ups have come from this connection in the last hour. Try again later.",
  later: "That could not be completed just now. Nothing was sent. Try again in a few minutes.",
  link: "That confirmation link is no longer valid. Enter your address again to get a new one.",
};

// The privacy paragraph on /methodology, shown while the box is open.
// TODO: user to replace with final copy
export const PRIVACY_LINES: readonly string[] = [
  "If you subscribe, the site stores your email address, the page you signed up on, and the dates you asked, confirmed and (if you do) left. Nothing else is collected about you, and the site sets no advertising or tracking cookies.",
  "Your address is used for one thing: sending you the email you asked for. It is never sold, rented or shared, and it is not shown to anyone, the site's owner included, except as a count.",
  "Every email has a link that removes you in one click, with no login. Sending is handled by an email service (Resend), which receives your address in order to deliver the message.",
];

// ---------------------------------------------------------------------------
// The three actions
// ---------------------------------------------------------------------------

export interface SubscribeStore {
  // Records one attempt by this client and returns how many it has made
  // since `since` (this one included). Also drops attempts older than a day.
  recordAttempt(clientHash: string, since: Date, now: Date): Promise<number>;
  findByEmail(email: string): Promise<Subscriber | null>;
  findByConfirmToken(token: string): Promise<Subscriber | null>;
  findByUnsubscribeToken(token: string): Promise<Subscriber | null>;
  insertPending(email: string, sourcePath: string | null): Promise<Subscriber>;
  // Back to pending with a new confirm token: someone who left and asks
  // again. The time of the last confirmation is kept, so the one-an-hour
  // rule still holds across leaving and coming back.
  reopen(id: string): Promise<Subscriber>;
  // Takes the right to send this address a confirmation now. One statement
  // in the database: it sets the send time to `at` only if no confirmation
  // was sent since `notSince`. Of two requests that arrive together,
  // exactly one gets the row; the other gets null. The row returned is the
  // row as that same statement left it, so the link emailed is the link the
  // row holds at the moment of the claim, whatever was read earlier.
  claimSend(id: string, at: Date, notSince: Date): Promise<Subscriber | null>;
  // Gives the claim back after a failed send: the send time returns to what
  // it was, but only if it still holds this claim's time.
  releaseSend(id: string, at: Date, previous: string | null): Promise<void>;
  // Pending to confirmed, in one statement that also requires the row to
  // still hold this confirm token. False when it was not pending or the
  // link has been replaced since it was read.
  confirm(id: string, token: string, at: Date): Promise<boolean>;
  // Any status to unsubscribed, and the confirm token is replaced so an old
  // confirmation link cannot bring the address back.
  unsubscribe(id: string, at: Date): Promise<void>;
}

export interface SubscribeDeps {
  store: SubscribeStore;
  // `identity` names the confirmation being sent: this address, this link,
  // this window. The sender passes it to the email service as the
  // idempotency key, so the same identity sent twice is one email. It stays
  // the same across a retry after a failed or unanswered send, and changes
  // once a send succeeds or the link is replaced.
  send(message: EmailMessage, identity: string): Promise<void>;
  now(): Date;
  origin: string;
  settings: SubscribeSettings | null;
}

// Sign-ups one client may start in an hour. A household or an office shares
// an address, so this is not one; it is small enough that a script cannot
// use the form to mail strangers in bulk.
export const MAX_ATTEMPTS_PER_HOUR = 5;
// One confirmation per address in this window, however many times it is asked for.
export const RESEND_WINDOW_MINUTES = 60;

export type SubscribeOutcome =
  // Shown the same "check your inbox" page whatever happened to the row.
  | { result: "accepted"; sent: boolean }
  | { result: "closed" }
  | { result: "invalid" }
  | { result: "limited" }
  // The confirmation could not be sent. The person is told, so they are not
  // left waiting for an email that is not coming.
  | { result: "send_failed" };

export interface SubscribeInput {
  email: unknown;
  // The honeypot: a field a person never sees and a script fills in.
  website: unknown;
  clientHash: string;
  sourcePath: string | null;
}

export async function requestSubscription(input: SubscribeInput, deps: SubscribeDeps): Promise<SubscribeOutcome> {
  if (!deps.settings) return { result: "closed" };
  // A filled honeypot gets the same answer as a real sign-up and nothing
  // else: no row, no email, no attempt recorded against a real client.
  if (typeof input.website === "string" && input.website.trim() !== "") return { result: "accepted", sent: false };
  const email = normalizeEmail(input.email);
  if (!email) return { result: "invalid" };

  const now = deps.now();
  const attempts = await deps.store.recordAttempt(input.clientHash, new Date(now.getTime() - 60 * 60 * 1000), now);
  if (attempts > MAX_ATTEMPTS_PER_HOUR) return { result: "limited" };

  let row = await deps.store.findByEmail(email);
  // Already on the list: nothing to do, and the answer does not say so.
  if (row?.status === "confirmed") return { result: "accepted", sent: false };

  const notSince = new Date(now.getTime() - RESEND_WINDOW_MINUTES * 60 * 1000);
  // A first look, to leave early without writing. It is not what enforces
  // the limit: two requests can both pass it. The claim below is.
  const lastSent = row?.confirmation_sent_at ? new Date(row.confirmation_sent_at).getTime() : null;
  if (lastSent !== null && lastSent >= notSince.getTime()) return { result: "accepted", sent: false };

  if (!row) row = await deps.store.insertPending(email, input.sourcePath);
  else if (row.status === "unsubscribed") row = await deps.store.reopen(row.id);
  // The other request may have confirmed it in the meantime.
  if (row.status === "confirmed") return { result: "accepted", sent: false };

  // One confirmation per address per window, decided by the database in one
  // statement before anything is sent (Codex review, pull request 137).
  const previous = row.confirmation_sent_at;
  const claimed = await deps.store.claimSend(row.id, now, notSince);
  if (!claimed) return { result: "accepted", sent: false };

  try {
    // Built from the claimed row, not the one read above: if the address
    // left and signed up again in between, the row read above holds a dead
    // link (Codex review, pull request 137, fourth round).
    await deps.send(confirmationEmail({ origin: deps.origin, settings: deps.settings, subscriber: claimed }), sendIdentity(claimed, previous));
  } catch {
    // Give the claim back, so trying again is not blocked by a send that
    // never happened. If the send did happen and only its answer was lost
    // (a timeout), the retry carries the same identity and the email
    // service sends nothing more.
    await deps.store.releaseSend(row.id, now, previous);
    return { result: "send_failed" };
  }
  return { result: "accepted", sent: true };
}

// What one confirmation is: the row, the link in it, and the send it
// follows. Built from stored state only, never from the clock, so a retry
// of a send that failed (or whose answer never came back) names the same
// confirmation. After a send succeeds the "previous send" moves on, and
// after leaving the link is new, so the next one is a different identity.
export function sendIdentity(row: Pick<Subscriber, "id" | "confirm_token">, previousSentAt: string | null): string {
  return `${row.id}:${row.confirm_token}:${previousSentAt ?? "first"}`;
}

export type ConfirmOutcome = "confirmed" | "invalid" | "closed";

// Using the link twice is harmless: the second use finds a confirmed row.
export async function confirmSubscription(token: unknown, deps: Pick<SubscribeDeps, "store" | "now" | "settings">): Promise<ConfirmOutcome> {
  if (!deps.settings) return "closed";
  if (!isToken(token)) return "invalid";
  const row = await deps.store.findByConfirmToken(token);
  if (!row) return "invalid";
  if (row.status === "confirmed") return "confirmed";
  // An unsubscribed row's token was replaced when it left, so it is not
  // found above. This guards the case anyway.
  if (row.status !== "pending") return "invalid";
  // The token is checked again in the write itself: if the address left and
  // signed up again between the read above and this line, the link in hand
  // is an old one and must not confirm the new sign-up (Codex review,
  // pull request 137).
  return (await deps.store.confirm(row.id, token, deps.now())) ? "confirmed" : "invalid";
}

// Leaving works with the box open or closed, with no login, from any email
// ever sent, and says the same thing whether or not the token matched.
export async function unsubscribe(token: unknown, deps: Pick<SubscribeDeps, "store" | "now">): Promise<"done"> {
  if (!isToken(token)) return "done";
  const row = await deps.store.findByUnsubscribeToken(token);
  if (row && row.status !== "unsubscribed") await deps.store.unsubscribe(row.id, deps.now());
  return "done";
}
