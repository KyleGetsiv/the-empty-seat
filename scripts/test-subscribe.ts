// The subscribe box: sign-up, confirm, leave, the email, and the switch.
// No database, no network: a fake store and a fake sender.
// Run: npx tsx scripts/test-subscribe.ts
// Plan: plans/lane-41-subscribe.md.

import { strict as assert } from "assert";
import { existsSync, readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Notice } from "@/components/subscribe/Notice";
import { SUBSCRIBE_PROMISE, SubscribeForm } from "@/components/subscribe/SubscribeForm";
import { checkPage, visibleText } from "@/lib/checks/live-site";
import { EmailSendError, sendWithResend } from "@/lib/email/resend";
import { EXCLUDED_ROUTES, STATIC_ROUTES } from "@/lib/site-map";
import { VISIT_LINES, isCountedPath } from "@/lib/visits";
import {
  MAX_ATTEMPTS_PER_HOUR,
  PRIVACY_LINES,
  RESEND_WINDOW_MINUTES,
  SUBSCRIBE_PROBLEMS,
  confirmSubscription,
  confirmationEmail,
  isToken,
  normalizeEmail,
  requestSubscription,
  sendIdentity,
  sourcePathFrom,
  subscribeMissing,
  subscribeSettings,
  unsubscribe,
  type EmailMessage,
  type SubscribeDeps,
  type SubscribeStore,
  type Subscriber,
} from "@/lib/subscribe";

let failures = 0;
const pending: Promise<void>[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  const pass = () => console.log(`ok    ${name}`);
  const fail = (err: unknown) => {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  };
  try {
    const r = fn();
    if (r instanceof Promise) pending.push(r.then(pass, fail));
    else pass();
  } catch (err) {
    fail(err);
  }
}

const ORIGIN = "https://example.test";
const SETTINGS = { apiKey: "re_test_key", from: "The Empty Seat <hello@example.test>", mailingAddress: "PO Box 1\nSan Francisco, CA 94109" };
const OPEN_ENV = { SUBSCRIBE_OPEN: "true", RESEND_API_KEY: "re_test_key", SUBSCRIBE_FROM: SETTINGS.from, SUBSCRIBE_MAILING_ADDRESS: SETTINGS.mailingAddress };

let seq = 0;
const token = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

// A store that behaves like the table: one row per address, tokens unique.
function world(opts: { settings?: SubscribeDeps["settings"]; failSend?: boolean } = {}) {
  const rows: (Subscriber & { source_path: string | null; confirmed_at: string | null; unsubscribed_at: string | null })[] = [];
  const attempts: { hash: string; at: number }[] = [];
  const sent: EmailMessage[] = [];
  const claims: string[] = [];
  const keys: string[] = [];
  let clock = Date.UTC(2027, 0, 10, 12, 0, 0);
  const state = { failSend: opts.failSend ?? false, loseAnswer: false };
  const store: SubscribeStore = {
    async recordAttempt(hash, since, now) {
      attempts.push({ hash, at: now.getTime() });
      return attempts.filter((a) => a.hash === hash && a.at >= since.getTime()).length;
    },
    async findByEmail(email) {
      return rows.find((r) => r.email === email) ?? null;
    },
    async findByConfirmToken(t) {
      return rows.find((r) => r.confirm_token === t) ?? null;
    },
    async findByUnsubscribeToken(t) {
      return rows.find((r) => r.unsubscribe_token === t) ?? null;
    },
    async insertPending(email, sourcePath) {
      // The table allows one row per address. The real store, on that
      // refusal, returns the row the other request made.
      const taken = rows.find((r) => r.email === email);
      if (taken) return taken;
      const row = { id: `row-${rows.length + 1}`, email, status: "pending" as const, confirm_token: token(), unsubscribe_token: token(), confirmation_sent_at: null, source_path: sourcePath, confirmed_at: null, unsubscribed_at: null };
      rows.push(row);
      return row;
    },
    async reopen(id) {
      const row = rows.find((r) => r.id === id)!;
      if (row.status === "unsubscribed") Object.assign(row, { status: "pending", confirm_token: token(), confirmed_at: null, unsubscribed_at: null });
      return row;
    },
    // As the database does it: one step, no await between the test and the write.
    async claimSend(id, at, notSince) {
      const row = rows.find((r) => r.id === id)!;
      if (row.status !== "pending") return null;
      if (row.confirmation_sent_at !== null && new Date(row.confirmation_sent_at).getTime() >= notSince.getTime()) return null;
      row.confirmation_sent_at = at.toISOString();
      claims.push(id);
      // The row as the statement left it, as a copy: what the database returns.
      return { ...row };
    },
    async releaseSend(id, at, previous) {
      const row = rows.find((r) => r.id === id)!;
      if (row.confirmation_sent_at === at.toISOString()) row.confirmation_sent_at = previous;
    },
    async confirm(id, token, at) {
      const row = rows.find((r) => r.id === id)!;
      if (row.status !== "pending" || row.confirm_token !== token) return false;
      Object.assign(row, { status: "confirmed", confirmed_at: at.toISOString() });
      return true;
    },
    async unsubscribe(id, at) {
      Object.assign(rows.find((r) => r.id === id)!, { status: "unsubscribed", unsubscribed_at: at.toISOString(), confirm_token: token() });
    },
  };
  const deps: SubscribeDeps = {
    store,
    origin: ORIGIN,
    settings: opts.settings === undefined ? SETTINGS : opts.settings,
    now: () => new Date(clock),
    // A sender that behaves like the email service: it remembers the
    // identity of every email it has delivered and delivers each once.
    send: async (m, identity) => {
      // A real send takes time; other requests run meanwhile.
      await new Promise((r) => setTimeout(r, 1));
      if (state.failSend) throw new EmailSendError("the email service answered HTTP 429", 429);
      if (!keys.includes(identity)) {
        sent.push(m);
        keys.push(identity);
      }
      // Delivered, and then the answer never arrives.
      if (state.loseAnswer) throw new EmailSendError("the email service could not be reached", null);
    },
  };
  return { deps, rows, attempts, sent, claims, keys, state, advance: (minutes: number) => (clock += minutes * 60 * 1000) };
}

