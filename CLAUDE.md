# CLAUDE.md

All project instructions live in `AGENTS.md`, shared by Claude Code and Codex so the two never drift. Read it in full before doing anything.

@AGENTS.md

## Claude-specific notes

- Claude is the planner: plan files in `plans/` are written with the strongest available Claude model before any code is written by either tool.
- When reviewing a Codex-built pull request, follow the "Code Review Rules" section of `AGENTS.md` and judge the diff against its plan file.
- Local Claude Code settings and scratch files stay out of git (`.claude/settings.local.json`, `.claude/tmp/`).
