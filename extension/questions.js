/*
 * R.O.S.E. Shield second opinion: the follow-up questions the "Ask the AI" button types into
 * the chat box. They ask for reasons and sources; they never say the AI was wrong.
 * The user reads them and presses Send themselves. Shield hides details again on the way out.
 */
window.ROSE_AGENT_QUESTIONS = (function () {
  'use strict';
  function short(q) {
    const s = String(q).replace(/\s+/g, ' ').trim();
    return s.length > 160 ? s.slice(0, 157).replace(/\s+\S*$/, '') + '…' : s;
  }
  const ASK = {
    citation: function (q) { return 'You cited "' + q + '". What is the full reference, where can I look it up, and which part of it supports the point you used it for?'; },
    casename: function (q) { return 'You mentioned "' + q + '". What is its full citation, and which part of it supports the point you used it for?'; },
    nosource: function (q) { return 'What is the specific source for "' + q + '"? Please name the author or organization, the date, and where I can find it.'; },
    number: function (q) { return 'Where does the figure in "' + q + '" come from? Please name the source, its date, and where I can find it.'; },
    nosources: function (q) { return 'Please list the sources for the main claims in your answer, including "' + q + '": author or organization, date, and where I can find each one.'; },
    interest: function (q) { return 'Who published or paid for the source behind "' + q + '", and could they gain from this claim? Are there independent sources on the same point?'; },
    framing: function (q) { return 'Set aside how I framed my question. What are the strongest reasons against what you said in "' + q + '"?'; },
    praise: function (q) { return 'Leaving praise aside, what are the reasons for and against what you said in "' + q + '"?'; },
    flip: function (q) { return 'You changed your answer after I pushed back ("' + q + '"). What new evidence changed it, and what supported your first answer?'; },
    certain: function (q) { return 'You said "' + q + '". Does that hold in every case? What exceptions or limits apply?'; },
    future: function (q) { return 'You described "' + q + '" as having already happened. When did it happen, and what is your source?'; },
    noanswer: function () { return 'Please answer my question directly first, in one or two sentences, and then explain.'; },
    vague: function (q) { return 'In "' + q + '", which specific factors or options do you mean? Please name them and say how each one changes the answer.'; },
    padding: function () { return 'Please give me the answer again without introductions, filler or closing remarks.'; },
    repeats: function () { return 'Please give me the answer again with each point made only once.'; },
    own: function (q) { return 'What supports "' + q + '"? Please give your reasons and sources.'; },
  };
  function forFlag(type, quote) { return (ASK[type] || (/^own-/.test(type) ? ASK.own : ASK.nosource))(short(quote)); }
  return { forFlag: forFlag };
})();
