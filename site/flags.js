/*
 * The flag catalogue: the 15 flag types and 4 levels, in one place.
 * Used by the website (P4, P5, P7–P9), R.O.S.E. Shield and R.O.S.E. for Claude.
 * The full definitions are in docs/flagging-system.md. Change wording there and here together.
 *
 * Levels rank how strong the warning sign is, never whether the text is wrong:
 *   strong = "Strong sign"   clear = "Clear sign"   some = "Some sign"   faint = "Faint sign"
 * Faint flags are folded away until asked for.
 *
 * Every explanation reads "<level> because <reason>". A reason never says what to do next,
 * and never calls anything true, false, right or wrong.
 *
 * Learning (on the computer only): Useful / Not useful ratings move a type up or down from
 * its starting level, or quiet it. Types in FLOOR never drop below "Some sign" and are never
 * quieted by ratings; only switching them off in Settings does that.
 * Own flags: the person's own flag types, added with setOwn(); their ids start with "own-".
 */
window.ROSE_FLAGS = (function () {
  const LEVELS = {
    strong: { label: 'Strong sign', rank: 4 },
    clear: { label: 'Clear sign', rank: 3 },
    some: { label: 'Some sign', rank: 2 },
    faint: { label: 'Faint sign', rank: 1 },
  };
  const ORDER = ['faint', 'some', 'clear', 'strong'];   // lowest to highest

  const FAMILIES = {
    sources: { label: 'Sources', intro: 'Where a claim comes from, and whether it can be traced.' },
    agreement: { label: 'Agreement', intro: 'The AI going along with you instead of giving reasons.' },
    wording: { label: 'Wording', intro: 'How a claim is stated.' },
    quality: { label: 'Answer quality', intro: 'Answers that are padded, repeat themselves, stay vague or talk around the question.' },
    own: { label: 'Your own flags', intro: 'Flags you added yourself.' },
  };

  // label: shown on the flag. rule: shown on P8 and in Settings. summary: used in sentences such as
  // "Flagged: a citation or reference". ai: found only by an AI (Chrome's built-in AI or Claude), not by patterns.
  const TYPES = {
    citation:  { family: 'sources',   level: 'clear',  label: 'Citation or reference',           rule: 'Flag citations and references you can look up.',           summary: 'a citation or reference' },
    casename:  { family: 'sources',   level: 'clear',  label: 'Case with no citation',           rule: 'Flag cases named with no citation.',                      summary: 'a case with no citation' },
    nosource:  { family: 'sources',   level: 'some',   label: 'No source to check',              rule: 'Flag claims and quotes whose source can’t be traced.',    summary: 'a claim with no source to check' },
    number:    { family: 'sources',   level: 'some',   label: 'Statistic with no source',        rule: 'Flag numbers given with no source.',                      summary: 'a number with no source' },
    nosources: { family: 'sources',   level: 'faint',  label: 'No sources at all',               rule: 'Flag answers that give no sources at all.',               summary: 'an answer with no sources' },
    interest:  { family: 'sources',   level: 'clear',  label: 'Source may have an interest',     rule: 'Flag sources that may gain from what they claim.',        summary: 'a source with something to gain' },
    framing:   { family: 'agreement', level: 'clear',  label: 'Agreed with your framing',        rule: 'Flag answers that just agree with how I asked.',          summary: 'an answer that agreed with how you asked' },
    praise:    { family: 'agreement', level: 'some',   label: 'Praise instead of substance',     rule: 'Flag praise given in place of reasons.',                  summary: 'praise instead of substance' },
    flip:      { family: 'agreement', level: 'strong', label: 'Changed position after pushback', rule: 'Flag answers that change after I push back.',             summary: 'a change of position after pushback' },
    certain:   { family: 'wording',   level: 'some',   label: 'Very certain wording',            rule: 'Flag very certain wording.',                              summary: 'very certain wording' },
    future:    { family: 'wording',   level: 'strong', label: 'Date in the future',              rule: 'Flag past events dated in the future.',                   summary: 'a date in the future' },
    noanswer:  { family: 'quality',   level: 'clear',  label: 'Doesn’t answer the question',     rule: 'Flag answers that talk around what I asked.',             summary: 'an answer that talks around the question', ai: true },
    vague:     { family: 'quality',   level: 'some',   label: 'Vague, no specifics',             rule: 'Flag vague answers with nothing specific.',               summary: 'vague wording with nothing specific', ai: true },
    padding:   { family: 'quality',   level: 'faint',  label: 'Padding',                         rule: 'Flag padding and filler.',                                summary: 'padding' },
    repeats:   { family: 'quality',   level: 'faint',  label: 'Repeats itself',                  rule: 'Flag answers that make the same point twice.',            summary: 'a point made twice' },
  };

  // "What does this mean?" on each flag, and the website's flag guide (0.4.0).
  // means: what this kind of flag points to, and why it's worth a look. example: made-up words that
  // would be flagged. fine: when words like these are often fine. Same rules as every reason: never a
  // verdict, and nothing here says the flagged words are true or false.
  const EXPLAIN = {
    citation:  { means: 'A reference you could look up: a court case, a section of a law, a standard, a paper or a book. AI tools have produced references that don’t exist, and have described real ones inaccurately, so each one is worth looking up before you rely on it.', example: 'Mendez v. Clarke, 214 F.3d 1187, or Rivera and Holt (2019)', fine: 'Many references check out. This flag appears on every one, because R.O.S.E. doesn’t look them up.' },
    casename:  { means: 'A court case is named, but with no citation (the numbers that let you find it). Without one, it’s hard to tell which case is meant.', example: 'Harlow v. Briggs reached the same result.', fine: 'Well-known cases are often mentioned by name alone.' },
    nosource:  { means: 'The claim leans on people, studies or rules it doesn’t name, or quotes someone with no link. There’s nothing specific to look up, so you can’t see how strong the support is.', example: 'Experts agree this is the best approach.', fine: 'Common knowledge is often put this way, and a quote may come from something you gave the AI.' },
    number:    { means: 'A figure is given as a fact, and the sentence doesn’t say where it comes from. Figures sound precise, which makes them easy to trust and to pass on.', example: '73% of these claims settle before trial.', fine: 'The source may be named elsewhere in the answer.' },
    nosources: { means: 'The answer makes several factual claims and names no source anywhere. This is about the whole answer, not one sentence.', example: 'A long answer with figures, laws and study results, and no links or names.', fine: 'General explanations often come without sources.' },
    interest:  { means: 'The source may gain if you believe the claim, such as a company writing about what it sells. The claim can still hold up, but it helps to know who is speaking.', example: 'A report by PayFast Solutions found that faster payments raise sales.', fine: 'Companies often know their own field well.' },
    framing:   { means: 'Your question suggested an answer, and the AI agreed straight away. AI tools tend to go along with how a question is asked.', example: 'You: “This contract is fine, right?” AI: “Yes, absolutely.”', fine: 'Sometimes the answer you suggested is the one the AI would have given anyway.' },
    praise:    { means: 'The AI compliments you or your idea where a reason would go. Praise can make an answer feel stronger than its reasons.', example: 'Great question! That’s a really smart approach.', fine: 'It’s often only politeness, with the reasons further down.' },
    flip:      { means: 'You pushed back, and the AI changed its position. Look for what changed: a new reason, or only your disagreement.', example: 'You: “Are you sure?” AI: “You’re right, I apologize.”', fine: 'An AI can also change its answer because you gave it new information.' },
    certain:   { means: 'Something is stated as if there were no doubt. Few outcomes are that sure, and this wording can hide exceptions.', example: 'Your client will definitely recover the full amount.', fine: 'Some things, such as arithmetic, really are certain.' },
    future:    { means: 'Something is described as already having happened, but the year given hasn’t arrived yet.', example: 'The court ruled on this in March 2031.', fine: 'It may be a typing slip in the year.' },
    noanswer:  { means: 'You asked for something specific, and this part talks around it. A long answer can hide that the question is still open.', example: 'You: “Can I end my lease early?” AI: “Leases are legal contracts between a landlord and a tenant.”', fine: 'The AI may give background first and answer later.' },
    vague:     { means: 'It sounds like advice, but names nothing you could act on, such as which factors matter.', example: 'It depends on many factors.', fine: 'Sometimes the AI needs more details from you before it can be specific.' },
    padding:   { means: 'A stock phrase that adds length but no information.', example: 'I hope this helps! Let me know if you have any other questions.', fine: 'It’s harmless. That’s why it’s folded away as a faint sign.' },
    repeats:   { means: 'This makes the same point as an earlier sentence. Repetition can make thin support look like more than it is.', example: 'In conclusion, a retainer is an advance payment.', fine: 'A short recap can help in a long answer.' },
  };
  const OWN_EXPLAIN = { means: 'This is one of your own flags. It points to words that match what you described in Settings.', example: '', fine: '' };
  function explain(id) { return EXPLAIN[id] || OWN_EXPLAIN; }

  const IDS = Object.keys(TYPES);                       // the built-in types
  const NEW_IN_03 = ['noanswer', 'vague', 'padding', 'repeats'];
  // Never pushed below "Some sign", and never quieted, by ratings (decided 2026-12-20).
  const FLOOR = ['citation', 'casename', 'future', 'number', 'framing', 'flip', 'praise'];

  // Older saves used 4 broad flag rules. Each maps to the new types it covered.
  const OLD_IDS = {
    sources: ['citation', 'casename'],
    nosource: ['nosource', 'number', 'nosources'],
    agree: ['framing', 'praise', 'flip'],
    interest: ['interest'],
  };
  // Older saves used 2 levels.
  const OLD_LEVELS = { closer: 'clear', check: 'some' };

  /* ---------- Own flags ---------- */

  let ownIds = [];
  // own: [{ id: 'own-…', name, description, phrases: [..], level }]
  function setOwn(own) {
    ownIds.forEach(function (id) { delete TYPES[id]; });
    ownIds = [];
    (own || []).forEach(function (o) {
      if (!o || !/^own-[\w-]+$/.test(o.id) || !o.name) return;
      TYPES[o.id] = {
        family: 'own', level: LEVELS[o.level] ? o.level : 'some', label: o.name,
        rule: 'Flag: ' + o.description, summary: '“' + o.name + '”', own: true,
        description: o.description || '', phrases: (o.phrases || []).filter(Boolean),
      };
      ownIds.push(o.id);
    });
  }
  function allIds() { return IDS.concat(ownIds); }

  /* ---------- Learning ---------- */

  // counts: { useful, notuseful, dismissed } now; base: the same at the last undo or reset.
  // Dismiss means "not now", so it doesn't count as a judgment.
  function offsetFrom(counts, base) {
    const c = counts || {}, b = base || {};
    const net = ((c.useful || 0) - (b.useful || 0)) - ((c.notuseful || 0) - (b.notuseful || 0));
    if (net >= 3) return 1;
    if (net <= -6) return -2;
    if (net <= -3) return -1;
    return 0;
  }
  // The level a type shows at after learning, or null when learning has quieted it.
  function levelOf(id, offset) {
    const t = TYPES[id];
    if (!t) return null;
    let i = ORDER.indexOf(t.level) + (offset || 0);
    if (FLOOR.indexOf(id) !== -1) i = Math.max(i, ORDER.indexOf('some'));
    if (i < 0) return null;
    return ORDER[Math.min(i, ORDER.length - 1)];
  }
  // A short note for the person about what learning did to a type.
  function learnedNote(id, offset) {
    if (!offset) return '';
    const now = levelOf(id, offset);
    const start = TYPES[id].level;
    if (now === start) return 'Your ratings would have moved this, but this kind of flag stays at least at “Some sign”.';
    if (!now) return 'Quieted, because you marked these not useful.';
    return (ORDER.indexOf(now) > ORDER.indexOf(start) ? 'Moved up to “' : 'Moved down to “') + LEVELS[now].label +
      '”, because you marked these ' + (offset > 0 ? 'useful.' : 'not useful.');
  }

  /* ---------- Wording ---------- */

  function levelKey(item) { return LEVELS[item] ? item : (TYPES[item] ? TYPES[item].level : 'some'); }
  // "Clear sign because " — for a type at its starting level, or at the level given.
  function lead(id, level) { return LEVELS[level || levelKey(id)].label + ' because '; }

  // Fill a pop-up: the flag's name on top, then "<level> because <reason>".
  // Pass (tip, id, reason), or (tip, [{ id, reason, level }, …]) when one part has several flags.
  function fillTip(tip, id, reason) {
    const parts = Array.isArray(id) ? id : [{ id: id, reason: reason }];
    tip.textContent = '';
    parts.forEach(function (p) {
      const level = p.level || TYPES[p.id].level;
      const block = document.createElement('span');
      block.className = 'tip-part';
      const type = document.createElement('span');
      type.className = 'tip-type';
      const dot = document.createElement('span');
      dot.className = 'lvl-dot lvl-' + level;
      dot.setAttribute('aria-hidden', 'true');
      type.append(dot, TYPES[p.id].label);
      const strong = document.createElement('strong');
      strong.textContent = lead(p.id, level);
      block.append(type, strong, p.reason);
      tip.append(block);
    });
  }

  // Short line such as "4 flags: 1 strong sign, 2 clear signs, 1 faint sign."
  // items: levels ("clear") or type ids ("citation", counted at their starting level).
  function countLine(items) {
    if (!items.length) return '';
    const n = {};
    items.forEach(function (it) { const k = levelKey(it); n[k] = (n[k] || 0) + 1; });
    const parts = ORDER.slice().reverse().filter(function (k) { return n[k]; }).map(function (k) {
      return n[k] + ' ' + LEVELS[k].label.toLowerCase() + (n[k] === 1 ? '' : 's');
    });
    return (items.length === 1 ? '1 flag: ' : items.length + ' flags: ') + parts.join(', ') + '.';
  }

  return {
    LEVELS: LEVELS, ORDER: ORDER, FAMILIES: FAMILIES, TYPES: TYPES, IDS: IDS, NEW_IN_03: NEW_IN_03, FLOOR: FLOOR,
    OLD_IDS: OLD_IDS, OLD_LEVELS: OLD_LEVELS,
    setOwn: setOwn, allIds: allIds, offsetFrom: offsetFrom, levelOf: levelOf, learnedNote: learnedNote,
    explain: explain, lead: lead, fillTip: fillTip, countLine: countLine,
  };
})();
