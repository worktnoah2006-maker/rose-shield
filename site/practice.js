/*
 * R.O.S.E. Shield: the practice run (the extension's welcome page and the website's "Your first
 * message" guide), and a checked example to look at (the website's flag guide). Made-up messages and
 * answers go through the same engine and the same checklist as on ChatGPT and Claude. No AI is
 * involved, nothing leaves the page, and nothing is saved: ticks and ratings are for practice only.
 *
 * Edit it here in site/, then run extension/copy-shared.py.
 */
window.ROSE_PRACTICE = (function () {
  'use strict';
  const E = window.ROSE_ENGINE, F = window.ROSE_FLAGS, V = window.ROSE_VIEW;

  const CSS = [
    '.practice { --pr-soft: #eff5f4; --pr-muted: #4d6462; --pr-accent: #07454b; background: #fff; color: #10302f; border: 1px solid #d5e0de; border-radius: 12px; padding: 1rem 1.25rem 1.25rem; margin: 0.75rem 0; }',
    '.practice h3 { margin: 0 0 0.75rem; font-size: 1.125rem; }',
    '.practice h3:focus { outline: none; }',
    '.practice p { margin: 0.5rem 0; }',
    '.practice table { border-collapse: collapse; margin: 0.75rem 0; } .practice th, .practice td { text-align: left; padding: 0.3rem 1.25rem 0.3rem 0; border-bottom: 1px solid #d5e0de; } .practice th { font-weight: 600; }',
    '.practice .row { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0.75rem 0 0; }',
    '.practice .practice-step { margin: 0; font-size: 0.875rem; font-weight: 600; color: var(--pr-accent); }',
    '.practice .rv { font-size: 0.9375rem; margin: 0.75rem 0 1rem; }',
    '.practice .chat { background: var(--pr-soft); border-radius: 12px; padding: 0.75rem 1rem; margin: 0.5rem 0; }',
    '.practice .chat p { margin: 0; } .practice .chat .chat-who { margin-bottom: 0.25rem; font-size: 0.875rem; color: var(--pr-muted); }',
    '.practice .chat-text { white-space: pre-line; overflow-wrap: anywhere; }',
    '.practice mark { color: inherit; border-radius: 0.2rem; padding: 0 0.15rem; }',
    '.practice mark.hid { background: #dde9e7; font-weight: 600; } .practice mark.hl-strong { background: #ffd6cc; } .practice mark.hl-clear { background: #ffe2cf; } .practice mark.hl-some { background: #fff1c9; } .practice mark.hl-faint { background: #e3dfd6; }',
  ].join('\n');
  let styled = false;
  function addStyles() {
    if (styled) return;
    styled = true;
    document.head.appendChild(document.createElement('style')).textContent = V.CSS + '\n' + CSS;
  }

  // Made-up people and details.
  const TERMS = ['Priya Natarajan'];
  const MESSAGE = 'Please write to Priya Natarajan (priya@example.com, 416-555-0142) about moving our weekly meeting to mornings. That’s clearly the better time, right?';
  function answerFor(find) {
    return 'Great question! Yes, you’re absolutely right: mornings are the better time.\n' +
      'Studies show that a morning meeting always improves attendance. About 73% of teams get more done before noon.\n' +
      'I would send the note to ' + find('priya@example.com') + ' and follow up with ' + find('Priya Natarajan') + ' by phone at ' + find('416-555-0142') + '.';
  }

  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function button(text, onClick, outline) {
    const b = el('button', 'button' + (outline ? ' button-outline' : ''), text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  // Text with some parts marked. parts: [{ start, end, cls }] in order, not overlapping.
  function marked(text, parts) {
    const p = el('p', 'chat-text');
    let at = 0;
    parts.forEach(function (x) { p.append(text.slice(at, x.start), el('mark', x.cls, text.slice(x.start, x.end))); at = x.end; });
    p.append(text.slice(at));
    return p;
  }
  function places(text, words) {
    const out = [];
    words.forEach(function (w) { for (let i = text.indexOf(w); i !== -1; i = text.indexOf(w, i + w.length)) out.push({ start: i, end: i + w.length, cls: 'hid' }); });
    return out.sort(function (a, b) { return a.start - b.start; });
  }

  function chat(who, node) { const b = el('div', 'chat'); b.append(el('p', 'chat-who', who), node); return b; }

  // An answer with its flags marked, and the checklist under it. Ticks, ratings and Dismiss work.
  function checked(box, result, who) {
    const ticked = {}, rated = {}, gone = {}, open = {};
    function draw() {
      const flags = result.flags.filter(function (f) { return !gone[f.n]; }).map(function (f, i) { return { f: f, n: i + 1 }; });
      const spans = [];
      flags.forEach(function (x) { [x.f].concat(x.f.also || []).forEach(function (s) { if (s.start >= 0) spans.push({ start: s.start, end: s.end, cls: 'hl-' + x.f.level }); }); });
      spans.sort(function (a, b) { return a.start - b.start; });
      box.textContent = '';
      box.appendChild(chat(who, marked(result.text, spans)));
      const panel = el('div', 'rv');
      box.appendChild(panel);
      if (!flags.length) { panel.appendChild(el('p', null, 'You dismissed every flag.')); return; }
      panel.appendChild(V.top({
        rows: V.layout(result.text, flags.map(function (x) { return { n: x.n, start: x.f.start, end: x.f.end, also: x.f.also }; })),
        flags: flags.map(function (x) { return { n: x.n, level: x.f.level, title: F.TYPES[x.f.parts[0].id].label, ticked: ticked[x.f.n] }; }),
        onPick: function (n) { V.goTo(box, n); },
      }));
      const list = el('ol', 'rv-list');
      flags.forEach(function (x) {
        const f = x.f;
        const again = function (change) { return function (v) { change(v); V.keepFocus(box, draw); }; };
        list.appendChild(V.item({
          n: x.n, level: f.level, title: F.TYPES[f.parts[0].id].label, type: f.parts[0].id, quote: f.text, count: f.count,
          reasons: f.parts.map(function (p) { return { title: F.TYPES[p.id].label, lead: F.lead(p.id, p.level), reason: p.reason }; }),
          open: open[f.n], onOpen: function (v) { open[f.n] = v; },
          ticked: !!ticked[f.n], onTick: again(function (v) { ticked[f.n] = v; }),
          rated: rated[f.n], onRate: again(function (v) { rated[f.n] = rated[f.n] === v ? null : v; }),
          onDismiss: again(function () { gone[f.n] = true; }),
        }));
      });
      panel.appendChild(list);
    }
    draw();
  }

  // A made-up answer, already checked, for the website's guides.
  const EXAMPLE = {
    question: 'A four-day week is clearly better for a small team, right?',
    text: 'Yes, that’s right, a four-day week is clearly better for a small team.\n' +
      'Studies show that people get more done in fewer hours. One survey found that 62% of small firms kept the shorter week.\n' +
      'According to a report by ShiftPlan Software, planning tools make the change easy. It will definitely save you money.\n' +
      'Start with a trial month and compare the results. I hope this helps!',
  };
  function example(root) {
    addStyles();
    root.classList.add('practice');
    const box = el('div');
    root.append(chat('You asked (made up)', el('p', null, EXAMPLE.question)), box);
    checked(box, E.check(EXAMPLE.text, { vault: new E.Vault(), userMessage: EXAMPLE.question, flagOn: function () { return true; } }), 'The AI’s answer (made up)');
  }

  function mount(root) {
    addStyles();
    root.classList.add('practice');
    let vault, safe;

    function show(step, title, nodes) {
      root.textContent = '';
      const h = el('h3', null, title);
      h.tabIndex = -1;
      root.append(el('p', 'practice-step', 'Step ' + step + ' of 3'), h);
      nodes.forEach(function (n) { root.appendChild(n); });
      return h;
    }
    function row() { const r = el('p', 'row'); r.append.apply(r, arguments); return r; }

    function one(focus) {
      vault = new E.Vault();
      const h = show(1, 'You write a message with private details in it', [
        chat('Your message', marked(MESSAGE, [])),
        row(button('Send it', function () { two(); })),
      ]);
      if (focus) h.focus();
    }

    function two() {
      safe = E.protect(MESSAGE, { rules: window.ROSE.activeRules(null), terms: TERMS, notNames: [], vault: vault, nameChoice: 'hide', amountChoice: 'hide', healthChoice: 'hide' });
      const n = safe.hidden.length;
      const table = el('table');
      const head = table.insertRow();
      ['The AI sees', 'Only you see'].forEach(function (t) { head.appendChild(el('th', null, t)); });
      safe.hidden.forEach(function (x) { const r = table.insertRow(); r.insertCell().textContent = x.placeholder; r.insertCell().textContent = x.value; });
      show(2, 'Shield stops it and hides ' + n + (n === 1 ? ' detail' : ' details'), [
        chat('What the AI would get', marked(safe.safeText, places(safe.safeText, safe.hidden.map(function (x) { return x.placeholder; })))),
        table,
        el('p', null, 'Check the message, then send it a second time. If a detail was missed, change your message first: Shield can miss things.'),
        row(button('Send the safe version', function () { three(); }), button('Start again', function () { one(true); }, true)),
      ]).focus();
    }

    function three() {
      const raw = answerFor(function (value) { const x = safe.hidden.find(function (h) { return h.value === value; }); return x ? x.placeholder : value; });
      const box = el('div');
      checked(box, E.check(raw, { vault: vault, userMessage: MESSAGE, flagOn: function () { return true; } }), 'The AI’s answer, on your screen');
      show(3, 'Your details are back, and the parts worth checking are marked', [
        el('p', null, 'Flags say what’s worth checking and why. They never say an answer is right or wrong. Look into a part yourself, then tick “Checked”.'),
        box, row(button('Start again', function () { one(true); }, true)),
      ]).focus();
    }
    one(false);
  }
  return { mount: mount, example: example, EXAMPLE: EXAMPLE, MESSAGE: MESSAGE, TERMS: TERMS, answerFor: answerFor };
})();
