/*
 * P9 "Try R.O.S.E. Shield": the practice demo.
 * 1. Shows the visitor's rules (saved on P8, or our starting rules).
 * 2. Lets them pick a ready-made example (examples.js) for a type of business.
 * 3. On "Send": details covered by a rule fade into placeholders; payment
 *    amounts ask first if the warn rule is on.
 * 4. The ready-made AI answer arrives, placeholders fade back into the real
 *    details, and parts covered by a flag rule light up in their level's colour,
 *    with the flag's name and reason (flag types and levels come from flags.js).
 * 5. A summary lists what was hidden, flagged, or let through because a rule was off.
 * Timings are the millisecond numbers in send() and showReply().
 */
(function () {
  const saved = ROSE.load();
  const rules = ROSE.activeRules(saved);
  const on = function (id) { return rules.indexOf(id) !== -1; };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // How each kind of detail is shown as a placeholder, and named in the summary.
  const PLACEHOLDER = {
    names: 'NAME', ids: 'ID_NUMBER', accounts: 'ACCOUNT', health: 'HEALTH_INFO',
    cases: 'CASE_NUMBER', payments: 'AMOUNT', addresses: 'ADDRESS',
  };
  const DETAIL_NAME = {
    names: 'name', ids: 'ID number', accounts: 'account number', health: 'health detail',
    cases: 'case or file number', payments: 'payment amount', addresses: 'address or phone number',
  };
  const FLAGS = window.ROSE_FLAGS;
  const VIEW = window.ROSE_VIEW;
  document.head.appendChild(document.createElement('style')).textContent = VIEW.CSS;

  const $ = function (id) { return document.getElementById(id); };
  let timers = [];
  function later(fn, ms) { timers.push(setTimeout(fn, reduceMotion ? 0 : ms)); }
  function stopAll() { timers.forEach(clearTimeout); timers = []; }

  /* ---------- P9.2 The rules in use ---------- */

  $('rules-source').innerHTML = '';
  if (saved && saved.answers) {
    $('rules-source').append('These are the rules from your setup. ');
  } else {
    $('rules-source').append('You are using our starting rules. ');
    const a = document.createElement('a');
    a.href = 'get-started.html';
    a.textContent = 'Answer a few questions';
    $('rules-source').append(a, ' to get rules that fit your business. ');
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

  const select = $('business-select');
  Object.keys(ROSE.CHOICES.business).forEach(function (key) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = ROSE.CHOICES.business[key];
    select.appendChild(opt);
  });
  select.value = (saved && saved.answers && saved.answers.business) || 'other';

  let example = null;

  function showExampleChoices() {
    const box = $('example-chips');
    box.innerHTML = '';
    ROSE_EXAMPLES[select.value].forEach(function (ex, i) {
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
    loadExample(ROSE_EXAMPLES[select.value][0]);
  }
  select.addEventListener('change', showExampleChoices);

  /* ---------- Building the text ---------- */

  // Give each distinct detail a numbered placeholder in the extension's style, like [NAME_1].
  function placeholders(ex) {
    const map = {};
    const count = {};
    ex.message.concat(ex.reply).forEach(function (p) {
      if (typeof p !== 'object' || !p.d) return;
      const key = p.d + '|' + p.v;
      if (map[key]) return;
      // A phone number filed under 'addresses' is shown as PHONE, as the extension does.
      const kind = p.d === 'addresses' && /^[\d()+.\s-]+$/.test(p.v) ? 'PHONE' : PLACEHOLDER[p.d];
      count[kind] = (count[kind] || 0) + 1;
      map[key] = '[' + kind + '_' + count[kind] + ']';
    });
    return map;
  }

  function token(p, ph) {
    const span = document.createElement('span');
    span.className = 'token real';
    span.dataset.d = p.d;
    span.dataset.real = p.v;
    span.dataset.ph = ph;
    span.textContent = p.v;
    return span;
  }

  function swap(el, toPlaceholder) {
    el.classList.add('fading');
    later(function () {
      el.textContent = toPlaceholder ? el.dataset.ph : el.dataset.real;
      el.classList.toggle('ph', toPlaceholder);
      el.classList.toggle('real', !toPlaceholder);
      el.classList.remove('fading');
    }, 250);
  }

  /* ---------- Reset and load ---------- */

  let map = {};
  let hidden = {};       // detail key -> true if it was hidden
  let paymentChoice = null;

  function loadExample(ex) {
    stopAll();
    hideTip();
    example = ex;
    map = placeholders(ex);
    hidden = {};
    paymentChoice = null;
    const msg = $('message-text');
    msg.innerHTML = '';
    ex.message.forEach(function (p) {
      msg.append(typeof p === 'string' ? p : token(p, map[p.d + '|' + p.v]));
    });
    ['out-section', 'in-section', 'done-section', 'warn', 'out-stage', 'reply-box', 'panel'].forEach(function (id) { $(id).hidden = true; });
    $('typing').classList.remove('show');
    $('out-note').textContent = '';
    $('in-note').textContent = '';
    document.querySelectorAll('#warn .choice').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); b.disabled = false; });
    $('send').disabled = false;
  }

  /* ---------- P9.5 Send ---------- */

  $('send').addEventListener('click', function () {
    $('send').disabled = true;
    $('out-section').hidden = false;
    const payment = example.message.find(function (p) { return typeof p === 'object' && p.d === 'payments'; });
    if (payment && on('payments')) {
      $('warn-amount').textContent = payment.v;
      $('warn').hidden = false;
      $('out-section').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    } else {
      sendMessage();
    }
  });

  document.querySelectorAll('#warn .choice').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (paymentChoice) return;
      paymentChoice = btn.dataset.choice;
      btn.setAttribute('aria-pressed', 'true');
      document.querySelectorAll('#warn .choice').forEach(function (b) { b.disabled = true; });
      sendMessage();
    });
  });

  function shouldHide(d) {
    if (d === 'payments') return paymentChoice === 'hide';
    return on(d);
  }

  function sendMessage() {
    const out = $('out-text');
    out.innerHTML = '';
    const toHide = [];
    example.message.forEach(function (p) {
      if (typeof p === 'string') { out.append(p); return; }
      const t = token(p, map[p.d + '|' + p.v]);
      out.append(t);
      if (shouldHide(p.d)) { toHide.push(t); hidden[p.d + '|' + p.v] = true; }
    });
    $('out-stage').hidden = false;
    $('out-section').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    toHide.forEach(function (t, i) { later(function () { swap(t, true); }, 600 + i * 600); });
    const doneAt = 600 + toHide.length * 600 + 300;
    later(function () {
      $('out-note').textContent = toHide.length
        ? toHide.length + (toHide.length === 1 ? ' detail was' : ' details were') + ' replaced with placeholders. This is all the AI sees.'
        : 'No details were hidden, because none of your rules cover them. This is all the AI sees.';
      later(showReply, 900);
    }, doneAt);
  }

  /* ---------- P9.6 The AI's answer ---------- */

  function showReply() {
    $('in-section').hidden = false;
    $('in-section').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    $('typing').classList.add('show');
    later(function () {
      $('typing').classList.remove('show');
      const reply = $('reply-text');
      reply.innerHTML = '';
      const restore = [];
      const flags = [];
      example.reply.forEach(function (p) {
        if (typeof p === 'string') { reply.append(p); return; }
        if (p.d) {
          const t = token(p, map[p.d + '|' + p.v]);
          if (hidden[p.d + '|' + p.v]) {
            t.textContent = t.dataset.ph;
            t.className = 'token ph';
            restore.push(t);
          }
          reply.append(t);
          return;
        }
        const span = document.createElement('span');
        span.textContent = p.v;
        if (on(p.f)) {
          span.className = 'flag-mark lvl-' + FLAGS.TYPES[p.f].level;
          span.tabIndex = 0;
          span.setAttribute('role', 'button');
          span.dataset.flag = p.f;
          span.dataset.reason = p.why;
          span.setAttribute('aria-label', p.v + ' Flag: ' + FLAGS.TYPES[p.f].label + '. ' + FLAGS.lead(p.f) + p.why);
          wireFlag(span);
          flags.push(span);
        }
        reply.append(span);
      });
      $('reply-box').hidden = false;
      // Put the real details back, one at a time.
      restore.forEach(function (t, i) { later(function () { swap(t, false); }, 700 + i * 500); });
      let t = 700 + restore.length * 500 + 300;
      // Light up the flagged parts, one at a time.
      flags.forEach(function (f, i) { later(function () { f.classList.add('on'); }, t + i * 450); });
      t += flags.length * 450 + 200;
      later(function () {
        $('in-note').textContent = flags.length
          ? FLAGS.countLine(flags.map(function (f) { return f.dataset.flag; })) + ' The list below explains each one.'
          : 'Nothing was flagged, because none of your flag rules apply to this answer.';
        showPanel(flags);
        showSummary(restore.length, flags.length);
      }, t);
    }, 1300);
  }

  /* ---------- The map and checklist, as in the real panel ---------- */

  function showPanel(marks) {
    const panel = $('panel');
    panel.hidden = !marks.length;
    if (!marks.length) return;
    // Where each flag sits in the answer, strongest first, as in the extension.
    const box = $('reply-text');
    const list = marks.map(function (m) {
      const r = document.createRange();
      r.setStart(box, 0);
      r.setEndBefore(m);
      const start = r.toString().length;
      return { mark: m, start: start, end: start + m.textContent.length, level: FLAGS.TYPES[m.dataset.flag].level, title: FLAGS.TYPES[m.dataset.flag].label, ticked: false };
    }).sort(function (a, b) { return FLAGS.LEVELS[b.level].rank - FLAGS.LEVELS[a.level].rank || a.start - b.start; });
    list.forEach(function (f, i) { f.n = i + 1; });
    const rows = VIEW.layout(box.textContent, list);
    (function draw() {
      VIEW.keepFocus(panel, function () {
        panel.textContent = '';
        panel.appendChild(VIEW.top({ rows: rows, flags: list, onPick: function (n) { VIEW.goTo(panel, n); } }));
        const ol = document.createElement('ol');
        ol.className = 'rv-list';
        list.forEach(function (f) {
          ol.appendChild(VIEW.item({
            n: f.n, level: f.level, title: f.title, type: f.mark.dataset.flag, quote: f.mark.textContent.trim(),
            reasons: [{ title: f.title, lead: FLAGS.lead(f.mark.dataset.flag), reason: f.mark.dataset.reason }],
            open: f.open, onOpen: function (v) { f.open = v; },
            ticked: f.ticked, onTick: function (v) { f.ticked = v; draw(); },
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
  function showTip(mark) {
    stage.querySelectorAll('.flag-mark').forEach(function (m) { m.classList.toggle('active', m === mark); });
    FLAGS.fillTip(tip, mark.dataset.flag, mark.dataset.reason);
    tip.hidden = false;
    placeTip(mark);
  }
  function hideTip() {
    tip.hidden = true;
    pinned = null;
    stage.querySelectorAll('.flag-mark').forEach(function (m) { m.classList.remove('active'); });
  }
  function wireFlag(mark) {
    mark.addEventListener('mouseenter', function () { if (!pinned) showTip(mark); });
    mark.addEventListener('mouseleave', function () { if (!pinned) hideTip(); });
    mark.addEventListener('focus', function () { showTip(mark); });
    mark.addEventListener('blur', function () { if (pinned !== mark) hideTip(); });
    mark.addEventListener('click', function (e) {
      e.stopPropagation();
      if (pinned === mark) { hideTip(); return; }
      pinned = mark;
      showTip(mark);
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

  function listText(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  function showSummary(restoredCount) {
    const list = $('did-list');
    list.innerHTML = '';
    function item(strong, text) {
      const li = document.createElement('li');
      const b = document.createElement('strong');
      b.textContent = strong;
      li.append(b, ' ', text);
      list.appendChild(li);
    }
    // Distinct details in the message, split into hidden and let through.
    const seen = {};
    const hid = [];
    const through = [];
    example.message.forEach(function (p) {
      if (typeof p !== 'object' || !p.d) return;
      const key = p.d + '|' + p.v;
      if (seen[key]) return;
      seen[key] = true;
      if (hidden[key]) hid.push(DETAIL_NAME[p.d] + ' (' + p.v + ')');
      else through.push(p);
    });
    if (hid.length) item('Hidden before sending:', listText(hid) + '.');
    if (paymentChoice === 'send') item('Sent after asking you:', 'you chose to send the payment amount as written.');
    const off = through.filter(function (p) { return !(p.d === 'payments' && paymentChoice === 'send'); });
    if (off.length) {
      item('Sent as written, because the rule is off:',
        listText(off.map(function (p) { return DETAIL_NAME[p.d] + ' (' + p.v + ')'; })) + '. Switch the rule on to protect it.');
    }
    if (restoredCount) item('Restored in the answer:', 'the real details were put back on your device, so the answer is ready to use.');
    const flagged = [];
    const missed = [];
    example.reply.forEach(function (p) {
      if (typeof p !== 'object' || !p.f) return;
      (on(p.f) ? flagged : missed).push(FLAGS.TYPES[p.f].summary);
    });
    if (flagged.length) item('Flagged in the answer:', listText(flagged) + '.');
    if (missed.length) item('Not flagged, because the rule is off:', listText(missed) + '.');
    item('The AI only saw', 'the message in step 3.');
    $('done-section').hidden = false;
  }

  $('again').addEventListener('click', function () {
    const chips = Array.from(document.querySelectorAll('#example-chips input'));
    const current = chips.findIndex(function (c) { return c.checked; });
    const next = chips[(current + 1) % chips.length];
    next.checked = true;
    loadExample(ROSE_EXAMPLES[select.value][Number(next.value)]);
    $('pick-h').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  });

  showExampleChoices();
})();
