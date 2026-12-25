/*
 * The R.O.S.E. card inside a Claude conversation (an MCP App). It shows what R.O.S.E. found, in the
 * same look as Shield's flag panel, with Useful / Not useful / Dismiss on each flag.
 *
 * It gets the tool result from Claude's app. Real details behind placeholders such as [NAME_1] are
 * asked for from R.O.S.E. on this computer (rose_reveal, a tool Claude itself can't call), so they
 * never pass through Claude.
 *
 * Opened outside Claude (card/preview.html), it shows window.ROSE_PREVIEW instead.
 */
import '../server/lib/flags.js';
import '../server/lib/check-view.js';
import { App } from '@modelcontextprotocol/ext-apps';

const F = window.ROSE_FLAGS;
const V = window.ROSE_VIEW;
document.head.appendChild(document.createElement('style')).textContent = V.CSS;

const root = document.getElementById('root');
let app = null;
let details = {};   // placeholder -> real detail, for this card only

function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
function withDetails(s) {
  return String(s).replace(/\[[A-Z][A-Z_]*_\d+\]/g, function (ph) { return details[ph] || ph; });
}
function callTool(name, args) {
  if (!app) return Promise.resolve(window.ROSE_PREVIEW_TOOLS ? window.ROSE_PREVIEW_TOOLS(name, args) : null);
  return app.callServerTool({ name: name, arguments: args }).then(function (r) { return r && r.structuredContent; }).catch(function () { return null; });
}
function fetchDetails(placeholders) {
  if (!placeholders || !placeholders.length) return Promise.resolve();
  return callTool('rose_reveal', { placeholders: placeholders }).then(function (r) {
    if (r && r.details) details = Object.assign({}, details, r.details);
  });
}

/* ---------- Pieces ---------- */

function header(line) {
  const p = make('p', 'head');
  // Messages written for Claude start with "R.O.S.E. …"; the card already shows the name.
  const text = String(line).replace(/^R\.O\.S\.E\.\s+/, '');
  p.append(make('span', 'brand', 'R.O.S.E.'), make('span', null, text.charAt(0).toUpperCase() + text.slice(1)));
  return p;
}
function detailsTable(hidden, label) {
  const wrap = make('div', 'details');
  const btn = make('button', 'outline small', label);
  btn.type = 'button';
  btn.setAttribute('aria-expanded', 'false');
  const table = make('table');
  table.hidden = true;
  btn.addEventListener('click', function () {
    const open = table.hidden;
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? 'Hide the details' : label;
    if (!open) { table.hidden = true; return; }
    fetchDetails(hidden.map(function (h) { return h.placeholder; })).then(function () {
      table.textContent = '';
      hidden.forEach(function (h) {
        const tr = make('tr');
        const a = make('td'); a.append(make('code', null, h.placeholder));
        tr.append(a, make('td', null, details[h.placeholder] || '(not available: R.O.S.E. was restarted)'), make('td', 'muted', h.kind || ''));
        table.append(tr);
      });
      table.hidden = false;
    });
  });
  wrap.append(btn, table);
  return wrap;
}
/* ---------- Views ---------- */

const SELF_NOTE = 'Flags marked “Claude’s own check” come from Claude itself: the same company’s AI that wrote the answer, so it isn’t an independent second opinion.';

function showCheck(c) {
  const card = make('div', 'card');
  card.append(header(c.summary));
  if (c.flags.length) card.append(checklist(c));
  if (c.foreign && c.flags.length) card.append(make('p', 'muted small', 'This answer doesn’t look like English, so R.O.S.E.’s own checks may miss most of it.'));
  if (c.placeholders && c.placeholders.length) {
    card.append(make('p', 'muted small', 'This answer uses placeholders for details R.O.S.E. hid from Claude.'),
      detailsTable(c.placeholders.map(function (p) { return { placeholder: p }; }), 'Show the hidden details'));
  }
  const about = make('details', 'about');
  about.append(make('summary', null, 'About this check'),
    make('p', null, 'No card under an answer means R.O.S.E. didn’t check it. Details you type in the chat aren’t hidden: only files opened through R.O.S.E. are. Levels rank how strong the warning sign is, not whether the text is wrong.'));
  if (c.fromClaude) about.append(make('p', null, SELF_NOTE));
  const reset = make('button', 'link small', 'Reset what R.O.S.E. learned from your clicks');
  reset.type = 'button';
  reset.addEventListener('click', function () {
    callTool('rose_learning', { action: 'reset' }).then(function () { reset.replaceWith(make('p', 'muted small', 'Learning reset: every kind of flag is back at its starting level from the next answer.')); });
  });
  about.append(reset);
  card.append(about);
  return card;
}

