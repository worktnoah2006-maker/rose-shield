/*
 * R.O.S.E. Shield extension: the background script. It sends nothing anywhere.
 *
 *   - Shows a red "!" on the toolbar button, and says why in the button's title, for a tab where
 *     R.O.S.E. Shield can't find the AI site's message box, so it isn't protecting that page.
 *   - Shows a grey "off" on the button everywhere while Shield is paused, with the same in its title.
 *   - Adds the right-click items "Check with R.O.S.E." and "Flag things like this" for selected text.
 *   - Opens the side panel (the second opinion) for a right-click or a "Check deeper" click.
 *   - Opens the welcome page once, on install, and "What changed" once after an update that changes the
 *     first two parts of the version (0.6 to 0.7, not 0.7.0 to 0.7.1).
 *   - Lets Shield's part of the ChatGPT and Claude pages use session storage, where the real details
 *     behind placeholders wait (memory only), and deletes them when the last browser window closes.
 *
 * A job (the text to check) waits in session storage (memory only, cleared when the browser
 * closes) until the side panel picks it up, and the side panel then deletes it.
 */

// Up to 0.4.0 the details were kept in local storage, on the computer's disk. Move them to memory
// once, then delete them there, before the pages are let in. store.js explains vaultCounters.
function moveOldVault() {
  return chrome.storage.local.get(['vault', 'vaultCounters']).then(function (d) {
    if (!d.vault) return;
    return chrome.storage.session.get(['vault']).then(function (s) {
      const now = Object.assign({}, d.vault.counters, d.vaultCounters);
      return Promise.all([
        chrome.storage.local.set({ vaultCounters: now }),
        s.vault ? null : chrome.storage.session.set({ vault: d.vault }).catch(function () { /* no room: the details go, the placeholders stay */ }),
      ]);
    }).then(function () { return chrome.storage.local.remove(['vault']); });
  });
}
const sessionOpen = moveOldVault().catch(function () {})
  .then(function () { return chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }); });

// Session storage lasts as long as the browser runs, and some browsers keep running in the
// background after their last window closes (Edge often does, and Chrome on a Mac). So delete the
// details when the last window closes, too.
chrome.windows.onRemoved.addListener(function () {
  chrome.windows.getAll({ windowTypes: ['normal', 'popup', 'panel', 'app'] }).then(function (list) {
    if (!list.length) chrome.storage.session.remove(['vault', 'aiJob', 'flagLike']);
  });
});

const TITLE = 'R.O.S.E. Shield';
const PAUSED = TITLE + ': paused. Messages are sent without checks.';
// Paused lasts until it's turned back on, so the button says it on every page.
function showPaused(settings) {
  const off = !!(settings && settings.paused);
  chrome.action.setBadgeBackgroundColor({ color: '#4d6462' });
  chrome.action.setBadgeText({ text: off ? 'off' : '' });
  chrome.action.setTitle({ title: off ? PAUSED : TITLE });
}
chrome.storage.local.get(['settings']).then(function (d) { showPaused(d.settings); });
chrome.storage.onChanged.addListener(function (changes, area) { if (area === 'local' && changes.settings) showPaused(changes.settings.newValue); });

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg) return false;
  if (msg.type === 'rose-open-session') {
    sessionOpen.then(function () { reply({ ok: true }); }, function () { reply({ ok: false }); });
    return true;
  }
  if (msg.type === 'rose-health' && sender.tab) {
    const tabId = sender.tab.id;
    // null: this tab shows what every tab shows, which is nothing, or "off".
    chrome.action.setBadgeText({ tabId: tabId, text: msg.ok ? null : '!' });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: msg.ok ? '#4d6462' : '#b3261e' });
    // The same warning in words, for screen readers and anyone who points at the button.
    chrome.action.setTitle({ tabId: tabId, title: msg.paused ? PAUSED : msg.ok ? TITLE : TITLE + ': not protecting this page. It can’t find the message box.' });
    return false;
  }
  if (msg.type === 'rose-ai-open' && sender.tab) {
    const job = Object.assign({}, msg.job, { tabId: sender.tab.id });
    // Open first, while the click still counts as the user's own action.
    chrome.sidePanel.open({ tabId: sender.tab.id })
      .then(function () { handOver(job); reply({ opened: true }); })
      .catch(function () { handOver(job); reply({ opened: false }); });
    return true;
  }
  return false;
});

function sourceOf(url) {
  try {
    const host = new URL(url).hostname;
    if (host === 'claude.ai' || host.endsWith('.claude.ai')) return 'claude';
    if (/(^|\.)(chatgpt\.com|chat\.openai\.com)$/.test(host)) return 'chatgpt';
    return 'page';
  } catch (e) { return 'page'; }
}
function hostOf(url) { try { return new URL(url).hostname; } catch (e) { return ''; } }

function handOver(job) {
  chrome.storage.session.set({ aiJob: job });
  chrome.runtime.sendMessage({ type: 'rose-ai-job', job: job }).catch(function () { /* panel not open yet: it reads session storage */ });
}

chrome.runtime.onInstalled.addListener(function (details) {
  chrome.contextMenus.create({ id: 'rose-check', title: 'Check with R.O.S.E.', contexts: ['selection'] });
  chrome.contextMenus.create({ id: 'rose-flag-like', title: 'Flag things like this', contexts: ['selection'] });
  // The welcome page has the "Everyday / For my work" choice and the second opinion's set-up.
  if (details.reason === 'install') chrome.tabs.create({ url: 'welcome.html' });
  const first = function (v) { return String(v || '').split('.').slice(0, 2).join('.'); };
  if (details.reason === 'update' && first(details.previousVersion) !== first(chrome.runtime.getManifest().version)) chrome.tabs.create({ url: 'changed.html' });
});

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  // "Flag things like this": the settings page opens at "Your own flags" with the text filled in.
  // The text waits in session storage (memory only) and the settings page deletes it.
  if (info.menuItemId === 'rose-flag-like' && info.selectionText) {
    chrome.storage.session.set({ flagLike: { text: info.selectionText.slice(0, 500) } })
      .then(function () { chrome.tabs.create({ url: 'settings.html#own-h' }); });
    return;
  }
  if (info.menuItemId !== 'rose-check' || !tab || !info.selectionText) return;
  chrome.sidePanel.open({ tabId: tab.id }).catch(function () {});
  handOver({
    id: 'sel-' + Date.now(), kind: 'selection', tabId: tab.id,
    source: sourceOf(tab.url), host: hostOf(tab.url),
    text: info.selectionText, userMessage: '',
  });
});
