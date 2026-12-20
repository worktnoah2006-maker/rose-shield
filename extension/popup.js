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
      : ' On ChatGPT and Claude, it checks your messages before they’re sent and flags the answers.');
    document.getElementById('pause').textContent = settings.paused ? 'Turn back on' : 'Pause';
    showPage();
  }

  // Ask the open tab whether R.O.S.E. Shield is protecting it.
  function setPage(kind, title, text) {
    const el = document.getElementById('page');
    el.className = 'page-status' + (kind ? ' ' + kind : '');
    el.textContent = '';
    if (!title) return;
    const strong = document.createElement('strong');
    strong.textContent = title;
    el.append(strong, ' ' + text);
  }
  function showPage() {
    if (settings.paused) { setPage('', ''); return; }
    if (!(window.chrome && chrome.tabs && chrome.tabs.query)) return;
    chrome.tabs.query({ active: true, currentWindow: true }).then(function (tabs) {
      const tab = tabs && tabs[0];
      if (!tab) return;
      chrome.tabs.sendMessage(tab.id, { type: 'rose-status' }).then(function (r) {
        const site = (r && r.site) || 'this site';
        if (!r) setPage('', '', '');
        else if (r.status === 'ok') setPage('ok', 'Protecting this page.', 'Messages you send on ' + site + ' are checked first.');
        else if (r.status === 'broken') setPage('bad', 'Not protecting this page.', 'R.O.S.E. Shield can’t find ' + site + '’s message box. The site may have changed. Don’t send private details here until it’s updated.');
        else if (r.status === 'no-box') setPage('', 'No message box on this page.', 'Open a chat to use R.O.S.E. Shield.');
        else setPage('', 'Starting on this page.', 'Open this panel again in a moment.');
      }).catch(function () {
        // No R.O.S.E. Shield on this tab: not ChatGPT or Claude, or opened before R.O.S.E. Shield was installed or updated.
        setPage('', 'Not checking this tab.', 'R.O.S.E. Shield works on ChatGPT and Claude only. If this is one of them, reload the page (F5) to turn it on here.');
      });
    });
  }

  STORE.showVersion();
  STORE.get(['settings']).then(function (d) { settings = STORE.settingsFrom(d.settings); render(); });
  document.getElementById('pause').addEventListener('click', function () {
    settings.paused = !settings.paused;
    STORE.set({ settings: settings });
    render();
  });
  // The window is looked up now, so the click can open the panel straight away (the browser only
  // allows it during the click itself).
  let windowId = null;
  if (window.chrome && chrome.windows) chrome.windows.getCurrent().then(function (w) { windowId = w.id; });
  document.getElementById('open-panel').addEventListener('click', function () {
    if (!(window.chrome && chrome.sidePanel) || windowId === null) return;
    chrome.sidePanel.open({ windowId: windowId }).then(function () { window.close(); }).catch(function () {});
  });
  document.getElementById('open-settings').addEventListener('click', function () {
    if (window.chrome && chrome.runtime && chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open('settings.html');
  });
})();
