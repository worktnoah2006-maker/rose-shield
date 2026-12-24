/* R.O.S.E. Shield: the welcome page (welcome.html). */
(function () {
  'use strict';
  const STORE = window.ROSE_STORE;
  let settings = STORE.defaultSettings();

  if (/[?&]updated=1/.test(location.search)) {
    document.getElementById('title').textContent = 'R.O.S.E. Shield: a second opinion, and a clearer checklist';
    document.getElementById('intro').textContent = 'R.O.S.E. Shield can now ask the AI built into your browser for a second opinion on an answer, on this computer, and shows what’s worth checking as a map and a checklist. Three quick steps to set it up. Your names list and settings are unchanged.';
  }

  document.getElementById('health-note').textContent = window.ROSE.HEALTH_NOTE;

  const radios = document.querySelectorAll('input[name="mode"]');
  STORE.get(['settings']).then(function (d) {
    settings = STORE.settingsFrom(d.settings);
    document.getElementById('names').value = settings.terms.join('\n');
    if (settings.setupDone) radios.forEach(function (r) { r.checked = r.value === settings.mode; });
  });
  document.getElementById('save-names').addEventListener('click', function () {
    const terms = STORE.parseTerms(document.getElementById('names').value);
    STORE.get(['settings']).then(function (d) {
      settings = Object.assign(STORE.settingsFrom(d.settings), { terms: terms });
      return STORE.set({ settings: settings });
    }).then(function () {
      document.getElementById('names').value = terms.join('\n');
      document.getElementById('names-done').textContent = 'Saved: ' + terms.length + (terms.length === 1 ? ' name or term.' : ' names or terms.') + ' You can change the list in Settings.';
    }).catch(function () { document.getElementById('names-done').textContent = 'The list couldn’t be saved. Try a shorter one.'; });
  });
  radios.forEach(function (r) {
    r.addEventListener('change', function () {
      if (!r.checked) return;
      settings = Object.assign(STORE.withMode(settings, r.value), { setupDone: true });
      STORE.set({ settings: settings }).then(function () {
        document.getElementById('mode-done').textContent = r.value === 'everyday'
          ? 'Saved: Everyday. You can change this any time in Settings.'
          : 'Saved: For my work. You can change this any time in Settings.';
      });
    });
  });

  window.ROSE_AI_STATUS.mount(document.getElementById('ai-status'));
  window.ROSE_PRACTICE.mount(document.getElementById('practice'));
})();
