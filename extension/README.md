# R.O.S.E. Shield: browser extension (early version)

R.O.S.E. Shield sits inside the AI chat website you already use and protects your data in both directions:

- **Before you send:** when you press Enter or Send, it checks your message against your rules. If it finds details to hide, it stops that send and swaps them for placeholders such as `[NAME_1]`. It then shows you what it hid, and adds one short line asking the AI to keep the bracketed words as written. Press Enter or Send again to send the safe version. For payment amounts, it asks first.
- **In the answer:** once the reply has finished, it puts your details back in place of the placeholders, on your screen only. It also highlights the parts worth checking and adds a panel under the reply. Each flag says how strong a sign it is (**Strong**, **Clear**, **Some** or **Faint**; Faint signs are folded away) and has **Useful**, **Not useful** and **Dismiss** buttons.
- **Answer map and checklist (from 0.4.0):** the panel and the side panel count the flags at each level, draw where they sit in the answer, and list them. Click a mark to go to its card. **What does this mean?** explains each kind of flag and when it's often fine. **Checked** ticks are remembered on your computer as short codes with no text (the newest 500); Settings has **Clear my ticks**.
- **Files you attach (from 0.3.0):** text, Word (.docx) and PDF files attached on ChatGPT or Claude (attach button, drag and drop, or paste) are read on your computer first. If they hold details your rules cover, the upload is stopped and you can **Save a safe copy** (details swapped for placeholders; Word stays Word, a PDF becomes text), **Upload the original anyway** or **Cancel**. PDFs are read with pdf.js (Apache-2.0, in `lib/pdfjs`).
- **Learning (from 0.3.0):** your Useful and Not useful clicks move each kind of flag up or down a level, or quiet it, on your computer only. Legal citations, cases, figures, future dates and the three agreement flags never drop below Some sign. Parts you mark Useful become examples for the second opinion (details already swapped). Settings shows what was learned, with Undo, Delete and Reset.
- **Your own flags (from 0.3.0):** describe a flag in plain English in Settings, or select text and choose **Flag things like this**. Words you add are found by Shield's own checks; the description is used by the second opinion. Flags that ask whether something is true or false are refused.
- **Before-send note (from 0.3.0):** when your question suggests its own answer ("Isn't it true that…"), a quiet note says AIs tend to agree with how you ask. It never blocks: send it as written, or reword it.

- **Second opinion (from 0.2.0):** press **Check deeper** under an answer, or select text on any page, right-click it and choose **Check with R.O.S.E.**. The side panel opens, and the AI built into Chrome (Gemini Nano) looks for parts worth checking that Shield's patterns missed. Its suggestions are held to Shield's flag rules: only the 15 flag types and your own flags, the exact words quoted, a reason, and no verdict words. From 0.4.0 it then goes over its own flags a second time and drops the ones that don't hold up. **Ask the AI** puts a follow-up question in the chat box (you press Send). **Always check** in Settings checks each new answer while the side panel is open (it starts off). **Edge:** Shield's hiding and flags work in Edge, but Edge's built-in AI is still switched off by default (it needs a setting in `edge://flags`), so the second opinion needs Chrome for now.

R.O.S.E. Shield itself sends nothing anywhere. It has no server and no tracking. The second opinion runs on your computer: the browser downloads its AI once from Google, and the text it checks isn't sent anywhere. The AI website receives only what you send, with your details replaced.

**Permissions:** `storage` (settings, on this computer), `sidePanel` (the second opinion), `contextMenus` ("Check with R.O.S.E." and "Flag things like this"), `activeTab` and `scripting` (to read the text you right-clicked and underline what the second opinion flagged, only in that tab and only after your click), and access to chatgpt.com and claude.ai.

**The second opinion needs** Chrome 138 or later on Windows, Mac or Linux, with about 16 GB of memory (or a graphics card with more than 4 GB of its own) and about 22 GB of free space. On other computers, the side panel says so plainly, and everything else keeps working.

**Works on:** ChatGPT (chatgpt.com) and Claude (claude.ai), in Google Chrome or Microsoft Edge on a computer.

---

## Install it (early testers)

Until R.O.S.E. Shield is listed in the Chrome Web Store, install it from a folder on your computer:

1. Download `rose-shield.zip` from the "Get R.O.S.E. Shield" page of the R.O.S.E. website, and unzip it. Keep the unzipped folder: the browser runs the extension from it, so don't delete or move it.
2. Open your browser's extensions page:
   - Chrome: type `chrome://extensions` in the address bar.
   - Edge: type `edge://extensions` in the address bar.