const ask = (w: ReturnType<typeof world>, email: unknown, over: Partial<{ website: unknown; clientHash: string; sourcePath: string | null }> = {}) =>
  requestSubscription({ email, website: "", clientHash: "client-a", sourcePath: "/fleet", ...over }, w.deps);

test("1. a valid address creates a pending row and sends exactly one confirmation", async () => {
  const w = world();
  assert.deepEqual(await ask(w, "  Kyle@Example.COM "), { result: "accepted", sent: true });
  assert.equal(w.rows.length, 1);
  assert.equal(w.rows[0].email, "kyle@example.com");
  assert.equal(w.rows[0].status, "pending");
  assert.equal(w.rows[0].source_path, "/fleet");
  assert.ok(w.rows[0].confirmation_sent_at);
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].to, "kyle@example.com");
  assert.ok(w.sent[0].text.includes(`${ORIGIN}/subscribe/confirm?token=${w.rows[0].confirm_token}`));
});

test("2. the same address again sends nothing inside the window and gives the same answer", async () => {
  const w = world();
  const first = await ask(w, "a@example.com");
  w.advance(RESEND_WINDOW_MINUTES - 1);
  const again = await ask(w, "A@example.com", { clientHash: "client-b" });
  assert.equal(w.sent.length, 1);
  assert.equal(w.rows.length, 1);
  // The caller sees one result for both; only the server knows nothing was sent.
  assert.equal(first.result, "accepted");
  assert.equal(again.result, "accepted");
  // After the window a pending address can ask for the email again, with the same link.
  w.advance(2);
  assert.deepEqual(await ask(w, "a@example.com", { clientHash: "client-c" }), { result: "accepted", sent: true });
  assert.equal(w.sent.length, 2);
  assert.equal(w.rows.length, 1);
  assert.ok(w.sent[1].text.includes(w.rows[0].confirm_token));
  // A confirmed address is never mailed by the form, however long it waits.
  await confirmSubscription(w.rows[0].confirm_token, w.deps);
  w.advance(60 * 24 * 30);
  assert.deepEqual(await ask(w, "a@example.com", { clientHash: "client-d" }), { result: "accepted", sent: false });
  assert.equal(w.sent.length, 2);
  // The action sends every "accepted" to one page, so the page cannot tell them apart.
  const actions = readFileSync("app/(public)/subscribe/actions.ts", "utf8");
  assert.ok(actions.includes('if (outcome.result === "accepted") redirect("/subscribe/sent");'));
  assert.ok(!/outcome\.sent/.test(actions), "the action must not branch on whether an email went out");
});

test("3. a filled honeypot creates no row, sends nothing and records no attempt", async () => {
  const w = world();
  assert.deepEqual(await ask(w, "bot@example.com", { website: "https://spam.test" }), { result: "accepted", sent: false });
  assert.equal(w.rows.length, 0);
  assert.equal(w.sent.length, 0);
  assert.equal(w.attempts.length, 0);
  // Whitespace in the hidden field is not a script.
  assert.equal((await ask(w, "real@example.com", { website: "  " })).result, "accepted");
  assert.equal(w.sent.length, 1);
});

