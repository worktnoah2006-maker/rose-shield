/*
 * R.O.S.E. Shield second opinion: runs on the AI chat sites next to Shield's own content.js.
 *
 *   - Adds a "Check deeper" button under each of Shield's flag panels. It opens the side panel,
 *     where the browser's built-in AI checks that answer on this computer. Nothing is sent anywhere.
 *   - "Always check" (Settings, starts off): while the side panel is open, each finished answer is
 *     checked without a click.
 *   - Paints the second opinion's highlights on the answer, and scrolls to one when asked.
 *   - "Ask the AI": puts a follow-up question in the chat box. It never presses Send.
 *
 * It reads Shield's state through window.__roseShieldDebug (content scripts of one extension share
 * a world), so Shield's own code is unchanged.
 */
(function () {
  'use strict';
  if (window.__roseSecondOpinion) return;
  window.__roseSecondOpinion = true;
  const SITE = window.ROSE_SITES.match(location.hostname);
  if (!SITE) return;
  const BUS = window.ROSE_AGENT_BUS;
  const HL = window.ROSE_AGENT_HL;
  const SOURCE = SITE.id === 'claude' ? 'claude' : SITE.id === 'chatgpt' ? 'chatgpt' : 'test';
  const jobs = new Map(); // job id -> the reply element it came from
  const autoDone = new WeakMap(); // reply element -> the text last sent for an automatic check
  function shield() { return window.__roseShieldDebug; }

  const CSS_TEXT = [
    ':host { all: initial; display: block; }',
    '.row { font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #4d6462; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }',
    'button { font: inherit; font-weight: 600; background: #fff; color: #4b5bab; border: 1px solid #4b5bab; border-radius: 6px; padding: 3px 12px; cursor: pointer; }',
    'button:focus-visible { outline: 2px solid #4b5bab; outline-offset: 2px; }',
    'button:disabled { opacity: .6; cursor: default; }',
  ].join('\n');

  function render(host, el, note) {
    // Only the words change after the first time, so the keyboard stays on the button and a screen
    // reader reads the new words.
    if (host.shadowRoot) { host.shadowRoot.querySelector('.row span').textContent = note; return; }
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    const row = document.createElement('div');
    row.className = 'row';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Check deeper';
    btn.title = 'Opens the R.O.S.E. side panel for a second opinion from the AI built into your browser. Nothing is sent anywhere.';
    btn.addEventListener('click', function () { start(host, el); });
    const text = document.createElement('span');
    text.setAttribute('role', 'status');
    text.textContent = note || 'Second opinion from the AI built into your browser. It runs on this computer.';
    row.append(btn, text);
    root.append(style, row);
  }

  function previousUserText(el, sh) {
    let prev = null;
    document.querySelectorAll(SITE.user).forEach(function (u) {
      if (u.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) prev = u;
    });
    if (!prev) return '';
    // Leave out the note Shield adds to messages with placeholders: it isn't part of the question.
    return sh.vault.restore(prev.innerText || prev.textContent).text.replace(SHIELD_NOTE_RE, '').trim();
  }
  const SHIELD_NOTE_RE = /\s*\(Words in square brackets stand in for private details\.[^)]*\)\s*/g;

  function jobFor(el, sh, s) {
    const job = {
      id: 'reply-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      kind: 'reply', source: SOURCE, host: location.hostname,
      text: s.text, userMessage: previousUserText(el, sh),
    };
    jobs.set(job.id, el);
    return job;
  }
  function start(host, el) {
    const sh = shield();
    const s = sh && sh.state.get(el);
    if (!s || !s.text) { render(host, el, 'This answer hasn’t finished loading yet. Try again in a moment.'); return; }
    autoDone.set(el, s.text);
    BUS.send({ type: 'rose-ai-open', job: jobFor(el, sh, s) }).then(function (r) {
      // No answer at all counts as not opened (an old background script, for example).
      render(host, el, r && r.opened
        ? 'Checking in the R.O.S.E. side panel.'
        : 'Open the side panel to see it: the browser’s side panel button, then “R.O.S.E. Shield”.');
    });
  }
  // "Always check": hand each new finished answer to the side panel, if it's open. Without the
  // panel open, nothing happens (the browser's AI runs in the panel).
  function autoCheck(el) {
    const sh = shield();
    const s = sh && sh.state.get(el);
    if (!s || !s.text || autoDone.get(el) === s.text) return;
    autoDone.set(el, s.text);
    BUS.send({ type: 'rose-ai-auto', job: jobFor(el, sh, s) });
  }

  // A button under every finished answer that has Shield's flag panel.
  function addButtons() {
    const sh = shield();
    if (!sh || (sh.settings && sh.settings.paused)) return;
    sh.replies.forEach(function (el) {
      if (!el.isConnected) return;
      const panel = el.querySelector(':scope > rose-shield-panel');
      if (!panel) return;
      let host = el.querySelector(':scope > rose-shield-agent');
      if (!host) {
        // Answers already on the page when the page opened count as checked, so "Always check"
        // only takes new ones.
        if (!started) { const st = sh.state.get(el); if (st && st.text) autoDone.set(el, st.text); }
        host = document.createElement('rose-shield-agent');
        host.style.cssText = 'display:block;margin:-4px 0 14px;';
        render(host, el, null);
      }
      if (panel.nextElementSibling !== host) panel.after(host);
      if (sh.settings.alwaysCheck) autoCheck(el);
    });
  }
  // Answers that load with the page (an older chat) aren't "new": "Always check" starts after that.
  let started = false;
  setTimeout(function () { started = true; }, 8000);
  setInterval(addButtons, 1200);

  /* ---------- Ask the AI: put a question in the chat box, never send it ---------- */

  function isEditable(el) { return el.tagName === 'TEXTAREA' || el.isContentEditable; }
  function findComposer() {
    const list = Array.from(document.querySelectorAll(SITE.composer)).filter(isEditable);
    return list.find(function (el) { return el.getClientRects().length; }) || list[0] || null;
  }
  function readText(box) { return box.tagName === 'TEXTAREA' ? box.value : box.innerText; }
  function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }
  function putInBox(text) {
    const box = findComposer();
    if (!box) return false;
    const before = readText(box).replace(/\s+$/, '');
    const full = before ? before + '\n\n' + text : text;
    box.focus();
    if (box.tagName === 'TEXTAREA') {
      box.select();
      if (!(document.execCommand('insertText', false, full) && norm(box.value) === norm(full))) {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, full);
        box.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    }
    const r = document.createRange();
    r.selectNodeContents(box);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    document.execCommand('insertText', false, full);
    if (norm(readText(box)) !== norm(full)) {
      const dt = new DataTransfer();
      dt.setData('text/plain', full);
      box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }
    return norm(readText(box)).indexOf(norm(text)) !== -1;
  }

  // Shield's own flag panel (content.js) uses this for "Ask the AI for a better answer".
  window.ROSE_ASK = putInBox;

  /* ---------- Messages from the side panel ---------- */

  BUS.on(function (msg, sender, reply) {
    if (!msg || typeof msg.type !== 'string' || msg.type.indexOf('rose-ai-') !== 0) return false;
    const el = msg.jobId ? jobs.get(msg.jobId) : null;
    if (msg.type === 'rose-ai-highlight') {
      if (!el || !el.isConnected) { reply({ found: [] }); return true; }
      reply({ found: HL.set(msg.jobId, el, msg.items) });
      return true;
    }
    if (msg.type === 'rose-ai-focus') { reply({ ok: HL.focus(msg.jobId, msg.index) }); return true; }
    if (msg.type === 'rose-ai-clear') { HL.clear(msg.jobId); reply({ ok: true }); return true; }
    if (msg.type === 'rose-ai-ask') { reply({ ok: putInBox(msg.text) }); return true; }
    return false;
  });
})();
