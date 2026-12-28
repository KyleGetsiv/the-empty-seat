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

Against staging: anon cannot read, insert, update or delete `subscribers` (`scripts/test-rls.ts` extended).

Browser-verified on the custom domain: sign up, confirm, unsubscribe.
