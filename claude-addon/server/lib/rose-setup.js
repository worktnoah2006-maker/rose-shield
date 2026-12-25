/*
 * Shared by the getting-started pages: P7 Get started, P8 Your setup, P9 Try it.
 * - The questions' answer choices (labels shown on screen)
 * - The list of rules R.O.S.E. Shield can suggest
 * - How answers turn into suggested rules
 * - Saving answers and rules in this browser only (nothing is sent anywhere)
 *
 * To change a hide or warn rule's wording, edit OUT_RULES below. Flag rules come
 * from the flag catalogue in flags.js (load it before this file).
 * To change which rules are suggested for a type of business, edit BUSINESS_DEFAULTS.
 */
window.ROSE = (function () {
  const STORAGE_KEY = 'rose-shield-setup';

  // Answer choices. The key is stored; the label is shown.
  const CHOICES = {
    // What the person uses AI for. "personal" skips every question about a business.
    for: { personal: 'For me', work: 'For work' },
    business: {
      law: 'Law', accounting: 'Accounting', consulting: 'Consulting', financial: 'Financial advice',
      therapy: 'Therapy or counselling', health: 'Health and care', education: 'Education',
      trades: 'Shop or trades', hospitality: 'Hospitality', hr: 'HR and hiring', property: 'Property', engineering: 'Engineering',
      charity: 'Charity', media: 'Writing, marketing or media', other: 'Other',
    },
    size: {
      solo: 'Just me', small: '2–10 people', medium: '11–50 people',
      large: '51–200 people', xlarge: 'More than 200 people',
    },
    role: {
      owner: 'Owner or partner', manager: 'Manager', staff: 'Staff member', it: 'IT or operations',
    },
    info: {
      names: 'Client or customer names',
      ids: 'ID numbers, such as Social Insurance, passport, NHS or tax numbers',
      accounts: 'Account or card numbers',
      health: 'Health information',
      cases: 'Case, file or order numbers',
      payments: 'Payment amounts',
      addresses: 'Home addresses and phone numbers',
    },
    worries: {
      leak: 'Sensitive data leaking',
      sources: 'Made-up sources or cases',
      nosource: 'Numbers or claims with no source',
      agree: 'AI that just agrees with me',
      interest: 'Sources with something to gain',
    },
    tools: {
      browser: 'A chatbot in a web browser',
      everyday: 'AI built into our everyday software, such as email or documents',
      industry: 'AI built into our industry software',
      none: 'None yet',
      unsure: 'Not sure',
    },
    checks: {
      nobody: 'Nobody, really',
      writer: 'The person who wrote it',
      second: 'A second person reviews it',
      noclient: "We don't use AI for client work",
    },
  };

  // How answers are worded inside the "Suggested: …" reasons on P8.
  const REASON_WORDS = {
    info: {
      names: 'client or customer names', ids: 'ID numbers', accounts: 'account or card numbers',
      health: 'health information', cases: 'case, file or order numbers', payments: 'payment amounts',
      addresses: 'home addresses and phone numbers',
    },
    worries: {
      sources: 'made-up sources or cases', nosource: 'numbers or claims with no source',
      agree: 'AI that just agrees with you', interest: 'sources with something to gain',
    },
  };

  // Group names used in "Common for …" reasons.
  const BUSINESS_GROUP = {
    law: 'law firms', accounting: 'accounting firms', consulting: 'consulting firms',
    financial: 'financial advisers', therapy: 'therapy and counselling practices',
    health: 'health and care providers', education: 'schools and education', trades: 'shops and trades',
    hospitality: 'hospitality businesses', hr: 'teams that hire', property: 'property businesses', engineering: 'engineering firms',
    charity: 'charities', media: 'writing, marketing and media work', other: 'most businesses',
  };

  // Shown beside the health rule (0.6.0): what its check can and can't do.
  const HEALTH_NOTE = 'Shield spots common health words, such as conditions, medicines and tests, and asks before hiding them. It misses some, so read your message before you send it.';

  // Every rule R.O.S.E. Shield can suggest.
  // side "out" = before sending (hide or warn); side "in" = in the AI's answer (flag).
  const OUT_RULES = [
    { id: 'names',     side: 'out', text: 'Never send client or customer names.' },
    { id: 'ids',       side: 'out', text: 'Hide ID numbers, such as Social Insurance, passport, NHS and tax numbers.' },
    { id: 'accounts',  side: 'out', text: 'Hide account and card numbers, including IBANs.' },
    { id: 'secrets',   side: 'out', text: 'Hide passwords and access keys.' },
    { id: 'health',    side: 'out', text: 'Ask before hiding health information.' },
    { id: 'cases',     side: 'out', text: 'Hide case, file and order numbers.' },
    { id: 'addresses', side: 'out', text: 'Hide home addresses and phone numbers.' },
    { id: 'payments',  side: 'out', text: 'Warn me before sending payment amounts.' },
  ];
  const F = window.ROSE_FLAGS;
  const FLAG_RULES = F.IDS.map(function (id) {
    return { id: id, side: 'in', family: F.TYPES[id].family, text: F.TYPES[id].rule };
  });
  const RULES = OUT_RULES.concat(FLAG_RULES);

  // Which flag types each worry on P7 points to.
  const WORRY_FLAGS = F.OLD_IDS;

  // Rules suggested for each type of business, even if not ticked in the form.
  const BUSINESS_DEFAULTS = {
    law: ['names', 'cases', 'citation', 'casename'],
    accounting: ['names', 'ids', 'accounts', 'payments'],
    consulting: ['names', 'payments', 'interest'],
    financial: ['names', 'ids', 'accounts', 'interest'],
    therapy: ['names', 'health'],
    health: ['names', 'health', 'ids', 'addresses', 'nosource'],
    education: ['names', 'ids', 'citation'],
    trades: ['names', 'addresses', 'payments'],
    hospitality: ['names', 'ids', 'accounts', 'cases'],
    hr: ['names', 'ids', 'addresses', 'payments', 'health'],
    property: ['names', 'addresses', 'payments'],
    engineering: ['names', 'cases', 'citation', 'number'],
    charity: ['names', 'addresses', 'payments', 'number'],
    media: ['names', 'nosource', 'number'],
    other: ['names'],
  };

  // Used when there are no answers at all: every rule starts on, so nothing is left unprotected by default.
  const DEFAULT_RULES = OUT_RULES.map(function (r) { return r.id; }).concat(F.IDS);

  /* ---------- Saving in this browser ---------- */

  const RULES_VERSION = 5;

  // Saves from before the 11 flag types used 4 broad flag rules: switch each to the types it covered.
  // The two types with no older rule (certain, future) start on. Saves from before 0.3 (version 2)
  // get the 4 answer-quality types switched on. Saves from before 0.5 (version 3) get the rule for
  // passwords and access keys, and saves from before 0.6 (version 4) get the health rule: it only asks.
  function upgrade(data) {
    if (!data || !Array.isArray(data.rules) || data.rulesVersion === RULES_VERSION) return data;
    const next = [];
    function add(id) { if (next.indexOf(id) === -1) next.push(id); }
    if (data.rulesVersion >= 2) data.rules.forEach(add);
    else {
      data.rules.forEach(function (id) { (F.OLD_IDS[id] || [id]).forEach(add); });
      ['certain', 'future'].forEach(add);
    }
    if (!(data.rulesVersion >= 3)) F.NEW_IN_03.forEach(add);
    if (!(data.rulesVersion >= 4)) add('secrets');
    add('health');
    data.rules = RULES.map(function (r) { return r.id; }).filter(function (id) { return next.indexOf(id) !== -1; });
    data.rulesVersion = RULES_VERSION;
    return data;
  }

  function load() {
    try { return upgrade(JSON.parse(localStorage.getItem(STORAGE_KEY))) || null; } catch (e) { return null; }
  }
  function save(data) {
    if (data && Array.isArray(data.rules)) data.rulesVersion = RULES_VERSION;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }

  /* ---------- Answers → suggested rules ---------- */

  // Returns { ruleId: "reason it was suggested" } in the order of RULES.
  function suggest(answers) {
    const why = {};
    function add(id, reason) { if (!why[id]) why[id] = reason; }
    if (!answers) { DEFAULT_RULES.forEach(function (id) { add(id, 'A good place to start.'); }); return order(why); }

    (answers.info || []).forEach(function (id) {
      if (REASON_WORDS.info[id]) add(id, 'You said you handle ' + REASON_WORDS.info[id] + '.');
    });
    const worries = answers.worries || [];
    if (worries.indexOf('leak') !== -1) {
      add('names', "You're worried about sensitive data leaking.");
      add('ids', "You're worried about sensitive data leaking.");
      add('secrets', "You're worried about sensitive data leaking.");
    }
    Object.keys(WORRY_FLAGS).forEach(function (worry) {
      if (worries.indexOf(worry) === -1) return;
      WORRY_FLAGS[worry].forEach(function (id) { add(id, "You're worried about " + REASON_WORDS.worries[worry] + '.'); });
    });
    // Someone using AI for themselves never sees a reason about a business.
    const personal = answers.for === 'personal';
    if (answers.checks === 'nobody' && !personal) {
      F.IDS.forEach(function (id) { add(id, 'Nobody checks AI work at your business today.'); });
    }
    const business = BUSINESS_DEFAULTS[answers.business] ? answers.business : 'other';
    if (!personal) (BUSINESS_DEFAULTS[business] || []).forEach(function (id) { add(id, 'Common for ' + BUSINESS_GROUP[business] + '.'); });
    // Every hiding rule starts on too, whatever the answers were: the answers only change the reason
    // shown, so answering the questions never hides less than skipping them (0.5.0).
    OUT_RULES.forEach(function (r) { add(r.id, 'On by default, so nothing is left out. Switch it off if you don’t need it.'); });
    // Every flag type starts on: R.O.S.E. Shield leans towards flagging, and you can switch any of them off.
    F.IDS.forEach(function (id) { add(id, 'On by default. Switch it off if you don’t need it.'); });
    return order(why);
  }

  function order(why) {
    const out = {};
    RULES.forEach(function (r) { if (why[r.id]) out[r.id] = why[r.id]; });
    return out;
  }

  // The rules currently switched on: the visitor's own choice if saved, otherwise the suggestions.
  function activeRules(data) {
    if (data && Array.isArray(data.rules)) return data.rules.slice();
    return Object.keys(suggest(data ? data.answers : null));
  }

  function ruleById(id) { return RULES.find(function (r) { return r.id === id; }); }

  /* ---------- Rules code: P8 → the extension's settings page ---------- */
  // A short, readable code listing the rules switched on, e.g. "ROSE-RULES-4: names, cases, citation".
  // It holds rule names only, never answers or details. The visitor copies it on P8 and pastes it
  // into the extension's "Import rules from the website" box.
  // Version 2 (0.3) knows the answer-quality types. A version 1 code was made before they existed,
  // so they're switched on when it's read, as they are for everyone else. Version 3 (0.5) has the
  // rule for passwords and access keys, and version 4 (0.6) the one that asks about health words. Both
  // are switched on when an older code is read.
  const CODE_PREFIX = 'ROSE-RULES-4:';
  const OLD_PREFIXES = ['ROSE-RULES-1:', 'ROSE-RULES-2:', 'ROSE-RULES-3:'];
  function rulesCode(rules) {
    const on = RULES.map(function (r) { return r.id; }).filter(function (id) { return rules.indexOf(id) !== -1; });
    return CODE_PREFIX + ' ' + on.join(', ');
  }
  // Returns the rule ids in the code, or null if it isn't a rules code.
  function readRulesCode(text) {
    const s = String(text || '').trim();
    const up = s.toUpperCase();
    const prefix = [CODE_PREFIX].concat(OLD_PREFIXES).find(function (x) { return up.indexOf(x) === 0; });
    if (!prefix) return null;
    const ids = s.slice(prefix.length).split(/[\s,]+/).filter(Boolean);
    if (prefix === OLD_PREFIXES[0]) F.NEW_IN_03.forEach(function (id) { if (ids.indexOf(id) === -1) ids.push(id); });
    const old = OLD_PREFIXES.indexOf(prefix);
    if (old !== -1 && old < 2 && ids.indexOf('secrets') === -1) ids.push('secrets');
    if (old !== -1 && ids.indexOf('health') === -1) ids.push('health');
    return RULES.map(function (r) { return r.id; }).filter(function (id) { return ids.indexOf(id) !== -1; });
  }

  return {
    CHOICES: CHOICES, HEALTH_NOTE: HEALTH_NOTE, RULES: RULES, FAMILIES: F.FAMILIES,
    load: load, save: save, suggest: suggest, activeRules: activeRules, ruleById: ruleById,
    rulesCode: rulesCode, readRulesCode: readRulesCode,
  };
})();
