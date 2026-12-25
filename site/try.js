/*
 * P9 "Try R.O.S.E. Shield": the practice demo.
 * 1. Shows the visitor's rules (saved on P8, or our starting rules).
 * 2. Lets them pick a ready-made example (examples.js) from a group.
 * 3. On "Send": the message goes through the real engine (engine.js) with their rules. As in the
 *    extension, it asks once about names it isn't sure of, payment amounts and health words.
 * 4. The ready-made AI answer goes through the real checks, so the flags are the ones the extension's
 *    own checks would raise. The second opinion isn't part of the demo.
 * 5. A summary lists what was hidden, what was left, and what was flagged.
 */
(function () {
  const saved = ROSE.load();
  const rules = ROSE.activeRules(saved);
  const on = function (id) { return rules.indexOf(id) !== -1; };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const E = window.ROSE_ENGINE;
  const FLAGS = window.ROSE_FLAGS;
  const VIEW = window.ROSE_VIEW;
  const HEALTH = ROSE.HEALTH_NOTE || 'Shield spots common health words and asks before hiding them. It misses some.';
  // Every rule there is, to work out what a switched-off rule would have caught.
  const ALL = ROSE.RULES.map(function (r) { return r.id; });
  document.head.appendChild(document.createElement('style')).textContent = VIEW.CSS;

  const $ = function (id) { return document.getElementById(id); };
  let timers = [];
  function later(fn, ms) { timers.push(setTimeout(fn, reduceMotion ? 0 : ms)); }
  function stopAll() { timers.forEach(clearTimeout); timers = []; }
  function scrollTo(el) { el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); }

  /* ---------- P9.2 The rules in use ---------- */

  $('rules-source').innerHTML = '';
  if (saved && saved.answers) {
    $('rules-source').append('These are the rules from your setup. ');
  } else {
    $('rules-source').append('You are using our starting rules. ');
    const a = document.createElement('a');
    a.href = 'get-started.html';
    a.textContent = 'Answer a few questions';
    $('rules-source').append(a, ' to get rules that fit you. ');
  }
  const change = document.createElement('a');
  change.href = 'setup.html';
  change.textContent = 'Change my rules';
  if (saved && saved.answers) $('rules-source').append(change);

  ROSE.RULES.forEach(function (r) {
    if (r.side !== 'out' || !on(r.id)) return;
    const li = document.createElement('li');
    li.textContent = r.text;
    $('use-out').appendChild(li);
  });
  // Flag rules are shown per family, e.g. "Sources: 6 of 6 flag types on".
  Object.keys(FLAGS.FAMILIES).forEach(function (fam) {
    const ids = FLAGS.IDS.filter(function (id) { return FLAGS.TYPES[id].family === fam; });
    const count = ids.filter(on).length;
    if (!count) return;
    const li = document.createElement('li');
    li.textContent = FLAGS.FAMILIES[fam].label + ': ' + count + ' of ' + ids.length + ' flag types on';
    $('use-in').appendChild(li);
  });
  ['use-out', 'use-in'].forEach(function (id) {
    if (!$(id).children.length) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'No rules switched on.';
      $(id).appendChild(li);
    }
  });

  /* ---------- P9.3 Pick an example ---------- */

  // The group that fits the quiz answers. Without answers, "Everyday".
  const FOR_BUSINESS = { law: 'law', accounting: 'accounting', consulting: 'consulting', financial: 'financial', therapy: 'therapy',
    health: 'health', education: 'student', trades: 'shop', hr: 'hr', property: 'design', engineering: 'design', media: 'writing' };
  function startGroup() {
    const a = saved && saved.answers;
    if (!a || a.for === 'personal') return 'everyday';
    return FOR_BUSINESS[a.business] || 'other';
  }

  const select = $('business-select');
  ROSE_GROUPS.forEach(function (g) {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.label;
    select.appendChild(opt);
  });
  select.value = startGroup();
  function group() { return ROSE_GROUPS.find(function (g) { return g.id === select.value; }); }

  function showExampleChoices() {
    const box = $('example-chips');
    box.innerHTML = '';
    group().examples.forEach(function (ex, i) {
      const label = document.createElement('label');
      label.className = 'chip';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'example';
      input.value = i;
      input.checked = i === 0;
      input.addEventListener('change', function () { loadExample(ex); });
      const span = document.createElement('span');
      span.textContent = ex.title;
      label.append(input, span);
      box.appendChild(label);
    });
    loadExample(group().examples[0]);
  }
  select.addEventListener('change', showExampleChoices);

  /* ---------- Running the real engine ---------- */

  let example = null;
  let vault = null;
  let choices = {};     // nameChoice, amountChoice, healthChoice, notNames and sendWords, as the visitor answers
  const always = {};    // "Always do this" answers, for this demo only: { names: 'hide', amounts: 'send', ... }
  let result = null;    // what protect() returned

  function protect(ruleIds, v, more) {
    return E.protect(example.message, Object.assign({ rules: ruleIds, terms: example.terms || [], notNames: [], vault: v }, more));
  }
  // Everything Shield would hide with these rules, if every question were answered "Hide".
  function spotted(ruleIds) { return protect(ruleIds, new E.Vault(), { nameChoice: 'hide', amountChoice: 'hide', healthChoice: 'hide' }).hidden; }

  // Put text in an element, with every one of these words wrapped in a tag.
  function fill(el, text, words, tag, cls) {
    const found = [];
    words.forEach(function (w) {
      for (let i = text.indexOf(w); i !== -1; i = text.indexOf(w, i + w.length)) found.push({ start: i, end: i + w.length });
    });
    found.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    el.textContent = '';
    let at = 0;
    found.forEach(function (f) {
      if (f.start < at) return;
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      n.textContent = text.slice(f.start, f.end);
      el.append(text.slice(at, f.start), n);
      at = f.end;
    });
    el.append(text.slice(at));
  }

  function unique(items) { return items.filter(function (x, i) { return items.indexOf(x) === i; }); }
  function values(list) { return unique(list.map(function (x) { return x.value; })); }
  function listText(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  /* ---------- Reset and load ---------- */

  function loadExample(ex) {
    stopAll();
    hideTip();
    example = ex;
    vault = new E.Vault();
    choices = {};
    result = null;
    fill($('message-text'), ex.message, values(spotted(rules)), 'u');
    $('list-note').hidden = !ex.terms;
    $('list-note').textContent = ex.terms ? 'For this example, “' + ex.terms.join('”, “') + '” is on your own list of names and terms to always hide.' : '';
    $('health-note').hidden = !ex.health;
    $('health-note').textContent = ex.health ? HEALTH : '';
    ['out-section', 'in-section', 'done-section', 'warn', 'out-stage', 'reply-box', 'panel'].forEach(function (id) { $(id).hidden = true; });
    $('typing').classList.remove('show');
    $('out-note').textContent = '';
    $('in-note').textContent = '';
    $('send').disabled = false;
  }

  /* ---------- P9.5 Send ---------- */

  $('send').addEventListener('click', function () {
    $('send').disabled = true;
    $('out-section').hidden = false;
    step();
    scrollTo($('out-section'));
  });

  // The three kinds of thing Shield asks about. ask: on a finding; kind: in "Always do this".
  const ASKS = {
    name: { kind: 'names', choice: 'nameChoice', title: 'Names it spotted', always: 'names', canSend: false },
    health: { kind: 'health', choice: 'healthChoice', title: 'Health details', always: 'health details', canSend: true },
    amount: { kind: 'amounts', choice: 'amountChoice', title: 'Payment amounts', always: 'payment amounts', canSend: true },
  };

  function tickRow(label, checked) {
    const wrap = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = checked;
    wrap.append(box, label);
    return { wrap: wrap, box: box };
  }

  // One question for the whole message, as in the extension; or send if there is nothing to ask.
  function step() {
    Object.keys(ASKS).forEach(function (ask) {
      const a = ASKS[ask];
      if (always[a.kind]) choices[a.choice] = always[a.kind];
    });
    const r = protect(rules, vault, choices);
    if (r.status !== 'needs-choice') { result = r; send(); return; }

    // Every finding to ask about, once each.
    const items = [];
    r.warned.forEach(function (w) {
      if (!ASKS[w.ask] || choices[ASKS[w.ask].choice]) return;
      if (!items.some(function (x) { return x.text === w.text && x.ask === w.ask; })) items.push({ text: w.text, ask: w.ask, word: w.of || w.text });
    });

    $('warn-title').textContent = items.length === 1 ? 'Hide this before you send?' : 'Hide these before you send?';
    const list = $('warn-list');
    list.textContent = '';
    const boxes = {};
    Object.keys(ASKS).forEach(function (ask) {
      const a = ASKS[ask];
      const mine = items.filter(function (x) { return x.ask === ask; });
      if (!mine.length) return;
      const group = document.createElement('fieldset');
      group.className = 'ask-kind';
      const legend = document.createElement('legend');
      legend.textContent = a.title;
      group.appendChild(legend);
      const all = tickRow('Always do this for ' + a.always, false);
      // "Always" needs one clear answer for the whole kind. Names can be always hidden, not always sent.
      function settle() {
        const n = mine.filter(function (x) { return x.box.checked; }).length;
        all.box.disabled = n < mine.length && (n > 0 || !a.canSend);
        if (all.box.disabled) all.box.checked = false;
      }
      mine.forEach(function (x) {
        const line = document.createElement('div');
        line.className = 'ask-row';
        const row = tickRow(x.text, true);
        x.box = row.box;
        x.box.addEventListener('change', settle);
        line.appendChild(row.wrap);
        if (ask === 'name') {
          const not = document.createElement('button');
          not.type = 'button';
          not.className = 'choice ask-not';
          not.textContent = 'It’s not a name';
          not.setAttribute('aria-label', x.text + ' is not a name');
          not.addEventListener('click', function () {
            choices.notNames = (choices.notNames || []).concat(x.text);
            $('warn').hidden = true;
            step();
          });
          line.appendChild(not);
        }
        group.appendChild(line);
      });
      group.appendChild(all.wrap);
      boxes[ask] = all.box;
      list.appendChild(group);
    });

    const answer = function (hideTicked) {
      return function () {
        Object.keys(boxes).forEach(function (ask) {
          const a = ASKS[ask];
          const mine = items.filter(function (x) { return x.ask === ask; });
          const off = mine.filter(function (x) { return !hideTicked || !x.box.checked; });
          const choice = off.length === mine.length ? 'send' : 'hide';
          choices[a.choice] = choice;
          if (choice === 'hide') choices.sendWords = (choices.sendWords || []).concat(off.map(function (x) { return x.word; }));
          if (boxes[ask].checked) always[a.kind] = choice;
        });
        $('warn').hidden = true;
        step();
      };
    };
    $('warn-hide').onclick = answer(true);
    $('warn-send').onclick = answer(false);
    $('warn').hidden = false;
    $('warn').focus({ preventScroll: true });
  }

  // The finished message goes in at once, so this box never shows a detail that is about to be hidden.
  function send() {
    const n = result.hidden.length;
    fill($('out-text'), result.safeText, unique(result.hidden.map(function (h) { return h.placeholder; })), 'span', 'token ph');
    $('out-stage').hidden = false;
    $('out-note').textContent = (n
      ? (n === 1 ? '1 detail was swapped for a placeholder' : n + ' details were swapped for placeholders') + ' (a stand-in such as [NAME_1]). This is all the AI sees.'
      : 'Nothing was hidden. The AI sees the message as written.') +
      ' In the extension, you read this and press Send again.';
    later(showReply, 900);
  }

  /* ---------- P9.6 The AI's answer ---------- */

  function check(flagOn) {
    // The AI only ever had the placeholders, so its answer uses them. check() puts the details back.
    return E.check(vault.hideKnown(example.reply), { vault: vault, userMessage: example.message, flagOn: flagOn });
  }

  function showReply() {
    $('in-section').hidden = false;
    scrollTo($('in-section'));
    $('typing').classList.add('show');
    later(function () {
      $('typing').classList.remove('show');
      const found = check(on);
      const marks = drawReply(found);
      $('reply-box').hidden = false;
      marks.forEach(function (m, i) { later(function () { m.classList.add('on'); }, 300 + i * 350); });
      $('in-note').textContent = (result.hidden.length && found.restoredCount ? 'Your details are back, on your screen only. ' : '') +
        (found.flags.length
          ? FLAGS.countLine(found.flags.map(function (f) { return f.level; })) + ' The list below explains each one.'
          : 'No flags on this answer. That doesn’t mean it has been checked: look at anything you’ll rely on.');
      showPanel(found);
      showSummary(found);
    }, 1100);
  }

  function drawReply(found) {
    const box = $('reply-text');
    const spans = [];
    found.flags.forEach(function (f) {
      if (f.start >= 0) [f].concat(f.also).forEach(function (s) { spans.push({ start: s.start, end: s.end, f: f }); });
    });
    spans.sort(function (a, b) { return a.start - b.start; });
    box.textContent = '';
    let at = 0;
    const marks = spans.map(function (s) {
      const span = document.createElement('span');
      span.className = 'flag-mark lvl-' + s.f.level;
      span.textContent = found.text.slice(s.start, s.end);
      span.tabIndex = 0;
      span.setAttribute('role', 'button');
      span.setAttribute('aria-label', span.textContent + ' Flag: ' + s.f.parts.map(function (p) {
        return FLAGS.TYPES[p.id].label + '. ' + FLAGS.lead(p.id, p.level) + p.reason;
      }).join(' '));
      wireFlag(span, s.f.parts);
      box.append(found.text.slice(at, s.start), span);
      at = s.end;
      return span;
    });
    box.append(found.text.slice(at));
    return marks;
  }

  /* ---------- The map and checklist, as in the real panel ---------- */

  function showPanel(found) {
    const panel = $('panel');
    panel.hidden = !found.flags.length;
    if (!found.flags.length) return;
    const list = found.flags.map(function (f, i) {
      return { f: f, n: i + 1, start: f.start, end: f.end, also: f.also, level: f.level, title: FLAGS.TYPES[f.parts[0].id].label, ticked: false };
    });
    const rows = VIEW.layout(found.text, list);
    (function draw() {
      VIEW.keepFocus(panel, function () {
        panel.textContent = '';
        panel.appendChild(VIEW.top({ rows: rows, flags: list, onPick: function (n) { VIEW.goTo(panel, n); } }));
        const ol = document.createElement('ol');
        ol.className = 'rv-list';
        list.forEach(function (x) {
          ol.appendChild(VIEW.item({
            n: x.n, level: x.level, title: x.title, type: x.f.parts[0].id, quote: x.f.text.trim(), count: x.f.count,
            reasons: x.f.parts.map(function (p) { return { title: FLAGS.TYPES[p.id].label, lead: FLAGS.lead(p.id, p.level), reason: p.reason }; }),
            open: x.open, onOpen: function (v) { x.open = v; },
            ticked: x.ticked, onTick: function (v) { x.ticked = v; draw(); },
          }));
        });
        panel.appendChild(ol);
      });
    })();
  }

  /* ---------- Flag explanations ---------- */

  const stage = $('in-stage');
  const tip = $('tip');
  let pinned = null;

  function placeTip(mark) {
    const box = stage.getBoundingClientRect();
    const lines = mark.getClientRects();
    const last = lines[lines.length - 1];
    let left = last.left - box.left;
    left = Math.max(8, Math.min(left, box.width - tip.offsetWidth - 8));
    tip.style.left = left + 'px';
    tip.style.top = (last.bottom - box.top + 8) + 'px';
  }
  function showTip(mark, parts) {
    stage.querySelectorAll('.flag-mark').forEach(function (m) { m.classList.toggle('active', m === mark); });
    FLAGS.fillTip(tip, parts);
    tip.hidden = false;
    placeTip(mark);
  }
  function hideTip() {
    tip.hidden = true;
    pinned = null;
    stage.querySelectorAll('.flag-mark').forEach(function (m) { m.classList.remove('active'); });
  }
  function wireFlag(mark, parts) {
    mark.addEventListener('mouseenter', function () { if (!pinned) showTip(mark, parts); });
    mark.addEventListener('mouseleave', function () { if (!pinned) hideTip(); });
    mark.addEventListener('focus', function () { showTip(mark, parts); });
    mark.addEventListener('blur', function () { if (pinned !== mark) hideTip(); });
    mark.addEventListener('click', function (e) {
      e.stopPropagation();
      if (pinned === mark) { hideTip(); return; }
      pinned = mark;
      showTip(mark, parts);
    });
    mark.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mark.click(); }
    });
  }
  document.addEventListener('click', function () { if (pinned) hideTip(); });
  window.addEventListener('resize', function () {
    const open = stage.querySelector('.flag-mark.active');
    if (open && !tip.hidden) placeTip(open);
  });

  /* ---------- P9.7 Summary ---------- */

  function showSummary(found) {
    const list = $('did-list');
    list.innerHTML = '';
    function item(strong, text) {
      const li = document.createElement('li');
      const b = document.createElement('strong');
      b.textContent = strong;
      li.append(b, ' ', text);
      list.appendChild(li);
    }
    function named(x) { return E.KINDS[x.kind].label + ' (' + x.value + ')'; }
    const hid = unique(result.hidden.map(named));
    if (hid.length) item('Hidden before sending:', listText(hid) + '.');
    const asWritten = values(result.sentAsWritten);
    if (asWritten.length) item('Sent as written, as you chose:', listText(asWritten) + '.');
    // What a switched-off rule would have caught.
    const kept = values(result.hidden).concat(asWritten);
    const off = unique(spotted(ALL).filter(function (x) { return kept.indexOf(x.value) === -1; }).map(named));
    if (off.length) item('Sent as written, because the rule is off:', listText(off) + '.');
    if (example.health) item('Health words:', HEALTH);
    function types(res) {
      const out = [];
      res.flags.forEach(function (f) { f.parts.forEach(function (p) { out.push(p.id); }); });
      return unique(out);
    }
    function summaries(ids) { return listText(ids.map(function (id) { return FLAGS.TYPES[id].summary; })); }
    const flagged = types(found);
    if (flagged.length) item('Flagged in the answer:', summaries(flagged) + '.');
    const missed = types(check(function () { return true; })).filter(function (id) { return !on(id); });
    if (missed.length) item('Not flagged, because the rule is off:', summaries(missed) + '.');
    item('The AI only saw', 'the message in step 3.');
    $('done-section').hidden = false;
  }

  $('again').addEventListener('click', function () {
    const chips = Array.from(document.querySelectorAll('#example-chips input'));
    const current = chips.findIndex(function (c) { return c.checked; });
    const next = chips[(current + 1) % chips.length];
    next.checked = true;
    loadExample(group().examples[Number(next.value)]);
    scrollTo($('pick-h'));
  });

  showExampleChoices();
})();
