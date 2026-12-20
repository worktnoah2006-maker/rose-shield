/* R.O.S.E. Shield extension: settings page. */
(function () {
  const F = window.ROSE_FLAGS;
  const STORE = window.ROSE_STORE;
  const $ = function (id) { return document.getElementById(id); };
  let settings = STORE.defaultSettings();

  // Honest wording where the rule can't do everything its name suggests.
  const HONEST = {
    names: 'Hide names that follow a title, such as Mr. or Dr., and ask about other names it spots, such as "Sarah Chen". It will miss some, so add client names to your list below.',
    health: 'Hide health information. It can’t be spotted automatically yet, so add the terms you use to your list below.',
  };

  function checkbox(rule, text) {
    const label = document.createElement('label');
    label.className = 'rule';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = settings.rules.indexOf(rule.id) !== -1;
    box.addEventListener('change', function () {
      const rules = settings.rules.filter(function (id) { return id !== rule.id; });
      if (box.checked) rules.push(rule.id);
      settings.rules = window.ROSE.RULES.map(function (r) { return r.id; }).filter(function (id) { return rules.indexOf(id) !== -1; });
      STORE.set({ settings: settings });
    });
    const span = document.createElement('span');
    span.textContent = text;
    label.append(box, span);
    return label;
  }

  function renderRules() {
    $('rules-out').textContent = '';
    $('rules-in').textContent = '';
    window.ROSE.RULES.filter(function (r) { return r.side === 'out'; }).forEach(function (r) {
      $('rules-out').appendChild(checkbox(r, HONEST[r.id] || r.text));
    });
    Object.keys(F.FAMILIES).forEach(function (fam) {
      const h = document.createElement('h3');
      h.textContent = F.FAMILIES[fam].label;
      const intro = document.createElement('p');
      intro.className = 'muted';
      intro.textContent = F.FAMILIES[fam].intro;
      const box = document.createElement('div');
      box.className = 'rule-list';
      window.ROSE.RULES.filter(function (r) { return r.side === 'in' && r.family === fam; }).forEach(function (r) {
        box.appendChild(checkbox(r, r.text));
      });
      $('rules-in').append(h, intro, box);
    });
  }

  function renderSaved(vaultData) {
    const n = vaultData && Array.isArray(vaultData.entries) ? vaultData.entries.length : 0;
    $('saved-count').textContent = n === 0 ? 'No details saved.' : n + (n === 1 ? ' detail saved.' : ' details saved.');
    $('forget').disabled = n === 0;
  }

  function renderFeedback(counts, id) {
    const box = $(id || 'feedback');
    box.textContent = '';
    const ids = F.IDS.filter(function (id) { return counts && counts[id]; });
    if (!ids.length) { box.appendChild(Object.assign(document.createElement('p'), { textContent: 'No feedback yet.' })); return; }
    const table = document.createElement('table');
    const head = table.insertRow();
    ['Flag', 'Useful', 'Not useful', 'Dismissed'].forEach(function (t) { const th = document.createElement('th'); th.textContent = t; head.appendChild(th); });
    ids.forEach(function (id) {
      const row = table.insertRow();
      [F.TYPES[id].label, counts[id].useful || 0, counts[id].notuseful || 0, counts[id].dismissed || 0].forEach(function (v) { row.insertCell().textContent = v; });
    });
    box.appendChild(table);
  }

  function renderNotNames() {
    const list = settings.notNames;
    $('notnames-list').textContent = list.length ? list.join(', ') : 'The list is empty.';
    $('clear-notnames').disabled = list.length === 0;
  }

  STORE.showVersion();
  function renderMode() {
    document.querySelectorAll('input[name="mode"]').forEach(function (r) { r.checked = r.value === settings.mode; });
    $('always-check').checked = settings.alwaysCheck;
  }
  document.querySelectorAll('input[name="mode"]').forEach(function (r) {
    r.addEventListener('change', function () {
      if (!r.checked) return;
      settings = Object.assign(STORE.withMode(settings, r.value), { setupDone: true });
      STORE.set({ settings: settings }).then(function () {
        renderRules();
        $('mode-done').textContent = r.value === 'everyday' ? 'Saved: Everyday. The legal flags are off.' : 'Saved: For my work. The legal flags are on.';
      });
    });
  });
  $('always-check').addEventListener('change', function () {
    settings.alwaysCheck = $('always-check').checked;
    STORE.set({ settings: settings });
  });
  window.ROSE_AI_STATUS.mount($('ai-status'));

  STORE.get(['settings', 'vault', 'feedback', 'aiFeedback']).then(function (d) {
    settings = STORE.settingsFrom(d.settings);
    renderMode();
    renderFeedback(d.aiFeedback, 'ai-feedback');
    renderRules();
    $('terms').value = settings.terms.join('\n');
    renderNotNames();
    renderSaved(d.vault);
    renderFeedback(d.feedback);
  });
  STORE.onChange(function (c) {
    // "Not a name" answers arrive from the chat page while this page is open.
    if ('settings' in c) { settings.notNames = STORE.settingsFrom(c.settings).notNames; renderNotNames(); }
    if ('vault' in c) renderSaved(c.vault);
    if ('feedback' in c) renderFeedback(c.feedback);
    if ('aiFeedback' in c) renderFeedback(c.aiFeedback, 'ai-feedback');
  });

  $('clear-notnames').addEventListener('click', function () {
    settings.notNames = [];
    STORE.set({ settings: settings }).then(function () {
      renderNotNames();
      $('notnames-done').textContent = 'List cleared.';
    });
  });

  $('save-terms').addEventListener('click', function () {
    settings.terms = STORE.parseTerms($('terms').value);
    $('terms').value = settings.terms.join('\n');
    STORE.set({ settings: settings }).then(function () {
      const n = settings.terms.length;
      $('terms-saved').textContent = 'Saved: ' + n + (n === 1 ? ' name or term.' : ' names or terms.');
    });
  });

  $('import').addEventListener('click', function () {
    const rules = window.ROSE.readRulesCode($('import-code').value);
    if (!rules) {
      $('import-done').textContent = 'That isn’t a rules code. Copy it again from the website: it starts with ROSE-RULES-1.';
      return;
    }
    settings.rules = rules;
    STORE.set({ settings: settings }).then(function () {
      renderRules();
      $('import-code').value = '';
      const n = rules.length;
      $('import-done').textContent = 'Imported: ' + n + (n === 1 ? ' rule' : ' rules') + ' switched on.';
    });
  });

  $('forget').addEventListener('click', function () {
    STORE.remove(['vault']).then(function () {
      renderSaved(null);
      $('forget-done').textContent = 'Saved details forgotten.';
    });
  });
})();