// The counts, map and cards. Drawn again after each click, keeping the keyboard where it was.
function checklist(c) {
  const box = make('div', 'rv');
  const s = { all: false, faint: false, gone: {}, rated: {}, open: {}, undone: {} };
  if (F.setOwn && c.own) F.setOwn(c.own);

  function rate(f, value) {
    const before = s.rated[f.n];
    if (before) callTool('rose_feedback', { source: f.source, type: f.type, choice: before, undo: true, quote: f.quote });
    s.rated[f.n] = before === value ? null : value;
    if (before !== value) callTool('rose_feedback', { source: f.source, type: f.type, choice: value, undo: false, quote: f.quote });
    draw();
  }
  function card(f) {
    return V.item({
      n: f.n, level: f.level, title: f.title, type: f.type, source: f.source === 'claude' ? 'Claude’s own check' : '',
      quote: f.quote ? withDetails(f.quote) : '', count: f.count, reasons: f.reasons,
      note: s.undone[f.type] ? 'Undone: this kind of flag is back at its starting level from the next answer.' : f.learned,
      onUndo: f.learned && !s.undone[f.type] ? function () { callTool('rose_learning', { action: 'undo', type: f.type }).then(function () { s.undone[f.type] = true; draw(); }); } : null,
      rated: s.rated[f.n], onRate: function (v) { rate(f, v); },
      onDismiss: function () { callTool('rose_feedback', { source: f.source, type: f.type, choice: 'dismiss' }); s.gone[f.n] = true; draw(); },
      ticked: f.ticked, onTick: f.key ? function (on) { f.ticked = on; callTool('rose_ticks', { set: { key: f.key, on: on } }); draw(); } : null,
      search: V.searchUrl(f.type, f.quote, Object.keys(details).map(function (k) { return details[k]; })),
      onSearch: app ? function (url) { app.openLink({ url: url }).catch(function () {}); } : null,
      open: s.open[f.n], onOpen: function (o) { s.open[f.n] = o; },
    });
  }
  function more(text, k, onClick) {
    const b = make('button', 'outline small', text);
    b.type = 'button';
    b.dataset.k = 'more-' + k;
    b.addEventListener('click', onClick);
    return b;
  }
  function draw() {
    V.keepFocus(box, function () {
      box.textContent = '';
      const left = c.flags.filter(function (f) { return !s.gone[f.n]; });
      if (!left.length) { box.append(make('p', 'muted', 'You dismissed every flag.')); return; }
      // Faint signs are folded away until asked for; the rest show 5 at first.
      const main = left.filter(function (f) { return !f.folded; });
      const faint = left.filter(function (f) { return f.folded; });
      const mapped = main.concat(s.faint ? faint : []);
      if (mapped.length) {
        box.append(V.top({
          rows: c.rows || [], flags: mapped,
          onPick: function (n) {
            if (!box.querySelector('.rv-item[data-n="' + n + '"]')) { s.all = true; draw(); }
            V.goTo(box, n);
          },
        }));
      }
      const shown = (s.all ? main : main.slice(0, c.maxShown)).concat(s.faint ? faint : []);
      const list = make('ol', 'rv-list');
      shown.forEach(function (f) { list.append(card(f)); });
      if (shown.length) box.append(list);
      const row = make('p', 'morerow');
      if (!s.all && main.length > c.maxShown) row.append(more('Show ' + (main.length - c.maxShown) + ' more', 'all', function () { s.all = true; draw(); }));
      if (!s.faint && faint.length) row.append(more('Show ' + faint.length + ' faint sign' + (faint.length === 1 ? '' : 's'), 'faint', function () { s.faint = true; draw(); }));
      if (row.childNodes.length) box.append(row);
    });
  }
  draw();
  // A card can be opened again days later: ask which of its flags have been ticked since.
  const keys = c.flags.map(function (f) { return f.key; }).filter(Boolean);
  if (keys.length) callTool('rose_ticks', { keys: keys }).then(function (r) {
    if (!r || !Array.isArray(r.ticked)) return;
    c.flags.forEach(function (f) { f.ticked = r.ticked.indexOf(f.key) !== -1; });
    draw();
  });
  return box;
}
function showFile(c) {
  const card = make('div', 'card');
  const n = c.hidden.length;
  card.append(header(n ? 'Hid ' + n + ' detail' + (n === 1 ? '' : 's') + ' in ' + withDetails(c.name) + ' before Claude read it.' : 'Opened ' + withDetails(c.name) + ': nothing to hide.'));
  if (n) card.append(detailsTable(c.hidden, 'Show what was hidden'));
  if (c.amountsLeft) card.append(make('p', 'muted small', c.amountsLeft + ' payment amount' + (c.amountsLeft === 1 ? ' was' : 's were') + ' left as written.'));
  if (c.healthLeft) card.append(make('p', 'muted small', c.healthLeft + ' health word' + (c.healthLeft === 1 ? ' was' : 's were') + ' left as written: that is your choice in set-up.'));
  if (c.truncated) card.append(make('p', 'muted small', 'The file is long: Claude received only the first part.'));
  return card;
}
function showMessage(text, bad) {
  const card = make('div', 'card' + (bad ? ' warn' : ''));
  card.append(header(text));
  return card;
}

function render(result) {
  const c = result && result.structuredContent;
  root.textContent = '';
  if (!c) {
    const t = result && result.content && result.content[0] && result.content[0].text;
    root.append(showMessage(t || 'R.O.S.E. has nothing to show.', !!(result && result.isError)));
    return;
  }
  const first = c.view === 'check' ? fetchDetails(c.placeholders) : c.view === 'file' ? fetchDetails(String(c.name).match(/\[[A-Z][A-Z_]*_\d+\]/g)) : Promise.resolve();
  first.then(function () {
    root.textContent = '';
    if (c.view === 'check') root.append(showCheck(c));
    else if (c.view === 'file') root.append(showFile(c));
    else if (c.view === 'refused') {
      const card = showMessage('Didn’t open this file.', true);
      card.append(make('p', null, c.message));
      root.append(card);
    } else root.append(showMessage(c.message || 'R.O.S.E. has nothing to show.', false));
  });
}

/* ---------- Start ---------- */

if (window.ROSE_PREVIEW) {
  render(window.ROSE_PREVIEW);
} else {
  app = new App({ name: 'R.O.S.E.', version: '0.6.0' }, {}, { autoResize: true });
  app.ontoolresult = render;
  app.connect().catch(function () { root.append(showMessage('R.O.S.E. couldn’t connect to Claude’s app.', true)); });
}
