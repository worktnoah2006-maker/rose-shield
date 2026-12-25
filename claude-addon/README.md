# R.O.S.E. for Claude

An add-on for Claude's desktop app (a desktop extension, `.mcpb`). Version 0.6.0.

- **Flags:** after Claude answers, a R.O.S.E. card under the answer points to the parts worth checking, using the same 15 flag types as the R.O.S.E. Shield browser extension (including the answer-quality flags: padding, repeats, doesn't answer the question, vague). Each flag says how strong a sign it is: Strong, Clear, Some or Faint. Faint signs are folded away until you ask for them. It never says anything is true or false: it flags and gives a reason. Each flag has Useful, Not useful and Dismiss. Flags on references and case names also have **Search for it** (from 0.5.0), which asks Claude's app to open a Google search for the quoted words. Nothing is searched until you press it.
- **Answer map and checklist (from 0.3.0):** the card draws where the flags sit in the answer and lists them, with **What does this mean?** and a **Checked** tick on each. It looks the same as R.O.S.E. Shield (`check-view.js` is shared).
- **Learning:** your Useful and Not useful clicks move a kind of flag up or down a level, or quiet it. Citations and references, case names, future dates, figures and the agreement flags (framing, flip, praise) never drop below Some sign. Parts you mark Useful are passed back to Claude as examples for later checks. The card shows what moved, with Undo, and a Reset link.
- **Your own flags:** in set-up, as `Name: what to flag`. Claude looks for them in its own check. Ones that ask whether something is true or false are left out.
- **Two checks:** R.O.S.E.'s own pattern checks, plus Claude's review of its own answer. Claude's flags are held to R.O.S.E.'s rules (only the 15 types and your own flags, the exact words quoted, a short reason, no verdict words, no advice) and marked "Claude's own check": they come from the same company's AI, so they aren't an independent second opinion.
- **Files:** to open a file with details hidden, **don't attach it**. Give Claude its path: "Open C:\Users\me\Documents\lease.pdf with R.O.S.E." (`rose_open_file`). In text, Word (.docx), Excel (.xlsx) and PDF files, names, addresses, ID numbers, account numbers, case numbers, common health words (from 0.5.0) and your own list of names are swapped for placeholders such as `[NAME_1]` first. The card can show you the real details; Claude never sees them. From 0.6.0, older text encodings, web pages, .rtf files, emails (.eml) and tables in Word files are read whole, so a listed name is found in them, and the file's name is hidden in the text Claude gets (the path you type still shows it). Files that usually hold passwords or keys (`.env`, SSH keys, `.pem` and so on) are refused.

## Limits

- **What you type isn't hidden, and neither are files you attach.** Claude reads them before R.O.S.E. can act. For typed messages on claude.ai, use the R.O.S.E. Shield browser extension.
- **Claude can skip a check.** R.O.S.E. asks Claude to check every answer, and it usually does. From 0.5.0 its instructions are firmer (check as the last step, every kind of answer, catch up on a missed one), but nothing can force it. No card under an answer means that answer wasn't checked. You can ask: "Check your last answer with R.O.S.E."
- **Hiding misses some details.** Health words come from a basic list of conditions, symptoms, medicines, tests and treatments, and many are missed. Payment amounts are left as written unless you switch on **Hide payment amounts**.
- **Files:** text files up to 1 MB; Word (.docx), Excel (.xlsx) and PDF files up to 10 MB. Photos, scanned PDFs (pictures of pages) and older Word and Excel files (.doc, .xls) can't be read.
- **Learning stays on one computer** and isn't shared with R.O.S.E. Shield.
- Real details are kept only in R.O.S.E.'s memory while Claude's app is open. After a restart, older placeholders can't be shown.

## Privacy

Everything runs on your computer. There is no R.O.S.E. server and nothing is sent to R.O.S.E. Feedback counts (Useful / Not useful / Dismiss for each flag type, no text) are saved in `.rose-for-claude/feedback.json` in your user folder. Parts you marked Useful (up to 30, from Claude's answers, with the details it catches swapped for placeholders before saving) are saved in `.rose-for-claude/learned.json`; Reset in the card clears them. Ticks are saved as short codes with no text in `.rose-for-claude/ticks.json` (the newest 500). PDFs are read with pdf.js (Apache-2.0), included in the add-on.

## Install

Double-click `rose-for-claude.mcpb`, or in Claude's desktop app open **Settings > Extensions > Advanced settings > Install Extension…** and choose the file. Set-up asks six optional things: Everyday use (switches off the flag for court case names), names to always hide, **Leave health words as written**, **Hide payment amounts**, a settings code from R.O.S.E. Shield, and your own flags.

## Build and test

1. `npm install`
2. `python copy-shared.py` copies Shield's shared files in from `site/` and `extension/ai-check.js`. Run it after changing any of them.
3. `python build.py` builds `dist/rose-for-claude.mcpb`. Copy it to `site/downloads/` for the website.
4. `npm test` runs the checks on the build, with made-up details and made-up Word and PDF files.
5. `node test/score-claude-set.mjs` runs the release test. It uses 5 answers plus 4 held-out answers from Shield's test sets, and the 10 answer-quality answers (`test/claude-sets.json`). Claude's flags are in `test/claude-flags.json`, written by Claude reviewing each answer without the answer key. The flags go through the add-on's real rules and are scored like Shield's second opinion: at least 40% found and at most 15% off the key to pass. Results go to `test/claude-results.json`.
