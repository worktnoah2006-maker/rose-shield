# R.O.S.E. Shield

**Website: [worktnoah2006-maker.github.io/rose-shield](https://worktnoah2006-maker.github.io/rose-shield/)** · [Download](https://worktnoah2006-maker.github.io/rose-shield/use.html) · [Guides](https://worktnoah2006-maker.github.io/rose-shield/guides.html) · [Try the practice demo](https://worktnoah2006-maker.github.io/rose-shield/try.html) · [Test results](https://worktnoah2006-maker.github.io/rose-shield/test-results.html)

R.O.S.E. Shield is a browser extension for Chrome and Edge. It works inside ChatGPT and Claude:

- **Before you send,** it hides sensitive details (names, ID and account numbers, addresses, phone numbers, passwords and more, and it asks about common health words) by swapping them for placeholders such as `[NAME_1]`.
- **In the answer,** it puts your details back on your screen and flags the parts worth checking: a map of the answer and a checklist, with 15 kinds of flag in 4 levels.
- **Second opinion (from 0.2.0):** press "Check deeper" under an answer, or right-click text on any page and choose "Check with R.O.S.E.". The AI built into Chrome looks for what Shield's own checks missed, on your computer, then goes over its own flags again. (In Edge, hiding and flags work, but Edge's built-in AI is still off by default, so the second opinion needs Chrome for now.)

It runs on your computer. It has no server and never sends your messages or details to us: the AI website gets your message with placeholders for the details Shield caught, and any details it missed or you chose to send. The second opinion runs on the browser's own built-in AI. Its permissions, and what each is for, are listed on the website's [download page](https://worktnoah2006-maker.github.io/rose-shield/use.html#perm-h).

**This is an early version for testers.**

## R.O.S.E. for Claude

An add-on for Claude's desktop app (Windows and Mac), in [`claude-addon/`](claude-addon/README.md). After each answer, a R.O.S.E. card under it points to the parts worth checking, with the same map, checklist and 15 kinds of flag as Shield. Claude's review of its own answer is held to R.O.S.E.'s rules and marked as coming from the same company's AI. Files Claude reads through R.O.S.E. get their details swapped for placeholders first. What you type isn't hidden. Download the `.mcpb` file from the website's [download page](https://worktnoah2006-maker.github.io/rose-shield/claude.html).

## Install

Download the zip from the website's [Get R.O.S.E. Shield](https://worktnoah2006-maker.github.io/rose-shield/use.html) page, unzip it, open `chrome://extensions` (or `edge://extensions`), turn on Developer mode, click **Load unpacked** and choose the `rose-shield` folder. Full steps and limits are in [`extension/README.md`](extension/README.md).

## Report a problem

Email **support.roseai@gmail.com**, or use "Report a problem" at the bottom of any page on the website. Use made-up details only: never send real client names, numbers, messages or AI answers.

## What's here

| Folder | What it is |
|---|---|
| `extension/` | The browser extension |
| `claude-addon/` | R.O.S.E. for Claude, the add-on for Claude's desktop app (`npm install`, then `python build.py` and `npm test`) |
| `site/` | The website, published with GitHub Pages |

Copyright © 2026. All rights reserved. The code is published so it can be read and checked; no license to reuse it is granted yet.
