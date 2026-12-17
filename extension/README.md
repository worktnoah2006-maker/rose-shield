# R.O.S.E. Shield: browser extension (early version)

R.O.S.E. Shield sits inside the AI chat website you already use and protects your data in both directions:

- **Before you send:** when you press Enter or Send, it checks your message against your rules. If it finds details to hide, it stops that send and swaps them for placeholders such as `[NAME_1]`. It then shows you what it hid, and adds one short line asking the AI to keep the bracketed words as written. Press Enter or Send again to send the safe version. For payment amounts, it asks first.
- **In the answer:** once the reply has finished, it puts your details back in place of the placeholders, on your screen only. It also highlights the parts worth checking and adds a panel under the reply. Each flag in the panel has **Useful**, **Not useful** and **Dismiss** buttons.

R.O.S.E. Shield itself sends nothing anywhere. It has no server and no tracking, and the only permission it asks for is to save your settings on your computer. The AI website receives only what you send, with your details replaced.

**Works on:** ChatGPT (chatgpt.com) and Claude (claude.ai), in Google Chrome or Microsoft Edge on a computer.

---

## Install it (early testers)

Until R.O.S.E. Shield is listed in the Chrome Web Store, install it from a folder on your computer:

1. Download `rose-shield.zip` from the "Use R.O.S.E. Shield" page of the R.O.S.E. website, and unzip it. Keep the unzipped folder: the browser runs the extension from it, so don't delete or move it.
2. Open your browser's extensions page:
   - Chrome: type `chrome://extensions` in the address bar.
   - Edge: type `edge://extensions` in the address bar.
3. Turn on **Developer mode** (top right in Chrome; on the left in Edge).
4. Click **Load unpacked** and choose the unzipped `rose-shield` folder. (If you're working from the source code instead, choose the `extension` folder.)
5. Pin R.O.S.E. Shield from the puzzle-piece menu, so its button is always visible.
6. Click the button, then **Settings**. Add the client names and other private terms you want always hidden.

To update to a newer version, replace the folder with the new download and click the reload arrow on R.O.S.E. Shield's card on the extensions page. From version 0.1.8, the toolbar panel and Settings show which version you have, with a **Check for updates** link to the website's "What's new" list. R.O.S.E. Shield never checks for updates by itself.

To report a problem, email **support.roseai@gmail.com** (made-up details only).

---

## What it can't do yet

- **Hiding works by spotting patterns.** It catches ID numbers (Canadian Social Insurance Numbers and US Social Security numbers), account and card numbers, case and file numbers, street addresses, Canadian postal codes, phone numbers, email addresses and payment amounts. It hides names on your list and names after a title such as Mr. or Dr. From version 0.1.7 it also asks about other names it spots: a common first name followed by a capitalized word, such as "Sarah Chen". Answer "Not a name" and it won't ask about those words again (you can clear that list in Settings). Its list of first names is short and written by hand, so it misses many names: add your clients' names to your list. It can't spot health information on its own, so add the terms you use to your list.
- **Files and images you upload aren't checked.** Only the text you type or paste into the message box is.
- **Flags come from pattern checks.** They will miss things, and some will be about things that are fine.
- **Your details are put back only on your screen.** The AI site's own copy button and its chat history keep the placeholders.
- **AI sites change their pages often.** When that happens, R.O.S.E. Shield may stop working on that site until it's updated. From version 0.1.4 it says so: if it can't find the message box on a chat page, its toolbar button shows a red **!** and a notice says it isn't protecting the page. It still checks any typing box when you press Enter or a send button, as a fallback. The settings for each site are in `sites.js`.
- **Tried on the real sites on 7 December 2026:** on ChatGPT (signed out) and Claude, hiding, asking first about payment amounts, putting details back and the flag panel all work. Signed-out ChatGPT shows ads inside answers; from version 0.1.2 they are ignored. Microsoft Copilot was removed in version 0.1.3 because it hadn't been tested on the real site.

---

## Files

| File | What it does |
|---|---|
| `manifest.json` | Tells the browser what the extension is and which sites it runs on |
| `content.js` | The part that runs on the AI sites: checks messages, restores details, shows flags |
| `sites.js` | Where to find the message box, send button and replies on each AI site |
| `store.js` | Saving settings, saved details and feedback on this computer |
| `settings.html`, `settings.js` | The settings page: rules, the name and term list, saved details, feedback |
| `popup.html`, `popup.js` | The panel that opens from the toolbar button: on or paused, whether it's protecting the open page, and a link to settings |
| `background.js` | Shows the red **!** on the toolbar button for a tab it isn't protecting. Sends nothing anywhere |
| `content.css`, `ui.css` | Highlight colours on the AI sites; styling for the extension's own pages |
| `lib/` | Copies of the website's engine, flag catalogue and rules. **Don't edit these here.** Edit the files in `site/`, then run `python extension/copy-shared.py` from the R.O.S.E folder |
| `icons/` | The toolbar and extensions-page icons (16, 32, 48 and 128 px) |
| `build-zip.py` | Builds `site/downloads/rose-shield.zip`, the download on the website. Run `python extension/build-zip.py` from the R.O.S.E folder after any change. Not included in the zip |
| `test/harness.html` | A local page that copies ChatGPT's page structure, for trying the extension without installing it. Not included in the zip |

## Try it without installing

From the R.O.S.E folder:

```powershell
python -m http.server 8774 --bind 127.0.0.1 --directory extension
```

Then open http://127.0.0.1:8774/test/harness.html. In the Claude desktop app, use the **"rose-extension-test"** preview.
