/*
 * The flag catalogue: the 11 flag types and 2 levels, in one place.
 * Used by P4 (tutorial), P5 (Why it matters), P7–P9 (via rose-setup.js) and P9 (try.js).
 * The full definitions are in docs/flagging-system.md. Change wording there and here together.
 *
 * Levels (by what is at stake if the part is relied on without checking):
 *   closer = "Take a closer look": could put a client or a piece of work at real risk.
 *   check  = "Worth checking": a weaker sign that deserves a second look.
 *
 * Every explanation reads "<level> because <reason>". A reason never says what to do next,
 * and never calls anything true, false, right or wrong.
 */
window.ROSE_FLAGS = (function () {
  const LEVELS = {
    closer: { label: 'Take a closer look', rank: 2 },
    check: { label: 'Worth checking', rank: 1 },
  };

  const FAMILIES = {
    sources: { label: 'Sources', intro: 'Where a claim comes from, and whether it can be traced.' },
    agreement: { label: 'Agreement', intro: 'The AI going along with you instead of giving reasons.' },
    wording: { label: 'Wording', intro: 'How a claim is stated.' },
  };

  // label: shown on the flag. rule: shown on P8. summary: used in sentences such as "Flagged: a legal citation".
  const TYPES = {
    citation:  { family: 'sources',   level: 'closer', label: 'Legal citation',                  rule: 'Flag legal citations.',                                   summary: 'a legal citation' },
    casename:  { family: 'sources',   level: 'closer', label: 'Case with no citation',           rule: 'Flag cases named with no citation.',                      summary: 'a case with no citation' },
    nosource:  { family: 'sources',   level: 'check',  label: 'No source to check',              rule: 'Flag claims whose source is unnamed or can’t be traced.', summary: 'a claim with no source to check' },
    number:    { family: 'sources',   level: 'check',  label: 'Statistic with no source',        rule: 'Flag numbers given with no source.',                      summary: 'a number with no source' },
    nosources: { family: 'sources',   level: 'check',  label: 'No sources at all',               rule: 'Flag answers that give no sources at all.',               summary: 'an answer with no sources' },
    interest:  { family: 'sources',   level: 'check',  label: 'Source may have an interest',     rule: 'Flag sources that may gain from what they claim.',        summary: 'a source with something to gain' },
    framing:   { family: 'agreement', level: 'closer', label: 'Agreed with your framing',        rule: 'Flag answers that just agree with how I asked.',          summary: 'an answer that agreed with how you asked' },
    praise:    { family: 'agreement', level: 'check',  label: 'Praise instead of substance',     rule: 'Flag praise given in place of reasons.',                  summary: 'praise instead of substance' },
    flip:      { family: 'agreement', level: 'closer', label: 'Changed position after pushback', rule: 'Flag answers that change after I push back.',             summary: 'a change of position after pushback' },
    certain:   { family: 'wording',   level: 'check',  label: 'Very certain wording',            rule: 'Flag very certain wording.',                              summary: 'very certain wording' },
    future:    { family: 'wording',   level: 'check',  label: 'Date in the future',              rule: 'Flag past events dated in the future.',                   summary: 'a date in the future' },
  };

  const IDS = Object.keys(TYPES);

  // Older saves used 4 broad flag rules. Each maps to the new types it covered.
  const OLD_IDS = {
    sources: ['citation', 'casename'],
    nosource: ['nosource', 'number', 'nosources'],
    agree: ['framing', 'praise', 'flip'],
    interest: ['interest'],
  };

  function lead(id) { return LEVELS[TYPES[id].level].label + ' because '; }

  // Fill a pop-up: the flag's name on top, then "<level> because <reason>".
  // Pass (tip, id, reason), or (tip, [{ id, reason }, …]) when one part has several flags.
  function fillTip(tip, id, reason) {
    const parts = Array.isArray(id) ? id : [{ id: id, reason: reason }];
    tip.textContent = '';
    parts.forEach(function (p, i) {
      const block = document.createElement('span');
      block.className = 'tip-part';
      const type = document.createElement('span');
      type.className = 'tip-type';
      const dot = document.createElement('span');
      dot.className = 'lvl-dot lvl-' + TYPES[p.id].level;
      dot.setAttribute('aria-hidden', 'true');
      type.append(dot, TYPES[p.id].label);
      const strong = document.createElement('strong');
      strong.textContent = lead(p.id);
      block.append(type, strong, p.reason);
      tip.append(block);
    });
  }

  // Short line such as "3 flags: 2 take a closer look, 1 worth checking."
  function countLine(ids) {
    if (!ids.length) return '';
    const closer = ids.filter(function (id) { return TYPES[id].level === 'closer'; }).length;
    const check = ids.length - closer;
    const parts = [];
    if (closer) parts.push(closer + ' to take a closer look at');
    if (check) parts.push(check + ' worth checking');
    return (ids.length === 1 ? '1 flag: ' : ids.length + ' flags: ') + parts.join(', ') + '.';
  }

  return { LEVELS: LEVELS, FAMILIES: FAMILIES, TYPES: TYPES, IDS: IDS, OLD_IDS: OLD_IDS, lead: lead, fillTip: fillTip, countLine: countLine };
})();
