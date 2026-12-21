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
import { App } from '@modelcontextprotocol/ext-apps';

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
function feedbackRow(f, li) {
  const row = make('div', 'row');
  let chosen = null;
  function choice(label, value) {
    const b = make('button', 'choice', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', function () {
      const undo = chosen === value;
      if (chosen && !undo) {
        callTool('rose_feedback', { source: f.source, type: f.type, choice: chosen, undo: true, quote: f.quote });
        row.querySelectorAll('button.choice').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
      }
      chosen = undo ? null : value;
      b.setAttribute('aria-pressed', String(!undo));
      callTool('rose_feedback', { source: f.source, type: f.type, choice: value, undo: undo, quote: f.quote });
    });
    return b;
  }
  const dismiss = make('button', 'choice quiet', 'Dismiss');
  dismiss.type = 'button';
  dismiss.addEventListener('click', function () {
    callTool('rose_feedback', { source: f.source, type: f.type, choice: 'dismiss' });
    li.hidden = true;
    li.dataset.gone = '1';
  });
  row.append(choice('Useful', 'useful'), choice('Not useful', 'notuseful'), dismiss);
  return row;
}
function flagItem(f) {
  const li = make('li');
  const head = make('p', 'flag-head');
  head.append(make('span', 'badge lvl-' + f.level, f.levelLabel), make('strong', null, f.title));
  if (f.source === 'claude') head.append(make('span', 'by-claude', 'Claude’s own check'));
  li.append(head);
  if (f.quote) {
    const q = make('p', 'quote', '“' + withDetails(f.quote) + '”');
    if (f.count > 1) q.append(make('span', 'muted', ' (appears ' + f.count + ' times)'));
    li.append(q);
  }
  f.reasons.forEach(function (r, i) {
    const p = make('p');
    if (f.reasons.length > 1) { p.append(make('span', 'muted', r.title + ': ')); }
    p.append(make('strong', null, r.lead.trim() + ' '), document.createTextNode(r.reason));
    li.append(p);
  });
  // What learning did to this kind of flag, with an undo.
  if (f.learned) {
    const note = make('p', 'learned', f.learned + ' ');
    const undo = make('button', 'link', 'Undo');
    undo.type = 'button';
    undo.addEventListener('click', function () {
      callTool('rose_learning', { action: 'undo', type: f.type }).then(function () { note.textContent = 'Undone: this kind of flag is back at its starting level from the next answer.'; });
    });
    note.append(undo);
    li.append(note);
  }
  li.append(feedbackRow(f, li));
  return li;
}

/* ---------- Views ---------- */

function showCheck(c) {
  const card = make('div', 'card');
  card.append(header(c.summary));
  if (c.fromClaude) {
    card.append(make('p', 'muted small', 'Flags marked “Claude’s own check” come from Claude itself: the same company’s AI that wrote the answer, so it isn’t an independent second opinion.'));
  }
  if (c.flags.length) {
    const list = make('ul');
    // Faint signs are folded away until asked for; the rest show 5 at first.
    const main = c.flags.filter(function (f) { return !f.folded; });
    const faint = c.flags.filter(function (f) { return f.folded; });
    const items = main.map(flagItem);
    const faintItems = faint.map(flagItem);
    items.forEach(function (li, i) { if (i >= c.maxShown) li.hidden = true; list.append(li); });
    faintItems.forEach(function (li) { li.hidden = true; list.append(li); });
    card.append(list);
    if (main.length > c.maxShown) {
      const more = make('button', 'outline small', 'Show ' + (main.length - c.maxShown) + ' more');
      more.type = 'button';
      more.addEventListener('click', function () { items.forEach(function (li) { if (!li.dataset.gone) li.hidden = false; }); more.remove(); });
      card.append(more);
    }
    if (faint.length) {
      const show = make('button', 'outline small', 'Show ' + faint.length + ' faint sign' + (faint.length === 1 ? '' : 's'));
      show.type = 'button';
      show.addEventListener('click', function () { faintItems.forEach(function (li) { if (!li.dataset.gone) li.hidden = false; }); show.remove(); });
      card.append(show);
    }
  }
  if (c.placeholders && c.placeholders.length) {
    card.append(make('p', 'muted small', 'This answer uses placeholders for details R.O.S.E. hid from Claude.'),
      detailsTable(c.placeholders.map(function (p) { return { placeholder: p }; }), 'Show the hidden details'));
  }
  card.append(make('p', 'foot', 'No card under an answer means R.O.S.E. didn’t check it. Details you type in the chat aren’t hidden: only files opened through R.O.S.E. are. Levels rank how strong the warning sign is, not whether the text is wrong.'));
  const reset = make('button', 'link small', 'Reset what R.O.S.E. learned from your clicks');
  reset.type = 'button';
  reset.addEventListener('click', function () {
    callTool('rose_learning', { action: 'reset' }).then(function () { reset.replaceWith(make('p', 'muted small', 'Learning reset: every kind of flag is back at its starting level from the next answer.')); });
  });
  card.append(reset);
  return card;
}
function showFile(c) {
  const card = make('div', 'card');
  const n = c.hidden.length;
  card.append(header(n ? 'Hid ' + n + ' detail' + (n === 1 ? '' : 's') + ' in ' + c.name + ' before Claude read it.' : 'Opened ' + c.name + ': nothing to hide.'));
  if (n) card.append(detailsTable(c.hidden, 'Show what was hidden'));
  if (c.amountsLeft) card.append(make('p', 'muted small', c.amountsLeft + ' payment amount' + (c.amountsLeft === 1 ? ' was' : 's were') + ' left as written.'));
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
  const first = c.view === 'check' ? fetchDetails(c.placeholders) : Promise.resolve();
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
  app = new App({ name: 'R.O.S.E.', version: '0.2.0' }, {}, { autoResize: true });
  app.ontoolresult = render;
  app.connect().catch(function () { root.append(showMessage('R.O.S.E. couldn’t connect to Claude’s app.', true)); });
}
