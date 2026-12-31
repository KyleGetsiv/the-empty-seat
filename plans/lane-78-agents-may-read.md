# Lane 78: agents may read the site before launch

The owner, 2026-12-31, 12:43pm PT, before a preview goes to a few industry
readers: "We also need to make sure the website is viewable by other LLMs
and agents. That needs to happen before I send it to other people."

Until now `robots.txt` said `Disallow: /` while `SITE_PUBLIC` was off, so
an assistant that a reader pasted the link into refused to open it. This
session's own fetch tool has been refused since lane 39.

His choice on a card, from three: "Any agent, no search listing". Not
chosen: only named assistants' fetchers (Gemini, Grok, Copilot or a
reader's own agent might still be refused), and fully public now.

## What changes

- `robotsRules` (`lib/site-map.ts`): `Allow: /` and `Disallow: /admin` in
  both states. The sitemap is named only when `SITE_PUBLIC` is on.
- Unchanged, and still on the switch: the `X-Robots-Tag: noindex, nofollow,
  noarchive` header on every public response (`proxy.ts`) and the meta
  robots tag (`app/layout.tsx`). A search engine may fetch a page and must
  not list it. That is what keeps the site out of results until launch.
- The live site check reads three states of `robots.txt`: before launch
  (allowed, no sitemap; a note), launched (allowed, sitemap; silent), and
  closed to every crawler (a note of its own). The note before launch keeps
  its name, "site is closed to search engines", so the launch checklist's
  "the note must be gone" still works.

## What this does not do

- It does not set `SITE_PUBLIC`. That stays the owner's step on launch day.
- It cannot make every assistant honor the rules. Some fetch a page a user
  names whatever `robots.txt` says; some crawlers may read the site early.
  The owner was told this on the card.

## What the owner should see

`/robots.txt` reads `User-Agent: *`, `Allow: /`, `Disallow: /admin`. Paste
the site's address into ChatGPT or Claude and ask what Waymo's weekly rides
are: it reads the page. Search for the site by name: it is not listed.
