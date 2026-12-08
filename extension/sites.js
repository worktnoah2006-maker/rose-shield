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
 *
 * The selectors were written from what these sites used as of late 2026 and have
 * NOT yet been checked on the live sites. Copilot's are the least certain.
 */
window.ROSE_SITES = (function () {
  const LIST = [
    {
      id: 'chatgpt', name: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'],
      composer: '#prompt-textarea, form [contenteditable="true"], form textarea',
      sendButton: 'button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label="Send message"]',
      assistant: '[data-message-author-role="assistant"]',
      user: '[data-message-author-role="user"]',
      body: '.markdown',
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
      id: 'copilot', name: 'Microsoft Copilot', hosts: ['copilot.microsoft.com'],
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
