/*
 * R.O.S.E. Shield: checking files before they upload to ChatGPT or Claude (0.3.0).
 *
 * When you attach a file (the attach button, drag and drop, or paste), Shield reads it on this
 * computer first. If it finds private details, it stops the upload and offers:
 *   - "Save a safe copy": the same file with details swapped for placeholders such as [NAME_1],
 *     saved to your Downloads folder, for you to attach instead (Word stays Word; a PDF becomes text);
 *   - "Upload the original anyway"; or "Cancel".
 * Safe copies use the same saved details as your messages, so placeholders in answers are put back.
 * Nothing is sent anywhere by Shield. Files it can't read (pictures, scanned PDFs, other formats)
 * go through as usual, with a short note saying they weren't checked.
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
  let vaultData = null;
  STORE.get(['settings', 'vault']).then(function (d) { settings = STORE.settingsFrom(d.settings); vaultData = d.vault || null; });
  STORE.onChange(function (c) {
    if ('settings' in c) settings = STORE.settingsFrom(c.settings);
    if ('vault' in c) vaultData = c.vault || null;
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

  // Guessed names are hidden and payment amounts left as written: there's no one to ask mid-upload.
  function protectOptions(vault) {
    return { rules: settings.rules, terms: settings.terms, notNames: settings.notNames, vault: vault, nameChoice: 'hide', amountChoice: 'send' };
  }
  function bytesOf(file) { return file.arrayBuffer().then(function (ab) { return new Uint8Array(ab); }); }

  // -> Promise<[{ file, bytes, kind, found: [{ kind, value }], scanned, error }]>
  function inspect(files) {
    return Promise.all(files.map(function (file) {
      const kind = FILES.kindOf(file.name);
      if (!kind) return { file: file, kind: null, found: [] };
      if (file.size > 20 * 1024 * 1024) return { file: file, kind: kind, found: [], error: 'too big to check (over 20 MB)' };
      return bytesOf(file).then(function (bytes) {
        return FILES.read(bytes, file.name, getPdfjs).then(function (r) {
          if (r.scanned) return { file: file, kind: kind, bytes: bytes, found: [], scanned: true };
          const p = E.protect(r.text, protectOptions(new E.Vault()));
          return { file: file, kind: kind, bytes: bytes, found: p.hidden };
        });
      }).catch(function () { return { file: file, kind: kind, found: [], error: 'couldn’t be read' }; });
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

  function readable(files) { return files.some(function (f) { return FILES.kindOf(f.name); }); }
  function unreadNote(files) {
    const names = files.filter(function (f) { return !FILES.kindOf(f.name); }).map(function (f) { return f.name; });
    if (names.length) card({ title: 'Not checked: ' + names.join(', ') + '.', text: 'R.O.S.E. Shield reads text, Word and PDF files. It can’t read pictures or other kinds of file, so check them yourself.', buttons: [['OK', 'close']], onChoice: hideCard, quiet: true });
  }

  function intercept(e, via, target, files) {
    if (passing || !active() || !files.length) return;
    if (!readable(files)) { unreadNote(files); return; }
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

    if (!withDetails.length && !unread.length) { release(); return; }
    if (!withDetails.length) {
      card({
        title: 'R.O.S.E. Shield couldn’t check ' + unread.map(function (r) { return r.file.name; }).join(', ') + '.',
        text: unread.map(function (r) { return r.file.name + (r.scanned ? ': no text to read (it may be a scanned page).' : r.error ? ': ' + r.error + '.' : ': this kind of file can’t be read.'); }).join(' ') + ' Check it yourself before you upload it.',
        buttons: [['Upload it', 'go'], ['Cancel', 'cancel']],
        onChoice: function (c) { if (c === 'go') release(); else drop(); },
      });
      return;
    }
    const rows = [];
    withDetails.forEach(function (r) {
      const seen = {};
      r.found.forEach(function (h) {
        const k = h.kind + '|' + h.value;
        if (seen[k] || rows.length >= 8) return;
        seen[k] = true;
        rows.push([r.file.name, (E.KINDS[h.kind] ? E.KINDS[h.kind].label : h.kind) + ': ' + h.value]);
      });
    });
    card({
      title: withDetails.length === 1 ? withDetails[0].file.name + ' has private details.' : withDetails.length + ' files have private details.',
      text: 'R.O.S.E. Shield stopped this upload. Save a safe copy, with these details swapped for placeholders such as [NAME_1], and attach it instead. Payment amounts are left as written.' +
        (unread.length ? ' Not checked: ' + unread.map(function (r) { return r.file.name; }).join(', ') + '.' : ''),
      rows: rows,
      buttons: [['Save a safe copy', 'safe'], ['Upload the original anyway', 'go'], ['Cancel', 'cancel']],
      onChoice: function (c) {
        if (c === 'go') return release();
        if (c === 'cancel') return drop();
        saveSafeCopies(withDetails).then(function (saved) {
          heldInput = null;
          cancel(hold);
          card({
            title: 'Saved ' + saved.map(function (s) { return '“' + s.name + '”'; }).join(', ') + ' to your Downloads folder.',
            text: 'Attach ' + (saved.length === 1 ? 'it' : 'them') + ' with the site’s attach button. The answer will show your details again, on your screen only.' +
              saved.map(function (s) { return s.note ? ' ' + s.note : ''; }).join('') +
              (results.length > withDetails.length ? ' The other files had nothing to hide: attach them again too.' : ''),
            buttons: [['OK', 'close']],
            onChoice: hideCard,
          });
        }).catch(function () {
          card({ title: 'The safe copy couldn’t be made.', text: 'Nothing was uploaded. Remove the private details yourself, or upload a different file.', buttons: [['OK', 'close']], onChoice: function () { drop(); } });
        });
      },
    });
  }

  function saveSafeCopies(list) {
    const vault = E.Vault.fromJSON(vaultData);
    const hide = function (text) { return E.protect(text, protectOptions(vault)).safeText; };
    return Promise.all(list.map(function (r) { return FILES.safeCopy(r.bytes, r.file.name, hide, getPdfjs); })).then(function (copies) {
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
  const CSS = [
    ':host { all: initial; }',
    '.card { font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #333231; background: #fff; border: 1px solid #dcd9d4; border-left: 4px solid #5c6b54; border-radius: 8px; padding: 10px 14px; box-shadow: 0 4px 16px rgba(0,0,0,.15); }',
    '.card.quiet { border-left-color: #b9b2a6; }',
    '.brand { font-weight: 700; color: #5c6b54; margin-right: 6px; }',
    'p { margin: 6px 0; } .muted { color: #5f5c58; }',
    'table { border-collapse: collapse; margin: 6px 0; font-size: 13px; } td { padding: 2px 8px 2px 0; vertical-align: top; } td:first-child { color: #5f5c58; }',
    '.row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }',
    'button { font: inherit; font-weight: 600; border-radius: 6px; padding: 5px 12px; cursor: pointer; }',
    'button.main { background: #5c6b54; color: #fff; border: 0; } button.outline { background: #fff; color: #5c6b54; border: 1px solid #5c6b54; }',
    'button:focus-visible { outline: 2px solid #5c6b54; outline-offset: 2px; }',
  ].join('\n');
  function make(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function hideCard() { if (host) { host.remove(); host = null; } }
  function card(o) {
    hideCard();
    host = document.createElement('rose-shield-upload');
    host.style.cssText = 'position:fixed;right:16px;bottom:96px;max-width:min(460px, calc(100vw - 32px));z-index:2147483647;display:block;';
    const root = host.attachShadow({ mode: 'closed' });
    const style = make('style');
    style.textContent = CSS;
    const box = make('div', 'card' + (o.quiet ? ' quiet' : ''));
    box.setAttribute('role', o.quiet ? 'status' : 'alert');
    const head = make('p');
    head.append(make('span', 'brand', 'R.O.S.E. Shield'), make('strong', null, o.title));
    box.appendChild(head);
    if (o.text) box.appendChild(make('p', 'muted', o.text));
    if (o.rows && o.rows.length) {
      const t = make('table');
      o.rows.forEach(function (r) { const tr = make('tr'); tr.append(make('td', null, r[0]), make('td', null, r[1])); t.appendChild(tr); });
      box.appendChild(t);
    }
    if (o.buttons) {
      const row = make('div', 'row');
      o.buttons.forEach(function (b, i) {
        const btn = make('button', i === 0 ? 'main' : 'outline', b[0]);
        btn.type = 'button';
        btn.addEventListener('click', function () { if (b[1] === 'close') hideCard(); if (o.onChoice) o.onChoice(b[1]); });
        row.appendChild(btn);
      });
      box.appendChild(row);
    }
    root.append(style, box);
    (document.body || document.documentElement).appendChild(host);
    const first = root.querySelector('button');
    if (first && !o.quiet) first.focus();
  }

  window.__roseUploadsDebug = { inspect: inspect, saveSafeCopies: saveSafeCopies, getPdfjs: getPdfjs };
})();
