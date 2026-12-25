# R.O.S.E. Shield: browser extension (early version)

R.O.S.E. Shield sits inside the AI chat website you already use and protects your data in both directions:

- **Before you send:** when you press Enter or Send, it checks your message against your rules. If it finds details to hide, it stops that send and swaps them for placeholders (stand-ins such as `[NAME_1]`). It then shows you what it hid, and adds one short line asking the AI to keep the bracketed words as written. Press Enter or Send again to send the safe version. It asks about names that aren't on your list, health details and payment amounts, all in one question with a tick for each (from 0.6.0). **Hide ticked and send** sends without a second Enter (from 0.7.0). **Always do this** in the question, or **When Shield isn't sure** in Settings, stops it asking about a kind.
- **In the answer:** once the reply has finished, it puts your details back in place of the placeholders, on your screen only. It also highlights the parts worth checking and adds a panel under the reply. Each flag says how strong a sign it is (**Strong**, **Clear**, **Some** or **Faint**; Faint signs are folded away) and has **Useful**, **Not useful** and **Dismiss** buttons.
- **Answer map and checklist (from 0.4.0):** the panel and the side panel count the flags at each level, draw where they sit in the answer, and list them. Click a mark to go to its card. **What does this mean?** explains each kind of flag and when it's often fine. **Checked** ticks are remembered on your computer as short codes with no text (the newest 500); Settings has **Clear my ticks**.
- **Health words (from 0.6.0):** a basic list of common conditions, symptoms, injuries, medicines, tests and treatments, on your computer. Shield asks before hiding them, and misses many. General questions about nobody ("What causes asthma?") aren't asked about.
- **Long pastes (from 0.7.0):** a text paste of 2,000 characters or more is checked before the site gets it, because a site may turn it into an attachment Shield can't read. With nothing to hide, the paste isn't touched.
- **Copying an answer (from 0.7.0):** **Copy with your details** under an answer copies it with your own words in it. The site's own Copy button may copy the placeholders; Shield says so when you press it.
- **Files you attach (from 0.3.0):** text, email (.eml), CSV, Excel (.xlsx), Word (.docx) and PDF files attached on ChatGPT or Claude (attach button, drag and drop, or paste) are read on your computer first. If they hold details your rules cover, the upload is stopped and you can **Save a safe copy** (details swapped for placeholders), **Upload the original anyway** or **Cancel**. Word, Excel and CSV files keep their type; a PDF or an email becomes text. From 0.7.0 a Word copy leaves out the names of people who commented or made changes, form data and template links, its tables are read with their labels, and it's searched once more for what was hidden: if anything is left, you get a text copy instead. A detail in the file's name is swapped in the copy's name, and a name on your list there stops the upload. Health words are hidden unless you untick **Hide health words**, and payment amounts stay unless you tick **Also hide payment amounts**. PDFs are read with pdf.js (Apache-2.0, in `lib/pdfjs`).
- **Spreadsheets (from 0.5.0):** each cell is checked with its column heading, so numbers under "Account no." and names under "Client" are found. The Excel safe copy holds only the parts Shield understands: cells, formulas, sheet names, comments (moved to a last sheet), number formats and column widths. Pictures, charts, macros, pivot tables and links are left out, and it says so. A formula's saved result is left out when a hidden detail could be worked out from it.
- **Share a setup (from 0.5.0):** Settings can save your rules, flags and added words as a file that others open in their Settings. Your names list is in it only if you tick a box. Opening a file shows what will change first. There's no server, so a later change means sharing a new file.
- **Learning (from 0.3.0):** your Useful and Not useful clicks move each kind of flag up or down a level, or quiet it, on your computer only. Citations and references, cases, figures, future dates and the three agreement flags never drop below Some sign. Parts you mark Useful become examples for the second opinion (details already swapped). Settings shows what was learned, with Undo, Delete and Reset.
- **Your own flags (from 0.3.0):** describe a flag in plain English in Settings, or select text and choose **Flag things like this**. Words you add are found by Shield's own checks; the description is used by the second opinion. Flags that ask whether something is true or false are refused.
- **Before-send note (from 0.3.0):** when your question suggests its own answer ("Isn't it true that…"), a quiet note says AIs tend to agree with how you ask. It never holds your message (from 0.7.0).
- **Search for it (from 0.6.0):** on flags about references and case names. It opens an ordinary Google search for the quoted words in a new tab, only when you press it. There's no link when the words hold one of your own details.
- **Second opinion (from 0.2.0):** press **Check deeper** under an answer, or select text on any page, right-click it and choose **Check with R.O.S.E.**. The side panel opens, and the AI built into Chrome (Gemini Nano) looks for parts worth checking that Shield's patterns missed. Its suggestions are held to Shield's flag rules: only the 15 flag types and your own flags, the exact words quoted, a reason, and no verdict words. From 0.4.0 it then goes over its own flags a second time and drops the ones that don't hold up. **Ask the AI** puts a follow-up question in the chat box (you press Send). **Always check** in Settings checks each new answer while the side panel is open (it starts off). **Edge:** Shield's hiding and flags work in Edge, but Edge's built-in AI is still switched off by default (it needs a setting in `edge://flags`), so the second opinion needs Chrome for now.