test("3b. many addresses from one client: the first few go through, the rest are refused and send nothing", async () => {
  const w = world();
  const results = [];
  for (let i = 0; i < MAX_ATTEMPTS_PER_HOUR + 4; i++) results.push((await ask(w, `person${i}@example.com`)).result);
  assert.deepEqual(results.slice(0, MAX_ATTEMPTS_PER_HOUR), Array(MAX_ATTEMPTS_PER_HOUR).fill("accepted"));
  assert.deepEqual(results.slice(MAX_ATTEMPTS_PER_HOUR), Array(4).fill("limited"));
  assert.equal(w.sent.length, MAX_ATTEMPTS_PER_HOUR);
  assert.equal(w.rows.length, MAX_ATTEMPTS_PER_HOUR);
  // Another client is not affected, and the first is let back in after the hour.
  assert.equal((await ask(w, "other@example.com", { clientHash: "client-z" })).result, "accepted");
  w.advance(61);
  assert.equal((await ask(w, "later@example.com")).result, "accepted");
  // An address that is not one is refused before it counts against anyone.
  const before = w.attempts.length;
  assert.deepEqual(await ask(w, "not-an-address"), { result: "invalid" });
  assert.equal(w.attempts.length, before);
});

test("4. the confirm token flips pending to confirmed once, and a second use is harmless", async () => {
  const w = world();
  await ask(w, "a@example.com");
  const t = w.rows[0].confirm_token;
  assert.equal(await confirmSubscription(t, w.deps), "confirmed");
  assert.equal(w.rows[0].status, "confirmed");
  const at = w.rows[0].confirmed_at;
  w.advance(5);
  assert.equal(await confirmSubscription(t, w.deps), "confirmed");
  assert.equal(w.rows[0].confirmed_at, at, "the second use changes nothing");
  assert.equal(await confirmSubscription("00000000-0000-4000-8000-999999999999", w.deps), "invalid");
  assert.equal(await confirmSubscription("not-a-token", w.deps), "invalid");
  assert.equal(await confirmSubscription(undefined, w.deps), "invalid");
  assert.equal(w.sent.length, 1, "confirming sends nothing");
});

test("4b. a link replaced while its confirmation is in flight does not confirm the new sign-up", async () => {
  const w = world();
  await ask(w, "a@example.com");
  const oldLink = w.rows[0].confirm_token;
  const leave = w.rows[0].unsubscribe_token;
  // The confirmation reads the row; before it writes, the address leaves and signs up again.
  const read = w.deps.store.findByConfirmToken;
  w.deps.store.findByConfirmToken = async (t) => {
    const found = await read(t);
    const snapshot = found ? { ...found } : null;
    w.deps.store.findByConfirmToken = read;
    await unsubscribe(leave, w.deps);
    w.advance(RESEND_WINDOW_MINUTES + 1);
    await ask(w, "a@example.com", { clientHash: "client-b" });
    return snapshot;
  };
  assert.equal(await confirmSubscription(oldLink, w.deps), "invalid");
  assert.equal(w.rows[0].status, "pending", "the new sign-up is still waiting for its own link");
  assert.notEqual(w.rows[0].confirm_token, oldLink);
  // Its own link works.
  assert.equal(await confirmSubscription(w.rows[0].confirm_token, w.deps), "confirmed");
  // The real store puts the token in the write's own condition.
  const store = readFileSync("lib/subscribe-store.ts", "utf8");
  const confirm = store.slice(store.indexOf("async confirm(id, token, at)"), store.indexOf("async unsubscribe("));
  assert.ok(confirm.includes('.eq("id", id).eq("confirm_token", token).eq("status", "pending")'));
});

test("5. the unsubscribe token works with no login, at once, and an old confirm link cannot undo it", async () => {
  const w = world();
  await ask(w, "a@example.com");
  const confirmToken = w.rows[0].confirm_token;
  const leaveToken = w.rows[0].unsubscribe_token;
  await confirmSubscription(confirmToken, w.deps);
  assert.equal(await unsubscribe(leaveToken, w.deps), "done");
  assert.equal(w.rows[0].status, "unsubscribed");
  assert.ok(w.rows[0].unsubscribed_at);
  // The old confirmation link is dead.
  assert.equal(await confirmSubscription(confirmToken, w.deps), "invalid");
  assert.equal(w.rows[0].status, "unsubscribed");
  // Twice, a wrong token, no token: the same answer, and nothing breaks.
  assert.equal(await unsubscribe(leaveToken, w.deps), "done");
  assert.equal(await unsubscribe("00000000-0000-4000-8000-999999999999", w.deps), "done");
  assert.equal(await unsubscribe(null, w.deps), "done");
  // Leaving works even with the box closed.
  const closed = world({ settings: null });
  closed.rows.push({ id: "row-x", email: "x@example.com", status: "confirmed", confirm_token: token(), unsubscribe_token: token(), confirmation_sent_at: null, source_path: null, confirmed_at: null, unsubscribed_at: null });
  await unsubscribe(closed.rows[0].unsubscribe_token, closed.deps);
  assert.equal(closed.rows[0].status, "unsubscribed");
  // Someone who left can ask again: a new link, and the old one stays dead.
  w.advance(RESEND_WINDOW_MINUTES + 1);
  assert.deepEqual(await ask(w, "a@example.com"), { result: "accepted", sent: true });
  assert.equal(w.rows[0].status, "pending");
  assert.notEqual(w.rows[0].confirm_token, confirmToken);
  assert.equal(w.rows.length, 1);
  // A pending address can leave too.
  await unsubscribe(leaveToken, w.deps);
  assert.equal(w.rows[0].status, "unsubscribed");
});

