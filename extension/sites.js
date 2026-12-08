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
 *
 * Checked on the live sites on 2026-12-07:
 *   ChatGPT  hiding, asking first, restoring and flags checked (signed out, 0.1.1).
 *            Signed-out ChatGPT puts ads inside replies; "skip" keeps them out of flags. Its page now marks
 *            messages with data-message-role; the older data-message-author-role is
 *            kept in case signed-in pages still use it.
 *   Claude   hiding, restoring and flags checked (signed in).
 *   Copilot  NOT checked: copilot.microsoft.com now redirects to copilot.com, which
 *            needs a Microsoft sign-in. Its selectors are still guesses.
 */
window.ROSE_SITES = (function () {
  const LIST = [
    {
      id: 'chatgpt', name: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'],
      composer: '#prompt-textarea, form [contenteditable="true"], form textarea',
      sendButton: 'button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label="Send message"]',
      assistant: '[data-message-role="assistant"], [data-message-author-role="assistant"]',
      user: '[data-message-role="user"], [data-message-author-role="user"]',
      body: '.markdown',
      // A reply without data-message-complete is still being written.
      streaming: '[data-message-role="assistant"]:not([data-message-complete])',
      // Signed-out ChatGPT shows ads inside the reply. Never check or flag them.
      skip: '[data-conversation-ads-supplement], [aria-label*="Sponsored"], [data-message-actions]',
    },
    {
      id: 'claude', name: 'Claude', hosts: ['claude.ai'],
      composer: 'div[contenteditable="true"].ProseMirror, fieldset [contenteditable="true"]',
      sendButton: 'button[aria-label="Send message"], button[aria-label="Send Message"]',
      assistant: '.font-claude-response, .font-claude-message, [data-testid="assistant-message"]',
      user: '[data-testid="user-message"]',
      streaming: '[data-is-streaming="true"]',
    },
    {
      id: 'copilot', name: 'Microsoft Copilot', hosts: ['copilot.microsoft.com', 'copilot.com'],
      composer: 'textarea#userInput, textarea[placeholder], [contenteditable="true"]',
      sendButton: 'button[data-testid="submit-button"], button[aria-label="Submit message"], button[aria-label="Send"]',
      assistant: '[data-content="ai-message"]',
      user: '[data-content="user-message"]',
    },
  ];

  // The local test page (extension/test/harness.html) copies ChatGPT's page structure.
  const TEST = Object.assign({}, LIST[0], { id: 'test', name: 'the test page', hosts: [] });

  function match(hostname) {
    if (window.ROSE_TEST) return TEST;
    return LIST.find(function (s) {
      return s.hosts.some(function (h) { return hostname === h || hostname.endsWith('.' + h); });
    }) || null;
  }

  return { LIST: LIST, match: match };
})();