3. Turn on **Developer mode** (top right in Chrome; on the left in Edge).
4. Click **Load unpacked** and choose the unzipped `rose-shield` folder. (If you're working from the source code instead, choose the `extension` folder.)
5. Pin R.O.S.E. Shield from the puzzle-piece menu, so its button is always visible.
6. A welcome page opens: choose **Everyday** or **For my work**, and click **Download the browser's AI** if it asks (for the second opinion; the browser downloads it once).
7. Click the button, then **Settings**. Add the client names and other private terms you want always hidden.

To update to a newer version, replace the folder with the new download and click the reload arrow on R.O.S.E. Shield's card on the extensions page. From version 0.1.8, the toolbar panel and Settings show which version you have, with a **Check for updates** link to the website's "What's new" list. R.O.S.E. Shield never checks for updates by itself.

To report a problem, email **support.roseai@gmail.com** (made-up details only).

---

## What it can't do yet

- **Hiding works by spotting patterns.** It catches ID numbers (Canadian Social Insurance Numbers and US Social Security numbers), account and card numbers, case and file numbers, street addresses, Canadian postal codes, phone numbers, email addresses and payment amounts. It hides names on your list and names after a title such as Mr. or Dr. From version 0.1.7 it also asks about other names it spots: a common first name followed by a capitalized word, such as "Sarah Chen". Answer "Not a name" and it won't ask about those words again (you can clear that list in Settings). Its list of first names is short and written by hand, so it misses many names: add your clients' names to your list. It can't spot health information on its own, so add the terms you use to your list.
- **Files:** only text, Word (.docx) and PDF files with text in them are checked. Pictures, scanned pages and older Word files (.doc) can't be read: Shield says so and lets them through. If a site changes how uploads work, Shield may not see a file at all.
- **The answer-quality flags are new.** Padding and repeat checks can flag lines that are fine; "doesn't answer the question" and "vague" need the second opinion and miss a lot.
- **Flags come from pattern checks.** They will miss things, and some will be about things that are fine. The second opinion's AI is small and runs on your computer: it misses things too, and English only.
- **Your details are put back only on your screen.** The AI site's own copy button and its chat history keep the placeholders.
- **AI sites change their pages often.** When that happens, R.O.S.E. Shield may stop working on that site until it's updated. From version 0.1.4 it says so: if it can't find the message box on a chat page, its toolbar button shows a red **!** and a notice says it isn't protecting the page. It still checks any typing box when you press Enter or a send button, as a fallback. The settings for each site are in `sites.js`.
- **Tried on the real sites on 7 December 2026:** on ChatGPT (signed out) and Claude, hiding, asking first about payment amounts, putting details back and the flag panel all work. Signed-out ChatGPT shows ads inside answers; from version 0.1.2 they are ignored. Microsoft Copilot was removed in version 0.1.3 because it hadn't been tested on the real site.

---

## Files

| File | What it does |
|---|---|
| `manifest.json` | Tells the browser what the extension is and which sites it runs on |
| `content.js` | The part that runs on the AI sites: checks messages, restores details, shows flags, the before-send note |
| `files.js`, `uploads.js` | Reading text, Word and PDF files, safe copies, and checking files you attach (also used by R.O.S.E. for Claude) |
| `sites.js` | Where to find the message box, send button and replies on each AI site |
| `store.js` | Saving settings, saved details and feedback on this computer |
| `settings.html`, `settings.js` | The settings page: rules, the name and term list, saved details, feedback, your own flags, words added to flags, what R.O.S.E. learned |
| `popup.html`, `popup.js` | The panel that opens from the toolbar button: on or paused, whether it's protecting the open page, and a link to settings |
| `background.js` | Shows the red **!** on the toolbar button for a tab it isn't protecting; adds the right-click item; opens the side panel; opens the welcome page on install. Sends nothing anywhere |
| `ai-check.js` | The second opinion: asks the browser's built-in AI for flags and holds them to Shield's flag rules |
| `sidepanel.html`, `sidepanel.js`, `sidepanel.css` | The side panel: the second opinion's flags, Useful / Not useful / Dismiss, Ask the AI |
| `second-opinion.js` | On the AI sites: the **Check deeper** button, Always check, the second opinion's highlights, and Ask the AI |
| `bus.js`, `highlight.js`, `questions.js` | Messages between the page and the side panel; underlining flagged text; the Ask the AI questions |
| `welcome.html`, `welcome.js`, `ai-status.js` | The welcome page (Everyday or For my work) and the AI status box with the one-time download button (also in Settings) |
| `content.css`, `ui.css` | Highlight colours on the AI sites; styling for the extension's own pages |
| `lib/` | Copies of the website's engine, flag catalogue and rules. **Don't edit these here.** Edit the files in `site/`, then run `python extension/copy-shared.py` from the R.O.S.E folder |
| `icons/` | The toolbar and extensions-page icons (16, 32, 48 and 128 px) |
| `build-zip.py` | Builds `site/downloads/rose-shield.zip`, the download on the website. Run `python extension/build-zip.py` from the R.O.S.E folder after any change. Not included in the zip |
| `test/harness.html` | A local page that copies ChatGPT's page structure, for trying the extension without installing it. Not included in the zip |
| `test/second-opinion-test.html` | The test page and the side panel next to each other, with a made-up AI (`test/fake-ai.js`). Add `?real=1` for the browser's real AI. Not included in the zip |
| `test/ai-test.html`, `test/ai-test-set.js` | The second opinion's test set: 20 made-up answers with an answer key, scored on the browser's real AI (or `?fake=1`). Not included in the zip |

## Try it without installing

From the R.O.S.E folder:

```powershell
python -m http.server 8774 --bind 127.0.0.1 --directory extension
```

Then open http://127.0.0.1:8774/test/harness.html. In the Claude desktop app, use the **"rose-extension-test"** preview.