R.O.S.E. Shield itself sends nothing anywhere. It has no server and no tracking. The second opinion runs on your computer: the browser downloads its AI once from Google, and the text it checks isn't sent anywhere. The AI website receives only what you send, with the details Shield found replaced.

**What it keeps:** the real details behind placeholders stay in the browser's memory. If Shield's background part doesn't answer (seen when Chrome kept an older one running after an update), they stay in the open page's memory until it's reloaded, and Shield says so. They're never written to disk, and they're deleted when you close the browser (its last window), or when Shield is updated or reloaded (from 0.5.0; older versions kept them on disk until you deleted them, and the update removes those). After that, older chats show the placeholders, so copy what you need first. **Copy the list of stand-ins** in the toolbar panel copies `[NAME_1] = …` for your own notes, only when you press it (from 0.7.0): that copy holds real details, and Shield can't delete it. Your settings and names list stay on this computer until you remove Shield, and Shield doesn't encrypt them: someone who can use your account on this computer could read them.

**Permissions:** `storage` (settings, on this computer), `sidePanel` (the second opinion), `contextMenus` ("Check with R.O.S.E." and "Flag things like this"), `activeTab` and `scripting` (to read the text you right-clicked and underline what the second opinion flagged, only in that tab and only after your click), and access to chatgpt.com and claude.ai.

**The second opinion needs** Chrome 138 or later on Windows, Mac or Linux, with about 16 GB of memory (or a graphics card with more than 4 GB of its own) and about 22 GB of free space. On other computers, the side panel says so plainly, and everything else keeps working.

**Works on:** ChatGPT (chatgpt.com) and Claude (claude.ai), in Google Chrome or Microsoft Edge (version 138 or later) on a computer. Not on phones or tablets, and not in Firefox or Safari.

---

## Install it

R.O.S.E. Shield isn't in the Chrome or Edge stores. You install it from a folder on your computer. It takes about five minutes, once.

1. **Download** `rose-shield.zip` from the "Get R.O.S.E. Shield" page of the R.O.S.E. website. A zip is one file with a folder packed inside.
2. **Unpack it.**
   - Windows: right-click the file in your Downloads folder and choose **Extract All**, then **Extract**.
   - Mac: double-click the file in Finder. (Safari may have unpacked it already.)
   - Chromebook: in the Files app, right-click the file and choose **Extract all**.