test("6. the confirmation email carries the mailing address, both links and the one-click headers, with no em dash", () => {
  const subscriber = { email: "a@example.com", confirm_token: token(), unsubscribe_token: token() };
  const m = confirmationEmail({ origin: `${ORIGIN}/`, settings: SETTINGS, subscriber });
  assert.equal(m.from, SETTINGS.from);
  assert.equal(m.to, "a@example.com");
  for (const body of [m.text, m.html]) {
    assert.ok(body.includes("PO Box 1, San Francisco, CA 94109"), "the mailing address");
    assert.ok(body.includes(`${ORIGIN}/subscribe/confirm?token=${subscriber.confirm_token}`));
    assert.ok(body.includes(`${ORIGIN}/subscribe/unsubscribe?token=${subscriber.unsubscribe_token}`));
    assert.ok(!body.includes("\u2014") && !body.includes("//subscribe"));
    assert.ok(!/undefined|\bTODO\b/.test(body));
  }
  assert.equal(m.headers["List-Unsubscribe"], `<${ORIGIN}/api/unsubscribe?token=${subscriber.unsubscribe_token}>`);
  assert.equal(m.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(!m.subject.includes("\u2014") && m.subject.length < 70);
  // It promises only what the plan allows, and says what happens if they did not ask.
  assert.ok(m.text.includes("about once a month") && m.text.includes("It is free."));
  assert.ok(m.text.includes("If you did not ask for this, ignore this email and nothing more will be sent."));
  // A mailing address with markup in it cannot add markup to the email.
  const odd = confirmationEmail({ origin: ORIGIN, settings: { ...SETTINGS, mailingAddress: '1 <script>alert(1)</script> St & "Co"' }, subscriber });
  assert.ok(!odd.html.includes("<script>") && odd.html.includes("&lt;script&gt;") && odd.html.includes("&amp;"));
});

test("7. with the switch off, or anything missing, the box is closed and every action refuses", async () => {
  assert.deepEqual(subscribeSettings(OPEN_ENV), SETTINGS);
  for (const off of [undefined, "", "false", "TRUE", "1", " true"]) assert.equal(subscribeSettings({ ...OPEN_ENV, SUBSCRIBE_OPEN: off }), null, String(off));
  for (const key of ["RESEND_API_KEY", "SUBSCRIBE_FROM", "SUBSCRIBE_MAILING_ADDRESS"] as const) {
    assert.equal(subscribeSettings({ ...OPEN_ENV, [key]: undefined }), null, key);
    assert.equal(subscribeSettings({ ...OPEN_ENV, [key]: "   " }), null, key);
  }
  assert.equal(subscribeSettings({ ...OPEN_ENV, SUBSCRIBE_FROM: "The Empty Seat" }), null, "a sender with no address");
  assert.ok(subscribeSettings({ ...OPEN_ENV, SUBSCRIBE_FROM: "hello@example.test" }));
  // The admin page names what is missing and never shows a value.
  assert.deepEqual(subscribeMissing(OPEN_ENV), []);
  assert.deepEqual(subscribeMissing({}), ["RESEND_API_KEY", "SUBSCRIBE_FROM", "SUBSCRIBE_MAILING_ADDRESS", "SUBSCRIBE_OPEN (set to true to show the form)"]);
  assert.ok(!subscribeMissing({ ...OPEN_ENV, SUBSCRIBE_OPEN: "no" }).join(" ").includes("re_test_key"));
  // Closed: nothing is recorded, stored or sent.
  const w = world({ settings: null });
  assert.deepEqual(await ask(w, "a@example.com"), { result: "closed" });
  assert.equal(await confirmSubscription(token(), w.deps), "closed");
  assert.equal(w.rows.length + w.sent.length + w.attempts.length, 0);
  // The form is rendered only behind the switch, in the footer and on the page.
  const shell = readFileSync("components/sections/PageShell.tsx", "utf8");
  assert.ok(/\{isSubscribeOpen\(\) && \(\s*<div[^>]*>\s*<SubscribeForm /.test(shell));
  for (const page of ["page.tsx", "sent/page.tsx", "confirm/page.tsx", "confirmed/page.tsx"]) {
    assert.ok(readFileSync(`app/(public)/subscribe/${page}`, "utf8").includes("if (!isSubscribeOpen()) notFound();"), page);
  }
  // Leaving is never behind the switch.
  for (const page of ["unsubscribe/page.tsx", "unsubscribed/page.tsx"]) assert.ok(!readFileSync(`app/(public)/subscribe/${page}`, "utf8").includes("isSubscribeOpen"), page);
  assert.ok(!readFileSync("app/api/unsubscribe/route.ts", "utf8").includes("isSubscribeOpen"));
  // The email privacy lines show with the form and only then. Re-pointed
  // by lane 55: the privacy block itself is now always shown, because it
  // also says what the site counts about a visit; the email lines inside
  // it are still behind the switch.
  assert.ok(readFileSync("app/(public)/methodology/page.tsx", "utf8").includes("{isSubscribeOpen() && PRIVACY_LINES.map((line) => <p key={line}>{line}</p>)}"));
});

test("8. a failed send is told to the person, records no send, and does not block trying again", async () => {
  const w = world({ failSend: true });
  assert.deepEqual(await ask(w, "a@example.com"), { result: "send_failed" });
  assert.equal(w.rows.length, 1);
  assert.equal(w.rows[0].confirmation_sent_at, null);
  w.state.failSend = false;
  w.advance(1);
  assert.deepEqual(await ask(w, "a@example.com"), { result: "accepted", sent: true });
  assert.equal(w.rows.length, 1);
  assert.equal(w.sent.length, 1);
  assert.ok(readFileSync("app/(public)/subscribe/actions.ts", "utf8").includes('if (outcome.result === "send_failed") redirect("/subscribe?problem=later");'));
  assert.ok(SUBSCRIBE_PROBLEMS.later.includes("Nothing was sent."));
});

test("8b. sign-ups that arrive together for one address send one confirmation, whatever the hour", async () => {
  // A new address, five requests at once from five clients.
  const w = world();
  const together = await Promise.all([1, 2, 3, 4, 5].map((i) => ask(w, "a@example.com", { clientHash: `client-${i}` })));
  assert.equal(w.sent.length, 1, "one email");
  assert.equal(w.rows.length, 1, "one row");
  assert.equal(together.filter((r) => r.result === "accepted").length, 5, "and every caller gets the same answer");
  assert.equal(together.filter((r) => r.result === "accepted" && r.sent).length, 1);
  // A pending address whose last confirmation is just over an hour old: the
  // case where both requests pass the first look. Still one email.
  w.advance(RESEND_WINDOW_MINUTES + 1);
  await Promise.all([ask(w, "a@example.com", { clientHash: "client-x" }), ask(w, "a@example.com", { clientHash: "client-y" })]);
  assert.equal(w.sent.length, 2);
  // Someone who left and asks again twice at once: one email, one new link.
  await unsubscribe(w.rows[0].unsubscribe_token, w.deps);
  w.advance(RESEND_WINDOW_MINUTES + 1);
  await Promise.all([ask(w, "a@example.com", { clientHash: "client-p" }), ask(w, "a@example.com", { clientHash: "client-q" })]);
  assert.equal(w.sent.length, 3);
  assert.equal(w.rows[0].status, "pending");
  // Leaving and coming back does not reset the hour.
  await unsubscribe(w.rows[0].unsubscribe_token, w.deps);
  w.advance(5);
  assert.deepEqual(await ask(w, "a@example.com", { clientHash: "client-r" }), { result: "accepted", sent: false });
  assert.equal(w.sent.length, 3);
  // Each send carried its own claim, so the service can drop a repeat of one and never merges two.
  assert.equal(new Set(w.keys).size, 3);
  // A failed send gives the claim back; two at once that both fail leave nothing claimed.
  const f = world({ failSend: true });
  const failed = await Promise.all([ask(f, "b@example.com", { clientHash: "c1" }), ask(f, "b@example.com", { clientHash: "c2" })]);
  assert.equal(failed.filter((r) => r.result === "send_failed").length, 1);
  assert.equal(f.rows[0].confirmation_sent_at, null);
  f.state.failSend = false;
  assert.deepEqual(await ask(f, "b@example.com", { clientHash: "c3" }), { result: "accepted", sent: true });
  // The email goes out and its answer is lost (a timeout). The person is
  // told it failed and tries again a minute later: still one email, because
  // the retry names the same confirmation.
  const lost = world();
  lost.state.loseAnswer = true;
  assert.deepEqual(await ask(lost, "c@example.com"), { result: "send_failed" });
  assert.equal(lost.sent.length, 1, "it was in fact delivered");
  lost.state.loseAnswer = false;
  lost.advance(1);
  assert.deepEqual(await ask(lost, "c@example.com", { clientHash: "c2" }), { result: "accepted", sent: true });
  lost.advance(1);
  await ask(lost, "c@example.com", { clientHash: "c3" });
  assert.equal(lost.sent.length, 1, "the retry did not send a second confirmation");
  // The identity comes from stored state, not the clock: the same until a send succeeds, then new.
  const r = { id: "row-1", confirm_token: "t-1" };
  assert.equal(sendIdentity(r, null), sendIdentity(r, null));
  assert.notEqual(sendIdentity(r, null), sendIdentity(r, "2027-01-10T12:00:00.000Z"));
  assert.notEqual(sendIdentity(r, null), sendIdentity({ ...r, confirm_token: "t-2" }, null));
  assert.ok(!/now|Date/.test(sendIdentity.toString()));
  // A sign-up reads a pending row; before it claims, the address leaves and
  // comes back (a new link). The email that goes out must carry the link
  // the row holds now, or the person gets a dead link and an hour's wait.
  const swap = world();
  await ask(swap, "d@example.com");
  swap.advance(RESEND_WINDOW_MINUTES + 1);
  const firstLink = swap.rows[0].confirm_token;
  const realClaim = swap.deps.store.claimSend;
  swap.deps.store.claimSend = async (id, at, notSince) => {
    swap.deps.store.claimSend = realClaim;
    await swap.deps.store.unsubscribe(id, at);
    await swap.deps.store.reopen(id);
    return realClaim(id, at, notSince);
  };
  assert.deepEqual(await ask(swap, "d@example.com", { clientHash: "client-s" }), { result: "accepted", sent: true });
  const mailed = swap.sent[swap.sent.length - 1].text;
  assert.notEqual(swap.rows[0].confirm_token, firstLink);
  assert.ok(mailed.includes(swap.rows[0].confirm_token), "the email carries the link the row holds now");
  assert.ok(!mailed.includes(firstLink), "and not the one that was replaced");
  assert.equal(await confirmSubscription(swap.rows[0].confirm_token, swap.deps), "confirmed");
  // The real store claims with conditional updates, never read-then-write.
  const store = readFileSync("lib/subscribe-store.ts", "utf8");
  const claim = store.slice(store.indexOf("async claimSend("), store.indexOf("async releaseSend("));
  assert.ok(claim.includes('.is("confirmation_sent_at", null).select(COLUMNS)') && claim.includes('.lt("confirmation_sent_at", notSince.toISOString()).select(COLUMNS)'));
  assert.ok(!/from\("subscribers"\)\.select/.test(claim), "the claim must not read first: the row it returns comes from the update itself");
  // The email is built from the claimed row.
  const logic = readFileSync("lib/subscribe.ts", "utf8");
  assert.ok(logic.includes("confirmationEmail({ origin: deps.origin, settings: deps.settings, subscriber: claimed })") && logic.includes("sendIdentity(claimed, previous)"));
  assert.ok(!store.includes("markSent"));
  // And the key it gives the service is a digest of that identity and the message: no address in it, no clock.
  const keyFn = store.slice(store.indexOf("export function idempotencyKey"), store.indexOf("// Counts for /admin/subscribers"));
  assert.ok(keyFn.includes(".update(identity)") && keyFn.includes(".update(message.text)") && !/Date|message\.to/.test(keyFn));
  assert.ok(store.includes("idempotencyKey: idempotencyKey(identity, message)"));
});

test("9. only real addresses are accepted, and nothing that could add a header or a second recipient", () => {
  for (const [raw, want] of [
    ["kyle@example.com", "kyle@example.com"],
    ["  First.Last+tag@Sub.Example.co.uk  ", "first.last+tag@sub.example.co.uk"],
    ["o'brien@example.com", null],
    ["a@b.co", "a@b.co"],
  ] as const) assert.equal(normalizeEmail(raw), want, raw);
  for (const bad of ["", "a", "a@b", "a@@b.com", "a b@example.com", "a@example", "a@.com", "a@example..com", ".a@example.com", "a.@example.com", "a..b@example.com", "a@-example.com", "a@example.123", "a@example.com\nBcc: x@y.com", "a@example.com,b@example.com", "a@example.com;b@example.com", "<a@example.com>", '"a"@example.com', "a@example.com\u0000", `${"a".repeat(65)}@example.com`, `a@${"b".repeat(250)}.com`, null, undefined, 7, {}]) {
    assert.equal(normalizeEmail(bad), null, JSON.stringify(bad));
  }
  assert.ok(isToken("00000000-0000-4000-8000-000000000001"));
  for (const bad of ["", "abc", "00000000-0000-4000-8000-00000000000", "00000000-0000-4000-8000-000000000001' or 1=1", ["00000000-0000-4000-8000-000000000001"], null]) assert.equal(isToken(bad), false);
  // The page a form was on: this site only, and no query string.
  assert.equal(sourcePathFrom(`${ORIGIN}/operators/waymo-one?utm=x#fleet`, ORIGIN), "/operators/waymo-one");
  assert.equal(sourcePathFrom("https://evil.test/fleet", ORIGIN), null);
  assert.equal(sourcePathFrom("not a url", ORIGIN), null);
  assert.equal(sourcePathFrom(null, ORIGIN), null);
  assert.equal(sourcePathFrom(`${ORIGIN}/${"a".repeat(300)}`, ORIGIN), null);
});

test("10. the sender posts one email to the service, with the key in a header and never in an error", async () => {
  const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
  const m = confirmationEmail({ origin: ORIGIN, settings: SETTINGS, subscriber: { email: "a@example.com", confirm_token: token(), unsubscribe_token: token() } });
  await sendWithResend("re_secret_value", m, { idempotencyKey: "k-1", fetchImpl: async (url, init) => (calls.push({ url, headers: init.headers, body: init.body }), { ok: true, status: 200 }) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(calls[0].headers.Authorization, "Bearer re_secret_value");
  assert.equal(calls[0].headers["Idempotency-Key"], "k-1");
  const body = JSON.parse(calls[0].body);
  assert.deepEqual(body.to, ["a@example.com"]);
  assert.equal(body.from, SETTINGS.from);
  assert.equal(body.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(!calls[0].body.includes("re_secret_value"));
  for (const impl of [async () => ({ ok: false, status: 429 }), async () => Promise.reject(new Error("socket re_secret_value a@example.com"))]) {
    await assert.rejects(
      () => sendWithResend("re_secret_value", m, { fetchImpl: impl }),
      (e: unknown) => e instanceof EmailSendError && !e.message.includes("re_secret_value") && !e.message.includes("a@example.com"),
    );
  }
});

test("11. the form is one field and a button, with a hidden trap, and passes the site check", () => {
  const html = renderToStaticMarkup(createElement(SubscribeForm, { idPrefix: "footer", action: async () => {} }));
  assert.equal((html.match(/<input /g) ?? []).length, 2);
  const inputs = html.match(/<input [^>]*>/g) ?? [];
  const email = inputs.find((i) => i.includes('name="email"'))!;
  assert.ok(email.includes('type="email"') && email.includes("required") && email.includes('maxLength="254"') && email.includes('id="footer-email"'));
  assert.ok(html.includes('<label for="footer-email"'));
  // The trap: off screen, out of the tab order, hidden from a screen reader, never auto-filled.
  const trap = inputs.find((i) => i.includes('name="website"'))!;
  assert.ok(trap.includes('tabindex="-1"') && trap.includes('autoComplete="off"'));
  assert.ok(/<div aria-hidden="true"[^>]*>(?:(?!<\/div>).)*name="website"/.test(html));
  assert.ok(html.includes(">Subscribe</button>"));
  assert.ok(visibleText(html).includes(SUBSCRIBE_PROMISE));
  assert.ok(html.includes('href="/methodology#privacy"'));
  assert.ok(!html.includes('id="page-email"'));
  const page = `<main>${renderToStaticMarkup(Notice({ title: "Check your inbox", children: createElement("p", null, "If that address is not already subscribed, a confirmation email is on its way.") }))}${html}</main>`;
  assert.deepEqual(checkPage("/subscribe/sent", 200, page).filter((f) => f.kind === "error"), []);
  assert.ok(!page.includes("\u2014"));
});

test("12. the pages, the route and the admin count exist, and nothing lists an address", () => {
  for (const f of ["page.tsx", "actions.ts", "sent/page.tsx", "confirm/page.tsx", "confirmed/page.tsx", "unsubscribe/page.tsx", "unsubscribed/page.tsx"]) assert.ok(existsSync(`app/(public)/subscribe/${f}`), f);
  assert.ok(existsSync("app/api/unsubscribe/route.ts"));
  // Opening a link from an email changes nothing; a button does.
  for (const page of ["confirm", "unsubscribe"]) {
    const src = readFileSync(`app/(public)/subscribe/${page}/page.tsx`, "utf8");
    assert.ok(/<form action=\{(confirm|unsubscribe)Action\}>/.test(src) && src.includes('type="hidden" name="token"'), page);
    assert.ok(!/await (confirmSubscription|unsubscribe)\(/.test(src), `${page} must not act on a GET`);
  }
  const route = readFileSync("app/api/unsubscribe/route.ts", "utf8");
  assert.ok(/export async function POST[\s\S]*await unsubscribe\(token/.test(route));
  assert.ok(!/export async function GET[\s\S]*await unsubscribe\(/.test(route), "a GET to the one-click address unsubscribes no one");
  // The step pages are kept out of search, and none of the six is in the sitemap list.
  for (const page of ["sent", "confirm", "confirmed", "unsubscribe", "unsubscribed"]) assert.ok(readFileSync(`app/(public)/subscribe/${page}/page.tsx`, "utf8").includes("robots: STEP_ROBOTS"), page);
  for (const path of ["/subscribe", "/subscribe/sent", "/subscribe/confirm", "/subscribe/confirmed", "/subscribe/unsubscribe", "/subscribe/unsubscribed"]) {
    assert.ok(path in EXCLUDED_ROUTES, path);
    assert.ok(!STATIC_ROUTES.some((r) => r.path === path), path);
  }
  // The admin page shows counts and asks the table for nothing but counts.
  const admin = readFileSync("app/admin/(protected)/subscribers/page.tsx", "utf8");
  assert.ok(admin.includes("getSubscriberCounts") && admin.includes('export const dynamic = "force-dynamic"'));
  const store = readFileSync("lib/subscribe-store.ts", "utf8");
  const counts = store.slice(store.indexOf("export async function getSubscriberCounts"));
  assert.ok(counts.includes('select("id", { count: "exact", head: true })') && !/select\("(?!id")/.test(counts));
  assert.ok(store.startsWith("// lib/subscribe-store.ts") && store.includes('import "server-only";'));
  assert.ok(readFileSync("app/admin/(protected)/layout.tsx", "utf8").includes('{ label: "Subscribers", href: "/admin/subscribers" }'));
  // Addresses are not written to a log or to the audit table.
  for (const f of ["app/(public)/subscribe/actions.ts", "app/api/unsubscribe/route.ts", "lib/subscribe-store.ts", "lib/email/resend.ts"]) {
    const src = readFileSync(f, "utf8");
    assert.ok(!/console\.(log|error|warn)\([^)]*(email|message\.to|formData)/.test(src), `${f} logs an address`);
    assert.ok(!src.includes("audit_log"), f);
  }
  // The client is stored as a keyed hash, never as an address.
  assert.ok(store.includes('createHmac("sha256"') && !/client_hash: (address|ip)\b/.test(store));
});

test("13. the privacy paragraph says what is stored, and stays true", () => {
  const text = PRIVACY_LINES.join(" ");
  assert.ok(text.includes("your email address") && text.includes("the page you signed up on"));
  assert.ok(text.includes("never sold") && text.includes("one click") && text.includes("Resend"));
  assert.ok(!text.includes("\u2014"));
  // What the table holds beyond tokens and dates is exactly what the paragraph lists.
  const migration = readFileSync("supabase/migrations/0024_subscribers.sql", "utf8");
  const columns = [...migration.slice(migration.indexOf("create table if not exists subscribers"), migration.indexOf("comment on table subscribers")).matchAll(/^\s{2}([a-z_]+)\s+(?:uuid|text|timestamptz)/gm)].map((m) => m[1]);
  assert.deepEqual(columns, ["id", "email", "status", "confirm_token", "unsubscribe_token", "source_path", "created_at", "confirmation_sent_at", "confirmed_at", "unsubscribed_at"]);
  // "No advertising or tracking cookies" is a claim about the whole site. If
  // an analytics or ads package is ever added, this fails and the paragraph
  // must be rewritten first.
  assert.ok(text.includes("no advertising or tracking cookies"));
  const pkg = readFileSync("package.json", "utf8");
  // Lane 55 (owner's yes of 2026-12-28, "See who visited"): one counting
  // package is allowed, Vercel Web Analytics, which sets no cookie. It is
  // allowed only while the site says what it counts (VISIT_LINES, shown on
  // the methodology page at all times) and while the layout loads it
  // through the component that drops admin pages. Any other tracking
  // package still fails here.
  const others = pkg.replace(/"@vercel\/analytics": "[^"]+",?/, "");
  assert.ok(!/analytics|gtag|plausible|posthog|segment|mixpanel|hotjar|adsense/i.test(others), "a tracking package was added: update PRIVACY_LINES in lib/subscribe.ts");
  if (pkg.includes("@vercel/analytics")) {
    const said = VISIT_LINES.join(" ");
    assert.ok(said.includes("counts page views") && said.includes("no cookies") && said.includes("does not identify"));
    const page = readFileSync("app/(public)/methodology/page.tsx", "utf8");
    assert.ok(page.includes("<p>{VISIT_LINES.join(\" \")}</p>") && !/isSubscribeOpen\(\) && \(\s*<div id="privacy"/.test(page), "the visit lines must be shown whether or not the subscribe box is open");
    const layout = readFileSync("app/layout.tsx", "utf8");
    assert.ok(layout.includes("<VisitCount />") && !layout.includes("@vercel/analytics"), "the layout loads the count only through VisitCount");
    const comp = readFileSync("components/site/VisitCount.tsx", "utf8");
    assert.ok(comp.includes("isCountedPath(event.url) ? event : null"));
  }
  assert.equal(isCountedPath("https://the-empty-seat.vercel.app/waymo/financials"), true);
  assert.equal(isCountedPath("/"), true);
  for (const p of ["/admin", "/admin/earnings/abc", "https://the-empty-seat.vercel.app/admin/health", "/auth/callback", "/api/subscribe"]) assert.equal(isCountedPath(p), false, p);
  // A page that only starts with the same letters is a public page.
  assert.equal(isCountedPath("/administrators"), true);
});

Promise.all(pending).then(() => {
  if (failures > 0) {
    console.error(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall subscribe tests passed");
});
