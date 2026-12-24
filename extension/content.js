/*
 * R.O.S.E. Shield browser extension: runs on the AI chat websites listed in sites.js.
 *
 * Going out: when you press Enter or click Send, R.O.S.E. Shield checks your message
 * against your rules. If it finds details to hide, it stops that send, swaps the details
 * for placeholders such as [NAME_1] in the message box, and shows what it hid. Press Enter
 * or Send again to send the safe version. Payment amounts and guessed names (a common first
 * name followed by a capitalized word, such as "Sarah Chen") get a choice first. With "Hide every
 * name it spots without asking" on in Settings, guessed names are hidden straight away.
 *
 * Coming back: once a reply has finished, it puts your details back in place of the
 * placeholders (on your screen only), highlights the parts worth checking, and adds a
 * flag panel under the reply with Useful / Not useful / Dismiss on each flag.
 *
 * R.O.S.E. Shield itself sends nothing anywhere. The AI website only receives what you send.
 * The engine (engine.js) and flag catalogue (flags.js) are the same files as the website's.
 */
(function () {
  'use strict';
  if (window.__roseShield) return;
  window.__roseShield = true;

  const SITE = window.ROSE_SITES.match(location.hostname);
  if (!SITE) return;
  const E = window.ROSE_ENGINE;
  const F = window.ROSE_FLAGS;
  const STORE = window.ROSE_STORE;
  const V = window.ROSE_VIEW;

  let settings = STORE.defaultSettings();
  let vault = new E.Vault();
  let ready = false;
  // The message text the visitor has already seen protected. Sending it goes straight through.
  let approved = null;

  // Learning (0.3.0): rating counts and what was learned, turned into a level offset per type.
  let learn = { feedback: {}, aiFeedback: {}, learned: null };
  let offsets = {};
  let ticks = {};   // flags ticked as checked: code -> date (see store.js)
  function updateOffsets() { offsets = STORE.learnedOffsets(learn); }

  STORE.get(['settings', 'vault', 'feedback', 'aiFeedback', 'learned', 'ticks']).then(function (d) {
    settings = STORE.settingsFrom(d.settings);
    vault = E.Vault.fromJSON(d.vault);
    learn = { feedback: d.feedback || {}, aiFeedback: d.aiFeedback || {}, learned: d.learned || null };
    ticks = d.ticks || {};
    updateOffsets();
    ready = true;
    scheduleScan(0);
  });
  STORE.onChange(function (c) {
    let changed = false;
    if ('settings' in c) { settings = STORE.settingsFrom(c.settings); changed = true; }
    ['feedback', 'aiFeedback', 'learned'].forEach(function (k) {
      if (!(k in c)) return;
      const before = JSON.stringify(offsets);
      learn[k] = c[k] || (k === 'learned' ? null : {});
      updateOffsets();
      if (JSON.stringify(offsets) !== before) changed = true;
    });
    if ('vault' in c && JSON.stringify(c.vault || null) !== JSON.stringify(vault.toJSON())) {
      vault = E.Vault.fromJSON(c.vault);
      changed = true;
    }
    if ('ticks' in c) {
      ticks = c.ticks || {};
      replies.forEach(function (el) { const s = state.get(el); if (s && s.flags && el.isConnected) renderPanel(el, s); });
    }
    if (changed) refreshAll();
  });

  function on(id) {
    if (/^own-/.test(id)) return settings.own.some(function (o) { return o.id === id && !o.off; });
    return settings.rules.indexOf(id) !== -1;
  }
  function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }
  function isOurs(node) {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    return !!(el && el.closest('rose-shield-panel, rose-shield-bar, rose-shield-say'));
  }
  function saveVault() { STORE.set({ vault: vault.toJSON() }); }

  /* ---------- Going out: the message box ---------- */

  function isEditable(el) { return el.tagName === 'TEXTAREA' || el.isContentEditable; }
  // The typing box an event came from. The site's message box first; failing that, any
  // other typing box on the page (such as an "edit your message" box, or a message box
  // the site has changed), so a change to the site doesn't let details through unchecked.
  function composerFrom(target) {
    if (!(target instanceof Element) || isOurs(target)) return null;
    const box = target.closest(SITE.composer);
    if (box && isEditable(box)) return box;
    const other = target.closest('textarea, [contenteditable]:not([contenteditable="false"])');
    if (!other || !isEditable(other)) return null;
    // A rich editor's outermost editable element holds the whole message.
    let top = other;
    while (top.parentElement && top.parentElement.isContentEditable) top = top.parentElement;
    return top;
  }
  // The last typing box used, for send buttons the site list doesn't know about.
  let lastBox = null;
  document.addEventListener('focusin', function (e) { const b = composerFrom(e.target); if (b) lastBox = b; }, true);
  // Buttons that look like a send button even if the site list doesn't name them.
  const SENDISH = 'button[type="submit"], button[aria-label*="send" i], button[data-testid*="send" i]';
  function findComposer() {
    const list = Array.from(document.querySelectorAll(SITE.composer)).filter(isEditable);
    return list.find(function (el) { return el.getClientRects().length; }) || list[0] || null;
  }
  function readText(box) { return box.tagName === 'TEXTAREA' ? box.value : box.innerText; }
  function selectAllIn(box) {
    const r = document.createRange();
    r.selectNodeContents(box);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  // Replace everything in the message box, in a way the site's own editor notices.
  function writeText(box, text) {
    box.focus();
    if (box.tagName === 'TEXTAREA') {
      box.select();
      if (document.execCommand('insertText', false, text) && norm(box.value) === norm(text)) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
      box.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    selectAllIn(box);
    document.execCommand('insertText', false, text);
    if (norm(readText(box)) === norm(text)) return;
    // Some rich editors only accept a paste.
    selectAllIn(box);
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    if (norm(readText(box)) === norm(text)) return;
    box.textContent = text;
    box.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }

  let leadSeen = null;
  // Sends the message as if the person pressed Enter (used by "Send as written").
  function pressSend(box) {
    const btn = document.querySelector(SITE.sendButton);
    box.focus();
    if (btn && !btn.disabled) btn.click();
    else box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }

  // true = let the send go ahead.
  function guard(box) {
    if (settings.paused) return true;
    const text = readText(box);
    if (!text.trim()) return true;
    if (!ready) {
      showBar({ title: 'Still starting.', text: 'Send your message again in a moment.' });
      return false;
    }
    if (approved !== null && norm(text) === approved) { hideNotice(); return true; }
    // A leading question gets a quiet note once. Sending the same message again goes ahead.
    if (settings.leadNote && E.leadingQuestion(text) && leadSeen !== norm(text)) {
      leadSeen = norm(text);
      showBar({
        kind: 'lead',
        title: 'Your question suggests an answer.',
        text: 'AIs tend to agree with how a question is asked. Asking it neutrally (for example, “What are the reasons for and against…?”) can get a more balanced answer. Press Enter or Send again to send it as written.',
        buttons: [['Send as written', 'send'], ['Don’t show this note again', 'off']],
        onChoice: function (choice) {
          hideBar();
          if (choice === 'off') STORE.get(['settings']).then(function (d) {
            STORE.set({ settings: Object.assign(STORE.settingsFrom(d.settings), { leadNote: false }) });
          });
          if (choice === 'send') pressSend(box); else box.focus();
        },
      });
      return false;
    }
    // Names are hidden without asking? Then say which ones were guesses, so each can be put back.
    let choices = {}, guessed = [];
    let r = protectWith(text, choices);
    if (r.status === 'needs-choice' && settings.autoNames) {
      guessed = unique(r.warned.filter(function (w) { return w.ask === 'name'; }));
      choices = { name: 'hide', guessed: guessed };
      r = protectWith(text, choices);
    }
    if (r.status === 'needs-choice') { askNext(box, r.warned, choices); return false; }
    if (!r.hidden.length) { approved = null; hideNotice(); return true; }
    applySafe(box, r, guessed);
    return false;
  }

  // choices: { name, amount } = 'hide' | 'send', once the visitor has chosen.
  function protectWith(text, choices) {
    return E.protect(text, { rules: settings.rules, terms: settings.terms, notNames: settings.notNames, vault: vault,
      nameChoice: choices.name, amountChoice: choices.amount });
  }
  // After a choice: ask the next question, or make the message safe.
  function decide(box, choices) {
    const r = protectWith(readText(box), choices);
    if (r.status === 'needs-choice') { askNext(box, r.warned, choices); return; }
    if (r.hidden.length) { applySafe(box, r, choices.guessed); return; }
    approved = norm(readText(box));
    showBar({
      title: 'Nothing was hidden. Your message hasn’t been sent yet.',
      text: (r.sentAsWritten.length ? 'These will be sent as written: ' + r.sentAsWritten.map(function (s) { return s.value; }).join(', ') + '. ' : '') +
        'Press Enter or Send again to send your message.',
    });
    box.focus();
  }
  // Guessed names first, then payment amounts.
  function askNext(box, warned, choices) {
    const names = warned.filter(function (w) { return w.ask === 'name'; });
    if (names.length && !choices.name) askAboutNames(box, names, choices);
    else askAboutAmounts(box, warned.filter(function (w) { return w.ask === 'amount'; }), choices);
  }
  function unique(list) {
    return list.map(function (w) { return w.text; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
  }
  // "Not a name" is remembered on this computer, so Shield won't ask about it again.
  function rememberNotNames(values) {
    const set = settings.notNames.slice();
    const has = function (v) { return set.some(function (x) { return x.toLowerCase() === v.toLowerCase(); }); };
    values.forEach(function (v) { if (!has(norm(v))) set.push(norm(v)); });
    settings = Object.assign({}, settings, { notNames: set });
    STORE.set({ settings: settings });
  }

  // Added once to a message that has placeholders, so the AI keeps them as written
  // instead of treating them as blanks to fill in (seen on Claude, 2026-12-10).
  // It names no placeholder itself, so putting details back never changes it.
  const NOTE = '(Words in square brackets stand in for private details. Keep them exactly as written, brackets included.)';
  function withNote(text) {
    return text.indexOf(NOTE) !== -1 ? text : text.replace(/\s+$/, '') + '\n' + NOTE;
  }

  // guessed: names hidden without asking, each with a "Not a name" button.
  function applySafe(box, r, guessed) {
    let wrote = withNote(r.safeText);
    writeText(box, wrote);
    approved = norm(readText(box));
    saveVault();
    const seen = {};
    const rows = r.hidden.filter(function (h) { if (seen[h.placeholder]) return false; seen[h.placeholder] = true; return true; })
      .map(function (h) { return [h.placeholder, h.value]; });
    const count = r.hidden.length;
    showBar({
      title: 'Hid ' + count + (count === 1 ? ' detail.' : ' details.') + ' Your message hasn’t been sent yet.',
      text: 'The AI will see the words in square brackets. You’ll see your own words again in its answer. Check your message, then press Enter or Send again to send it.',
      rows: rows,
      guessed: guessed || [],
      onNotName: function (value, placeholder) {
        rememberNotNames([value]);
        // From the text as Shield wrote it, unless it has been edited since: reading a message box
        // back can add blank lines.
        wrote = (norm(readText(box)) === approved ? wrote : readText(box)).split(placeholder).join(value);
        writeText(box, wrote);
        approved = norm(readText(box));
      },
      sent: r.sentAsWritten.map(function (s) { return s.value; }),
    });
  }

  function askAboutAmounts(box, warned, choices) {
    showBar({
      kind: 'ask',
      title: 'Hide the payment amounts?',
      text: 'Your message hasn’t been sent yet. It has ' + unique(warned).join(', ') + ', and your rules say to ask first.',
      buttons: [['Hide them', 'hide'], ['Send them as written', 'send']],
      onChoice: function (choice) { decide(box, Object.assign({}, choices, { amount: choice })); },
    });
  }

  // Names that aren't on the visitor's list, guessed from common first names.
  function askAboutNames(box, warned, choices) {
    let values = unique(warned);
    const one = values.length === 1;
    showBar({
      kind: 'ask',
      title: one ? 'This may be a name. Hide it?' : 'These may be names. Hide them?',
      text: 'Your message hasn’t been sent yet. ' + (one ? 'This isn’t on your list.' : 'These aren’t on your list.'),
      names: values,
      perName: !one,
      onNotName: function (value) {
        rememberNotNames([value]);
        values = values.filter(function (v) { return v !== value; });
        if (!values.length) decide(box, choices);
        return values.length;
      },
      buttons: [[one ? 'Hide it' : 'Hide them', 'hide'], [one ? 'It’s not a name' : 'None are names', 'send']],
      onChoice: function (choice) {
        if (choice === 'send') rememberNotNames(values);
        decide(box, Object.assign({}, choices, { name: 'hide' }));
      },
    });
  }

  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    const box = composerFrom(e.target);
    if (box && !guard(box)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('click', function (e) {
    const btn = e.target instanceof Element && !isOurs(e.target) ? e.target.closest(SITE.sendButton + ', ' + SENDISH) : null;
    if (!btn) return;
    const box = findComposer() || (lastBox && lastBox.isConnected ? lastBox : null);
    if (box && !guard(box)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('submit', function (e) {
    const box = e.target instanceof Element ? e.target.querySelector(SITE.composer) : null;
    if (box && isEditable(box) && !guard(box)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* ---------- Is this page protected? ---------- */

  // ok        the message box was found, so messages are checked
  // broken    a chat page, but the message box can't be found: the site may have changed
  // no-box    not a chat page (such as settings), so there's nothing to check
  // paused    switched off from the toolbar
  // starting  settings are still loading
  const loadedAt = Date.now();
  let health = 'starting';
  let warningDismissed = false;
  function currentHealth() {
    if (settings.paused) return 'paused';
    if (!ready) return 'starting';
    if (findComposer()) return 'ok';
    const chatPage = !SITE.chatPage || SITE.chatPage.test(location.pathname);
    // Give the page time to draw its message box before calling it broken.
    if (chatPage && Date.now() - loadedAt > 6000) return 'broken';
    return chatPage ? 'starting' : 'no-box';
  }
  function checkHealth() {
    const now = currentHealth();
    if (now === health) return;
    health = now;
    // The toolbar button shows a red "!" on this tab while the page isn't protected.
    try { chrome.runtime.sendMessage({ type: 'rose-health', ok: now !== 'broken' }); } catch (e) { /* the test page has no extension */ }
    if (now === 'broken') {
      if (!warningDismissed) showWarning();
    } else if (barKind === 'warning') {
      hideBar();
    }
  }
  function showWarning() {
    showBar({
      kind: 'warning',
      title: 'Not protecting this page.',
      text: 'R.O.S.E. Shield can’t find ' + SITE.name + '’s message box, so it may not check what you send here. ' +
        'The site may have changed. Don’t send private details here until R.O.S.E. Shield is updated.',
      onClose: function () { warningDismissed = true; },
    });
  }
  setInterval(checkHealth, 2000);
  try {
    chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
      if (msg && msg.type === 'rose-status') { checkHealth(); reply({ status: currentHealth(), site: SITE.name }); }
    });
  } catch (e) { /* the test page has no extension */ }

  /* ---------- Coming back: replies ---------- */

  const state = new WeakMap(); // reply element -> what R.O.S.E. Shield found in it
  const replies = new Set();
  let scanTimer = null;
  function scheduleScan(ms) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, ms == null ? 600 : ms);
  }
  new MutationObserver(function (records) {
    if (records.every(function (r) { return isOurs(r.target); })) return;
    scheduleScan();
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  function textOf(el) { return el.textContent; }
  function topReplies() {
    return Array.from(document.querySelectorAll(SITE.assistant)).filter(function (el) {
      return !isOurs(el) && !(el.parentElement && el.parentElement.closest(SITE.assistant));
    });
  }

  function scan() {
    if (!ready || settings.paused) return;
    document.querySelectorAll(SITE.user).forEach(function (u) { restoreIn(u); });
    const now = Date.now();
    let pending = false;
    topReplies().forEach(function (el) {
      if (SITE.streaming && (el.closest(SITE.streaming) || el.querySelector(SITE.streaming))) { pending = true; return; }
      let s = state.get(el);
      if (!s) { s = { dismissed: {}, rated: {}, restored: 0, unknown: [] }; state.set(el, s); }
      const raw = textOf(el);
      if (s.doneRaw === raw) return;
      // Wait until the reply has stopped changing: it may still be arriving.
      if (s.raw !== raw) { s.raw = raw; s.changedAt = now; pending = true; return; }
      if (now - s.changedAt < 900) { pending = true; return; }
      processReply(el, s);
    });
    if (pending) scheduleScan(1000);
    paintHighlights();
  }

  // Put details back in place of placeholders, in the text on screen only.
  function restoreIn(root) {
    let count = 0;
    const unknown = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/[A-Z]_\d/.test(n.nodeValue) && !isOurs(n)) nodes.push(n);
    nodes.forEach(function (n) {
      const r = vault.restore(n.nodeValue);
      if (r.count) { n.nodeValue = r.text; count += r.count; }
      r.unknown.forEach(function (u) { if (unknown.indexOf(u) === -1) unknown.push(u); });
    });
    return { count: count, unknown: unknown };
  }

  // Some replies show text in editable boxes, such as Claude's email drafts.
  // Put details back there too. Only inside AI replies, never in the message box
  // or in an "edit your message" box, which would send the real details.
  function restoreFields(root) {
    let count = 0;
    root.querySelectorAll('textarea, input[type="text"], input:not([type])').forEach(function (f) {
      if (isOurs(f) || !/[A-Z]_\d/.test(f.value) || f.closest(SITE.composer) || f.closest(SITE.user)) return;
      const r = vault.restore(f.value);
      if (!r.count) return;
      const proto = f.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(f, r.text);
      count += r.count;
    });
    return count;
  }

  // Page code and anything the site list marks as not part of the answer (such as ads).
  const SKIP = 'script, style, noscript, template' + (SITE.skip ? ', ' + SITE.skip : '');
  function skipped(n) {
    const el = n.nodeType === 1 ? n : n.parentElement;
    return !!(el && el.closest(SKIP));
  }

  const BLOCK = 'p,li,div,h1,h2,h3,h4,h5,h6,pre,blockquote,td,th,tr,ul,ol,table,section,article';
  // The reply's text, with a line break between blocks, and where each piece of text sits on the page.
  function textMap(root) {
    const segs = [];
    let text = '';
    let lastBlock = null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (isOurs(n) || skipped(n)) continue;
      const block = n.parentElement && n.parentElement.closest(BLOCK);
      if (text && block !== lastBlock) text += '\n';
      lastBlock = block;
      segs.push({ node: n, start: text.length });
      text += n.nodeValue;
    }
    return { text: text, segs: segs };
  }
  function locate(map, pos, isEnd) {
    for (let i = 0; i < map.segs.length; i++) {
      const s = map.segs[i];
      const len = s.node.nodeValue.length;
      if (pos >= s.start && (pos < s.start + len || (isEnd && pos === s.start + len))) return { node: s.node, offset: pos - s.start };
    }
    return null;
  }
  function rangeFor(map, start, end) {
    const a = locate(map, start, false);
    const b = locate(map, end, true);
    if (!a || !b) return null;
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    return r;
  }

  function previousUserText(el) {
    let prev = null;
    document.querySelectorAll(SITE.user).forEach(function (u) {
      if (u.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) prev = u;
    });
    return prev ? vault.restore(prev.textContent).text : '';
  }

  function processReply(el, s) {
    const root = (SITE.body && el.querySelector(SITE.body)) || el;
    const restored = restoreIn(root);
    s.restored += restored.count + restoreFields(el);
    restored.unknown.forEach(function (u) { if (s.unknown.indexOf(u) === -1) s.unknown.push(u); });
    const map = textMap(root);
    const result = E.check(map.text, { vault: vault, userMessage: previousUserText(el), flagOn: on, learned: offsets, extra: settings.extra });
    if (s.text !== map.text) { s.dismissed = {}; s.rated = {}; s.showAll = false; s.showFaint = false; s.explained = {}; s.text = map.text; }
    s.flags = result.flags.map(function (f) {
      return Object.assign({}, f, {
        range: f.start >= 0 ? rangeFor(map, f.start, f.end) : null,
        // The other places the same words were flagged (one flag, every place highlighted).
        moreRanges: (f.also || []).map(function (a) { return rangeFor(map, a.start, a.end); }).filter(Boolean),
      });
    });
    s.doneRaw = s.raw = textOf(el);
    replies.add(el);
    renderPanel(el, s);
  }

  function visibleFlags(s) { return (s.flags || []).filter(function (f) { return !s.dismissed[f.n]; }); }
  // Faint signs are folded away until "Show N faint signs" is pressed.
  function faintFlags(s) { return visibleFlags(s).filter(function (f) { return f.folded; }); }
  function shownFlags(s) {
    const v = visibleFlags(s).filter(function (f) { return !f.folded; });
    const main = s.showAll ? v : v.slice(0, E.MAX_SHOWN);
    return s.showFaint ? main.concat(faintFlags(s)) : main;
  }

  // Highlights colour the flagged text without changing the page (CSS Custom Highlight API).
  const CAN_HIGHLIGHT = typeof Highlight === 'function' && window.CSS && CSS.highlights;
  function paintHighlights() {
    if (!CAN_HIGHLIGHT) return;
    const marks = {};
    F.ORDER.forEach(function (k) { marks[k] = new Highlight(); });
    if (!settings.paused) {
      replies.forEach(function (el) {
        if (!el.isConnected) { replies.delete(el); return; }
        const s = state.get(el);
        if (!s) return;
        shownFlags(s).forEach(function (f) {
          [f.range].concat(f.moreRanges || []).forEach(function (r) {
            if (r && r.startContainer.isConnected) marks[f.level].add(r);
          });
        });
      });
    }
    F.ORDER.forEach(function (k) { CSS.highlights.set('rose-' + k, marks[k]); });
  }
  let focusTimer = null;
  function focusFlag(f) {
    if (!f.range || !f.range.startContainer.isConnected) return;
    const target = f.range.startContainer.parentElement;
    if (target) target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (!CAN_HIGHLIGHT) return;
    CSS.highlights.set('rose-focus', new Highlight(f.range));
    clearTimeout(focusTimer);
    focusTimer = setTimeout(function () { CSS.highlights.delete('rose-focus'); }, 1600);
  }

  function refreshAll() {
    replies.forEach(function (el) {
      const s = state.get(el);
      if (s) s.doneRaw = null;
      if (settings.paused) {
        const host = el.querySelector(':scope > rose-shield-panel');
        if (host) host.remove();
      }
    });
    if (settings.paused) { hideBar(); paintHighlights(); return; }
    scheduleScan(0);
  }

  /* ---------- Feedback ---------- */

  let saving = Promise.resolve();
  function record(f, key, delta) {
    saving = saving.then(function () { return STORE.get(['feedback']); }).then(function (d) {
      const counts = d.feedback || {};
      f.parts.forEach(function (p) {
        const c = counts[p.id] || (counts[p.id] = { useful: 0, notuseful: 0, dismissed: 0 });
        c[key] = Math.max(0, (c[key] || 0) + delta);
      });
      return STORE.set({ feedback: counts });
    });
  }
  function rate(el, s, f, choice) {
    const before = s.rated[f.n];
    if (before) record(f, before, -1);
    if (before === choice) delete s.rated[f.n];
    else {
      s.rated[f.n] = choice;
      record(f, choice, 1);
      // A part marked useful becomes an example the second opinion learns from, with the person's
      // details swapped back to placeholders first.
      if (choice === 'useful' && f.start >= 0) saveExample(flagIdForLevel(f), vault.hideKnown(f.text));
    }
    renderPanel(el, s);
  }
  function saveExample(type, text) {
    saving = saving.then(function () { return STORE.get(['learned']); }).then(function (d) {
      return STORE.set({ learned: STORE.addExample(d.learned, type, text) });
    });
  }

  /* ---------- What R.O.S.E. Shield adds to the page ---------- */

  const CSS_TEXT = [
    ':host { all: initial; display: block; }',
    '* { box-sizing: border-box; }',
    '.card { font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #10302f; background: #fff; border: 1px solid #dcd9d4; border-left: 4px solid #0b5f66; border-radius: 8px; padding: 10px 14px; }',
    '.brand { font-weight: 700; color: #0b5f66; margin-right: 6px; }',
    'summary { cursor: pointer; }',
    'p { margin: 6px 0; }',
    '.muted { color: #4d6462; }',
    '.row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }',
    'button.choice { font: inherit; font-size: 13px; border: 1px solid #a5a19a; background: #fff; color: #10302f; border-radius: 999px; padding: 2px 10px; cursor: pointer; }',
    'button.quiet { border-color: transparent; color: #4d6462; text-decoration: underline; }',
    'button.main { font: inherit; font-weight: 600; background: #0b5f66; color: #fff; border: 0; border-radius: 999px; padding: 5px 14px; cursor: pointer; }',
    'button.outline { font: inherit; font-weight: 600; background: #fff; color: #0b5f66; border: 1px solid #0b5f66; border-radius: 999px; padding: 4px 14px; cursor: pointer; }',
    'button:focus-visible { outline: 2px solid #0b5f66; outline-offset: 2px; }',
    '.close { position: absolute; top: 6px; right: 8px; background: none; border: 0; font-size: 18px; line-height: 1; color: #4d6462; cursor: pointer; }',
    '.bar { position: relative; box-shadow: 0 4px 16px rgba(0,0,0,.15); padding-right: 32px; }',
    '.warn { border-color: #e7b3b3; border-left-color: #b3261e; background: #fff5f5; }',
    '.warn strong { color: #b3261e; }',
    'table { border-collapse: collapse; margin-top: 6px; font-size: 13px; }',
    'td { padding: 2px 10px 2px 0; vertical-align: top; }',
    'code { font: 12px/1.4 ui-monospace, Consolas, monospace; background: #f4f3f0; padding: 0 4px; border-radius: 4px; }',
  ].join('\n');

  function make(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function shadowFor(host) {
    if (!host.shadowRoot) {
      host.attachShadow({ mode: 'open' });
    }
    host.shadowRoot.textContent = '';
    const style = document.createElement('style');
    style.textContent = CSS_TEXT + '\n' + V.CSS;
    host.shadowRoot.appendChild(style);
    return host.shadowRoot;
  }

  // What a screen reader says when a notice appears. The two areas are on the page from the start,
  // because text that arrives together with its own live area often isn't read out.
  const says = {};
  function setUpSay() {
    const host = document.createElement('rose-shield-say');
    host.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;';
    const root = host.attachShadow({ mode: 'open' });
    ['status', 'alert'].forEach(function (role) {
      says[role] = make('div');
      says[role].setAttribute('role', role);
      root.appendChild(says[role]);
    });
    (document.body || document.documentElement).appendChild(host);
    says.host = host;
  }
  let sayTimer = null;
  function say(text, urgent) {
    if (!says.host || !says.host.isConnected) setUpSay();
    says.status.textContent = says.alert.textContent = '';
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () { says[urgent ? 'alert' : 'status'].textContent = 'R.O.S.E. Shield: ' + text; }, 150);
  }
  if (document.body) setUpSay(); else document.addEventListener('DOMContentLoaded', setUpSay);
  // uploads.js uses the same areas for its own notices.
  window.__roseSay = say;

  // The notice near the message box.
  let barHost = null;
  let barKind = null;   // 'warning' while the "Not protecting this page" notice shows
  let barOnClose = null;
  // Just above the message box, so it never covers where you type, even in a short window.
  // It scrolls inside itself when there isn't room. With no message box, it sits top right.
  function placeBar() {
    if (!barHost || !barHost.isConnected) return;
    const box = findComposer() || (lastBox && lastBox.isConnected ? lastBox : null);
    const r = box && box.getClientRects().length ? box.getBoundingClientRect() : null;
    const s = barHost.style;
    if (!r || r.top < 120) {
      s.left = ''; s.right = '24px'; s.top = '72px'; s.bottom = ''; s.width = '360px';
      s.maxHeight = 'calc(100vh - 96px)';
      return;
    }
    const width = Math.min(420, Math.max(300, r.width), window.innerWidth - 32);
    const left = Math.max(16, Math.min(r.left, window.innerWidth - width - 16));
    s.right = ''; s.top = ''; s.left = left + 'px'; s.width = width + 'px';
    s.bottom = (window.innerHeight - r.top + 12) + 'px';
    s.maxHeight = Math.max(100, r.top - 20) + 'px';
  }
  window.addEventListener('resize', placeBar);
  setInterval(placeBar, 1000); // the message box grows as you type

  function showBar(o) {
    barKind = o.kind || null;
    barOnClose = o.onClose || null;
    if (!barHost || !barHost.isConnected) {
      barHost = document.createElement('rose-shield-bar');
      barHost.style.cssText = 'position:fixed;display:block;overflow:auto;max-width:calc(100vw - 32px);z-index:2147483647;border-radius:8px;';
      // Escape closes the notice. Keys pressed in it stay in it: the site has shortcuts of its own.
      barHost.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Escape') closeBar();
        // Enter still held down from sending must not press a button here.
        if (e.repeat) e.preventDefault();
      });
      (document.body || document.documentElement).appendChild(barHost);
    }
    const root = shadowFor(barHost);
    const card = make('div', 'card bar' + (o.kind === 'warning' ? ' warn' : ''));
    const asks = o.kind === 'ask' || o.kind === 'lead';
    card.setAttribute('role', asks ? 'dialog' : 'group');
    card.setAttribute('aria-label', 'R.O.S.E. Shield: ' + o.title);
    const head = make('p');
    head.append(make('span', 'brand', 'R.O.S.E. Shield'), ' ', make('strong', null, o.title));
    card.appendChild(head);
    if (o.text) card.appendChild(make('p', 'muted', o.text));
    if (o.rows && o.rows.length) {
      const table = make('table');
      o.rows.forEach(function (r) {
        const tr = make('tr');
        const a = make('td');
        a.appendChild(make('code', null, r[0]));
        tr.append(a, make('td', null, r[1]));
        if ((o.guessed || []).indexOf(r[1]) !== -1) {
          const b = make('button', 'choice quiet', 'Not a name');
          b.type = 'button';
          b.setAttribute('aria-label', r[1] + ' is not a name: put it back');
          b.addEventListener('click', function () { tr.remove(); o.onNotName(r[1], r[0]); });
          const cell = make('td');
          cell.appendChild(b);
          tr.appendChild(cell);
        }
        table.appendChild(tr);
      });
      card.appendChild(table);
    }
    if (o.names && o.names.length) {
      const table = make('table');
      o.names.forEach(function (value) {
        const tr = make('tr');
        tr.appendChild(make('td', null, value));
        // With several names, each can be marked "Not a name" on its own.
        if (o.perName) {
          const b = make('button', 'choice quiet', 'Not a name');
          b.type = 'button';
          b.setAttribute('aria-label', value + ' is not a name');
          b.addEventListener('click', function () {
            tr.remove();
            const next = root.querySelector('button.main');
            if (next) next.focus();
            o.onNotName(value);
          });
          const cell = make('td');
          cell.appendChild(b);
          tr.appendChild(cell);
        }
        table.appendChild(tr);
      });
      card.appendChild(table);
      card.appendChild(make('p', 'muted', '“Not a name” is remembered on this computer. You can clear the list in Settings.'));
    }
    if (o.sent && o.sent.length) card.appendChild(make('p', 'muted', 'Sent as written: ' + o.sent.join(', ') + '.'));
    if (o.buttons) {
      const row = make('div', 'row');
      o.buttons.forEach(function (b, i) {
        const btn = make('button', i === 0 ? 'main' : 'outline', b[0]);
        btn.type = 'button';
        btn.addEventListener('click', function () { o.onChoice(b[1]); });
        row.appendChild(btn);
      });
      card.appendChild(row);
    }
    const close = make('button', 'close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeBar);
    card.appendChild(close);
    root.appendChild(card);
    placeBar();
    say([o.title, o.text || ''].concat((o.rows || []).map(function (r) { return r[1] + ' became ' + r[0] + '.'; }), o.names || []).join(' '), o.kind === 'warning');
    // A question needs an answer, so the keyboard goes to it. Other notices leave you in your message.
    const first = asks && root.querySelector('button.main');
    if (first) first.focus();
  }
  // Closed by the person: back to the message box.
  function closeBar() {
    const fn = barOnClose;
    const inside = document.activeElement === barHost;
    hideBar();
    if (fn) fn();
    const box = inside && (findComposer() || lastBox);
    if (box && box.isConnected) box.focus();
  }
  // Hide a "Hid N details" notice, but leave the "Not protecting" warning up.
  // While the page isn't protected, the warning comes back once the notice goes.
  function hideNotice() {
    if (barKind === 'warning') return;
    hideBar();
    if (health === 'broken' && !warningDismissed) showWarning();
  }
  function hideBar() {
    if (barHost) { barHost.remove(); barHost = null; }
    barKind = null;
    barOnClose = null;
  }

  function flagIdForLevel(f) {
    return (f.parts.find(function (p) { return p.level === f.level; }) || f.parts[0]).id;
  }

  // The number on a flag's card and on the map: its place among the flags not dismissed.
  function numberOf(s, f) { return visibleFlags(s).indexOf(f) + 1; }
  function titleOf(f) { return f.parts.map(function (p) { return F.TYPES[p.id].label; }).join(' · '); }
  function tickKey(s, f) { return V.key(s.text, flagIdForLevel(f), f.text); }
  function tick(s, f, on) {
    const k = tickKey(s, f);
    saving = saving.then(function () { return STORE.get(['ticks']); }).then(function (d) {
      return STORE.set({ ticks: STORE.setTick(d.ticks, k, on) });
    });
    ticks = STORE.setTick(ticks, k, on);
  }

  // The flag panel under a reply. Its look is shared with the side panel (lib/check-view.js).
  function renderPanel(el, s) {
    let host = el.querySelector(':scope > rose-shield-panel');
    if (!host) {
      host = document.createElement('rose-shield-panel');
      host.style.cssText = 'display:block;margin:12px 0;';
      host.attachShadow({ mode: 'open' });
      el.appendChild(host);
    }
    V.keepFocus(host.shadowRoot, function () { drawPanel(el, s, host); });
  }
  function drawPanel(el, s, host) {
    const root = shadowFor(host);
    const card = make('div', 'card rv');
    const visible = visibleFlags(s);
    const shown = shownFlags(s);
    const again = function () { renderPanel(el, s); paintHighlights(); };
    s.explained = s.explained || {};

    const details = make('details');
    details.open = s.open !== false;
    details.addEventListener('toggle', function () { s.open = details.open; });
    const summary = make('summary');
    summary.dataset.k = 'panel';
    summary.append(make('span', 'brand', 'R.O.S.E. Shield'), ' ');
    summary.append(visible.length ? F.countLine(visible.map(function (f) { return f.level; })) : 'No flags in this answer.');
    details.appendChild(summary);

    if (s.restored) details.appendChild(make('p', 'muted', 'Your details were put back in this answer (' + s.restored + (s.restored === 1 ? ' place).' : ' places).')));
    // Placeholders with no details behind them: either Shield made them and the details are gone (its
    // number has been used), or the AI made them up.
    const left = s.unknown.filter(function (u) { return !vault.byPlaceholder.has(u); });
    const gone = left.filter(function (u) { const m = /^\[([A-Z_]+)_(\d+)\]$/.exec(u); return m && +m[2] <= (vault.counters[m[1]] || 0); });
    const strange = left.filter(function (u) { return gone.indexOf(u) === -1; });
    if (gone.length) details.appendChild(make('p', 'muted', gone.slice(0, 3).join(', ') + (gone.length === 1 ? ' stays' : ' stay') + ' as written: the real details are deleted when you close the browser, and Shield no longer has them.'));
    if (strange.length) details.appendChild(make('p', 'muted', 'This answer has placeholders R.O.S.E. Shield didn’t make, such as ' + strange.slice(0, 3).join(', ') + '. They were left as they are.'));

    if (visible.length) {
      const numbered = visible.map(function (f) { return { n: numberOf(s, f), start: f.start, end: f.end, also: f.also }; });
      details.appendChild(V.top({
        rows: V.layout(s.text, numbered),
        flags: visible.map(function (f) { return { n: numberOf(s, f), level: f.level, title: titleOf(f), ticked: !!ticks[tickKey(s, f)] }; }),
        onPick: function (n) {
          const f = visible[n - 1];
          if (shown.indexOf(f) === -1) { if (f.folded) s.showFaint = true; else s.showAll = true; again(); }
          V.goTo(host.shadowRoot, n);
          focusFlag(f);
        },
      }));
      const list = make('ul', 'rv-list');
      shown.forEach(function (f) {
        const main = flagIdForLevel(f);
        list.appendChild(V.item({
          n: numberOf(s, f), level: f.level, title: titleOf(f), type: main, quote: f.text, count: f.count,
          onQuote: function () { focusFlag(f); },
          reasons: f.parts.map(function (p) { return { title: F.TYPES[p.id].label, lead: F.lead(p.id, p.level), reason: p.reason }; }),
          note: F.learnedNote(main, offsets[main] || 0),
          ticked: !!ticks[tickKey(s, f)],
          onTick: function (on) { tick(s, f, on); renderPanel(el, s); },
          open: s.explained[f.n], onOpen: function (open) { s.explained[f.n] = open; },
          rated: s.rated[f.n], onRate: function (choice) { rate(el, s, f, choice); },
          onDismiss: function () { s.dismissed[f.n] = true; record(f, 'dismissed', 1); again(); },
          // Answer quality: offer a follow-up question asking for a better answer. Never sent for you.
          ask: 'Ask the AI for a better answer',
          onAsk: F.TYPES[main].family === 'quality' && window.ROSE_ASK
            ? function () { window.ROSE_ASK(window.ROSE_AGENT_QUESTIONS.forFlag(main, f.text)); } : null,
        }));
      });
      details.appendChild(list);
    }
    const faint = faintFlags(s);
    const hiddenMain = visible.length - faint.length - shown.filter(function (f) { return !f.folded; }).length;
    function unfold(text, fn) {
      const b = make('button', 'outline', text);
      b.type = 'button';
      b.addEventListener('click', function () { fn(); again(); });
      const p = make('p');
      p.appendChild(b);
      details.appendChild(p);
    }
    if (faint.length && !s.showFaint) unfold('Show ' + faint.length + ' faint sign' + (faint.length === 1 ? '' : 's'), function () { s.showFaint = true; });
    if (hiddenMain > 0) unfold('Show ' + hiddenMain + ' more flag' + (hiddenMain === 1 ? '' : 's'), function () { s.showAll = true; });
    card.appendChild(details);
    root.appendChild(card);
  }

  // For the test page only.
  window.__roseShieldDebug = { state: state, replies: replies, scan: scan, site: SITE, checkHealth: checkHealth, get health() { return health; }, get vault() { return vault; }, get settings() { return settings; } };
})();