3. **Move the unpacked `rose-shield` folder to Documents**, so that tidying Downloads won't delete it. The browser runs Shield from this folder: if it moves later, Shield stops until you do step 5 again.
4. **Open the extensions page.** Type `chrome://extensions` (Chrome) or `edge://extensions` (Edge) in the address bar and press Enter. Turn on the switch named **Developer mode**.
5. **Choose the button named "Load unpacked"**, then choose the `rose-shield` folder. (Working from the source code? Choose the `extension` folder.)
6. **Answer the welcome page**, which opens by itself: **Everyday** or **For my work**. The second opinion is optional; the page checks whether this computer can run it before offering a download.
7. **Add your names** on the welcome page: family, clients, company and projects.

If ChatGPT or Claude was already open, reload that page. To keep Shield's button in view, open the Extensions menu (the puzzle-piece button beside the address bar) and pin it.

**By keyboard:** on the extensions page, Tab to **Developer mode** and press Space, then Tab to **Load unpacked** and press Enter.

### Why Developer mode?

It's the browser's own switch for running an extension from a folder instead of a store. It lets extensions be loaded from folders on this computer. It doesn't open your computer to anyone, and it doesn't change other programs or websites. The care it asks for is this: load only folders you trust, because a store hasn't checked them. Shield's code is open, so anyone can read it first.

**It has to stay on.** Chrome (from version 134) switches off extensions loaded from a folder while Developer mode is off, so turning it off also turns Shield off. Expect the same in Edge. Your browser may remind you now and then that it's on. If you stop using Shield, choose **Remove** on its card, turn Developer mode off, and delete the folder.

**On a Chromebook,** this is the switch on the extensions page. It is not the Chromebook's own "developer mode", which erases the device: leave that one alone. A school or work Chromebook may block the switch, and then Shield can't be installed on it.

### Update it

Replace the files in the `rose-shield` folder with the ones from the new download, then choose the reload button on Shield's card on the extensions page. Your settings and names list stay. The details behind placeholders are deleted, as when you close the browser. The toolbar panel and Settings show how old your version is and a **Check for updates** link. After 60 days the panel adds a quiet reminder, and a chat page shows one line at most once a month. After an update that changes the first two parts of the version, a **What changed** page opens once. Reload your open chats then. Shield never checks for updates by itself.

### For IT departments

- **Install:** an unpacked folder only, so Developer mode on the extensions page must be allowed. The policies `ExtensionDeveloperModeSettings` and `DeveloperToolsAvailability` can block it. There's no store listing, signed package or managed deployment, and no automatic updates: each computer is updated by hand.
- **Runs on:** `chatgpt.com`, `chat.openai.com` and `claude.ai`. On any other page it sees text only when the person selects it and chooses one of its right-click items.
- **Permissions:** `storage`, `sidePanel`, `contextMenus`, `activeTab`, `scripting`. No access to all sites, browsing history, cookies or downloads.
- **Network:** no server, no accounts, no tracking, and no network requests from its code. The browser itself downloads its built-in AI from Google if a person asks for the second opinion.
- **On disk:** settings, the names list, flag counts and examples (with known details swapped for placeholders), in the browser profile, not encrypted by Shield. The details behind placeholders are in memory only.
- **Team setup:** a settings file that people open themselves. It can't be enforced, and people can change or pause Shield.
- **Limits:** it finds details by pattern and misses some. Don't treat it as data loss prevention, and don't rely on it for health information: its list of health words is a basic one.

---

To report a problem, email **support.roseai@gmail.com** (made-up details only).

---

## What it can't do yet

