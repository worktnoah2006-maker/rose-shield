/*
 * Where R.O.S.E. Shield finds things on each AI chat website.
 *
 * AI websites change their pages often. When the extension stops working on a site,
 * this is the file to check first: open the site, inspect the message box, the send
 * button and a reply, and update the selectors below.
 *
 *   composer    the box you type your message in
 *   sendButton  the button that sends it
 *   assistant   one AI reply (the whole reply, one element per reply)
 *   user        one of your own messages
 *   body        (optional) the part of a reply that holds the text, inside "assistant"
 *   streaming   (optional) matches a reply that is still being written
 *   skip        (optional) parts inside a reply that aren't the AI's answer, such as ads
 *   answer      the blocks that hold the answer's own text, for "Copy with your details". All of them, in order
 *   chatPage    which addresses on the site are chat pages. On these, a message box must be
 *               found; if it isn't, R.O.S.E. Shield warns that it isn't protecting the page.
 *
 * Read from the live sites on 2026-12-24 (0.7.0). Signed-out ChatGPT has no ".markdown" any more: the
 * answer is in [data-assistant-markdown-root], and the ads, the "Log in for more…" card and the buttons
 * are outside it. Claude writes each part of an answer in a .standard-markdown block, with thinking
 * titles, documents, buttons and times beside them. Signed-in ChatGPT wasn't seen, so .markdown stays.
 * Checked on the live sites on 2026-12-07, and again on 2026-12-10: ChatGPT's message box is now
 * textarea#mobile-composer-prompt (name="prompt"), matched by "form textarea"; its Send button
 * is button[aria-label="Send message"]. Claude unchanged. Both worked end to end.
 * Checked on the live sites on 2026-12-07:
 *   ChatGPT  hiding, asking first, restoring and flags checked (signed out, 0.1.1).
 *            Signed-out ChatGPT puts ads inside replies; "skip" keeps them out of flags. Its page now marks
 *            messages with data-message-role; the older data-message-author-role is
 *            kept in case signed-in pages still use it.
 *   Claude   hiding, restoring and flags checked (signed in).
 *   Copilot  removed in 0.1.3: never tested on the real site, so it isn't offered.
 */
window.ROSE_SITES = (function () {
  const LIST = [
    {
      id: 'chatgpt', name: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'],
      composer: '#prompt-textarea, form [contenteditable="true"], form textarea',
      sendButton: 'button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label="Send message"]',
      assistant: '[data-message-role="assistant"], [data-message-author-role="assistant"]',
      user: '[data-message-role="user"], [data-message-author-role="user"]',
      body: '.markdown, [data-assistant-markdown-root]',
      answer: '.markdown, [data-assistant-markdown-root]',
      // A reply without data-message-complete is still being written.
      streaming: '[data-message-role="assistant"]:not([data-message-complete])',
      // Signed-out ChatGPT shows ads inside the reply. Never check or flag them.
      // The same for its "Log in for more…" card, and the title bar of an email draft.
      skip: '[data-conversation-ads-supplement], [data-conversation-inline-beacon], [data-message-attribution], [data-assistant-writing-block] header[data-conversation-part="header"], [aria-label*="Sponsored"], [data-message-actions]',
      // The start page, a chat (/c/… or /uc/…, seen 2026-12-10) and a custom GPT (/g/…).
      chatPage: /^\/(c\/|uc\/|g\/|$)/,
    },
    {
      id: 'claude', name: 'Claude', hosts: ['claude.ai'],
      composer: 'div[contenteditable="true"].ProseMirror, fieldset [contenteditable="true"]',
      sendButton: 'button[aria-label="Send message"], button[aria-label="Send Message"]',
      assistant: '.font-claude-response, .font-claude-message, [data-testid="assistant-message"]',
      user: '[data-testid="user-message"]',
      answer: '.standard-markdown',
      streaming: '[data-is-streaming="true"]',
      // "Claude responded: …" for screen readers, thinking titles, buttons and times.
      skip: 'h3.sr-only, .sr-only, [data-testid="TurnStatus"], [data-testid="message-actions"], [role="toolbar"], time',
      // A new chat, a chat (/chat/…) and a project (/project/…).
      chatPage: /^\/(new|chat\/|project\/)/,
    },
  ];

  // The local test page (extension/test/harness.html) copies ChatGPT's page structure.
  // With ?site=claude it looks for answers the way it does on Claude.
  const TEST = Object.assign({}, LIST[0], { id: 'test', name: 'the test page', hosts: [], chatPage: /harness/ });
  if (window.ROSE_TEST === 'claude') ['assistant', 'user', 'body', 'answer', 'streaming', 'skip'].forEach(function (k) { TEST[k] = LIST[1][k]; });

  function match(hostname) {
    if (window.ROSE_TEST) return TEST;
    return LIST.find(function (s) {
      return s.hosts.some(function (h) { return hostname === h || hostname.endsWith('.' + h); });
    }) || null;
  }

  return { LIST: LIST, match: match };
})();
