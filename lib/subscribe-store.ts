// lib/subscribe-store.ts
// The database and environment side of the subscribe box. Server only.
// Spec: plans/lane-41-subscribe.md.
//
// subscribers and subscribe_attempts have row level security on and no
// policy (migration 0024), so the only way in is the service role, which is
// what this file uses. Nothing here is imported by a client component: the
// "server-only" import makes that a build error.

import "server-only";
import { createHmac, randomUUID } from "crypto";
import { sendWithResend } from "@/lib/email/resend";
import { siteOrigin } from "@/lib/site";
import { type EmailMessage, type SubscribeDeps, type SubscribeStore, type Subscriber, type SubscriberStatus } from "@/lib/subscribe";
import { currentSubscribeSettings } from "@/lib/subscribe-env";
import { supabaseAdmin } from "@/lib/supabase/admin";

// A client, for the rate limit: a keyed hash of its network address. The
// address itself is never stored. The key is a server secret, so the hash
// cannot be reversed by trying every address, and it is used only as a key:
// nothing derived from it leaves the server but this digest.
export function clientHash(address: string | null | undefined): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return createHmac("sha256", `subscribe-attempts:${key}`).update((address ?? "").trim() || "unknown").digest("hex");
}

// The caller's address from the proxy headers. On Vercel the first entry of
// x-forwarded-for is the client; everything after it is infrastructure.
export function clientAddress(headers: { get(name: string): string | null }): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || null;
}

const COLUMNS = "id, email, status, confirm_token, unsubscribe_token, confirmation_sent_at";

