/*
 * R.O.S.E. Shield second opinion: how the page, the side panel and the background talk.
 * In the extension: Chrome's runtime messages. On the local test page (no extension): a
 * BroadcastChannel between the chat frame and the side-panel frame, with replies matched by id.
 */
window.ROSE_AGENT_BUS = window.ROSE_AGENT_BUS || (function () {
  'use strict';
  const EXT = !!(window.chrome && chrome.runtime && chrome.runtime.id);
  const channel = EXT ? null : new BroadcastChannel('rose-ai');
  const listeners = [];
  const waiting = new Map();
  let nextId = 1;

  function dispatch(msg, sender, reply) {
    let answered = false;
    listeners.forEach(function (fn) { if (fn(msg, sender || {}, reply) === true) answered = true; });
    return answered;
  }
  if (EXT) {
    chrome.runtime.onMessage.addListener(function (msg, sender, reply) { return dispatch(msg, sender, reply); });
  } else {
    channel.onmessage = function (e) {
      const msg = e.data || {};
      if (msg.type === 'rose-ai-reply') {
        const done = waiting.get(msg.replyId);
        if (done) { waiting.delete(msg.replyId); done(msg.data); }
        return;
      }
      dispatch(msg, {}, function (data) {
        if (msg.replyId) channel.postMessage({ type: 'rose-ai-reply', replyId: msg.replyId, data: data });
      });
    };
  }
  function viaChannel(msg, fallback) {
    return new Promise(function (resolve) {
      const id = 'r' + (nextId++) + '-' + Math.random().toString(36).slice(2, 6);
      waiting.set(id, resolve);
      channel.postMessage(Object.assign({}, msg, { replyId: id }));
      setTimeout(function () { if (waiting.has(id)) { waiting.delete(id); resolve(fallback); } }, 1500);
    });
  }

  // To the side panel (and, in the extension, the background). Resolves with the background's answer.
  function send(msg) {
    if (EXT) return chrome.runtime.sendMessage(msg).catch(function () { return null; });
    channel.postMessage(msg);
    return Promise.resolve({ opened: true });
  }
  // From the side panel to the page in a tab. Resolves with the page's answer, or null.
  function sendToTab(tabId, msg) {
    if (EXT) return chrome.tabs.sendMessage(tabId, msg).catch(function () { return null; });
    return viaChannel(msg, null);
  }
  function on(fn) { listeners.push(fn); }
  return { EXT: EXT, send: send, sendToTab: sendToTab, on: on };
})();
