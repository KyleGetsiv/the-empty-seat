# Lane 22: pre-launch copy pass

Owner's decision, 2026-12-26: stale or Waymo-first copy is rewritten in the site's voice, marked as a placeholder, and each change is listed for him.

## Goal

No public page says the site is about Waymo first, promises coverage that already exists, calls anything "live", or states a current figure typed by hand.

## What the owner should see

- `/waymo`: the opening paragraph says this is the Waymo deep dive of a multi-operator site. "A live look" is gone from the Operations intro.
- `/landscape`: the intro no longer says "half a million paid riders a week across eleven US metros"; it points to the scoreboard for current figures. "This spring" has its year. Nuro's tier is in the past tense.
- Footer on every page: "Not affiliated with any company it covers."

## How

Four texts live in `site_content` and may hold the owner's older words (`thesis_paragraphs`, `landscape_intro`, `landscape_china`, `landscape_regulatory`). No database row is written. As on the methodology page, the page shows a draft from the code until the owner edits the row after the rebuild date; his edit then replaces the draft at once (`ownerTextOrDraft` in `lib/methodology.ts`). Each draft has the `TODO: user to replace with final copy` comment.

## Must not change

Any figure, table, chart, route or data read. The earnings and methodology drafts. `landscape_methodology`.

## Acceptance tests (`scripts/test-methodology.ts`)

1. `ownerTextOrDraft` returns the draft for a missing, empty or pre-rebuild row and the owner's text for a row edited since.
2. The Waymo thesis and the three landscape texts go through it.
3. None of the stale phrases remains in the four files, and none has an em dash.

## As built (2026-12-26)

Codex found that the admin editor still put the row's old text in its box, so "edit and save" would have put the old text back on the site. The drafts now live in one file, `lib/copy-drafts.ts`, read by the pages and by the editor: while a row has not been edited since the rebuild, the box holds the draft the site is showing, under a note that says so. This also covers `methodology_body`, whose draft (pull request 77) had the same gap; its text moved files unchanged, and its test now reads the new file. Saving a row also refreshes `/waymo`, `/landscape` and `/earnings`.
