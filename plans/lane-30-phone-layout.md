# Lane 30: phone layout

Asked for by the owner on 2026-12-26 ("a scrub of the mobile version"), before he writes to Robotaxi Tracker's owner. Front-end lane: `app/`, `components/`.

## What the scrub found

Read at 500 pixels wide in the cloud browser (its narrowest), then against the CSS for narrower phones.

1. **The header hides half the navigation.** Title and six links share one row. On a phone the row scrolls sideways with nothing to say so: at 500 pixels "Fleet" and "Earnings" are off screen, at 390 "Cities" is too.
2. **Four wide tables are cut off with no hint.** `/fleet` (the Evidence column is cut mid-word and Source is off screen), `/landscape` operators (four of seven columns off screen), a city page's operator table, and the disclosure table on `/earnings`. Each already scrolls sideways; only the scoreboard says so.
3. **Two sentences tell a phone reader to hover.** `/landscape` and `/earnings`. Tooltips on this site open on tap.

The scoreboard, operator profiles, the fleet history list, city lists, quotes and the footer read correctly.

## Goal

On a phone every navigation link is visible without scrolling, every table that runs off the screen says so above it, and no sentence asks for a hover.

## How

- `components/ui/WideTable.tsx`: the wrapper the scoreboard already had, made shared: a one-line hint shown only below the width at which the table fits, and a labeled, focusable scrolling region. Used by the scoreboard, fleet, landscape, city and disclosure tables.
- `components/sections/PageShell.tsx`: below the `lg` breakpoint the navigation moves to its own row under the title and wraps, so all six links show. The header stays pinned only from `lg` up; a two-row pinned header would take a seventh of a phone screen.
- Copy: "Hover" becomes "Tap or hover" on `/landscape`. On `/earnings` the cells use the browser's own `title` text, which a phone does not show, so the sentence says where it works.

## What the owner should see

On a phone: the title, then all six links beneath it; a small grey line above each wide table ("Scroll sideways to see all 5 columns."). On a computer nothing changes.

## Must not change

Any figure, label, order or column. The desktop header. The scoreboard's own hint wording.

## Acceptance tests

`scripts/test-phone-layout.ts` (reads the source, no browser):
1. Every `<table` in a public component is inside `WideTable`, except the Markdown renderer's, which has its own scrolling wrapper.
2. `WideTable` renders a hint that is hidden from a named breakpoint, and a region with a label and `tabIndex`.
3. The phone navigation maps every entry of `navLinks` (no slice, no filter) and wraps.
4. No public page or component tells the reader to "hover" without "tap".

Checked in the cloud browser on the preview at 500 pixels: header, `/fleet`, `/landscape`.
