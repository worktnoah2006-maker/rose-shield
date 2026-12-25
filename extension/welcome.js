/* R.O.S.E. Shield: the welcome page (welcome.html). */
(function () {
  'use strict';
  const STORE = window.ROSE_STORE;
  let settings = STORE.defaultSettings();

  document.getElementById('health-note').textContent = window.ROSE.HEALTH_NOTE;

  let filled = [];   // the names list the box was filled with
  const radios = document.querySelectorAll('input[name="mode"]');
  STORE.get(['settings']).then(function (d) {
    settings = STORE.settingsFrom(d.settings);
    fillNames(settings.terms);
    if (settings.setupDone) radios.forEach(function (r) { r.checked = r.value === settings.mode; });
  });
  function namesNow() { return STORE.parseTerms(document.getElementById('names').value); }
  function fillNames(terms) { filled = terms; document.getElementById('names').value = terms.join('\n'); }
  // Something was saved on another page: show it here, unless names are being typed.
  STORE.onChange(function (c) {
    if (!('settings' in c)) return;
    const typing = namesNow().join('\n') !== filled.join('\n');
    settings = STORE.settingsFrom(c.settings);
    if (!typing) fillNames(settings.terms);
    if (settings.setupDone) radios.forEach(function (r) { r.checked = r.value === settings.mode; });
  });
  document.getElementById('save-names').addEventListener('click', function () {
    const typed = namesNow();
    STORE.update(function (now) { return { terms: STORE.mergeTerms(filled, typed, now.terms) }; }).then(function (saved) {
      settings = saved;
      const terms = saved.terms;
      fillNames(terms);
      document.getElementById('names-done').textContent = 'Saved: ' + terms.length + (terms.length === 1 ? ' name or term.' : ' names or terms.') + ' You can change the list in Settings.';
    }).catch(function () { document.getElementById('names-done').textContent = 'The list couldn’t be saved. Try a shorter one.'; });
  });
  radios.forEach(function (r) {
    r.addEventListener('change', function () {
      if (!r.checked) return;
      STORE.update(function (now) { return { mode: r.value, rules: STORE.withMode(now, r.value).rules, setupDone: true }; }).then(function (saved) {
        settings = saved;
        document.getElementById('mode-done').textContent = r.value === 'everyday'
          ? 'Saved: Everyday. You can change this any time in Settings.'
          : 'Saved: For my work. You can change this any time in Settings.';
      });
    });
  });

  window.ROSE_AI_STATUS.mount(document.getElementById('ai-status'));
  window.ROSE_PRACTICE.mount(document.getElementById('practice'));
})();
