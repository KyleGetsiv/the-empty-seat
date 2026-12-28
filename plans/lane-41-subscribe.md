# Lane 41: subscribe box

From `plans/roadmap-2027-01.md`, launch addition D. This is dev plan v3 6.1 (domain and sending identity) and 6.2 (subscribers) and nothing more. The generator, archive and analytics stay after launch. Needs the owner three times: a domain, a mailing address and a Resend key. Needs a migration, which the owner merges.

## Goal

Launch traffic is a one-time spike. A visitor can leave an email address on launch day, confirm it, and leave again in one click. Nothing is sent to them yet beyond the confirmation.

## What the owner should see

- A subscribe form in the footer of every public page: one email field, one line saying what a subscriber will get (a monthly record of what changed, assembled from reviewed data) and that it is free.
- A confirmation email from the custom domain, carrying the mailing address.
- `/subscribe/confirmed` and `/subscribe/unsubscribed` pages.
- `/admin/subscribers`: counts by status. No list of addresses on screen.

## Order of work

1. **Owner**: choose and register the domain; give the mailing address; create the Resend account and set `RESEND_API_KEY` in Vercel himself. Secrets never pass through a chat.
2. **Domain** (6.1): Vercel domain and DNS, `NEXT_PUBLIC_SITE_URL`, Supabase Auth site URL and redirect allowlist, magic-link login retested in a real browser on the new domain, Resend domain verification (SPF, DKIM). `SITE_PUBLIC` stays off.
3. **Migration**: `subscribers` as specified in dev plan v3 6.2 (`email` citext unique, `status`, `confirm_token`, `unsubscribe_token`, timestamps, `source_path`). No anon access at all; every write goes through a server action with the service role. This is the first table holding personal data, and `schema.md` says so.
4. **Form and routes**: server action with a honeypot field, a per-IP rate limit (dev plan v3 6.2) and, beside it, no second confirmation to the same address inside a set window; double opt-in; tokenized confirm and one-click unsubscribe routes; `List-Unsubscribe` headers on the confirmation email.
5. **Privacy paragraph** on `/methodology`: what is collected, that it is never sold, how to leave.

## Two pull requests

On 2026-12-27 the owner chose to build the box now and keep it hidden until the domain and key exist.

**41a: the tables** (migration 0024, `scripts/test-0024.sql`). The owner merges it.

**41b: the form**, behind `SUBSCRIBE_OPEN`, built after 41a is applied.

Decided while writing 41a:
- **No `citext`.** The plan said a `citext` column. The table stores the address lowercased and trimmed and a check constraint enforces it, which gives the same one-row-per-person rule with no extension to enable.
- **No policies at all**, not even an admin one. The admin page shows counts and reads them on the server with the service role, so no browser session, the owner's included, can list addresses through the API.
- **The per-IP limit has its own table**, `subscribe_attempts`, holding a salted hash of the client address and a time. The address itself is never stored, and rows are pruned after a day.
- **Not audited.** `audit_log` keeps whole rows; email addresses do not belong in it.

### 41b as built (2026-12-27)

**The switch is four settings, not one.** The form shows only when `SUBSCRIBE_OPEN` is exactly `true` and `RESEND_API_KEY`, `SUBSCRIBE_FROM` (for example `The Empty Seat <hello@the-domain>`) and `SUBSCRIBE_MAILING_ADDRESS` are all set. Throwing the switch before the key or the address exists shows nothing: a form that cannot send is worse than no form. `/admin/subscribers` names whichever are missing, never a value. The mailing address is a setting and is not in the repository.

**Opening a link changes nothing; a button does.** The confirmation link and the unsubscribe link each open a page with one button. Mail scanners open every link in a message, and a link that acted on being opened would let a scanner confirm for someone who never asked, or unsubscribe someone who did. Mail programs with their own Unsubscribe button post to `/api/unsubscribe` (RFC 8058, `List-Unsubscribe-Post`), which needs no page.

**One answer for every sign-up.** A new address, a pending one inside the hour, a confirmed one and a filled trap field all land on the same "check your inbox" page. The action does not branch on whether an email went out.