- **Many health words are missed.** The check is a list of common words and endings, mostly in English. Unusual conditions, new medicines and descriptions in your own words can go through, so read your message before you send it.
- **Hiding works by spotting patterns.** It looks for ID numbers, account and card numbers, passwords and access keys, case and file numbers, addresses, phone numbers, email addresses and payment amounts, in formats from several countries. It hides names on your list and names after a title such as Mr. or Dr., and asks about other names it spots: a common first name followed by a capitalized word, such as "Sarah Chen". Answer "It's not a name" and it won't ask about those words again (you can clear that list in Settings). It misses some names, so add the ones you use to your list.
- **Files:** pictures, photos, scanned pages, presentations and older Word and Excel files (.doc, .xls) can't be read, and neither can pictures inside a Word or Excel file. Shield names what it didn't check. A column of names with an unusual heading can be missed. If a site changes how uploads work, Shield may not see a file at all.
- **Spreadsheets in the safe copy** lose charts, pictures, drop-down lists, colour rules and table styles. Formula results left out come back when you open and save the copy in Excel, except where they need a hidden detail.
- **The answer-quality flags are new.** Padding and repeat checks can flag lines that are fine; "doesn't answer the question" and "vague" need the second opinion and miss a lot.
- **Flags come from pattern checks.** They will miss things, and some will be about things that are fine. The second opinion's AI is small and runs on your computer: it misses things too, and English only.
- **Some places aren't checked:** voice chats, custom or project instructions, and files added from a cloud drive. A pop-up box that only saves text, such as custom instructions, isn't checked: Shield says so when it sees a detail in it. A box that sends a message is checked, in a pop-up window too. Long documents that open beside the chat haven't been tried.
- **Private facts in words** (religion, sexuality, immigration status, a criminal record), and most towns, ages and company names, aren't hidden.
- **Your details are put back only on your screen.** The AI site's own copy button and its chat history keep the placeholders.
- **AI sites change their pages often.** When that happens, R.O.S.E. Shield may stop working on that site until it's updated. From version 0.1.4 it says so: if it can't find the message box on a chat page, its toolbar button shows a red **!** and a notice says it isn't protecting the page. It still checks any typing box when you press Enter or a send button, as a fallback. The settings for each site are in `sites.js`.
- **Tried on the real sites on 7 December 2026:** on ChatGPT (signed out) and Claude, hiding, asking first about payment amounts, putting details back and the flag panel all work. Signed-out ChatGPT shows ads inside answers; from version 0.1.2 they are ignored. Microsoft Copilot was removed in version 0.1.3 because it hadn't been tested on the real site.

---

## Files

| File | What it does |
|---|---|
| `manifest.json` | Tells the browser what the extension is and which sites it runs on |
| `content.js` | The part that runs on the AI sites: checks messages, restores details, shows flags, the before-send note |
| `files.js`, `uploads.js` | Reading text, CSV, Excel, Word and PDF files, safe copies, and checking files you attach (also used by R.O.S.E. for Claude) |
| `sites.js` | Where to find the message box, send button and replies on each AI site |
| `store.js` | Saving settings and feedback on this computer, and the details behind placeholders in the browser's memory |
| `setup-file.js` | Saving a setup as a file, and reading one safely |
| `settings.html`, `settings.js` | The settings page: rules, the name and term list, sharing a setup, saved details, feedback, your own flags, words added to flags, what R.O.S.E. learned |
| `popup.html`, `popup.js` | The panel that opens from the toolbar button: on or paused, whether it's protecting the open page, and a link to settings |
| `start-0.7.0.js` | Starts `background.js`. Named after the version and renamed for each one (also in `manifest.json`), so Chrome never keeps running an older background script |
| `background.js` | Shows the red **!** on the toolbar button for a tab it isn't protecting, and a grey **off** while Shield is paused; says why in the button's title; adds the right-click items; opens the pages' access to session storage and empties it when the last window closes; opens the side panel; opens the welcome page on install and `changed.html` after an update. Sends nothing anywhere |
| `ai-check.js` | The second opinion: asks the browser's built-in AI for flags and holds them to Shield's flag rules |
| `sidepanel.html`, `sidepanel.js`, `sidepanel.css` | The side panel: the second opinion's flags, Useful / Not useful / Dismiss, Ask the AI |
| `second-opinion.js` | On the AI sites: the **Check deeper** button, Always check, the second opinion's highlights, and Ask the AI |
| `bus.js`, `highlight.js`, `questions.js` | Messages between the page and the side panel; underlining flagged text; the Ask the AI questions |
| `changed.html` | What changed, opened once after an update (0.7.0) |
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
