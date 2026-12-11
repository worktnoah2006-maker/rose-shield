/*
 * R.O.S.E. Shield extension: the background script.
 * Its only job: show a red "!" on the toolbar button for a tab where R.O.S.E. Shield
 * can't find the AI site's message box, so it isn't protecting that page.
 * It sends nothing anywhere and needs no extra permissions.
 */
chrome.runtime.onMessage.addListener(function (msg, sender) {
  if (!msg || msg.type !== 'rose-health' || !sender.tab) return;
  const tabId = sender.tab.id;
  chrome.action.setBadgeText({ tabId: tabId, text: msg.ok ? '' : '!' });
  if (!msg.ok) chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: '#b3261e' });
});
