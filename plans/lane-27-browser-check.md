# Lane 27: the site check also loads pages in a browser

Owner's pick, 2026-12-26 ("Browser check in CI").

## Problem

The daily site check reads the HTML the server sends. On 2026-12-26 `/waymo` sent good HTML and then showed the framework's "This page couldn't load" screen in any browser with WebGL off. The check had passed it. I found it by hand.

## Goal

The daily check fails when a page crashes, or comes up empty, after its scripts run.

## How

After the crawl, the script loads a sample of pages in the runner's own headless Chrome, with WebGL off (the harsher case, and the one that failed), and reads each page as it stands ten virtual seconds after load. The sample is every fixed page plus the first operator profile, city page and filing page the crawl found. No new package: GitHub's hosted runner ships Chrome, and the script calls it directly with `--dump-dom`.

A page is a problem if the framework's error screen is in it, or its `<main>` holds fewer than 40 words. If Chrome cannot be started or any sampled page cannot be rendered, the run fails: a browser pass that did not run is not a pass.

## What the owner should see

Nothing on the site. In Actions, "Check the live site", the log ends with a line for each sampled page ("browser /waymo ok") and "browser pass: 10 of 10 pages rendered".

## Not covered

Hover text (tooltips) is still unread. Only one browser, one window size, WebGL off. A page that works with WebGL off and breaks with it on would pass.

## Must not change

The HTML checks, the page cap, the Slack message format, the workflow's schedule (it has none of its own).

## Acceptance tests (`scripts/test-live-site-check.ts`)

1. The error screen is a problem in each spelling of its apostrophe, and when old content sits beside it.
2. An empty page, a page with no `<main>`, and an empty answer from Chrome are each a problem. The map's fallback sentence is not.
3. The sample holds every fixed page and one of each other kind; a pass with a page missing fails the run.
4. The script counts the browser pass before the verdict, with WebGL off, and the workflow turns it on.