**Limits.** Five sign-ups an hour per client; one confirmation an hour per address. The per-address limit is taken in the database in one conditional statement before anything is sent, so two sign-ups that arrive together send one email (Codex review, pull request 137). The claim returns the row as it stands, and the email is built from that, so the link sent is the link the row holds at that moment (fourth round). A failed send gives the claim back. Each confirmation has an identity made from stored state (the row, its link, the send before it), passed to the email service as the idempotency key: if a send went out and only its answer was lost, the retry is the same confirmation and the service sends nothing more (Codex review, second round). Leaving and coming back does not reset the hour. The client is a keyed hash of its network address (the key is a server secret, so the hash cannot be reversed by trying every address).

**A confirmation checks its link twice:** once when it reads the row, and again inside the write. If the address left and signed up again in between, the old link does not confirm the new sign-up (Codex review, third round).

**Leaving always works.** The unsubscribe page, its action and the one-click route are not behind the switch. Leaving replaces the confirm token, so an old confirmation link cannot bring an address back. Someone who left and asks again gets a new link.

**A failed send is said out loud.** If the email service refuses (the free plan stops at 100 emails a day), the person is told it did not go through and to try again; the row stays pending with no send recorded, so trying again is not blocked.

**No package.** The owner approved a Resend package. It was not needed: sending is one HTTPS request (`lib/email/resend.ts`).

**No list of addresses anywhere.** The admin page asks the table for counts only. Nothing logs an address. `subscribers` is not audited.

**Privacy paragraph** on `/methodology#privacy`, shown with the form and only then. It says the site sets no advertising or tracking cookies; a test fails if an analytics package is ever added, so the paragraph is rewritten first.

**Pages:** `/subscribe` (the form, and where a failed sign-up is explained), `/subscribe/sent`, `/subscribe/confirm`, `/subscribe/confirmed`, `/subscribe/unsubscribe`, `/subscribe/unsubscribed`. The first four are 404 while the box is closed. None is in the sitemap; when the box opens, `/subscribe` moves from the excluded list to the page list.

**Not known until there is a key:** whether Resend replays a refusal for a repeated idempotency key (its docs are silent). If it does, a sign-up refused once would stay refused for up to a day; the fix would be to vary the key after a refusal.

**To open it, the owner sets four things in Vercel and redeploys.** Then: sign up, confirm and unsubscribe once in a real browser on the real domain. That last check cannot be done before the domain exists and is on the launch checklist.

## If the owner's part slips

If the domain or the mailing address is not in place at the content freeze (Friday 2027-01-08), this lane ships in week 1 and launch goes ahead without it. Steps 3 to 5 can be built and merged before step 1 is done, with the form hidden behind a `SUBSCRIBE_OPEN` setting that is off until the domain verifies.

## Must not change

No email is sent to a subscriber other than the confirmation they asked for. Any other send is on the owner-yes list in `AGENTS.md`.

## Acceptance tests

`scripts/test-subscribe.ts`, no database, with a fake sender:
1. A valid address creates a pending row and sends exactly one confirmation.
2. The same address again sends nothing new inside the rate-limit window and reveals nothing about whether it was already subscribed.
3. A filled honeypot creates no row and sends nothing.
3b. Many different addresses from one client inside the window: the first few create rows, the rest are refused and send nothing.
4. The confirm token flips pending to confirmed once; a second use is harmless.
5. The unsubscribe token works without login and takes effect at once.
6. The confirmation email contains the mailing address and the unsubscribe link, and no em dash.
7. With `SUBSCRIBE_OPEN` off, the form does not render and the action refuses.

8. A failed send is told to the person, records no send and does not block trying again.
8b. Sign-ups that arrive together for one address: one email, one row, the same answer to each; also for a pending address just past the hour, and for someone who left and came back.
8c. An email delivered whose answer is lost: the person is told it failed, retries, and still gets one email.
9. Address rules: what is accepted, and nothing that could add a header or a second recipient. Tokens. The source page.
10. The sender: one request, the key in a header, and neither the key nor the address in any error.
11. The form: one field, a button, a hidden trap; passes the site check.
12. The pages and the route exist; a GET never confirms or unsubscribes; step pages are kept out of search; the admin page reads counts only; nothing logs an address.
13. The privacy paragraph matches the table's columns, and fails if a tracking package is added.

Against staging: anon cannot read, insert, update or delete `subscribers` (`scripts/test-rls.ts` extended).

Browser-verified on the custom domain: sign up, confirm, unsubscribe.
