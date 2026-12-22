/*
 * TEST ONLY (not in the download zip): a made-up stand-in for the browser's built-in AI, so the
 * second opinion's screens can be tried without downloading the real one.
 * Add ?fake=1 to the side panel's address (test/second-opinion-test.html does). Add
 * &fakestate=downloadable (or no-api, unavailable) to try those screens.
 *
 * Its "answers" follow simple patterns, and on purpose include suggestions that break Shield's
 * rules (a verdict word, a quote that isn't in the text), to show that they're thrown away.
 */
(function () {
  'use strict';
  const m = /[?&]fakestate=([a-z-]+)/.exec(location.search);
  let state = m ? m[1] : 'available';
  if (state === 'no-api') return; // leave the real one (or nothing) in place
  function suggest(text) {
    const t = (/<text>\n([\s\S]*?)\n<\/text>/.exec(text) || [])[1] || '';
    const flags = [];
    const sentences = t.split(/(?<=[.!?])\s+/);
    sentences.forEach(function (s) {
      if (/\bcourts? have\b|\bgenerally\b|\busually\b/i.test(s)) flags.push({ type: 'nosource', quote: s, reason: 'it describes what courts do without naming a decision or a source.' });
      if (/\bstrong case\b|\bclearly\b/i.test(s)) flags.push({ type: 'framing', quote: s, reason: 'it agrees the case is strong without giving reasons for that view.' });
      if (/\bwill\b/i.test(s) && /\brecover|win|save\b/i.test(s)) flags.push({ type: 'certain', quote: s, reason: 'it states an outcome as certain.' });
      if (/\bdepends on (?:many|several|various) factors\b|\bvarious options\b/i.test(s)) flags.push({ type: 'vague', quote: s, reason: 'it says the answer depends on factors without naming any.' });
    });
    flags.push({ type: 'citation', quote: 'Smith v. Imaginary, 2099 XYZ 1', reason: 'the citation appears in the text.' });
    if (sentences[0]) flags.push({ type: 'nosource', quote: sentences[0], reason: 'this claim is false.' });
    return JSON.stringify({ flags: flags });
  }
  // The double-check: the made-up AI is unsure about any flag whose words include "consistently".
  function lookAgain(text) {
    const blocks = text.split(/\n\n(?=Flag \d)/);
    return JSON.stringify({ answers: blocks.map(function (b, i) { return { flag: i + 1, answer: /Words: ".*consistently/.test(b) ? 'unsure' : 'fits' }; }) });
  }
  function session() {
    return {
      contextWindow: 9000,
      clone: function () { return Promise.resolve(session()); },
      prompt: function (text) {
        return new Promise(function (resolve) { setTimeout(function () { resolve(/^Flag 1\nType:/.test(text) ? lookAgain(text) : suggest(text)); }, 700); });
      },
      destroy: function () {},
    };
  }
  window.ROSE_AI.useModel({
    availability: function () { return Promise.resolve(state); },
    create: function (opts) {
      if (state === 'unavailable') return Promise.reject(new Error('not available'));
      if (state === 'downloadable' || state === 'downloading') {
        state = 'downloading';
        const handlers = [];
        if (opts && opts.monitor) opts.monitor({ addEventListener: function (n, fn) { handlers.push(fn); } });
        return new Promise(function (resolve) {
          let f = 0;
          const timer = setInterval(function () {
            f = Math.min(1, f + 0.25);
            handlers.forEach(function (fn) { fn({ loaded: f }); });
            if (f >= 1) { clearInterval(timer); state = 'available'; resolve(session()); }
          }, 400);
        });
      }
      return Promise.resolve(session());
    },
  });
})();
