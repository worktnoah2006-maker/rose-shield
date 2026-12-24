/*
 * How a checked answer looks: the level counts, the answer map, the checklist and each flag's card.
 * One file, so the side panel, the panel under each answer, the card in Claude's app and the
 * website's pictures all look and read the same. (0.4.0)
 *
 * Needs flags.js. The parts that draw need a page; layout() and key() don't, so R.O.S.E. for Claude
 * can work them out before the card is drawn.
 *
 * Accessibility rules kept here:
 *   - a level is never shown by colour alone: it always has its name and 1 to 4 filled bars;
 *   - every mark on the map has a number that matches a card, and a name for screen readers;
 *   - drawing the list again keeps the keyboard where it was (keepFocus).
 *
 * There is no score, on purpose: a score would be a verdict on the answer.
 */
window.ROSE_VIEW = (function () {
  'use strict';
  const F = window.ROSE_FLAGS;

  /* ---------- Worked out without a page ---------- */

  const MAX_ROWS = 12;
  // The answer drawn small: one row per stretch of text, a new row for each paragraph.
  // flags: [{ n, start, end, also: [{ start, end }] }]; whole-answer flags (start -1) have no mark.
  // Returns [{ w, marks: [{ n, l, w, first }] }], with sizes from 0 to 1.
  function layout(text, flags) {
    const t = String(text || '');
    function rowsAt(size) {
      const rows = [];
      let pos = 0;
      t.split('\n').forEach(function (p) {
        for (let i = 0; i < p.length; i += size) {
          const end = Math.min(p.length, i + size);
          if (p.slice(i, end).trim()) rows.push({ start: pos + i, end: pos + end });
        }
        pos += p.length + 1;
      });
      return rows;
    }
    let size = 60;
    let rows = rowsAt(size);
    while (rows.length > MAX_ROWS && size < t.length) { size = Math.ceil(size * 1.25); rows = rowsAt(size); }
    // Many short paragraphs (a long list) can still be too tall: keep the rows that have marks first.
    const spans = [];
    (flags || []).forEach(function (f) {
      [f].concat(f.also || []).forEach(function (s) { if (s.start >= 0) spans.push({ n: f.n, start: s.start, end: s.end }); });
    });
    const out = rows.map(function (r) {
      const marks = spans.filter(function (s) { return s.start < r.end && r.start < s.end; }).map(function (s) {
        const from = Math.max(s.start, r.start), to = Math.min(s.end, r.end);
        return { n: s.n, l: (from - r.start) / size, w: (to - from) / size, first: s.start >= r.start };
      });
      return { w: (r.end - r.start) / size, marks: marks };
    });
    if (out.length <= MAX_ROWS) return out;
    let spare = MAX_ROWS - out.filter(function (r) { return r.marks.length; }).length;
    return out.filter(function (r) { return r.marks.length || spare-- > 0; });
  }

  // A tick is remembered by a short code worked out from the answer, the kind of flag and the flagged
  // words. The words themselves aren't saved, and can't be read back from the code.
  function key(answer, type, quote) {
    const s = [answer, type, quote].map(function (x) { return String(x || '').replace(/\s+/g, ' ').trim(); }).join('|');
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  // The address of an ordinary web search for a reference an answer names, or '' when there must be no
  // link: only references and case names can be looked up this way, and never words that hold a
  // placeholder or one of the person's own details. privateWords: details Shield hid, and the names list.
  // Nothing is sent until the person presses the link.
  const SEARCHABLE = ['citation', 'casename'];
  function searchUrl(type, quote, privateWords) {
    const q = String(quote || '').replace(/\s+/g, ' ').trim();
    if (SEARCHABLE.indexOf(type) === -1 || q.length < 4 || /\[?[A-Z][A-Z_]*_\d+\]?/.test(q)) return '';
    const low = q.toLowerCase();
    if ((privateWords || []).some(function (w) { w = String(w || '').replace(/\s+/g, ' ').trim().toLowerCase(); return w.length > 1 && low.indexOf(w) !== -1; })) return '';
    return 'https://www.google.com/search?q=' + encodeURIComponent(q.slice(0, 200));
  }

  /* ---------- Drawing ---------- */

  const CSS = [
    '.rv { --rv-ink: #10302f; --rv-muted: #4d6462; --rv-line: #d5e0de; --rv-soft: #eff5f4; --rv-accent: #0b5f66; --rv-accent-dark: #07454b; --rv-ai: #4b5bab;',
    '  color: var(--rv-ink); container-type: inline-size; }',
    '.rv p { margin: 0; }',
    '.rv button { font: inherit; }',
    '.rv button:focus-visible, .rv summary:focus-visible, .rv input:focus-visible { outline: 2px solid var(--rv-accent); outline-offset: 2px; }',
    // Counts
    '.rv-counts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 10px 0 0; padding: 0; list-style: none; }',
    '.rv-counts li { border: 1px solid var(--rv-line); border-radius: 8px; padding: 6px 8px; background: #fff; }',
    '.rv-counts b { display: block; font-size: 20px; line-height: 1.2; font-weight: 600; }',
    '.rv-counts span { font-size: 13px; color: var(--rv-muted); }',
    '.rv-counts .is-zero b { color: #767370; font-weight: 400; }',
    '.rv-counts .has-strong { background: #ffe9e3; border-color: #b23a1e; }',
    '.rv-counts .has-clear { background: #ffeee2; border-color: #c25e14; }',
    '.rv-counts .has-some { background: #fff8e4; border-color: #a87c12; }',
    '.rv-counts .has-faint { background: #eff5f4; border-color: #8a8478; }',
    // Bars that show the level without colour
    '.rv-bars { display: inline-flex; gap: 2px; align-items: flex-end; height: 10px; margin-right: 5px; }',
    '.rv-bars i { width: 3px; border-radius: 1px; background: currentColor; opacity: .25; }',
    '.rv-bars i:nth-child(1) { height: 4px; } .rv-bars i:nth-child(2) { height: 6px; } .rv-bars i:nth-child(3) { height: 8px; } .rv-bars i:nth-child(4) { height: 10px; }',
    '.rv-bars i.on { opacity: 1; }',
    // Map
    '.rv-map { margin: 10px 0 0; border: 1px solid var(--rv-line); border-radius: 8px; background: var(--rv-soft); padding: 8px 10px 10px; }',
    '.rv-map-title { font-size: 13px; color: var(--rv-muted); }',
    '.rv-rows { margin-top: 6px; display: grid; gap: 5px; }',
    '.rv-line { position: relative; height: 16px; }',
    '.rv-line::before { content: ""; position: absolute; left: 0; top: 6px; height: 4px; width: var(--w); border-radius: 2px; background: #d3d0ca; }',
    '.rv-mark { position: absolute; top: 0; left: var(--l); width: max(var(--w), 18px); height: 16px; margin: 0; padding: 0 0 0 4px; border: 1px solid; border-radius: 4px; cursor: pointer; font-size: 11px !important; font-weight: 700 !important; line-height: 14px; text-align: left; color: var(--rv-ink); }',
    '.rv-mark:hover, .rv-mark:focus-visible { z-index: 2; box-shadow: 0 0 0 2px var(--rv-accent); }',
    '.rv .rv-mark.is-ticked { background: #fff; border-style: dashed; }',
    // Progress
    '.rv-progress { display: flex; align-items: center; gap: 10px; margin: 10px 0 0 !important; font-size: 13px; }',
    '.rv-progress progress { flex: 1; height: 8px; appearance: none; border: 0; border-radius: 4px; overflow: hidden; background: #d5e0de; accent-color: var(--rv-accent); }',
    '.rv-progress progress::-webkit-progress-bar { background: #d5e0de; }',
    '.rv-progress progress::-webkit-progress-value { background: var(--rv-accent); }',
    // Levels
    '.rv .lvl-strong { background: #ffd6cc; border: 1px solid #b23a1e; }',
    '.rv .lvl-clear { background: #ffe2cf; border: 1px solid #c25e14; }',
    '.rv .lvl-some { background: #fff1c9; border: 1px solid #a87c12; }',
    '.rv .lvl-faint { background: #eceae5; border: 1px solid #8a8478; }',
    // Cards
    '.rv-list { list-style: none; margin: 10px 0 0 !important; padding: 0; display: grid; gap: 8px; }',
    '.rv-item { border: 1px solid var(--rv-line); border-radius: 8px; background: #fff; padding: 10px 12px; }',
    '.rv-item.is-ticked { background: var(--rv-soft); }',
    '.rv-head { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }',
    '.rv-n { flex: none; min-width: 20px; height: 20px; border-radius: 5px; font-size: 13px; font-weight: 700; line-height: 18px; text-align: center; }',
    '.rv-badge { display: inline-flex; align-items: center; font-size: 13px; font-weight: 600; border-radius: 999px; padding: 1px 9px; white-space: nowrap; }',
    '.rv-src { font-size: 13px; font-weight: 600; color: var(--rv-ai); background: #eef0f8; border: 1px solid #c9cee8; border-radius: 999px; padding: 1px 8px; }',
    '.rv-tick { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; min-height: 24px; font-size: 13px; cursor: pointer; }',
    '.rv-tick input { width: 18px; height: 18px; margin: 0; accent-color: var(--rv-accent); cursor: pointer; }',
    '.rv-title { display: block; margin-top: 6px; font-weight: 600; }',
    '.rv-quote { display: block; margin-top: 4px; background: none; border: 0; padding: 0; color: var(--rv-muted); text-align: left; cursor: pointer; text-decoration: underline; text-decoration-color: #a5a19a; text-underline-offset: 3px; overflow-wrap: anywhere; }',
    '.rv-quote:hover { color: var(--rv-ink); }',
    '.rv-quote[disabled] { cursor: default; text-decoration: none; }',
    '.rv-why { margin-top: 6px !important; }',
    '.rv-more { margin-top: 6px; font-size: 13px; }',
    '.rv-more summary { cursor: pointer; color: var(--rv-accent-dark); font-weight: 600; min-height: 24px; }',
    '.rv-more p { margin-top: 4px; }',
    '.rv-more dl { margin: 6px 0 0; display: grid; gap: 4px; } .rv-more dt { font-weight: 600; } .rv-more dd { margin: 0; }',
    '.rv-note { margin-top: 6px !important; font-size: 13px; color: var(--rv-muted); }',
    '.rv-acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }',
    '.rv-btn { min-height: 28px; font-size: 13px !important; border: 1px solid #a5a19a; background: #fff; color: var(--rv-ink); border-radius: 999px; padding: 2px 12px; cursor: pointer; }',
    '.rv-btn:hover { background: var(--rv-soft); }',
    '.rv-btn[aria-pressed="true"] { background: var(--rv-accent); border-color: var(--rv-accent); color: #fff; }',
    'a.rv-btn { display: inline-flex; align-items: center; text-decoration: none; }',
    '.rv a:focus-visible { outline: 2px solid var(--rv-accent); outline-offset: 2px; }',
    '.rv-btn.quiet { border-color: transparent; color: var(--rv-muted); text-decoration: underline; padding: 2px 6px; }',
    '.rv-btn.ask { border-color: var(--rv-ai); color: var(--rv-ai); font-weight: 600; }',
    '.rv-link { background: none; border: 0; padding: 0; color: var(--rv-accent-dark); text-decoration: underline; cursor: pointer; }',
    // Side by side when there's room (under an answer, and in Claude's app)
    '@container (min-width: 560px) { .rv-counts span, .rv-map-title, .rv-badge, .rv-src, .rv-note, .rv-more, .rv-tick, .rv-progress { font-size: 14px; } .rv-btn { font-size: 14px !important; } .rv-top { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; align-items: stretch; } .rv-counts { grid-template-columns: 1fr 1fr; grid-auto-rows: 1fr; } .rv-counts li { display: flex; flex-direction: column; justify-content: center; } .rv-counts b { font-size: 26px; } .rv-progress { grid-column: 1 / -1; } }',
    '@media (forced-colors: active) { .rv-mark, .rv-badge, .rv-n { border: 1px solid; } .rv-bars i { forced-color-adjust: none; background: CanvasText; } }',
  ].join('\n');

  function make(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(cls, text, onClick) {
    const b = make('button', cls, text);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function bars(level) {
    const b = make('span', 'rv-bars');
    b.setAttribute('aria-hidden', 'true');
    for (let i = 1; i <= 4; i++) b.appendChild(make('i', i <= F.LEVELS[level].rank ? 'on' : ''));
    return b;
  }

  // o: { rows: from layout(), flags: [{ n, level, title, ticked }], onPick(n) }
  // The counts, the map and the progress line. n is the number shown on the card, starting at 1.
  function top(o) {
    const box = make('div', 'rv-top');
    const counts = make('ul', 'rv-counts');
    F.ORDER.slice().reverse().forEach(function (level) {
      const n = o.flags.filter(function (f) { return f.level === level; }).length;
      const li = make('li', n ? 'has-' + level : 'is-zero');
      const label = make('span');
      label.append(bars(level), F.LEVELS[level].label + (n === 1 ? '' : 's'));
      li.append(make('b', null, String(n)), label);
      counts.appendChild(li);
    });
    box.appendChild(counts);

    if (o.rows && o.rows.length) {
      const map = make('div', 'rv-map');
      map.setAttribute('role', 'group');
      map.setAttribute('aria-label', 'Answer map: where each flag sits in the answer');
      map.appendChild(make('p', 'rv-map-title', 'Answer map: where the flags are'));
      const rows = make('div', 'rv-rows');
      const named = {};
      o.rows.forEach(function (r) {
        const line = make('div', 'rv-line');
        line.style.setProperty('--w', Math.max(2, r.w * 100) + '%');
        r.marks.forEach(function (m) {
          const f = o.flags.find(function (x) { return x.n === m.n; });
          if (!f) return;
          const b = button('rv-mark lvl-' + f.level + (f.ticked ? ' is-ticked' : ''), m.first ? String(f.n) : '', function () { if (o.onPick) o.onPick(f.n); });
          b.style.setProperty('--l', 'min(' + (m.l * 100) + '%, calc(100% - 18px))');
          b.style.setProperty('--w', (m.w * 100) + '%');
          b.title = f.n + '. ' + F.LEVELS[f.level].label + ': ' + f.title;
          b.setAttribute('aria-label', 'Flag ' + f.n + ', ' + F.LEVELS[f.level].label + ': ' + f.title);
          // One stop per flag for the keyboard and screen readers, even when it covers several rows.
          if (named[f.n]) { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); } else b.dataset.k = 'map-' + f.n;
          named[f.n] = true;
          line.appendChild(b);
        });
        rows.appendChild(line);
      });
      map.appendChild(rows);
      box.appendChild(map);
    }

    const done = o.flags.filter(function (f) { return f.ticked; }).length;
    const line = make('p', 'rv-progress');
    const bar = make('progress');
    bar.max = o.flags.length;
    bar.value = done;
    bar.setAttribute('aria-hidden', 'true');
    line.append(make('span', null, done + ' of ' + o.flags.length + ' checked'), bar);
    box.appendChild(line);
    return box;
  }

  // One flag's card. o: { n, level, title, type, source (a badge such as "Second opinion"), quote, count,
  //   onQuote, quoteTitle, reasons: [{ title, lead, reason }], note, onUndo, rated, onRate, onDismiss,
  //   ask, askTitle, onAsk, status, ticked, onTick, open, onOpen, search (from searchUrl), onSearch(url) }
  function item(o) {
    const li = make('li', 'rv-item' + (o.ticked ? ' is-ticked' : ''));
    li.dataset.n = o.n;
    const head = make('div', 'rv-head');
    const badge = make('span', 'rv-badge lvl-' + o.level);
    badge.append(bars(o.level), F.LEVELS[o.level].label);
    const num = make('span', 'rv-n lvl-' + o.level, String(o.n));
    num.setAttribute('aria-hidden', 'true');
    head.append(num, badge);
    if (o.source) head.appendChild(make('span', 'rv-src', o.source));
    if (o.onTick) {
      const tick = make('label', 'rv-tick');
      const box = make('input');
      box.type = 'checkbox';
      box.checked = !!o.ticked;
      box.dataset.k = 'tick-' + o.n;
      box.setAttribute('aria-label', 'Checked: flag ' + o.n + ', ' + o.title);
      box.addEventListener('change', function () { o.onTick(box.checked); });
      tick.append(box, 'Checked');
      head.appendChild(tick);
    }
    li.append(head, make('strong', 'rv-title', o.title));

    if (!o.quote) li.appendChild(make('p', 'rv-note', 'About the whole answer.'));
    else {
      const text = '“' + o.quote + '”' + (o.count > 1 ? ' (appears ' + o.count + ' times)' : '');
      if (o.onQuote) {
        const q = button('rv-quote', text, o.onQuote);
        q.title = o.quoteTitle || 'Show this part of the answer';
        q.dataset.k = 'quote-' + o.n;
        li.appendChild(q);
      } else li.appendChild(make('p', 'rv-quote', text)).style.cssText = 'cursor:default;text-decoration:none';
    }
    (o.reasons || []).forEach(function (r) {
      const why = make('p', 'rv-why');
      if (r.title && o.reasons.length > 1) why.append(make('span', 'rv-note', r.title + ': '));
      why.append(make('strong', null, r.lead.trim() + ' '), r.reason);
      li.appendChild(why);
    });
    if (o.note) {
      const note = make('p', 'rv-note', o.note + ' ');
      if (o.onUndo) note.appendChild(button('rv-link', 'Undo', function () { o.onUndo(note); }));
      li.appendChild(note);
    }

    const about = F.explain(o.type);
    const more = make('details', 'rv-more');
    more.open = !!o.open;
    const sum = make('summary', null, 'What does this mean?');
    sum.dataset.k = 'more-' + o.n;
    more.append(sum, make('p', null, about.means));
    if (about.fine) more.appendChild(make('p', null, 'When it’s often fine: ' + about.fine));
    if (o.onOpen) more.addEventListener('toggle', function () { o.onOpen(more.open); });
    li.appendChild(more);

    if (o.onRate || o.onDismiss || o.onAsk || o.search) {
      const row = make('div', 'rv-acts');
      if (o.onRate) [['useful', 'Useful'], ['notuseful', 'Not useful']].forEach(function (p) {
        const b = button('rv-btn', p[1], function () { o.onRate(p[0]); });
        b.setAttribute('aria-pressed', o.rated === p[0] ? 'true' : 'false');
        b.dataset.k = p[0] + '-' + o.n;
        row.appendChild(b);
      });
      if (o.search) {
        const a = make('a', 'rv-btn', 'Search for it');
        a.href = o.search;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.title = 'Opens a Google search in a new tab. The quoted words go to Google.';
        a.setAttribute('aria-label', 'Search for it: opens a Google search for the quoted words in a new tab');
        a.dataset.k = 'search-' + o.n;
        if (o.onSearch) a.addEventListener('click', function (e) { e.preventDefault(); o.onSearch(o.search); });
        row.appendChild(a);
      }
      if (o.onAsk) {
        const b = button('rv-btn ask', o.ask || 'Ask the AI', o.onAsk);
        b.title = o.askTitle || 'Puts a follow-up question in the chat box. You press Send.';
        b.dataset.k = 'ask-' + o.n;
        row.appendChild(b);
      }
      if (o.onDismiss) {
        const b = button('rv-btn quiet', 'Dismiss', o.onDismiss);
        b.dataset.k = 'dismiss-' + o.n;
        row.appendChild(b);
      }
      li.appendChild(row);
    }
    if (o.status) { const st = make('p', 'rv-note', o.status); st.setAttribute('role', 'status'); li.appendChild(st); }
    return li;
  }

  // Draw again without losing the keyboard's place. root: the element or shadow root drawn into.
  function keepFocus(root, draw) {
    const doc = root.getRootNode ? root.getRootNode() : document;
    const at = (root.activeElement || doc.activeElement || {});
    const k = at.dataset && at.dataset.k && root.contains(at) ? at.dataset.k : null;
    draw();
    if (!k) return;
    const again = root.querySelector('[data-k="' + k + '"]') || root.querySelector('[data-k^="tick-"], summary');
    if (again) again.focus({ preventScroll: true });
  }
  // Move to a flag's card, for a click on the map.
  function goTo(root, n) {
    const li = root.querySelector('.rv-item[data-n="' + n + '"]');
    if (!li) return;
    li.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const to = li.querySelector('button.rv-quote, input, summary');
    if (to) to.focus({ preventScroll: true });
  }

  return { CSS: CSS, layout: layout, key: key, searchUrl: searchUrl, top: top, item: item, bars: bars, keepFocus: keepFocus, goTo: goTo };
})();
