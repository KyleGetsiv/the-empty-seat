# Bake-off rules

Written 2026-12-22. Decides whether Claude Code or Codex is the primary builder for the rebuild.

## Why these two modules

The rebuild plan first named a schema change and an operator profile page. Both tools cannot build a schema change at once: the staging database is shared and migrations are forward-only, so two competing migrations would collide. The bake-off therefore uses two modules with no database: one front end (`bakeoff-a-scoreboard.md`), one backend (`bakeoff-b-publish-gate.md`). Both are real launch work, and the winning build of each is merged.

## Procedure

- Each tool builds each module from its plan file alone, on its own branch: `bakeoff/claude/a-scoreboard`, `bakeoff/codex/a-scoreboard`, `bakeoff/claude/b-publish-gate`, `bakeoff/codex/b-publish-gate`.
- One pull request per branch, titled "Bake-off A (Claude)" and so on. A builder must not read the other builder's branch or pull request.
- The other model family reviews each pull request against the plan file.
- The builder fixes findings and pushes until CI is green and the review is clean.

## Scoring, per module

1. Fewer rework rounds wins. A round is one push made after the first to fix a CI failure or a serious review finding.
2. Tie: fewer serious (P0 or P1) review findings in total.
3. Tie: shorter time from first commit to merge-ready.
4. For module A the owner also clicks both previews and names the one he would ship. His pick overrides a tie, not a clear win on rework rounds.

## Outcome

- One tool wins both: it becomes the primary builder; the other plans or reviews.
- Split: Codex builds backend lanes, Claude builds front-end lanes.

The winning pull request for each module is merged; the other is closed without merging. Results are recorded in `build-log.md`.
