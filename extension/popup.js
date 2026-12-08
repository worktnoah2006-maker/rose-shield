/* R.O.S.E. Shield extension: the toolbar panel. */
(function () {
  const STORE = window.ROSE_STORE;
  let settings = STORE.defaultSettings();
  function render() {
    document.getElementById('status').textContent = '';
    const strong = document.createElement('strong');
    strong.textContent = settings.paused ? 'Paused.' : 'On.';
    document.getElementById('status').append(strong, settings.paused
      ? ' Messages are sent without checks, and answers aren’t flagged.'
      : ' Your messages are checked before they’re sent, and answers are flagged.');
    document.getElementById('pause').textContent = settings.paused ? 'Turn back on' : 'Pause';
  }
  STORE.get(['settings']).then(function (d) { settings = STORE.settingsFrom(d.settings); render(); });
  document.getElementById('pause').addEventListener('click', function () {
    settings.paused = !settings.paused;
    STORE.set({ settings: settings });
    render();
  });
  document.getElementById('open-settings').addEventListener('click', function () {
    if (window.chrome && chrome.runtime && chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open('settings.html');
  });
})();
