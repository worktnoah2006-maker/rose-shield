/* R.O.S.E. Shield: the welcome page (welcome.html). */
(function () {
  'use strict';
  const STORE = window.ROSE_STORE;
  let settings = STORE.defaultSettings();

  if (/[?&]updated=1/.test(location.search)) {
    document.getElementById('title').textContent = 'R.O.S.E. Shield: a second opinion, and a clearer checklist';
    document.getElementById('intro').textContent = 'R.O.S.E. Shield can now ask the AI built into your browser for a second opinion on an answer, on this computer, and shows what’s worth checking as a map and a checklist. Two quick steps to set it up. Your names list and settings are unchanged.';
  }

  document.getElementById('not-hidden').textContent = (window.ROSE.NOT_HIDDEN && window.ROSE.NOT_HIDDEN.health) || 'Health information isn’t hidden. Leave it out, or add the words you use to your list in Settings.';

  const radios = document.querySelectorAll('input[name="mode"]');
  STORE.get(['settings']).then(function (d) {
    settings = STORE.settingsFrom(d.settings);
    if (settings.setupDone) radios.forEach(function (r) { r.checked = r.value === settings.mode; });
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
