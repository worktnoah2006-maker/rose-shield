# R.O.S.E. for Claude

An add-on for Claude's desktop app (a desktop extension, `.mcpb`). Version 0.1.1.

- **Flags:** after Claude answers, a R.O.S.E. card under the answer points to the parts worth checking, using the same 11 flag types and 2 levels as the R.O.S.E. Shield browser extension. It never says anything is true or false: it flags and gives a reason. Each flag has Useful, Not useful and Dismiss.
- **Two checks:** R.O.S.E.'s own pattern checks, plus Claude's review of its own answer. Claude's flags are held to R.O.S.E.'s rules (only the 11 types, the exact words quoted, a short reason, no verdict words, no advice) and marked "Claude's own check": they come from the same company's AI, so they aren't an independent second opinion.
- **Files:** when Claude reads a plain text file through R.O.S.E. (`rose_open_file`), names, addresses, ID numbers, account numbers, case numbers and your own list of names are swapped for placeholders such as `[NAME_1]` first. The card can show you the real details; Claude never sees them. Files that usually hold passwords or keys (`.env`, SSH keys, `.pem` and so on) are refused.

## Limits

- **What you type isn't hidden.** Claude reads your message before R.O.S.E. can act. For typed messages on claude.ai, use the R.O.S.E. Shield browser extension.
- **Claude can skip a check.** R.O.S.E. asks Claude to check every answer, and it usually does. No card under an answer means that answer wasn't checked.
- **Plain text files only** for now (.txt, .md, .csv, .json, .html and similar, up to 1 MB). Not Word or PDF yet.
- Real details are kept only in R.O.S.E.'s memory while Claude's app is open. After a restart, older placeholders can't be shown.

## Privacy

Everything runs on your computer. There is no R.O.S.E. server and nothing is sent to R.O.S.E. Feedback counts (Useful / Not useful / Dismiss for each flag type, no text) are saved in `.rose-for-claude/feedback.json` in your user folder.

## Install

Double-click `rose-for-claude.mcpb`, or in Claude's desktop app open **Settings > Extensions > Advanced settings > Install Extension…** and choose the file. Set-up asks three optional things: Everyday use (switches off the legal flags), names to always hide, and a settings code from R.O.S.E. Shield.

## Build and test

1. `npm install`
2. `python copy-shared.py` copies Shield's shared files in from `site/` and `extension/ai-check.js`. Run it after changing any of them.
3. `python build.py` builds `dist/rose-for-claude.mcpb`. Copy it to `site/downloads/` for the website.
4. `npm test` runs 23 checks on the built add-on, with made-up details.
5. `node test/score-claude-set.mjs` runs the release test. It uses 5 answers plus 4 held-out answers from Shield's test sets (`test/claude-sets.json`). Claude's flags are in `test/claude-flags.json`, written by Claude reviewing each answer without the answer key. The flags go through the add-on's real rules and are scored like Shield's second opinion: at least 40% found and at most 25% off the key to pass. Results go to `test/claude-results.json`.
