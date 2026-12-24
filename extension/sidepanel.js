/*
 * R.O.S.E. Shield: the side panel for the second opinion.
 *
 * 1. A job arrives: a right-click "Check with R.O.S.E." on selected text, a "Check deeper" click
 *    under an answer, or (with "Always check" on) a new finished answer.
 * 2. The AI built into the browser checks it, on this computer. Nothing is sent anywhere, so
 *    there's nothing to hide first and nothing to preview.
 * 3. Only suggestions that pass Shield's flag rules are kept (ai-check.js). They're shown here,
 *    marked "Second opinion", and highlighted on the page.
 * 4. "Ask the AI" puts a follow-up question in the chat box. The user presses Send themselves,
 *    and Shield hides details on the way out as usual.
 */
(function () {
  'use strict';
  const F = window.ROSE_FLAGS;
  const STORE = window.ROSE_STORE;
  const AI = window.ROSE_AI;
  const BUS = window.ROSE_AGENT_BUS;
  const Q = window.ROSE_AGENT_QUESTIONS;
  const V = window.ROSE_VIEW;
  document.head.appendChild(document.createElement('style')).textContent = V.CSS;
  const main = document.getElementById('main');
  const say = document.getElementById('say');   // read out by screen readers, never drawn
  const aiLine = document.getElementById('ai-line');

  // On the local test page only: a made-up AI instead of the browser's, for testing the screens.
  const FAKE = !BUS.EXT && /[?&]fake=1/.test(location.search);
  const fakeReady = FAKE ? new Promise(function (resolve) {
    const s = document.createElement('script');
    s.src = 'test/fake-ai.js';
    s.onload = resolve;
    document.head.appendChild(s);
  }) : Promise.resolve();

  let settings = STORE.defaultSettings();
  // Learning (0.3.0): rating counts, what was learned and the saved details (to swap them back to
  // placeholders before a part is kept as an example).
  let learn = { feedback: {}, aiFeedback: {}, learned: null, vault: null };
  const loaded = STORE.get(['settings', 'feedback', 'aiFeedback', 'learned', 'vault', 'ticks']).then(function (d) {
    settings = STORE.settingsFrom(d.settings);
    ticks = d.ticks || {};
    learn = { feedback: d.feedback || {}, aiFeedback: d.aiFeedback || {}, learned: d.learned || null, vault: d.vault || null };
  });
  STORE.onChange(function (c) {
    if ('settings' in c) settings = STORE.settingsFrom(c.settings);
    if ('ticks' in c) { ticks = c.ticks || {}; if (result) renderResults(); }
    ['feedback', 'aiFeedback', 'learned', 'vault'].forEach(function (k) { if (k in c) learn[k] = c[k]; });
  });

  let ticks = {};      // flags ticked as checked: code -> date (see store.js)
  let job = null;      // { id, kind, source, host, tabId, text, userMessage, auto }
  let result = null;   // from AI.check
  let found = [];      // for each flag: was it found on the page?
  let marks = { dismissed: {}, rated: {}, asked: {}, explained: {} };
  let controller = null;
  let aiState = null;
  const seen = {};

  const FROM = {
    chatgpt: 'a ChatGPT answer',
    claude: 'a Claude answer',
    test: 'an answer on the test page',
    page: 'text you selected',
  };
  const CHAT = ['chatgpt', 'claude', 'test'];

  /* ---------- Small helpers ---------- */

  function make(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(cls, text, onClick) {
    const b = make('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function show() { main.textContent = ''; Array.from(arguments).forEach(function (n) { if (n) main.appendChild(n); }); }
  function fromLine() {
    const where = job.source === 'page' && job.host ? ' on ' + job.host : '';
    return make('p', 'muted', 'From ' + FROM[job.source] + where + (job.auto ? ' (checked automatically: “Always check” is on).' : '.'));
  }
  function flagOn() {
    return F.IDS.filter(function (id) { return settings.rules.indexOf(id) !== -1; })
      .concat(settings.own.filter(function (o) { return !o.off; }).map(function (o) { return o.id; }));
  }

  /* ---------- The browser's AI: can it run here? ---------- */

  function refreshStatus() {
    return fakeReady.then(AI.status).then(function (st) {
      aiState = st.state;
      const words = AI.SAYS[st.state];
      aiLine.className = 'server small ' + (st.state === 'available' ? 'muted' : st.state === 'downloadable' || st.state === 'downloading' ? 'muted' : 'bad');
      aiLine.textContent = st.state === 'available'
        ? 'Runs on this computer with your browser’s built-in AI. Nothing is sent anywhere.'
        : words.title;
      return st.state;
    });
  }

  /* ---------- 1. A job arrives ---------- */

  function receive(raw) {
    if (!raw || !raw.id || seen[raw.id]) return;
    seen[raw.id] = true;
    Promise.all([loaded, fakeReady]).then(function () {
      // A new check replaces the one on screen.
      if (controller) { controller.abort(); controller = null; }
      clearHighlights();
      job = { id: raw.id, kind: raw.kind, source: raw.source, host: raw.host, tabId: raw.tabId,
        text: String(raw.text || ''), userMessage: String(raw.userMessage || ''), auto: !!raw.auto };
      result = null;
      if (BUS.EXT) chrome.storage.session.remove('aiJob');
      start();
    });
  }

  BUS.on(function (msg, sender) {
    if (!msg) return false;
    if (msg.type === 'rose-ai-job') receive(msg.job);
    // On the test page there's no background script, so the page's own message is the job.
    if (msg.type === 'rose-ai-open' && !BUS.EXT) receive(msg.job);
    if (msg.type === 'rose-ai-auto' && settings.alwaysCheck && !(controller && job && !job.auto)) {
      const tab = sender && sender.tab;
      if (BUS.EXT && !(tab && tab.active)) return false;
      receive(Object.assign({}, msg.job, { tabId: tab ? tab.id : undefined, auto: true }));
    }
    return false;
  });

  Promise.all([loaded, fakeReady]).then(function () {
    if (!BUS.EXT) { renderEmpty(); return; }
    chrome.storage.session.get('aiJob').then(function (d) {
      const j = d.aiJob;
      if (j && Date.now() - +String(j.id).split('-')[1] < 10 * 60 * 1000) receive(j);
      else renderEmpty();
    });
  });

  function renderEmpty() {
    if (job) return;
    refreshStatus().then(function (state) {
      if (job) return;
      const parts = [make('h2', null, 'Nothing to check yet'),
        make('p', null, 'Select text on any page, right-click it and choose “Check with R.O.S.E.”. Or press “Check deeper” under Shield’s flags on ChatGPT or Claude.')];
      if (state !== 'available') parts.push(statusBox(state, false));
      else if (settings.alwaysCheck) parts.push(make('p', 'muted small', '“Always check” is on: while this panel is open, each new answer on ChatGPT and Claude is checked without a click.'));
      show.apply(null, parts);
    });
  }

  /* ---------- 2. Get the AI ready, then check ---------- */

  function start() {
    refreshStatus().then(function (state) {
      if (state === 'available') { runCheck(); return; }
      show(make('h2', null, 'Second opinion'), fromLine(), statusBox(state, true));
      if (state === 'downloading') waitForDownload();
    });
  }

  // The plain explanation for a state, with the download button when it applies.
  function statusBox(state, withJob) {
    const words = AI.SAYS[state];
    const box = make('div', 'note' + (state === 'no-api' || state === 'unavailable' ? ' bad' : ''));
    box.append(make('p', null, ''), make('p', 'small', words.text));
    box.firstChild.appendChild(make('strong', null, words.title));
    if (state === 'downloadable') {
      const actions = make('div', 'actions');
      actions.appendChild(button('button', 'Download the browser’s AI', function () { startDownload(withJob); }));
      box.appendChild(make('p', 'small', 'It needs Google Chrome, about 16 GB of memory and about 22 GB of free space.'));
      box.appendChild(actions);
    }
    if (state === 'downloading') {
      const p = make('p', 'small-status');
      p.id = 'progress';
      p.append(make('span', 'spinner'), 'Downloading…');
      box.appendChild(p);
    }
    return box;
  }

  function startDownload(withJob) {
    aiLine.className = 'server small muted';
    aiLine.textContent = AI.SAYS.downloading.title;
    show(make('h2', null, 'Second opinion'), job ? fromLine() : null, statusBox('downloading', withJob));
    AI.download(function (fraction) {
      const p = document.getElementById('progress');
      if (p) { p.textContent = ''; p.append(make('span', 'spinner'), 'Downloading: ' + Math.round(fraction * 100) + '%'); }
    }).then(function () {
      if (job && withJob) start(); else renderEmpty();
    }).catch(function () {
      refreshStatus().then(function (state) {
        if (state === 'downloading') { waitForDownload(); return; }
        show(make('h2', null, 'Second opinion'), make('p', 'note bad', 'The download didn’t start. Check that you have about 22 GB of free space, then try again.'), statusBox(state, withJob));
      });
    });
  }

  let waiting = null;
  function waitForDownload() {
    if (waiting) return;
    waiting = setInterval(function () {
      refreshStatus().then(function (state) {
        if (state === 'downloading') return;
        clearInterval(waiting);
        waiting = null;
        if (job) start(); else renderEmpty();
      });
    }, 5000);
  }

  function runCheck() {
    if (!job) return;
    if (controller) controller.abort();
    controller = new AbortController();
    const mine = controller;
    const status = make('p', null);
    status.append(make('span', 'spinner'), 'Checking with your browser’s AI. This can take a minute or two.');
    const actions = make('div', 'actions');
    actions.appendChild(button('button button-outline', 'Stop', function () { mine.abort(); }));
    show(make('h2', null, 'Second opinion'), fromLine(), status, actions);
    say.textContent = 'Checking with your browser’s AI.';

    AI.check(job.text, {
      userMessage: job.userMessage, flagOn: flagOn(), mode: settings.mode, signal: mine.signal,
      learned: STORE.learnedOffsets(learn), extra: settings.extra, examples: STORE.learnedFrom(learn.learned).examples,
      onProgress: function (done, total) {
        if (total > 1 && mine === controller) status.lastChild.textContent = 'Checking with your browser’s AI: step ' + Math.min(done + 1, total) + ' of ' + total + '.';
      },
    }).then(function (r) {
      if (mine !== controller) return;
      controller = null;
      result = r;
      marks = { dismissed: {}, rated: {}, asked: {}, explained: {} };
      found = result.flags.map(function () { return false; });
      renderResults();
      say.textContent = 'Second opinion ready. ' + countText();
      highlight();
    }).catch(function (err) {
      if (mine !== controller) return;
      controller = null;
      if (err && err.name === 'AbortError') {
        const again = make('div', 'actions');
        again.appendChild(button('button', 'Check again', runCheck));
        show(make('h2', null, 'Second opinion'), fromLine(), make('p', null, 'Stopped.'), again);
        return;
      }
      renderError(err);
    });
  }

  function renderError(err) {
    const msg = String(err && (err.message || err.name) || '');
    let text = 'The browser’s AI couldn’t finish this check. Try again, or try a shorter piece of text.';
    if (/quota|too large|context|overflow/i.test(msg)) text = 'This text is too long for the browser’s AI. Select a shorter part, right-click it and choose “Check with R.O.S.E.”.';
    if (/language|not supported/i.test(msg)) text = 'The browser’s AI can only check English text for now.';
    if (/no-api|unavailable|not available/i.test(msg)) { start(); return; }
    const actions = make('div', 'actions');
    actions.append(button('button', 'Try again', runCheck));
    show(make('h2', null, 'Second opinion'), fromLine(), make('p', 'note bad', text), actions);
  }

  /* ---------- 3. Results ---------- */

  // Flags not dismissed, strongest first, as in the panel under each answer.
  function visible() {
    return result.flags.map(function (f, i) { return { f: f, i: i }; }).filter(function (x) { return !marks.dismissed[x.i]; })
      .sort(function (a, b) { return F.LEVELS[b.f.level].rank - F.LEVELS[a.f.level].rank || a.f.start - b.f.start; });
  }
  function countText() {
    const v = visible();
    return v.length ? F.countLine(v.map(function (x) { return x.f.level; })) : 'The second opinion found nothing more to flag.';
  }
  function tickKey(f) { return V.key(job.text, f.type, f.text); }

  function renderResults() { V.keepFocus(main, drawResults); }
  function drawResults() {
    const parts = [make('h2', null, 'Second opinion'), fromLine()];
    const shown = visible();
    parts.push(make('p', null, countText()));
    if (result.partial) parts.push(make('p', 'note', 'This text is long, so only its first part was checked. To check the rest, select it, right-click and choose “Check with R.O.S.E.”.'));
    if (shown.length) {
      const box = make('div', 'rv');
      box.appendChild(V.top({
        rows: V.layout(job.text, shown.map(function (x, n) { return { n: n + 1, start: x.f.start, end: x.f.end }; })),
        flags: shown.map(function (x, n) { return { n: n + 1, level: x.f.level, title: F.TYPES[x.f.type].label, ticked: !!ticks[tickKey(x.f)] }; }),
        onPick: function (n) { V.goTo(main, n); focus(shown[n - 1].i); },
      }));
      const list = make('ul', 'rv-list');
      shown.forEach(function (x, n) { list.appendChild(flagItem(x.f, x.i, n + 1)); });
      box.appendChild(list);
      parts.push(box);
    }
    const actions = make('div', 'actions');
    actions.appendChild(button('button button-outline', 'Done', function () { clearHighlights(); job = null; result = null; say.textContent = ''; renderEmpty(); }));
    parts.push(actions);
    // How the list was made, folded away: useful to know, not needed every time.
    const how = make('details', 'how');
    how.appendChild(make('summary', null, 'How this check was made'));
    how.appendChild(make('p', null, 'The AI built into your browser read the text on this computer. It says what’s worth checking, never whether it’s right. It can miss things, and some flags will be about things that are fine.'));
    const byRules = result.dropped - (result.doubleCheckDropped || 0);
    if (byRules) how.appendChild(make('p', null, byRules + (byRules === 1 ? ' suggestion was' : ' suggestions were') + ' left out for breaking Shield’s flag rules.'));
    if (result.doubleChecked === false) how.appendChild(make('p', null, 'The AI couldn’t double-check its flags this time, so a few more may be about things that are fine.'));
    else if (result.doubleCheckDropped) how.appendChild(make('p', null, result.doubleCheckDropped + (result.doubleCheckDropped === 1 ? ' more was' : ' more were') + ' left out because the AI wasn’t sure when it looked again.'));
    parts.push(how);
    show.apply(null, parts);
  }

  function flagItem(f, i, n) {
    return V.item({
      n: n, level: f.level, title: F.TYPES[f.type].label, type: f.type, quote: f.text,
      onQuote: found[i] ? function () { focus(i); } : null, quoteTitle: 'Show this part on the page',
      reasons: [{ lead: F.lead(f.type, f.level), reason: f.reason }],
      ticked: !!ticks[tickKey(f)],
      onTick: function (on) {
        const k = tickKey(f);
        ticks = STORE.setTick(ticks, k, on);
        saving = saving.then(function () { return STORE.get(['ticks']); }).then(function (d) { return STORE.set({ ticks: STORE.setTick(d.ticks, k, on) }); });
        renderResults();
      },
      open: marks.explained[i], onOpen: function (open) { marks.explained[i] = open; },
      rated: marks.rated[i], onRate: function (choice) { rate(f, i, choice); },
      onDismiss: function () { marks.dismissed[i] = true; record(f.type, 'dismissed', 1); highlight(); renderResults(); },
      search: V.searchUrl(f.type, f.text, STORE.privateWords(learn.vault, settings)),
      ask: F.TYPES[f.type].family === 'quality' ? 'Ask the AI for a better answer' : 'Ask the AI',
      onAsk: CHAT.indexOf(job.source) !== -1 ? function () { ask(f, i); } : null,
      status: marks.asked[i],
    });
  }

  /* ---------- Feedback (counts per flag type, on this computer only) ---------- */

  let saving = Promise.resolve();
  function record(type, key, delta) {
    saving = saving.then(function () { return STORE.get(['aiFeedback']); }).then(function (d) {
      const counts = d.aiFeedback || {};
      const c = counts[type] || (counts[type] = { useful: 0, notuseful: 0, dismissed: 0 });
      c[key] = Math.max(0, (c[key] || 0) + delta);
      return STORE.set({ aiFeedback: counts });
    });
  }
  function rate(f, i, choice) {
    const before = marks.rated[i];
    if (before) record(f.type, before, -1);
    if (before === choice) delete marks.rated[i];
    else {
      marks.rated[i] = choice;
      record(f.type, choice, 1);
      // A part marked useful becomes an example to learn from, with saved details swapped back to
      // placeholders first.
      if (choice === 'useful') {
        const safe = window.ROSE_ENGINE.Vault.fromJSON(learn.vault).hideKnown(f.text);
        saving = saving.then(function () { return STORE.get(['learned']); }).then(function (d) {
          return STORE.set({ learned: STORE.addExample(d.learned, f.type, safe, settings.terms) });
        });
      }
    }
    renderResults();
  }

  /* ---------- 4. Ask the AI: a follow-up question in the chat box ---------- */

  function ask(f, i) {
    const text = Q.forFlag(f.type, f.text);
    BUS.sendToTab(job.tabId, { type: 'rose-ai-ask', text: text }).then(function (r) {
      marks.asked[i] = r && r.ok
        ? 'The question is in your chat box. Read it, then press Send when you’re ready.'
        : 'The chat box couldn’t be found on that page. The question was: ' + text;
      renderResults();
    });
  }

  /* ---------- Highlights on the page ---------- */

  function items() {
    return result.flags.map(function (f, i) { return { quote: marks.dismissed[i] ? '' : f.text }; });
  }
  function onPage(func, args) {
    // Text selected on any page: draw there with the access the right-click gave (activeTab).
    const target = { tabId: job.tabId };
    return chrome.scripting.insertCSS({ target: target, files: ['content.css'] })
      .then(function () { return chrome.scripting.executeScript({ target: target, files: ['highlight.js'] }); })
      .then(function () { return chrome.scripting.executeScript({ target: target, func: func, args: args }); })
      .then(function (res) { return res && res[0] ? res[0].result : null; })
      .catch(function () { return null; });
  }
  function highlight() {
    if (!job || !result) return;
    const list = items();
    const done = function (r) {
      const f = (r && r.found) || r || [];
      found = result.flags.map(function (x, i) { return !!f[i]; });
      renderResults();
    };
    if (job.kind === 'reply') BUS.sendToTab(job.tabId, { type: 'rose-ai-highlight', jobId: job.id, items: list }).then(done);
    else if (BUS.EXT) onPage(function (key, its) { return window.ROSE_AGENT_HL.set(key, document.body, its); }, [job.id, list]).then(done);
  }
  function focus(i) {
    if (job.kind === 'reply') BUS.sendToTab(job.tabId, { type: 'rose-ai-focus', jobId: job.id, index: i });
    else if (BUS.EXT) onPage(function (key, n) { return window.ROSE_AGENT_HL.focus(key, n); }, [job.id, i]);
  }
  function clearHighlights() {
    if (!job || !result) return;
    if (job.kind === 'reply') BUS.sendToTab(job.tabId, { type: 'rose-ai-clear', jobId: job.id });
    else if (BUS.EXT) onPage(function (key) { if (window.ROSE_AGENT_HL) window.ROSE_AGENT_HL.clear(key); }, [job.id]);
  }

  refreshStatus();
})();
