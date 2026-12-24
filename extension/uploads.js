/*
 * R.O.S.E. Shield: checking files before they upload to ChatGPT or Claude (from 0.3.0; Excel
 * and cell-by-cell checks of .csv from 0.5.0).
 *
 * When you attach a file (the attach button, drag and drop, or paste), Shield reads it on this
 * computer first. If it finds private details, it stops the upload and offers:
 *   - "Save a safe copy": the same file with details swapped for placeholders such as [NAME_1],
 *     saved to your Downloads folder, for you to attach instead (Word and Excel stay as they
 *     are; a PDF becomes text);
 *   - "Upload the original anyway"; or "Cancel".
 * Safe copies use the same saved details as your messages, so placeholders in answers are put back.
 * Nothing is sent anywhere by Shield. Documents it can't read (scanned PDFs, older .doc and .xls files)
 * wait for a yes or no first. Pictures, sound and video go through, with a note that names them.
 *
 * These sites change how uploads work without warning. When an upload path changes, Shield may not
 * see the file at all, so the website and Settings say plainly that uploads are checked only where
 * Shield can see them. Settings can switch these checks off ("Check files I attach").
 */
(function () {
  'use strict';
  if (window.__roseUploads) return;
  window.__roseUploads = true;
  const SITE = window.ROSE_SITES && window.ROSE_SITES.match(location.hostname);
  if (!SITE) return;
  const E = window.ROSE_ENGINE;
  const STORE = window.ROSE_STORE;
  const FILES = window.ROSE_FILES;

  let settings = STORE.defaultSettings();
  STORE.get(['settings']).then(function (d) { settings = STORE.settingsFrom(d.settings); });
  STORE.onChange(function (c) {
    if ('settings' in c) settings = STORE.settingsFrom(c.settings);
  });
  function active() { return !settings.paused && settings.uploads !== false; }

  // In the extension, pdf.js comes from the extension's own files; on the test page, from ../lib.
  function libUrl(file) {
    return window.chrome && chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL('lib/pdfjs/' + file) : new URL('../lib/pdfjs/' + file, location.href).href;
  }
  let pdfjs = null;
  function getPdfjs() {
    if (!pdfjs) {
      pdfjs = import(libUrl('pdf.min.mjs')).then(function (m) {
        m.GlobalWorkerOptions.workerSrc = libUrl('pdf.worker.min.mjs');
        return m;
      });
      pdfjs.catch(function () { pdfjs = null; });
    }
    return pdfjs;
  }

  // Guessed names are hidden: there's no one to ask name by name. The card has a tick for health words
  // and one for payment amounts. They start as the person's own choice in Settings (ask), and when
  // there is none, health words are hidden and payment amounts stay as written.
  function startTicks() { return { health: settings.ask.health !== 'send', amounts: settings.ask.amounts === 'hide' }; }
  // The function files.js hides with. ticks: { health, amounts } = true to hide that kind. found and
  // left, if given, collect what was hidden and what was left as written.
  function hider(vault, ticks, found, left) {
    const options = { rules: settings.rules, terms: settings.terms, notNames: settings.notNames, vault: vault, file: true,
      nameChoice: 'hide', healthChoice: ticks.health ? 'hide' : 'send', amountChoice: ticks.amounts ? 'hide' : 'send' };
    const hide = function (text) {
      const p = E.protect(text, options);
      if (found) p.hidden.forEach(function (h) { found.push(h); });
      if (left) p.sentAsWritten.forEach(function (a) { left.push(a); });
      return p.safeText;
    };
    // Cells under a heading such as "Client" are names, whatever they look like.
    if (settings.rules.indexOf('names') !== -1) hide.as = function (kind, value) {
      const v = value.replace(/\s+/g, ' ').trim();
      if (settings.notNames.some(function (n) { return n.toLowerCase() === v.toLowerCase(); })) return value;
      const placeholder = vault.placeholderFor(kind, v);
      if (found) found.push({ kind: kind, value: v, placeholder: placeholder });
      return placeholder;
    };
    // Cells under "Diagnosis" or "Allergies" are health details, on Shield's list of words or not.
    if (settings.rules.indexOf('health') !== -1 && ticks.health) hide.asHealth = function (value) {
      const v = value.replace(/\s+/g, ' ').trim();
      const placeholder = vault.placeholderFor('HEALTH', v);
      if (found) found.push({ kind: 'HEALTH', value: v, placeholder: placeholder });
      return placeholder;
    };
    return hide;
  }
  function bytesOf(file) { return file.arrayBuffer().then(function (ab) { return new Uint8Array(ab); }); }

  // found: what a safe copy would hide. left: health words and payment amounts it would leave as written.
  // -> Promise<[{ file, bytes, kind, found: [{ kind, value }], left: [{ kind, value }], unchecked: [..], scanned, error, why }]>
  function inspect(files) {
    return Promise.all(files.map(function (file) {
      const kind = FILES.kindOf(file.name);
      if (!kind) return { file: file, kind: null, found: [], left: [], unchecked: [], why: FILES.whyNot(file.name) };
      if (file.size > 20 * 1024 * 1024) return { file: file, kind: kind, found: [], left: [], unchecked: [], error: 'It’s too big to check (over 20 MB).' };
      return bytesOf(file).then(function (bytes) {
        return FILES.read(bytes, file.name, getPdfjs).then(function (r) {
          const out = { file: file, kind: kind, bytes: bytes, found: [], left: [], unchecked: r.unchecked || [], scanned: r.scanned };
          if (r.scanned) return out;
          const hide = hider(new E.Vault(), startTicks(), out.found, out.left);
          // Spreadsheets are checked by making the safe copy, so what's listed is what it would hide.
          if (FILES.isTable(file.name)) return FILES.safeCopy(bytes, file.name, hide, getPdfjs).then(function () { return out; });
          hide(r.text);
          return out;
        });
      }).catch(function (err) { return { file: file, kind: kind, found: [], left: [], unchecked: [], error: err && err.plain ? 'It’s ' + err.plain + '.' : 'It couldn’t be read. It may be damaged or protected with a password.' }; });
    }));
  }

  /* ---------- Holding an upload and letting it go ---------- */

  let passing = 0;   // > 0 while Shield replays an upload it let through
  function replay(hold) {
    passing++;
    try {
      if (hold.via === 'input') {
        hold.target.dispatchEvent(new Event('input', { bubbles: true }));
        hold.target.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        const dt = new DataTransfer();
        hold.files.forEach(function (f) { dt.items.add(f); });
        if (hold.via === 'drop') {
          ['dragenter', 'dragover'].forEach(function (t) { hold.target.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); });
          hold.target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        } else {
          hold.target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        }
      }
    } finally { passing--; }
  }
  function cancel(hold) {
    if (hold.via === 'input') { try { hold.target.value = ''; } catch (e) { /* ignore */ } }
    if (hold.via === 'drop') hold.target.dispatchEvent(new DragEvent('dragleave', { bubbles: true }));
  }

  // Documents are held until they're checked. Pictures, sound and video can't be read, so they go on.
  function holdable(files) { return files.some(function (f) { const w = FILES.whyNot(f.name); return !w || w.type === 'other'; }); }
  function unreadNote(files) {
    const why = FILES.whyNot(files[0].name);
    card({ title: 'Not checked: ' + files.map(function (f) { return f.name; }).join(', ') + '.', text: (why ? why.text + ' ' : '') + 'Look at ' + (files.length === 1 ? 'it' : 'them') + ' yourself before you send your message.', buttons: [['Close', 'close']], onChoice: hideCard, quiet: true });
  }
  // The file was checked, but it has parts that weren't.
  function partsNote(results) {
    const some = results.filter(function (r) { return r.unchecked.length; });
    if (some.length) card({ title: 'Nothing found to hide, but some parts weren’t checked.', text: some.map(function (r) { return r.file.name + ': ' + r.unchecked.join(', ') + '.'; }).join(' ') + ' Look at them yourself before you send your message.', buttons: [['Close', 'close']], onChoice: hideCard, quiet: true });
  }

  function intercept(e, via, target, files) {
    if (passing || !active() || !files.length) return;
    if (!holdable(files)) { unreadNote(files); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    // A file pick fires "input" then "change" straight away: hold the second one too.
    if (via === 'input') heldInput = target;
    const hold = { via: via, target: target, files: files };
    card({ title: 'Checking ' + (files.length === 1 ? files[0].name : files.length + ' files') + ' for private details…', busy: true });
    inspect(files).then(function (results) { decide(hold, results); });
  }

  window.addEventListener('input', function (e) {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === 'file' && t.files && t.files.length) intercept(e, 'input', t, Array.from(t.files));
  }, true);
  window.addEventListener('change', function (e) {
    const t = e.target;
    if (passing || !(t instanceof HTMLInputElement) || t.type !== 'file' || !t.files || !t.files.length) return;
    // Already held at "input": keep the change event from reaching the site too.
    if (heldInput === t) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    intercept(e, 'input', t, Array.from(t.files));
  }, true);
  let heldInput = null;
  window.addEventListener('drop', function (e) {
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length && e.target instanceof Element) intercept(e, 'drop', e.target, Array.from(dt.files));
  }, true);
  window.addEventListener('paste', function (e) {
    const dt = e.clipboardData;
    if (dt && dt.files && dt.files.length && e.target instanceof Element) intercept(e, 'paste', e.target, Array.from(dt.files));
  }, true);

  /* ---------- What to do with a held upload ---------- */

  function decide(hold, results) {
    const withDetails = results.filter(function (r) { return r.found.length; });
    const unread = results.filter(function (r) { return r.scanned || r.error || !r.kind; });
    function release() { heldInput = null; hideCard(); replay(hold); }
    function drop() { heldInput = null; hideCard(); cancel(hold); }

    if (!withDetails.length && !unread.length) { release(); partsNote(results); return; }
    function whyUnread(r) {
      return (unread.length > 1 ? r.file.name + ': ' : '') + (r.scanned ? 'It has no text to read: it may be a scan or a photo.' : r.error || (r.why ? r.why.text : 'It can’t be read.'));
    }
    if (!withDetails.length) {
      card({
        title: 'Couldn’t check ' + unread.map(function (r) { return r.file.name; }).join(', ') + '.',
        text: 'It hasn’t been uploaded. ' + unread.map(whyUnread).join(' ') + ' Look at ' + (unread.length === 1 ? 'it' : 'them') + ' yourself before you upload.',
        buttons: [['Upload it', 'go'], ['Cancel', 'cancel']],
        onChoice: function (c) { if (c === 'go') release(); else drop(); },
      });
      return;
    }
    const rows = [];
    let more = 0;
    // What there is of one kind, hidden or not, for the ticks: "such as asthma and insulin".
    const start = startTicks();
    const some = function (kind) {
      return [].concat.apply([], withDetails.map(function (r) { return r.found.concat(r.left).filter(function (x) { return x.kind === kind; }).slice(0, 1000); }))
        .map(function (x) { return x.value; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    };
    const health = some('HEALTH'), amounts = some('AMOUNT');
    const missed = unread.map(function (r) { return r.file.name; })
      .concat(withDetails.filter(function (r) { return r.unchecked.length; }).map(function (r) { return r.unchecked.join(', ') + ' in ' + r.file.name; }));
    withDetails.forEach(function (r) {
      const seen = Object.create(null);
      r.found.forEach(function (h) {
        const k = h.kind + '|' + h.value;
        if (seen[k]) return;
        seen[k] = true;
        if (rows.length >= 8) { more++; return; }
        const label = E.KINDS[h.kind] ? E.KINDS[h.kind].label : h.kind;
        rows.push([withDetails.length > 1 ? r.file.name + ', ' + label : label, h.value]);
      });
    });
    card({
      title: withDetails.length === 1 ? withDetails[0].file.name + ' has private details.' : withDetails.length + ' files have private details.',
      text: 'It hasn’t been uploaded. Save a copy with these details swapped for placeholders (stand-ins such as [NAME_1]), and attach that instead.' +
        (more > 0 ? ' ' + more + ' more not shown here.' : '') +
        (missed.length ? ' Not checked: ' + missed.join('; ') + '.' : ''),
      rows: rows,
      ticks: [
        health.length ? { id: 'health', on: start.health, label: 'Hide health words, such as ' + health.slice(0, 2).join(' and ') } : null,
        amounts.length ? { id: 'amounts', on: start.amounts, label: 'Also hide payment amounts, such as ' + amounts.slice(0, 2).join(' and ') } : null,
      ].filter(Boolean),
      buttons: [['Save a safe copy', 'safe'], ['Upload the original anyway', 'go'], ['Cancel', 'cancel']],
      onChoice: function (c, ticked) {
        if (c === 'go') return release();
        if (c === 'cancel') return drop();
        saveSafeCopies(withDetails, ticked).then(function (saved) {
          heldInput = null;
          cancel(hold);
          card({
            title: 'Saved ' + saved.map(function (s) { return '“' + s.name + '”'; }).join(', ') + ' to your Downloads folder.',
            text: 'Now attach ' + (saved.length === 1 ? 'it' : 'them') + ' with the site’s attach button. Until you close the browser, answers will show your details again, on your screen only.' +
              saved.map(function (s) { return s.note ? ' ' + s.note : ''; }).join('') +
              (results.length > withDetails.length ? ' The other files had nothing to hide: attach them again too.' : ''),
            buttons: [['Close', 'close']],
            onChoice: hideCard,
          });
        }).catch(function () {
          card({ title: 'The safe copy couldn’t be made.', text: 'Nothing was uploaded. Remove the private details yourself, or upload a different file.', buttons: [['Close', 'close']], onChoice: function () { drop(); } });
        });
      },
    });
  }

  function saveSafeCopies(list, ticks) {
    let vault;
    // The saved details as they are now: a message sent a moment ago may have used new numbers.
    return STORE.get(['vault']).then(function (d) {
      vault = E.Vault.fromJSON(d.vault);
      const hide = hider(vault, Object.assign(startTicks(), ticks));
      return Promise.all(list.map(function (r) { return FILES.safeCopy(r.bytes, r.file.name, hide, getPdfjs); }));
    }).then(function (copies) {
      return STORE.set({ vault: vault.toJSON() }).then(function () {
        copies.forEach(function (c) {
          const url = URL.createObjectURL(new Blob([c.bytes]));
          const a = document.createElement('a');
          a.href = url;
          a.download = c.name;
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
        });
        return copies;
      });
    });
  }

  /* ---------- The card ---------- */

  let host = null;
  let cardRoot = null;
  const CSS = [
    ':host { all: initial; }',
    '.card { font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #10302f; background: #fff; border: 1px solid #dcd9d4; border-left: 4px solid #0b5f66; border-radius: 8px; padding: 10px 14px; box-shadow: 0 4px 16px rgba(0,0,0,.15); }',
    '.card.quiet { border-left-color: #b9b2a6; }',
    '.brand { font-weight: 700; color: #0b5f66; margin-right: 2px; }',
    'p { margin: 6px 0; } .muted { color: #4d6462; }',
    'table { border-collapse: collapse; margin: 6px 0; font-size: 13px; } td { padding: 2px 8px 2px 0; vertical-align: top; } td:first-child { color: #4d6462; }',
    '.row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }',
    'button { font: inherit; font-weight: 600; border-radius: 6px; padding: 5px 12px; cursor: pointer; }',
    'button.main { background: #0b5f66; color: #fff; border: 0; } button.outline { background: #fff; color: #0b5f66; border: 1px solid #0b5f66; }',
    'label { display: flex; gap: 6px; align-items: flex-start; cursor: pointer; } input { width: 16px; height: 16px; margin: 2px 0 0; accent-color: #0b5f66; }',
    '.card { max-height: calc(100vh - 128px); overflow: auto; }',
    'button:focus-visible, input:focus-visible { outline: 2px solid #0b5f66; outline-offset: 2px; }',
  ].join('\n');
  function make(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  let cameFrom = null;   // where the keyboard was before the card
  function hideCard() {
    if (!host) return;
    const inside = document.activeElement === host;
    host.remove();
    host = null;
    if (inside && cameFrom && cameFrom.isConnected) cameFrom.focus();
  }
  function card(o) {
    if (document.activeElement && document.activeElement !== host) cameFrom = document.activeElement;
    hideCard();
    host = document.createElement('rose-shield-upload');
    host.style.cssText = 'position:fixed;right:16px;bottom:96px;max-width:min(460px, calc(100vw - 32px));z-index:2147483647;display:block;';
    const root = cardRoot = host.attachShadow({ mode: 'closed' });
    const style = make('style');
    style.textContent = CSS;
    const box = make('div', 'card' + (o.quiet ? ' quiet' : ''));
    box.setAttribute('role', o.quiet || o.busy ? 'group' : 'dialog');
    box.setAttribute('aria-label', 'R.O.S.E. Shield: ' + o.title);
    const head = make('p');
    head.append(make('span', 'brand', 'R.O.S.E. Shield'), ' ', make('strong', null, o.title));
    box.appendChild(head);
    if (o.text) box.appendChild(make('p', 'muted', o.text));
    if (o.rows && o.rows.length) {
      const t = make('table');
      o.rows.forEach(function (r) { const tr = make('tr'); tr.append(make('td', null, r[0]), make('td', null, r[1])); t.appendChild(tr); });
      box.appendChild(t);
    }
    const ticked = {};
    (o.ticks || []).forEach(function (k) {
      const label = make('label');
      const tick = make('input');
      tick.type = 'checkbox';
      tick.checked = ticked[k.id] = !!k.on;
      tick.addEventListener('change', function () { ticked[k.id] = tick.checked; });
      label.append(tick, make('span', null, k.label));
      box.appendChild(label);
    });
    if (o.buttons) {
      const row = make('div', 'row');
      o.buttons.forEach(function (b, i) {
        const btn = make('button', i === 0 ? 'main' : 'outline', b[0]);
        btn.type = 'button';
        btn.addEventListener('click', function () { if (b[1] === 'close') hideCard(); if (o.onChoice) o.onChoice(b[1], ticked); });
        row.appendChild(btn);
      });
      box.appendChild(row);
    }
    root.append(style, box);
    (document.body || document.documentElement).appendChild(host);
    // Keys pressed in the card stay in it. Escape does what its last button does: Cancel or Close.
    host.addEventListener('keydown', function (e) {
      e.stopPropagation();
      const last = box.querySelector('.row button:last-child');
      if (e.key === 'Escape' && last) last.click();
    });
    if (window.__roseSay) window.__roseSay([o.title, o.text || ''].concat((o.rows || []).map(function (r) { return r[0] + ' ' + r[1] + '.'; })).join(' '), !o.quiet && !o.busy);
    const first = root.querySelector('button');
    if (first && !o.quiet) first.focus();
  }

  window.__roseUploadsDebug = { inspect: inspect, saveSafeCopies: saveSafeCopies, getPdfjs: getPdfjs, get card() { return host && cardRoot; } };
})();
