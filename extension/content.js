/*
 * R.O.S.E. Shield browser extension: runs on the AI chat websites listed in sites.js.
 *
 * Going out: when you press Enter or click Send, R.O.S.E. Shield checks your message
 * against your rules. If it finds details to hide, it stops that send, swaps the details
 * for placeholders such as [NAME_1] in the message box, and shows what it hid. Press Enter
 * or Send again to send the safe version. Payment amounts, guessed names (names that aren't on the
 * list) and health words are asked about first, all in one question. Each kind can be set to
 * "always" in the question or in Settings, and then it isn't asked about again. A question that suggests
 * its own answer gets a quiet note, which never holds a message back.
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
    setTimeout(remindOld, 8000);
    tellTrouble();
  });
  STORE.onTrouble(function () { tellTrouble(); refreshAll(); });
  STORE.onChange(function (c) {
    let changed = false;
    if ('settings' in c) {
      // New rules or a new name on the list: a message already let through is checked again.
      const before = JSON.stringify([settings.rules, settings.terms]);
      settings = STORE.settingsFrom(c.settings);
      if (JSON.stringify([settings.rules, settings.terms]) !== before) approved = null;
      changed = true;
    }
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
  function boxesIn(el) {
    return Array.from(el.querySelectorAll('textarea, [contenteditable]:not([contenteditable="false"])')).map(composerFrom)
      .filter(function (b, i, a) { return b && b.getClientRects().length && a.indexOf(b) === i; });
  }
  // The typing box a button belongs to: the nearest one around it. An "edit your message" box has a
  // Send button of its own, and must not be mistaken for the main message box.
  function boxFor(btn) {
    for (let p = btn.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const list = boxesIn(p);
      if (list.length) return list.indexOf(lastBox) !== -1 ? lastBox : list.find(function (b) { return b.matches(SITE.composer); }) || list[list.length - 1];
    }
    return findComposer() || (lastBox && lastBox.isConnected ? lastBox : null);
  }
  // "Send" or "Save" beside an edit box, on a button with no other sign of what it does.
  function editButton(target) {
    const btn = target.closest('button');
    if (!btn || !/^\s*(?:send|resend|save|submit|update|save (?:&|and) submit)\s*$/i.test(btn.textContent) || (btn.closest(POPUP) && !sends(btn) && !editing(btn.closest(POPUP)))) return null;
    for (let p = btn.parentElement, i = 0; p && p !== document.body && i < 6; p = p.parentElement, i++) {
      const list = boxesIn(p);
      const main = document.querySelector(SITE.sendButton);
      if (list.length) return !main || boxFor(main) !== list[0] ? btn : null;
    }
    return null;
  }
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

  // Does again what the person did to send: the same button, Enter in the same box, or the same form.
  // how: { by: 'click' | 'enter' | 'submit', el }
  // said: what a screen reader hears, in place of "Your message hasn't been sent yet".
  function sendAgain(box, how, said) {
    const text = approved = norm(readText(box));
    const btn = document.querySelector(SITE.sendButton);
    box.focus();
    if (how.by === 'click' && how.el.isConnected && !how.el.disabled) how.el.click();
    else if (how.by === 'submit' && how.el.isConnected) how.el.requestSubmit();
    else if (btn && !btn.disabled && boxFor(btn) === box) btn.click();
    else box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    say(said || 'Sending your message.');
    // If the site didn't take it, say so.
    setTimeout(function () {
      if (text && !barHost && box.isConnected && box.getClientRects().length && norm(readText(box)) === text) showBar({ title: 'Your message hasn’t been sent yet.', text: 'Press Enter or Send again to send it.' });
    }, 900);
  }

  // true = let the send go ahead.
  function guard(box, how) {
    if (settings.paused) return true;
    const text = readText(box);
    if (!text.trim()) return true;
    if (!ready) {
      showBar({ title: 'Still starting.', text: 'Send your message again in a moment.' });
      return false;
    }
    if (approved !== null && norm(text) === approved) { hideNotice(); hush(); leadDone = false; return true; }
    const lead = leads(text);
    const warned = warnedIn(text);
    if (warned.some(function (w) { return !standing(w.ask); })) { askOnce(box, how, {}, null, lead); return false; }
    const r = protectWith(text, {});
    if (!r.hidden.length) {
      // A blank such as [Name 1] in the person's own template: its number is taken.
      if (/\[[^\]\n]{2,60}\d\s*\]/.test(text)) saveVault();
      approved = null;
      hideNotice();
      // Nothing to hide: the message goes. The note shows beside it if it wasn't seen while typing.
      if (lead && !leadDone) showLead();
      leadDone = false;
      return true;
    }
    applySafe(box, r, unique(warned.filter(function (w) { return w.ask === 'name' && standing('name') === 'hide'; })), '', lead);
    return false;
  }

  /* A question that suggests its own answer ("This is fine, right?") gets a quiet note: while it's typed,
     or inside the card when there is something to hide. It never holds a message back. */
  const LEAD_TEXT = 'AIs tend to agree with how a question is asked. Asking it neutrally (for example, “What are the reasons for and against…?”) can get a more balanced answer.';
  let leadDone = false;   // shown for the message being typed
  let leadTimer = null;
  function leads(text) { return settings.leadNote && E.leadingQuestion(text); }
  function showLead() {
    leadDone = true;
    showBar({ kind: 'lead', title: 'Your question suggests an answer.', text: LEAD_TEXT, buttons: [['Don’t show this note again', 'off']], onChoice: function () { hideBar(); saveSettings({ leadNote: false }); } });
    clearTimeout(leadTimer);
    leadTimer = setTimeout(function () { if (barKind === 'lead') hideBar(); }, 20000);
  }
  let typeTimer = null;
  document.addEventListener('input', function (e) {
    if (!ready || settings.paused) return;
    const box = composerFrom(e.target);
    if (!box) return;
    clearTimeout(typeTimer);
    typeTimer = setTimeout(function () {
      if (!box.isConnected) return;
      const text = readText(box);
      const saving = saveButtons(box);
      // A save button that looks like a send button is held when the box itself is checked: no note then.
      if (saving.length && (onlySaves(box) || !saving.some(function (b) { return b.matches(SENDISH); }))) { noteUnchecked(box, text, labelOf(saving[saving.length - 1])); return; }
      if (!text.trim()) { leadDone = false; if (barKind === 'lead') hideBar(); return; }
      if (norm(text) === approved) return;
      const lead = leads(text);
      if (barKind === 'lead' && !lead) hideBar();
      if (lead && !leadDone && !barHost) showLead();
    }, 700);
  }, true);

  /* Pop-up windows of the site. A box that sends a message to the AI is checked wherever it is. A box that
     only saves text, such as custom instructions, isn't: a stand-in saved there would mean nothing once the
     browser closes. So Shield says it, once for each box, and only when what is typed holds something it
     would hide in a message. When Shield can't tell which kind it is, the box is checked. */
  const POPUP = '[role="dialog"], [aria-modal="true"], dialog';
  const SAVES = /^\s*(?:save(?: changes| instructions)?|update|done|create project|rename)\s*$/i;
  function labelOf(btn) { return (btn.getAttribute('aria-label') || btn.textContent || '').trim(); }
  function sends(btn) {
    return btn.matches(SITE.sendButton) || /\b(?:re)?send\b|\bsubmit\b/i.test(labelOf(btn) + ' ' + btn.textContent) || /send/i.test(btn.dataset.testid || '');
  }
  // "Edit your message": there, Save sends the new text to the AI.
  function editing(pop) { return /\bedit (?:your |this |the )?(?:message|prompt)\b/i.test((pop.getAttribute('aria-label') || '') + ' ' + pop.textContent.slice(0, 200)); }
  // The buttons that save, in a window with none that sends. Shield doesn't stop a press on them.
  function saveButtons(box) {
    const pop = box.closest(POPUP);
    if (!pop || editing(pop)) return [];
    const buttons = Array.from(pop.querySelectorAll('button')).filter(function (b) { return !isOurs(b) && b.getClientRects().length; });
    return buttons.some(sends) ? [] : buttons.filter(function (b) { return SAVES.test(labelOf(b)); });
  }
  function onlySaves(box) {
    if (!saveButtons(box).length) return false;
    // With no other message box on the page, this may be the one: then it stays checked, and the note
    // is about the button (Claude's "New project" window, 24 December 2026).
    return Array.from(document.querySelectorAll(SITE.composer)).some(function (el) { return isEditable(el) && el.getClientRects().length && !el.closest(POPUP); });
  }
  // uploads.js asks the same about a long paste.
  window.__roseOnlySaves = onlySaves;
  const told = new WeakSet();
  function noteUnchecked(box, text, button) {
    if (told.has(box) || text.trim().length < 6) return;
    const r = E.protect(text, { rules: settings.rules, terms: settings.terms, notNames: settings.notNames, vault: new E.Vault(), nameChoice: 'hide', amountChoice: 'send', healthChoice: 'hide' });
    if (!r.hidden.length) return;
    told.add(box);
    const what = r.hidden.map(function (h) { return h.value; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    showBar({ kind: 'unchecked', title: 'Shield doesn’t check this box' + (onlySaves(box) ? '.' : ' when you press “' + button + '”.'), text: 'What you save here goes to ' + SITE.name + ' as you wrote it. It has details Shield would hide in a message: ' + what.slice(0, 4).join(', ') + (what.length > 4 ? ' and ' + (what.length - 4) + ' more' : '') + '.' });
  }

  function saveSettings(change) {
    settings = Object.assign({}, settings, typeof change === 'function' ? change(settings) : change);
    return STORE.update(change);
  }
  // What the person set for a kind: 'hide', 'send', or '' to ask. The question lists kinds in this order.
  const KINDS = [
    { ask: 'name', key: 'names', title: 'Names it spotted', always: 'names', hidden: 'other names it spots are always hidden' },
    { ask: 'health', key: 'health', title: 'Health details', always: 'health details', hidden: 'health details are always hidden', sent: 'health details are always sent as written' },
    { ask: 'amount', key: 'amounts', title: 'Payment amounts', always: 'payment amounts', hidden: 'payment amounts are always hidden', sent: 'payment amounts are always sent as written' },
  ];
  function standing(ask) {
    const v = settings.ask[KINDS.find(function (k) { return k.ask === ask; }).key];
    return v === 'ask' ? '' : v;
  }
  // choice: { answered: true once the question has been answered, send: [words to send as written this time] }.
  // Whatever wasn't in the question (the message was edited meanwhile) is hidden.
  function protectWith(text, choice) {
    const pick = function (ask) { return standing(ask) || (choice.answered ? 'hide' : undefined); };
    return E.protect(text, { rules: settings.rules, terms: settings.terms, notNames: settings.notNames, vault: vault,
      nameChoice: pick('name'), amountChoice: pick('amount'), healthChoice: pick('health'), sendWords: choice.send });
  }
  // Everything Shield isn't sure about in this text, whatever the standing choices are.
  function warnedIn(text) {
    const r = E.protect(text, { rules: settings.rules, terms: settings.terms, notNames: settings.notNames, vault: vault });
    return r.status === 'needs-choice' ? r.warned : [];
  }
  function unique(list) {
    return list.map(function (w) { return w.text; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
  }
  // "Not a name" is remembered on this computer, so Shield won't ask about it again.
  function rememberNotNames(values) {
    saveSettings(function (now) {
      const set = now.notNames.slice();
      const has = function (v) { return set.some(function (x) { return x.toLowerCase() === v.toLowerCase(); }); };
      values.forEach(function (v) { if (!has(norm(v))) set.push(norm(v)); });
      return { notNames: set };
    });
  }

  // The one question about a message: every name, health detail and payment amount Shield isn't sure
  // about, each with its own tick (ticked = hide). off: { word: true } for ones the person unticked.
  function askOnce(box, how, off, always, lead) {
    always = always || {};
    const seen = {};
    const items = warnedIn(readText(box)).filter(function (w) { return !standing(w.ask); }).map(function (w) { return { ask: w.ask, text: w.of || w.text, k: (w.of || w.text).toLowerCase() }; })
      .filter(function (w) { if (seen[w.k]) return false; return (seen[w.k] = true); });
    if (!items.length) { finish(box, how, [], {}, false); return; }
    const kinds = KINDS.map(function (k) { return Object.assign({ items: items.filter(function (w) { return w.ask === k.ask; }) }, k); }).filter(function (k) { return k.items.length; });
    const useful = kinds.some(function (k) { return k.ask !== 'name'; });
    showBar({
      kind: 'ask',
      lead: lead,
      title: 'Hide ' + (items.length === 1 ? 'this' : 'these') + ' before you send?',
      text: 'Your message hasn’t been sent yet. Ticked ones are swapped for stand-ins such as [NAME_1].' + (useful ? ' Untick what the AI needs to answer you, such as a price in a sum.' : ''),
      say: kinds.map(function (k) { return k.title + ': ' + k.items.map(function (w) { return w.text; }).join(', ') + '.'; }).join(' '),
      build: function (card) { kinds.forEach(function (k) { card.appendChild(kindList(k)); }); },
      buttons: [['Hide ticked and continue', 'hide'], ['Hide ticked and send', 'hidesend'], ['Send as written', 'send']],
      onChoice: function (choice) {
        const sendAll = choice === 'send';
        const send = items.filter(function (w) { return sendAll || off[w.k]; }).map(function (w) { return w.text; });
        const set = {};
        kinds.forEach(function (k) { if (always[k.key]) set[k.key] = sendAll || k.items.every(function (w) { return off[w.k]; }) ? 'send' : 'hide'; });
        finish(box, how, send, set, sendAll, choice === 'hidesend');
      },
    });

    function kindList(k) {
      const box1 = make('fieldset', 'kind');
      box1.appendChild(make('legend', null, k.title));
      const list = make('div', 'ticks');
      const boxes = [];
      k.items.forEach(function (w) {
        const row = make('span', 'tickrow');
        const label = make('label');
        const tick = make('input');
        tick.type = 'checkbox';
        tick.checked = !off[w.k];
        tick.setAttribute('aria-label', 'Hide ' + w.text);
        tick.addEventListener('change', function () { off[w.k] = !tick.checked; settle(); });
        boxes.push(tick);
        label.append(tick, make('span', null, w.text));
        row.appendChild(label);
        if (k.ask === 'name') {
          const b = make('button', 'choice quiet', 'It’s not a name');
          b.type = 'button';
          b.setAttribute('aria-label', w.text + ' is not a name');
          b.addEventListener('click', function () { rememberNotNames([w.text]); askOnce(box, how, off, always, lead); });
          row.appendChild(b);
        }
        list.appendChild(row);
      });
      box1.appendChild(list);
      const foot = make('p', 'foot');
      const label = make('label', 'muted');
      const all = make('input');
      all.type = 'checkbox';
      all.checked = !!always[k.key];
      all.addEventListener('change', function () { always[k.key] = all.checked; });
      label.append(all, make('span', null, 'Always do this for ' + k.always));
      foot.appendChild(label);
      let toggle = null;
      if (k.items.length > 3) {
        toggle = make('button', 'choice quiet');
        toggle.type = 'button';
        toggle.addEventListener('click', function () {
          const on = !boxes.every(function (b) { return b.checked; });
          boxes.forEach(function (b, i) { b.checked = on; off[k.items[i].k] = !on; });
          settle();
        });
        foot.appendChild(toggle);
      }
      box1.appendChild(foot);
      // "Always" needs one clear answer for the whole kind. Names can be always hidden, not always sent.
      function settle() {
        const n = boxes.filter(function (b) { return b.checked; }).length;
        all.disabled = n < boxes.length && (n > 0 || !k.sent);
        if (all.disabled) { all.checked = false; always[k.key] = false; }
        label.title = all.disabled ? (k.sent ? 'Tick all of them or none of them first.' : 'Tick all of them first.') : 'You can change this in Settings.';
        if (toggle) toggle.textContent = n === boxes.length ? 'Untick all' : 'Tick all';
      }
      settle();
      return box1;
    }
  }

  // The question was answered. send: words to send as written. set: choices to keep from now on.
  // sendAll: "Send as written". now: "Hide ticked and send", so there's no second Enter.
  function finish(box, how, send, set, sendAll, now) {
    const kept = [];
    const chosen = {};
    KINDS.forEach(function (k) {
      if (!set[k.key]) return;
      if (set[k.key] === 'send' && !k.sent) { kept.push('Shield will still ask about names. To stop it, switch off the names rule in Settings.'); return; }
      chosen[k.key] = set[k.key];
      kept.push('From now on, ' + (set[k.key] === 'hide' ? k.hidden : k.sent) + '. You can change this in Settings.');
    });
    if (Object.keys(chosen).length) saveSettings(function (now) { return { ask: Object.assign({}, now.ask, chosen) }; });
    const text = readText(box);
    const r = protectWith(text, { answered: true, send: send });
    if (r.hidden.length) {
      const show = applySafe(box, r, [], kept.join(' '), false, now);
      if (!show || !now) return;
      // The site's editor needs a moment to notice the new text. Nothing goes if it changed meanwhile.
      const wrote = approved;
      setTimeout(function () {
        if (!box.isConnected) return;
        // Changed meanwhile: the usual notice, which says it hasn't been sent.
        if (norm(readText(box)) !== wrote) { show(); return; }
        sendAgain(box, how, 'Hid ' + r.hidden.length + (r.hidden.length === 1 ? ' detail.' : ' details.') + ' Sending your message.');
        if (kept.length) showBar({ title: 'Saved.', text: kept.join(' ') });
      }, 150);
      return;
    }
    approved = norm(text);
    if (!sendAll && !now) {
      showBar({
        title: 'Nothing was hidden. Your message hasn’t been sent yet.',
        text: (r.sentAsWritten.length ? 'These will be sent as written: ' + r.sentAsWritten.map(function (s) { return s.value; }).join(', ') + '. ' : '') +
          'Press Enter or Send again to send your message. ' + kept.join(' '),
      });
      box.focus();
      return;
    }
    // "Send as written", and nothing else in it needs hiding: send it now.
    hideBar();
    sendAgain(box, how, 'Sending your message as written.');
    if (kept.length) showBar({ title: 'Saved.', text: kept.join(' ') });
  }

  // Added once to a message that has placeholders, so the AI keeps them as written
  // instead of treating them as blanks to fill in (seen on Claude, 2026-12-10).
  // It names no placeholder itself, so putting details back never changes it.
  const NOTE = '(Words in square brackets stand in for private details. Keep them exactly as written, brackets included.)';
  function withNote(text) {
    return text.indexOf(NOTE) !== -1 ? text : text.replace(/\s+$/, '') + '\n' + NOTE;
  }

  // guessed: names hidden without asking, each with a "Not a name" button. kept: a choice just saved.
  // Returns false when the message box couldn't be changed, and otherwise a function that shows the notice.
  // later: don't show it now, because the message is about to go.
  function applySafe(box, r, guessed, kept, lead, later) {
    let wrote = withNote(r.safeText);
    writeText(box, wrote);
    approved = norm(readText(box));
    // Some editors refuse a change. Then the real details are still there, so nothing is approved.
    const now = readText(box);
    if (r.hidden.some(function (h) { return now.indexOf(h.placeholder) === -1 || (h.value.length > 2 && now.indexOf(h.value) !== -1 && r.safeText.indexOf(h.value) === -1); })) {
      approved = null;
      showBar({ title: 'Shield couldn’t change your message.', text: 'It hasn’t been sent. Take these out yourself, then send it: ' + r.hidden.map(function (h) { return h.value; }).join(', ') + '.' });
      return false;
    }
    saveVault();
    const seen = {};
    const rows = r.hidden.filter(function (h) { if (seen[h.placeholder]) return false; seen[h.placeholder] = true; return true; })
      .map(function (h) { return [h.placeholder, h.value]; });
    const count = r.hidden.length;
    const show = function () { showBar({
      title: 'Hid ' + count + (count === 1 ? ' detail.' : ' details.') + ' Your message hasn’t been sent yet.',
      text: 'The AI will see the words in square brackets. You’ll see your own words again in its answer. Check your message, then press Enter or Send again to send it.' + (kept ? ' ' + kept : ''),
      rows: rows,
      lead: lead,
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
    }); };
    if (later) hideBar(); else show();
    return show;
  }
  // uploads.js adds the same line to a long paste.
  window.__roseNote = withNote;

  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    const box = composerFrom(e.target);
    if (box && !onlySaves(box) && !guard(box, { by: 'enter', el: box })) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('click', function (e) {
    const btn = e.target instanceof Element && !isOurs(e.target) ? e.target.closest(SITE.sendButton + ', ' + SENDISH) || editButton(e.target) : null;
    if (!btn) return;
    const box = boxFor(btn);
    if (box && !(btn.closest(POPUP) && onlySaves(box)) && !guard(box, { by: 'click', el: btn })) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('submit', function (e) {
    const box = e.target instanceof Element ? boxesIn(e.target)[0] : null;
    if (box && !onlySaves(box) && !guard(box, { by: 'submit', el: e.target })) { e.preventDefault(); e.stopImmediatePropagation(); }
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
    // While Shield is paused it says "off" (background.js).
    try { chrome.runtime.sendMessage({ type: 'rose-health', ok: now !== 'broken', paused: now === 'paused' }); } catch (e) { /* the test page has no extension */ }
    if (now === 'paused') showPaused(); else if (barKind === 'paused') hideBar();
    if (now === 'broken') {
      if (!warningDismissed) showWarning();
    } else if (barKind === 'warning') {
      hideBar();
    }
  }
  // Paused is easy to forget, and it lasts until it's turned back on. So each chat page says it once.
  function showPaused() {
    showBar({
      kind: 'paused',
      title: 'Shield is paused.',
      text: 'Messages are sent without checks, and answers aren’t flagged.',
      buttons: [['Turn back on', 'on']],
      onChoice: function () { hideBar(); saveSettings({ paused: false }).then(function () { checkHealth(); refreshAll(); }); },
    });
  }
  // The background script doesn't answer (store.js): details are kept in this page only. Said once a page,
  // when no other notice is up. trouble 'old' was seen after an update from 0.2 to 0.7.
  let toldTrouble = false;
  function tellTrouble() {
    const why = STORE.trouble();
    if (!why || toldTrouble || !ready) return;
    if (barHost || settings.paused) { setTimeout(tellTrouble, 1500); return; }
    toldTrouble = true;
    showBar({ kind: 'trouble', title: STORE.troubleText(why)[0], text: STORE.troubleText(why)[1] + (why === 'gone' ? '' : ' Shield still hides details here, but it can put them back only until this page is reloaded.') });
  }
  // Two months after this version came out: one line, at most once a month. Shield looks nothing up.
  function remindOld() {
    STORE.get(['reminded']).then(function (d) {
      if (barHost || settings.paused || !findComposer() || !STORE.remindNow(d.reminded)) return;
      STORE.set({ reminded: new Date().toISOString().slice(0, 10) });
      showBar({
        kind: 'old',
        title: 'There may be a newer Shield.',
        text: 'This version was ' + STORE.ageText(STORE.daysOld()) + '. An older one misses more, and may stop working when ' + SITE.name + ' changes.',
        buttons: [['See the latest version', 'open']],
        onChoice: function () { hideBar(); window.open(STORE.UPDATES_URL, '_blank', 'noopener'); },
      });
    });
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
      if (msg && msg.type === 'rose-status') { checkHealth(); reply({ status: currentHealth(), site: SITE.name, trouble: STORE.trouble() }); }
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

  // [NAME_1], or the same rewritten by the AI: [Name 1], [NOM_1]. The engine decides which are ours.
  const STANDIN = /[A-Z]_\d|\[\s*\p{L}[\p{L} _-]{1,60}[ _-]\d{1,6}\s*\]/u;
  // Put details back in place of placeholders, in the text on screen only.
  function restoreIn(root) {
    let count = 0;
    const unknown = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (STANDIN.test(n.nodeValue) && !isOurs(n)) nodes.push(n);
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
      if (isOurs(f) || !STANDIN.test(f.value) || f.closest(SITE.composer) || f.closest(SITE.user)) return;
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
    s.foreign = E.notEnglish(map.text);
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
    if (settings.paused) { if (barKind !== 'paused') hideBar(); paintHighlights(); checkHealth(); return; }
    scheduleScan(0);
  }

  /* ---------- Copying an answer with the details in it ---------- */

  // The answer's own text as it is on screen: { html, text }. sites.js says which blocks hold it (answer).
  // Without one, everything in the reply that isn't a button, a title for screen readers or page code.
  function answerCopy(el) {
    const blocks = Array.from(el.querySelectorAll(SITE.answer || 'none')).filter(function (n) { return !isOurs(n) && !skipped(n) && !n.parentElement.closest(SITE.answer); });
    const root = document.createElement('div');
    (blocks.length ? blocks : [el]).forEach(function (n) { const part = document.createElement('div'); part.append.apply(part, Array.from(n.cloneNode(true).childNodes)); root.appendChild(part); });
    root.querySelectorAll('rose-shield-panel, rose-shield-agent, button, [role="button"], [role="toolbar"], svg, time, .sr-only, [aria-hidden="true"], ' + SKIP).forEach(function (n) { n.remove(); });
    root.querySelectorAll('*').forEach(function (n) {
      Array.from(n.attributes).forEach(function (a) { if (!/^(?:href|colspan|rowspan|start)$/.test(a.name) || (a.name === 'href' && !/^(?:https?:|mailto:|[/#])/i.test(a.value))) n.removeAttribute(a.name); });
    });
    function plain(n, list) {
      if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ');
      if (n.nodeType !== 1) return '';
      const tag = n.tagName;
      if (tag === 'BR') return '\n';
      // The spaces that start a line of code are kept (as a mark until the end, where others go).
      if (tag === 'PRE') return '\n\n' + n.textContent.replace(/\n$/, '').replace(/^ +/gm, function (m) { return '\u0001'.repeat(m.length); }) + '\n\n';
      let count = 0;
      const inner = Array.from(n.childNodes).map(function (c) { return plain(c, tag === 'OL' ? (c.tagName === 'LI' ? ++count + '. ' : '') : tag === 'UL' ? '- ' : ''); }).join('');
      if (tag === 'LI') return '\n' + (list || '- ') + inner.trim();
      if (tag === 'TD' || tag === 'TH') return inner.trim().replace(/\s*\n\s*/g, ' ') + '\t';
      // Subject: Your invoice
      if (tag === 'DT') return '\n' + inner.trim().replace(/:$/, '') + ': ';
      if (tag === 'DD') return inner.trim() + '\n';
      if (tag === 'TR') return '\n' + inner.trim();
      return /^(?:P|H[1-6]|UL|OL|DL|TABLE|BLOCKQUOTE|HR)$/.test(tag) ? '\n\n' + inner.trim() + '\n\n' : /^(?:DIV|SECTION|ARTICLE)$/.test(tag) ? '\n' + inner + '\n' : inner;
    }
    return { html: root.innerHTML, text: plain(root).replace(/[ \t]+\n/g, '\n').replace(/\n[ ]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim().replace(/\u0001/g, ' ') };
  }
  // Uses the page's ordinary copy command during the click, so no permission is needed.
  function copyAnswer(el) {
    const c = answerCopy(el);
    let took = false;
    const give = function (e) {
      e.clipboardData.setData('text/plain', c.text);
      e.clipboardData.setData('text/html', c.html);
      e.preventDefault();
      e.stopImmediatePropagation();
      took = true;
    };
    window.addEventListener('copy', give, true);
    try { document.execCommand('copy'); } catch (e) { /* took stays false */ }
    window.removeEventListener('copy', give, true);
    return took;
  }
  // The site's own Copy button may take the answer as the AI wrote it (Claude), or as it is on screen
  // (signed-out ChatGPT). Shield can't tell which, so it says both.
  window.addEventListener('click', function (e) {
    const btn = e.target instanceof Element && !isOurs(e.target) ? e.target.closest('button') : null;
    if (!btn || settings.paused || !/copy/i.test((btn.getAttribute('aria-label') || '') + ' ' + (btn.dataset.testid || '') + ' ' + btn.textContent.slice(0, 40))) return;
    for (let p = btn.parentElement, i = 0; p && p !== document.body && i < 10; p = p.parentElement, i++) {
      const near = Array.from(replies).filter(function (el) { return el.isConnected && (el === p || p.contains(el) || el.contains(p)); });
      if (near.length > 1) return;
      if (!near.length) continue;
      const s = state.get(near[0]);
      if (!s || !s.restored) return;
      showBar({
        kind: 'copy',
        title: 'That copy may hold stand-ins such as [NAME_1], or your real details.',
        text: 'It depends on the site. This one always has your real details:',
        buttons: [['Copy with your details', 'copy']],
        onChoice: function () { const ok = copyAnswer(near[0]); showBar({ kind: 'copy', title: ok ? 'Copied, with your details.' : 'The copy didn’t work.', text: ok ? '' : 'Select the text in the answer and copy it instead.' }); },
      });
      return;
    }
  }, true);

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
      return STORE.set({ learned: STORE.addExample(d.learned, type, text, settings.terms) });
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
    '.more { flex-basis: 100%; text-align: left; font: inherit; font-size: 13px; font-weight: 600; color: #0b5f66; background: none; border: 0; padding: 0 0 2px; cursor: pointer; }',
    '.more[hidden] { display: none; }',
    // The buttons stay in view when a long list scrolls.
    '.stick { position: sticky; bottom: 0; background: #fff; margin: 4px -32px -10px -14px; padding: 8px 32px 12px 14px; }',
    'fieldset.kind { border: 0; border-top: 1px solid #e4ebea; margin: 8px 0 0; padding: 6px 0 0; min-width: 0; }',
    'legend { font-weight: 600; padding: 0 6px 0 0; }',
    '.ticks { display: flex; flex-wrap: wrap; gap: 2px 16px; max-height: 132px; overflow: auto; }',
    '.tickrow { display: inline-flex; align-items: center; gap: 2px; min-width: 0; }',
    'label { display: inline-flex; gap: 6px; align-items: center; min-height: 24px; cursor: pointer; overflow-wrap: anywhere; }',
    'label:has(input:disabled) { opacity: .6; cursor: default; }',
    'input[type="checkbox"] { flex: none; width: 16px; height: 16px; margin: 0; accent-color: #0b5f66; }',
    'input:focus-visible { outline: 2px solid #0b5f66; outline-offset: 2px; }',
    '.foot { display: flex; flex-wrap: wrap; gap: 0 12px; align-items: center; font-size: 13px; margin: 2px 0 0; }',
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
  // Takes back what was said about a message that has gone since.
  function hush() { clearTimeout(sayTimer); if (says.status) says.status.textContent = says.alert.textContent = ''; }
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
    // The question is wider, so its three buttons fit on one line and more of the list shows.
    const width = Math.min(barKind === 'ask' ? 560 : Math.min(420, Math.max(300, r.width)), window.innerWidth - 32);
    const left = Math.max(16, Math.min(r.left, window.innerWidth - width - 16));
    s.right = ''; s.top = ''; s.left = left + 'px'; s.width = width + 'px';
    s.bottom = (window.innerHeight - r.top + 12) + 'px';
    s.maxHeight = Math.max(100, r.top - 20) + 'px';
    showMore();
  }
  // In a short window the question scrolls. This line above its buttons names what is further down.
  function showMore() {
    const card = barKind === 'ask' && barHost && barHost.shadowRoot.querySelector('.card');
    const more = card && card.querySelector('.more');
    if (!more) return;
    const edge = barHost.getBoundingClientRect().bottom - more.parentElement.offsetHeight;
    const below = Array.from(card.querySelectorAll('fieldset.kind')).filter(function (k) { return k.querySelector('.ticks').getBoundingClientRect().bottom > edge + 4; });
    const text = below.length ? '↓ Further down: ' + below.map(function (k, i) { const t = k.querySelector('legend').textContent; return i ? t.toLowerCase() : t; }).join(', ') : '';
    if (more.textContent !== text) more.textContent = text;
    more.hidden = !text;
  }
  window.addEventListener('resize', placeBar);
  setInterval(placeBar, 1000); // the message box grows as you type

  function showBar(o) {
    barKind = o.kind || null;
    barOnClose = o.onClose || null;
    if (!barHost || !barHost.isConnected) {
      barHost = document.createElement('rose-shield-bar');
      barHost.style.cssText = 'position:fixed;display:block;pointer-events:auto;overflow:auto;max-width:calc(100vw - 32px);z-index:2147483647;border-radius:8px;';
      // Escape closes the notice. Keys pressed in it stay in it: the site has shortcuts of its own.
      barHost.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Escape') closeBar();
        // Enter still held down from sending must not press a button here.
        if (e.repeat) e.preventDefault();
      });
      // A press in the notice isn't a press beside the site's pop-up window, which would close it.
      ['pointerdown', 'mousedown'].forEach(function (t) { barHost.addEventListener(t, function (e) { e.stopPropagation(); }); });
      barHost.addEventListener('scroll', showMore);
      (document.body || document.documentElement).appendChild(barHost);
    }
    const root = shadowFor(barHost);
    const card = make('div', 'card bar' + (o.kind === 'warning' ? ' warn' : ''));
    const asks = o.kind === 'ask';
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
    if (o.build) o.build(card);
    if (o.lead) card.appendChild(make('p', 'muted', 'Your question also suggests an answer. ' + LEAD_TEXT));
    if (o.sent && o.sent.length) card.appendChild(make('p', 'muted', 'Will go as written: ' + o.sent.join(', ') + '.'));
    if (o.buttons) {
      const row = make('div', o.build ? 'row stick' : 'row');
      if (asks) {
        const more = make('button', 'more');
        more.type = 'button';
        more.hidden = true;
        more.addEventListener('click', function () { barHost.scrollBy({ top: Math.max(60, barHost.clientHeight - row.offsetHeight - 40) }); });
        row.appendChild(more);
      }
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
    say([o.title, o.text || ''].concat((o.rows || []).map(function (r) { return r[1] + ' became ' + r[0] + '.'; }), o.say || []).join(' '), o.kind === 'warning');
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
    summary.append(visible.length ? F.countLine(visible.map(function (f) { return f.level; })) : s.foreign ? 'No flags, but most flags read English only.' : 'No flags in this answer.');
    details.appendChild(summary);
    if (s.foreign) details.appendChild(make('p', 'muted', 'This answer doesn’t look like English, so Shield’s own checks may miss most of it.'));

    if (s.restored) {
      details.appendChild(make('p', 'muted', 'Your details were put back in this answer (' + s.restored + (s.restored === 1 ? ' place).' : ' places).') + ' The site’s own Copy button may give stand-ins or your real details.'));
      const row = make('p', 'row');
      const b = make('button', 'outline', 'Copy with your details');
      const done = make('span', 'muted');
      done.setAttribute('role', 'status');
      b.type = 'button';
      b.dataset.k = 'copy';
      b.addEventListener('click', function () { done.textContent = copyAnswer(el) ? 'Copied.' : 'The copy didn’t work. Select the text and copy it instead.'; });
      row.append(b, done);
      details.appendChild(row);
    }
    // Placeholders with no details behind them: either Shield made them and the details are gone (its
    // number has been used), or the AI made them up.
    const left = s.unknown.filter(function (u) { return !vault.byPlaceholder.has(u); });
    const some = function (list) { return list.slice(0, 3).join(', ') + (list.length > 3 ? ' and ' + (list.length - 3) + ' more' : ''); };
    const trouble = STORE.trouble();
    if (left.length && trouble) {
      // Details are kept in this page only, so Shield can't tell whether it made these before a reload.
      details.appendChild(make('p', 'muted', 'Shield doesn’t have the details for ' + some(left) + '. ' + STORE.troubleText(trouble).join(' ')));
    } else {
      const gone = left.filter(function (u) { const m = /^\[([A-Z_]+)_(\d+)\]$/.exec(u); return m && +m[2] <= (vault.counters[m[1]] || 0); });
      const strange = left.filter(function (u) { return gone.indexOf(u) === -1; });
      if (gone.length) details.appendChild(make('p', 'muted', 'Shield can’t put back ' + some(gone) + ': the real details were deleted when the browser closed, when Shield was updated, or when you had it forget them. Next time, copy what you need first.'));
      if (strange.length) details.appendChild(make('p', 'muted', 'This answer has placeholders R.O.S.E. Shield didn’t make, such as ' + strange.slice(0, 3).join(', ') + '. They were left as they are.'));
    }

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
          search: V.searchUrl((f.parts.find(function (p) { return p.id === 'citation' || p.id === 'casename'; }) || {}).id, f.text, STORE.privateWords({ entries: vault.entries() }, settings)),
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
