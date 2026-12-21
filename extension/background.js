/*
 * R.O.S.E. Shield extension: the background script. It sends nothing anywhere.
 *
 *   - Shows a red "!" on the toolbar button for a tab where R.O.S.E. Shield can't find the AI
 *     site's message box, so it isn't protecting that page.
 *   - Adds the right-click items "Check with R.O.S.E." and "Flag things like this" for selected text.
 *   - Opens the side panel (the second opinion) for a right-click or a "Check deeper" click.
 *   - Opens the welcome page once, on install or on the update to 0.2.
 *
 * A job (the text to check) waits in session storage (memory only, cleared when the browser
 * closes) until the side panel picks it up, and the side panel then deletes it.
 */
chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg) return false;
  if (msg.type === 'rose-health' && sender.tab) {
    const tabId = sender.tab.id;
    chrome.action.setBadgeText({ tabId: tabId, text: msg.ok ? '' : '!' });
    if (!msg.ok) chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: '#b3261e' });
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
  // The welcome page: the "Everyday / For my work" choice and the second opinion's set-up.
  const before = details.previousVersion || '';
  if (details.reason === 'install' || (details.reason === 'update' && /^0\.1\./.test(before))) {
    chrome.tabs.create({ url: 'welcome.html' + (details.reason === 'update' ? '?updated=1' : '') });
  }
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
