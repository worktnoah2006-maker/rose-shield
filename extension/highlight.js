/*
 * R.O.S.E. Shield second opinion: highlights the parts the AI check flagged, on the page.
 * Like Shield's own highlights, it colours text without changing the page (CSS Custom Highlight API).
 * Quotes are matched ignoring differences in spacing.
 */
window.ROSE_AGENT_HL = window.ROSE_AGENT_HL || (function () {
  'use strict';
  const NAME = 'rose-ai';
  const SKIP = 'script, style, noscript, template, textarea, rose-shield-panel, rose-shield-bar, rose-shield-agent';
  const byKey = new Map();
  const CAN = typeof Highlight === 'function' && window.CSS && CSS.highlights;

  // The text under root with every run of spaces squashed to one, and where each character came from.
  function squashedText(root) {
    const chars = [];
    const where = [];
    let lastSpace = true;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (el && el.closest(SKIP)) continue;
      const v = n.nodeValue;
      for (let i = 0; i < v.length; i++) {
        const space = /\s/.test(v[i]);
        if (space && lastSpace) continue;
        chars.push(space ? ' ' : v[i]);
        where.push({ node: n, offset: i });
        lastSpace = space;
      }
      // A gap between text nodes counts as a space, so words in separate blocks don't run together.
      if (!lastSpace) { chars.push(' '); where.push({ node: n, offset: v.length, gap: true }); lastSpace = true; }
    }
    return { text: chars.join(''), where: where };
  }

  function find(map, quote) {
    const q = String(quote).replace(/\s+/g, ' ').trim();
    if (q.length < 2) return null;
    let at = map.text.indexOf(q);
    let endAt = at + q.length - 1;
    if (at < 0) {
      // Elements next to each other can read with or without a space between them, such as a
      // footnote: the quote may say "agreement.[3]" where the page reads "agreement. [3]".
      // So try again ignoring spaces altogether.
      if (!map.bare) {
        map.bare = { text: '', at: [] };
        for (let i = 0; i < map.text.length; i++) if (map.text[i] !== ' ') { map.bare.text += map.text[i]; map.bare.at.push(i); }
      }
      const bq = q.replace(/ /g, '');
      const k = map.bare.text.indexOf(bq);
      if (k < 0 || !bq) return null;
      at = map.bare.at[k];
      endAt = map.bare.at[k + bq.length - 1];
    }
    const a = map.where[at];
    const b = map.where[endAt];
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.gap ? b.offset : b.offset + 1);
    return r;
  }

  function repaint() {
    if (!CAN) return;
    const h = new Highlight();
    byKey.forEach(function (list) { list.forEach(function (r) { if (r && r.startContainer.isConnected) h.add(r); }); });
    CSS.highlights.set(NAME, h);
  }

  // items: [{ quote }]. Returns, for each item, whether it was found.
  function set(key, root, items) {
    const map = squashedText(root || document.body);
    const ranges = (items || []).map(function (it) { return find(map, it.quote); });
    byKey.set(key, ranges);
    repaint();
    return ranges.map(function (r) { return !!r; });
  }
  function focus(key, i) {
    const r = (byKey.get(key) || [])[i];
    if (!r || !r.startContainer.isConnected) return false;
    const el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (CAN) {
      CSS.highlights.set('rose-focus', new Highlight(r));
      setTimeout(function () { CSS.highlights.delete('rose-focus'); }, 1600);
    }
    return true;
  }
  function clear(key) { byKey.delete(key); repaint(); }

  return { set: set, focus: focus, clear: clear };
})();