function asSubscriber(row: { id: string; email: string; status: string; confirm_token: string; unsubscribe_token: string; confirmation_sent_at: string | null }): Subscriber {
  return { ...row, status: row.status as SubscriberStatus };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const subscribeStore: SubscribeStore = {
  async recordAttempt(hash, since, now) {
    const made = await supabaseAdmin.from("subscribe_attempts").insert({ client_hash: hash, created_at: now.toISOString() });
    if (made.error) throw new Error(`subscribe: attempt not recorded: ${made.error.message}`);
    // Old attempts serve no window any more. Failing to prune is not a
    // reason to refuse a sign-up.
    await supabaseAdmin.from("subscribe_attempts").delete().lt("created_at", new Date(now.getTime() - DAY_MS).toISOString());
    const counted = await supabaseAdmin.from("subscribe_attempts").select("id", { count: "exact", head: true }).eq("client_hash", hash).gte("created_at", since.toISOString());
    if (counted.error || counted.count === null) throw new Error(`subscribe: attempts not counted: ${counted.error?.message ?? "no count"}`);
    return counted.count;
  },
  async findByEmail(email) {
    const res = await supabaseAdmin.from("subscribers").select(COLUMNS).eq("email", email).maybeSingle();
    if (res.error) throw new Error(`subscribe: read failed: ${res.error.message}`);
    return res.data ? asSubscriber(res.data) : null;
  },
  async findByConfirmToken(token) {
    const res = await supabaseAdmin.from("subscribers").select(COLUMNS).eq("confirm_token", token).maybeSingle();
    if (res.error) throw new Error(`subscribe: read failed: ${res.error.message}`);
    return res.data ? asSubscriber(res.data) : null;
  },
  async findByUnsubscribeToken(token) {
    const res = await supabaseAdmin.from("subscribers").select(COLUMNS).eq("unsubscribe_token", token).maybeSingle();
    if (res.error) throw new Error(`subscribe: read failed: ${res.error.message}`);
    return res.data ? asSubscriber(res.data) : null;
  },
  async insertPending(email, sourcePath) {
    const res = await supabaseAdmin.from("subscribers").insert({ email, source_path: sourcePath }).select(COLUMNS).single();
    if (res.error || !res.data) {
      // Two requests for one address at once: the other one made the row.
      const again = await supabaseAdmin.from("subscribers").select(COLUMNS).eq("email", email).maybeSingle();
      if (again.data) return asSubscriber(again.data);
      throw new Error(`subscribe: insert failed: ${res.error?.message ?? "no row"}`);
    }
    return asSubscriber(res.data);
  },
  async reopen(id) {
    // confirmation_sent_at is left as it is: the one-an-hour rule holds
    // across leaving and coming back.
    const res = await supabaseAdmin.from("subscribers").update({ status: "pending", confirm_token: randomUUID(), confirmed_at: null, unsubscribed_at: null }).eq("id", id).eq("status", "unsubscribed").select(COLUMNS).maybeSingle();
    if (res.error) throw new Error(`subscribe: reopen failed: ${res.error.message}`);
    if (res.data) return asSubscriber(res.data);
    // Someone else reopened it first. Use the row as it now stands.
    const now = await supabaseAdmin.from("subscribers").select(COLUMNS).eq("id", id).single();
    if (now.error || !now.data) throw new Error(`subscribe: reopen found no row: ${now.error?.message ?? ""}`);
    return asSubscriber(now.data);
  },
  // Two conditional updates, each one statement. Whichever request's update
  // matches the row first wins; the other matches nothing, because the send
  // time is by then neither empty nor older than the window.
  async claimSend(id, at, notSince) {
    const stamp = at.toISOString();
    // Each update returns the row it wrote, so the caller emails the link
    // the row holds at the claim and not one it read earlier.
    const fresh = await supabaseAdmin.from("subscribers").update({ confirmation_sent_at: stamp }).eq("id", id).eq("status", "pending").is("confirmation_sent_at", null).select(COLUMNS);
    if (fresh.error) throw new Error(`subscribe: send not claimed: ${fresh.error.message}`);
    if ((fresh.data ?? []).length === 1) return asSubscriber(fresh.data![0]);
    const again = await supabaseAdmin.from("subscribers").update({ confirmation_sent_at: stamp }).eq("id", id).eq("status", "pending").lt("confirmation_sent_at", notSince.toISOString()).select(COLUMNS);
    if (again.error) throw new Error(`subscribe: send not claimed: ${again.error.message}`);
    return (again.data ?? []).length === 1 ? asSubscriber(again.data![0]) : null;
  },
  async releaseSend(id, at, previous) {
    const res = await supabaseAdmin.from("subscribers").update({ confirmation_sent_at: previous }).eq("id", id).eq("confirmation_sent_at", at.toISOString());
    if (res.error) throw new Error(`subscribe: claim not released: ${res.error.message}`);
  },
  async confirm(id, token, at) {
    const res = await supabaseAdmin.from("subscribers").update({ status: "confirmed", confirmed_at: at.toISOString() }).eq("id", id).eq("confirm_token", token).eq("status", "pending").select("id");
    if (res.error) throw new Error(`subscribe: confirm failed: ${res.error.message}`);
    return (res.data ?? []).length === 1;
  },
  async unsubscribe(id, at) {
    const res = await supabaseAdmin.from("subscribers").update({ status: "unsubscribed", unsubscribed_at: at.toISOString(), confirm_token: randomUUID() }).eq("id", id).select("id");
    if (res.error) throw new Error(`subscribe: unsubscribe failed: ${res.error.message}`);
    if ((res.data ?? []).length !== 1) throw new Error("subscribe: unsubscribe matched no row");
  },
};

export function subscribeDeps(): SubscribeDeps {
  const settings = currentSubscribeSettings();
  return {
    store: subscribeStore,
    settings,
    origin: siteOrigin(),
    now: () => new Date(),
    send: async (message: EmailMessage, identity: string) => {
      if (!settings) throw new Error("subscribe: not configured");
      await sendWithResend(settings.apiKey, message, { idempotencyKey: idempotencyKey(identity, message) });
    },
  };
}

// The key the email service dedupes on (it remembers a key for 24 hours and
// does not send a second email for one it has already sent). A digest of
// the send's identity, so it holds no address. The message is part of it:
// the service refuses a key reused with different content, and a change to
// the sender or the mailing address between two tries should be a new send,
// not a refusal.
export function idempotencyKey(identity: string, message: EmailMessage): string {
  return `confirm-${createHmac("sha256", "subscribe-confirmation").update(identity).update("\n").update(message.from).update("\n").update(message.subject).update("\n").update(message.text).update("\n").update(message.html).digest("hex").slice(0, 48)}`;
}

// Counts for /admin/subscribers. Counts only: no address leaves the server.
export interface SubscriberCounts {
  pending: number;
  confirmed: number;
  unsubscribed: number;
  // Confirmed in the last seven days.
  confirmedThisWeek: number;
}

export async function getSubscriberCounts(now: Date): Promise<SubscriberCounts | { error: string }> {
  const head = () => supabaseAdmin.from("subscribers").select("id", { count: "exact", head: true });
  const count = async (query: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const res = await query;
    if (res.error || res.count === null) throw new Error(res.error?.message ?? "no count returned");
    return res.count;
  };
  try {
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString();
    const [pending, confirmed, unsubscribed, confirmedThisWeek] = await Promise.all([
      count(head().eq("status", "pending")),
      count(head().eq("status", "confirmed")),
      count(head().eq("status", "unsubscribed")),
      count(head().eq("status", "confirmed").gte("confirmed_at", weekAgo)),
    ]);
    return { pending, confirmed, unsubscribed, confirmedThisWeek };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
