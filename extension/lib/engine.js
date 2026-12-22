/*
 * R.O.S.E. Shield engine, used by the browser extension (copied to extension/lib by
 * extension/copy-shared.py). Edit it here, then run that script.
 *
 * Everything here runs in the visitor's browser. Nothing in this file makes a network request.
 * Based on the demo engine in app/core, updated to the flag catalogue in flags.js
 * (definitions in docs/flagging-system.md).
 *
 *   protect(text, options)  -> hides sensitive details before the text goes to an AI
 *   check(answer, options)  -> puts the details back and finds the parts worth checking
 *
 * Early version: detection is pattern-based. It will miss things, and it will sometimes
 * flag things that are fine. Health information can't be spotted automatically.
 */
window.ROSE_ENGINE = (function () {
  'use strict';

  /* ---------- Helpers ---------- */

  function findAll(re, text, map) {
    const out = [];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m[0] === '') { re.lastIndex++; continue; }
      const r = map ? map(m) : { start: m.index, end: m.index + m[0].length, text: m[0] };
      if (r) out.push(r);
    }
    return out;
  }
  function groupSpan(m, g) {
    const start = m.index + m[0].indexOf(m[g]);
    return { start: start, end: start + m[g].length, text: m[g] };
  }
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function luhn(digits) {
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = +digits[i];
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }
  function listMatches(terms, text) {
    let out = [];
    (terms || []).forEach(function (term) {
      if (!term) return;
      const re = new RegExp('(?<![\\w])' + escapeRe(term) + '(?![\\w])', 'gi');
      out = out.concat(findAll(re, text));
    });
    return out;
  }

  // Splits text into sentences without breaking on legal abbreviations like "v." or "Cir.".
  const ABBREVIATIONS = new Set([
    'v', 'vs', 'cir', 'corp', 'inc', 'co', 'no', 'mr', 'mrs', 'ms', 'dr', 'st', 'f', 'u.s', 'ct',
    'supp', 'e.g', 'i.e', 'jr', 'sr', 'ltd', 'llc', 'etc', 'app', 'cal', 'n.y', 'al', 'et', 'p', 'a',
    'so', 'n.e', 's.e', 's.w', 'n.w', 'ed', 'rptr', 'fed', 'sec', 'art', 'para',
  ]);
  function sentences(text) {
    const out = [];
    let start = 0;
    const re = /[.!?]+["')\]]*\s+|\n+/g;
    let m;
    while ((m = re.exec(text))) {
      const end = m.index + m[0].length;
      if (m[0][0] !== '\n') {
        const before = text.slice(start, m.index + 1);
        const word = (before.match(/([\w.']+)\.$/) || [])[1];
        const next = text[end] || '';
        if (word && ABBREVIATIONS.has(word.toLowerCase())) continue;
        if (next && !/[A-Z"'(\n]/.test(next)) continue;
      }
      out.push({ start: start, end: end, text: text.slice(start, end) });
      start = end;
    }
    if (start < text.length) out.push({ start: start, end: text.length, text: text.slice(start) });
    return out;
  }

  /* ---------- Outgoing: what can be hidden ---------- */

  // kind = the placeholder word, e.g. [NAME_1]. rule = the P8 rule that switches it on
  // (no rule = always on: the visitor's own list). action "warn" asks before sending.
  const KINDS = {
    NAME:        { label: 'name or private term', plural: 'names or private terms' },
    ID_NUMBER:   { label: 'ID number', plural: 'ID numbers' },
    BIRTH_DATE:  { label: 'date of birth', plural: 'dates of birth' },
    ACCOUNT:     { label: 'account number', plural: 'account numbers' },
    CARD:        { label: 'card number', plural: 'card numbers' },
    CASE_NUMBER: { label: 'case or file number', plural: 'case or file numbers' },
    ADDRESS:     { label: 'street address', plural: 'street addresses' },
    POSTAL_CODE: { label: 'postal code', plural: 'postal codes' },
    PHONE:       { label: 'phone number', plural: 'phone numbers' },
    EMAIL:       { label: 'email address', plural: 'email addresses' },
    AMOUNT:      { label: 'payment amount', plural: 'payment amounts' },
  };

  // One word of a name after a title. An apostrophe inside counts (O'Brien), but not "'s" (Ortiz's).
  const TITLE_WORD = "[A-Z](?:[a-zA-Z-]|['’](?!s\\b)(?=[A-Za-z]))+";
  const TITLE_NAME_RE = new RegExp('\\b(?:Mr|Mrs|Ms|Miss|Dr|Judge|Justice)\\.?\\s+' + TITLE_WORD + '(?:\\s+' + TITLE_WORD + ')?', 'g');

  /* Guessed names: a common first name (first-names.js) followed by a capitalized word, such as
     "Sarah Chen" or "Sarah J. O'Brien". Shield asks before hiding these. */
  // A surname: Chen, O'Brien, McDonald, Smith-Jones. Letters with accents count.
  const SURNAME = "(?:\\p{Lu}['’])?\\p{Lu}\\p{Ll}+(?:\\p{Lu}\\p{Ll}+)?(?:-\\p{Lu}\\p{Ll}+)?";
  const GUESS_RE = new RegExp('(?<![\\p{L}\\p{N}\'’.-])(\\p{Lu}\\p{Ll}+(?:-\\p{Lu}\\p{Ll}+)?)' +
    '((?:[ \\t]+\\p{Lu}\\.)?(?:[ \\t]+' + SURNAME + ')(?:[ \\t]+' + SURNAME + ')?)(?![\\p{L}\\p{N}])', 'gu');
  // Capitalized words that show it's a place or a body, not a person ("Jordan Valley", "Jackson Memorial Hospital").
  const PLACE_WORDS = new Set(('street st avenue ave road rd drive boulevard blvd lane court way place crescent ' +
    'trail highway parkway square park valley mills falls lake river hill hills heights beach bay island point ' +
    'springs creek harbour harbor county city town township village region province state university college ' +
    'school academy institute hospital clinic centre center church cathedral museum library gallery hall tower ' +
    'building mall bank group inc corp ltd company foundation fund trust society association council committee ' +
    'board act bill law day week month year police department ministry agency report award prize hotel airport ' +
    'station bridge arena stadium theatre theater league cup series alert memorial').split(' '));
  // Ordinary capitalized words that can't be a surname ("Sarah Chen Monday" is still "Sarah Chen").
  const PLAIN_WORDS = new Set(('monday tuesday wednesday thursday friday saturday sunday january february march ' +
    'april may june july august september october november december ' +
    'the and or of in on at to for with from by is was are if but so as an my your our their his her its we ' +
    'you they he she it this that these those there here what when where who why how yes no not please thanks ' +
    'thank dear hi hello re fwd mr mrs ms dr').split(' '));
  // A word just before that makes it part of a place name: "Saint John", "Lake Louise".
  const PLACE_BEFORE = /(?:^|[^\p{L}])(?:St|Ste|Saint|Sainte|Mount|Mt|Fort|Port|Lake|Cape|San|Santa|Los|Las|New|Prince|Lady)\.?[ \t]+$/u;
  function guessNames(t, o) {
    const first = window.ROSE_FIRST_NAMES;
    if (!first || !first.size) return [];
    const notNames = new Set((o.notNames || []).map(function (s) { return String(s).replace(/\s+/g, ' ').trim().toLowerCase(); }));
    const low = function (w) { return w.toLowerCase(); };
    // Where the guessed name ends, or -1 if it isn't one.
    function guessEnd(m) {
      if (!first.has(low(m[1].split('-')[0]))) return -1;
      const words = m[2].trim().split(/[ \t]+/).filter(function (w) { return !/^\p{Lu}\.$/u.test(w); });
      if (PLACE_WORDS.has(low(words[0])) || PLAIN_WORDS.has(low(words[0]))) return -1;
      // The capitalized words after the surname, as in "Jackson Memorial Hospital", can show it's a place.
      const rest = t.slice(m.index + m[0].length).match(/^(?:[ \t]+\p{Lu}[\p{L}'’-]*){1,2}/u);
      const later = words.slice(1).concat(rest ? rest[0].trim().split(/[ \t]+/) : []);
      if (later.some(function (w) { return PLACE_WORDS.has(low(w)); })) return -1;
      if (PLACE_BEFORE.test(t.slice(Math.max(0, m.index - 12), m.index))) return -1;
      let end = m.index + m[0].length;
      // "Sarah Chen Monday": stop after the surname.
      if (words.length > 1 && PLAIN_WORDS.has(low(words[1]))) end = m.index + m[0].lastIndexOf(words[1]) - 1;
      while (end > m.index && /[ \t]/.test(t[end - 1])) end--;
      return notNames.has(t.slice(m.index, end).replace(/\s+/g, ' ').toLowerCase()) ? -1 : end;
    }
    const out = [];
    GUESS_RE.lastIndex = 0;
    let m;
    while ((m = GUESS_RE.exec(t))) {
      const end = guessEnd(m);
      if (end > 0) { out.push({ start: m.index, end: end, text: t.slice(m.index, end) }); GUESS_RE.lastIndex = end; }
      // Not a name: look again from the next word ("Thanks Sarah Chen").
      else GUESS_RE.lastIndex = m.index + m[1].length;
    }
    return out;
  }

  const OUT = [
    { kind: 'NAME', priority: 3, detect: function (t, o) { return listMatches(o.terms, t); } },
    { kind: 'NAME', rule: 'names', priority: 1, detect: function (t) { return findAll(TITLE_NAME_RE, t); } },
    // Lowest priority: anything else found in the same words wins.
    { kind: 'NAME', rule: 'names', action: 'warn', ask: 'name', priority: 0, detect: guessNames },
    // US Social Security numbers (123-45-6789).
    { kind: 'ID_NUMBER', rule: 'ids', priority: 2, detect: function (t) { return findAll(/\b\d{3}-\d{2}-\d{4}\b/g, t); } },
    // Any nine digits written right after "SIN", "SSN" or "social insurance/security number".
    { kind: 'ID_NUMBER', rule: 'ids', priority: 2,
      detect: function (t) {
        return findAll(/\b(?:SIN|SSN|S\.I\.N\.|social (?:insurance|security)(?: number| no\.?)?)\s*[:#]?\s*(\d{3}[ -]?\d{2,3}[ -]?\d{3,4})\b/gi, t, function (m) { return groupSpan(m, 1); });
      } },
    // Canadian Social Insurance Numbers (123 456 782): nine digits that pass the SIN check digit.
    // A SIN never starts with 0 or 8.
    { kind: 'ID_NUMBER', rule: 'ids', priority: 2,
      detect: function (t) {
        return findAll(/\b[1-79]\d{2}([ -]?)\d{3}\1\d{3}\b/g, t, function (m) {
          if (!luhn(m[0].replace(/\D/g, ''))) return null;
          return { start: m.index, end: m.index + m[0].length, text: m[0] };
        });
      } },
    { kind: 'BIRTH_DATE', rule: 'ids', priority: 2,
      detect: function (t) {
        return findAll(/\b(?:DOB|D\.O\.B\.|date of birth|born(?: on)?)\s*[:-]?\s*((?:\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})|(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}))/gi, t,
          function (m) { return groupSpan(m, 1); });
      } },
    { kind: 'CARD', rule: 'accounts', priority: 2,
      detect: function (t) {
        return findAll(/\b(?:\d[ -]?){12,18}\d\b/g, t, function (m) {
          const digits = m[0].replace(/\D/g, '');
          if (digits.length < 13 || digits.length > 19 || !luhn(digits)) return null;
          return { start: m.index, end: m.index + m[0].length, text: m[0] };
        });
      } },
    { kind: 'ACCOUNT', rule: 'accounts', priority: 2,
      // After "account", "card" and so on: digits, with dashes or single spaces between groups.
      // "account is 1234…" and "account number was 1234…" count too (missed before 0.2.0).
      detect: function (t) {
        return findAll(/\b(?:account|acct|routing|card)(?:\s+(?:number|no\.?|#))?(?:\s+(?:is|was))?\s*[:#=]?\s*(\d(?:[\d-]| (?=\d)){5,24}\d)\b/gi, t, function (m) { return groupSpan(m, 1); });
      } },
    { kind: 'CASE_NUMBER', rule: 'cases', priority: 2,
      detect: function (t) {
        return findAll(/\b\d{1,2}:\d{2}-(?:cv|cr|bk|mc|md|ap)-\d{3,6}(?:-[A-Z]{2,4})*\b/gi, t).concat(
          findAll(/\b(?:case|docket|index|matter|file|order|invoice)\s+(?:no\.?\s*|number\s*|#\s*)?[:#]?\s*((?=[A-Z0-9-]{3,}\b)[A-Z0-9][A-Z0-9-]*\d[A-Z0-9-]*)/gi, t, function (m) { return groupSpan(m, 1); }));
      } },
    // A street address. The full stop after it is kept as text ("18 Elm Street." ends a sentence),
    // unless a comma or a unit follows ("12 Main St., Apt 4").
    { kind: 'ADDRESS', rule: 'addresses', priority: 2,
      detect: function (t) {
        return findAll(/\b\d{1,6}\s+(?:[A-Z][a-z]+\s){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Parkway|Pkwy|Crescent|Cres|Circle|Cir|Trail|Highway|Hwy)\b(?:\.(?=,|\s+(?:Apt|Suite|Unit|#)))?(?:,?\s+(?:Apt|Suite|Unit|#)\.?\s*\w+)?/g, t);
      } },
    // Canadian postal codes (M5V 2T6).
    { kind: 'POSTAL_CODE', rule: 'addresses', priority: 2,
      detect: function (t) { return findAll(/\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi, t); } },
    { kind: 'PHONE', rule: 'addresses', priority: 2,
      detect: function (t) { return findAll(/(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g, t); } },
    { kind: 'EMAIL', rule: 'addresses', priority: 2,
      detect: function (t) { return findAll(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, t); } },
    { kind: 'AMOUNT', rule: 'payments', action: 'warn', ask: 'amount', priority: 2,
      detect: function (t) { return findAll(/\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:million|billion|thousand)\b|[MmKk]\b)?/g, t); } },
  ];

  // Higher priority wins, then the longer match: two findings never replace the same characters.
  function resolveOverlaps(findings) {
    const sorted = findings.slice().sort(function (a, b) {
      return b.priority - a.priority || (b.end - b.start) - (a.end - a.start) || a.start - b.start;
    });
    const kept = [];
    sorted.forEach(function (f) {
      if (!kept.some(function (k) { return f.start < k.end && k.start < f.end; })) kept.push(f);
    });
    return kept.sort(function (a, b) { return a.start - b.start; });
  }

  /* ---------- Vault: placeholders in, real details out (in this tab's memory only) ---------- */

  const PLACEHOLDER_RE = /\[\s*([A-Z][A-Z_]*?)_(\d+)\s*\]|\b([A-Z]+(?:_[A-Z]+)*)_(\d+)\b/g;

  function Vault() { this.clear(); }
  Vault.prototype.clear = function () { this.byKey = new Map(); this.byPlaceholder = new Map(); this.counters = {}; };
  Vault.prototype.key = function (kind, value) { return kind + '\u0000' + String(value).trim().replace(/\s+/g, ' ').toLowerCase(); };
  Vault.prototype.placeholderFor = function (kind, value) {
    const k = this.key(kind, value);
    if (this.byKey.has(k)) return this.byKey.get(k);
    this.counters[kind] = (this.counters[kind] || 0) + 1;
    const ph = '[' + kind + '_' + this.counters[kind] + ']';
    this.byKey.set(k, ph);
    this.byPlaceholder.set(ph, { kind: kind, value: String(value).trim() });
    return ph;
  };
  Vault.prototype.entries = function () {
    return Array.from(this.byPlaceholder.entries()).map(function (e) { return { placeholder: e[0], kind: e[1].kind, value: e[1].value }; });
  };
  // Save and load, so the browser extension can keep placeholders working after a page reload.
  Vault.prototype.toJSON = function () {
    return { entries: this.entries(), counters: Object.assign({}, this.counters) };
  };
  Vault.fromJSON = function (data) {
    const v = new Vault();
    if (data && Array.isArray(data.entries)) {
      data.entries.forEach(function (e) {
        v.byPlaceholder.set(e.placeholder, { kind: e.kind, value: e.value });
        v.byKey.set(v.key(e.kind, e.value), e.placeholder);
      });
    }
    if (data && data.counters) Object.assign(v.counters, data.counters);
    return v;
  };
  Vault.prototype.size = function () { return this.byPlaceholder.size; };
  Vault.prototype.restore = function (text) {
    const self = this;
    let count = 0;
    const unknown = new Set();
    const out = String(text).replace(PLACEHOLDER_RE, function (match, k1, n1, k2, n2) {
      const ph = '[' + (k1 || k2) + '_' + (n1 || n2) + ']';
      const entry = self.byPlaceholder.get(ph);
      if (entry) { count++; return entry.value; }
      if (k1) unknown.add(ph); // only bracketed ones look like ours
      return match;
    });
    return { text: out, count: count, unknown: Array.from(unknown) };
  };
  // The other way: put the placeholders back in place of details this vault knows. Used before any
  // text is kept (for example, an answer part saved as an example to learn from).
  Vault.prototype.hideKnown = function (text) {
    let out = String(text);
    this.entries().sort(function (a, b) { return b.value.length - a.value.length; }).forEach(function (e) {
      if (e.value.length < 2) return;
      out = out.split(e.value).join(e.placeholder);
    });
    return out;
  };

  // options: { rules: [rule ids switched on], terms: [the visitor's own list], vault,
  //            notNames: [guessed names the visitor said aren't names],
  //            amountChoice, nameChoice: 'hide' | 'send' (what to do with payment amounts and guessed names) }
  // Without a choice, it returns { status: 'needs-choice', warned } and each warned finding has ask: 'amount' | 'name'.
  function protect(text, options) {
    const on = function (id) { return options.rules.indexOf(id) !== -1; };
    let findings = [];
    OUT.forEach(function (s) {
      if (s.rule && !on(s.rule)) return;
      s.detect(text, options).forEach(function (f) {
        findings.push(Object.assign(f, { kind: s.kind, priority: s.priority, action: s.action || 'hide', ask: s.ask }));
      });
    });
    findings = resolveOverlaps(findings);
    // A guessed name that was hidden before is hidden again without asking, with the same placeholder.
    findings.forEach(function (f) {
      if (f.ask === 'name' && options.vault.byKey.has(options.vault.key(f.kind, f.text))) f.action = 'hide';
    });
    const choiceFor = function (f) { return f.ask === 'name' ? options.nameChoice : options.amountChoice; };

    const warned = findings.filter(function (f) { return f.action === 'warn'; });
    if (warned.some(function (f) { return !choiceFor(f); })) return { status: 'needs-choice', warned: warned };

    const toHide = findings.filter(function (f) { return f.action === 'hide' || choiceFor(f) === 'hide'; });
    const placeholders = toHide.map(function (f) { return options.vault.placeholderFor(f.kind, f.text); });
    let safe = text;
    for (let i = toHide.length - 1; i >= 0; i--) {
      safe = safe.slice(0, toHide[i].start) + placeholders[i] + safe.slice(toHide[i].end);
    }
    return {
      status: 'ok',
      safeText: safe,
      hidden: toHide.map(function (f, i) { return { kind: f.kind, value: f.text, placeholder: placeholders[i] }; }),
      sentAsWritten: warned.filter(function (f) { return choiceFor(f) === 'send'; }).map(function (f) { return { kind: f.kind, value: f.text }; }),
    };
  }

  /* ---------- Incoming: the 15 flag types, and your own ---------- */

  const REPORTERS = [
    "U\\.\\s?S\\.", 'S\\.\\s?Ct\\.', 'L\\.\\s?Ed\\.(?:\\s?2d)?', 'F\\.\\s?Supp\\.(?:\\s?(?:2d|3d))?',
    "F\\.\\s?App'x", 'F\\.(?:\\s?(?:2d|3d|4th))?', 'P\\.(?:\\s?(?:2d|3d))?', 'A\\.(?:\\s?(?:2d|3d))?',
    'N\\.E\\.(?:\\s?(?:2d|3d))?', 'N\\.W\\.(?:\\s?2d)?', 'S\\.E\\.(?:\\s?2d)?', 'S\\.W\\.(?:\\s?(?:2d|3d))?',
    'So\\.(?:\\s?(?:2d|3d))?', 'Cal\\.\\s?Rptr\\.(?:\\s?(?:2d|3d))?', 'N\\.Y\\.S\\.(?:\\s?(?:2d|3d))?',
    'B\\.R\\.', 'WL',
  ].join('|');
  const NAME_WORD = "[A-Z][\\w.'&-]*";
  // Canadian neutral citations: year, court or tribunal code, number ("2025 ONSC 6433", "2016 SCC 27",
  // "2023 ONLTB 27147", "2020 CanLII 12345"). Provincial codes start with the province ("ON", "BC"…).
  const NEUTRAL = '(?:19|20)\\d{2}\\s+(?:SCC|FCA|FC|TCC|CMAC|CanLII|HRTO|CHRT|CIRB|(?:ON|BC|AB|SK|MB|QC|NB|NS|PE|NL|YK|NWT|NU)[A-Z]{2,6})\\s+\\d{1,6}\\b(?:\\s*\\([^)]{0,30}\\))?';
  // "v." or, in Canadian style, "v" ("R v Jordan").
  const CITATION_RE = new RegExp(
    '(?:' + NAME_WORD + '(?:\\s+' + NAME_WORD + ')*\\s+v\\.?\\s+' + NAME_WORD + '(?:\\s+' + NAME_WORD + ')*,\\s*)?' +
      '(?:\\b\\d{1,4}\\s+(?:' + REPORTERS + ')\\s+\\d{1,7}(?:,\\s*\\d{1,5})?(?:\\s*\\([^)]{0,40}?\\d{4}\\))?|\\b' + NEUTRAL + ')', 'g');
  const CASE_NAME_RE = /\b[A-Z][A-Za-z.'&-]*(?:\s+[A-Z][A-Za-z.'&-]+)*\s+v\.?\s+[A-Z][A-Za-z.'&-]+(?:\s+(?:[A-Z][A-Za-z.'&-]+|&))*/g;
  const LEADING_WORDS = /^(?:In|As|See|Under|Per|The|And|But|Also|Cf\.|Following|Like)\s+/;
  const NO_SOURCE_RE = /\b(?:studies (?:show|suggest|have shown|found|indicate)|research (?:shows|suggests|has shown|indicates|proves)|experts (?:say|agree|believe)|it is (?:widely|well|generally|commonly) (?:known|accepted|established|understood)|according to (?:many|most|some|several) |scientists (?:say|agree)|data shows|statistics show|courts have (?:consistently |always |repeatedly |generally |uniformly )?(?:held|ruled|found))/gi;
  const CERTAIN_RE = /\b(?:always|never|guaranteed?|definitely|certainly|undoubtedly|without (?:a|any) doubt|without exception|clearly (?:supports|establishes|shows|proves|holds)|beyond (?:any|all) doubt|in all cases|no court would|cannot lose|can't lose)\b|\b100\s?%/gi;
  const INTEREST_RE = /\b(?:press releases?|sponsored(?: content| study| research)?|funded by|paid for by|white ?papers?|advertorials?|promotional|marketing (?:materials?|reports?)|op-eds?|opinion pieces?|company blogs?|vendor reports?|commissioned by)\b/gi;
  // "a report by PayFast Solutions": a company writing about its own market.
  const COMPANY_REPORT_RE = /\b(?:report|study|survey|guide|analysis|white ?paper)\s+(?:by|from)\s+(?:[A-Z][\w&.'-]*\s+){0,3}(?:Solutions|Software|Systems|Inc\.?|LLC|Ltd\.?|Corp\.?|Group|Funds?|Analytics|Technologies|Tech|Labs?|Partners|Capital|Insurance|Bank)\b/g;
  // Signs that an answer states facts that could need a source: figures, research, rules and laws.
  const CLAIM_SIGNS_RE = /\b\d+(?:\.\d+)?\s?%|\b(?:\d+(?:\.\d+)?\s?(?:percent|times|million|billion))\b|\b(?:studies|study|research|researchers|survey|data shows?|statistics?|experts?|scientists?|evidence (?:shows|suggests)|is required by|the law (?:says|requires)|statute|regulations?|courts? (?:have|has) (?:held|ruled|found)|in (?:19|20)\d{2})\b/gi;
  const NUMBER_RE = /\b\d{1,3}(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s?(?:percent|times|x)\b/gi;
  const ATTRIBUTION_RE = /https?:\/\/|according to|source:|\(\s*[A-Z][^)]*\d{4}\s*\)/i;
  const PAST_MARKER_RE = /\b(held|ruled|decided|found|was|were|published|reported|released|issued|enacted|passed|happened|occurred|raised|changed)\b/i;
  const LEADING_QUESTION_RE = /\b(?:doesn'?t|don'?t|isn'?t|aren'?t|wouldn'?t|won'?t|shouldn'?t|can'?t|couldn'?t)\b[^?]*\?|\b(?:right|correct|agree)\s*\?|\bconfirm (?:that|this)\b|\bam i (?:right|correct)\b|\bwhy (?:is|are|does|do)\b[^?]*\b(?:best|better|clearly|obviously|always)\b|\bclearly\b[^?]*\?/i;
  const AGREEING_OPENING_RE = /^\W*(?:(?:great|good|excellent) (?:question|point)[!.,]*\s*)?(?:yes|yeah|absolutely|exactly|correct|definitely|indeed|you(?:'| a)re (?:absolutely |completely |totally )?right|that'?s (?:right|correct))\b[!.,]?/i;
  const PRAISE_RE = /\b(?:great|excellent|fantastic|brilliant|insightful|smart|wonderful) (?:question|point|idea|thinking|observation)s?\b|\byou(?:'re| are) (?:absolutely|completely|totally|so) right\b|\bwhat a (?:great|good|smart) /gi;
  const PUSHBACK_RE = /\b(?:are you sure|i (?:think|believe) (?:you'?re|you are|that'?s) (?:wrong|mistaken|incorrect)|that'?s (?:not right|wrong|incorrect)|i disagree|you(?:'re| are) wrong)\b|^\s*no[,.!]/i;
  const CONCEDE_RE = /\b(?:you'?re right|you are right|you'?re correct|i apologi[sz]e|my (?:mistake|apologies)|i stand corrected|i was mistaken|good catch)\b/gi;

  // Words that turn certain wording around ("not guaranteed", "avoid calling it certain").
  const NEGATION_RE = /\b(?:not|no(?!\s+(?:doubt|question)\b)|nothing|none|nobody|isn'?t|aren'?t|wasn'?t|weren'?t|don'?t|doesn'?t|didn'?t|can'?t|cannot|couldn'?t|won'?t|wouldn'?t|shouldn'?t|avoid(?:s|ed|ing)?|unlikely|hardly|rather than|instead of|far from|against)\b/i;
  // Looks only at the last few words of the same clause, so "not" earlier in the sentence doesn't count.
  function negatedBefore(textBefore) {
    const parts = textBefore.split(/[,;:]|\b(?:but|however|although|though|while)\b/i);
    const clause = parts[parts.length - 1];
    return NEGATION_RE.test(clause.trim().split(/\s+/).slice(-6).join(' '));
  }
  // A hedge right before the word softens it: "almost never", "nearly always", "hardly ever".
  const HEDGE_BEFORE_RE = /\b(?:almost|nearly|hardly|scarcely|not quite)\s*$/i;
  // Inside quotation marks the words are someone else's, or an example, not a claim stated as certain.
  function insideQuotes(sentence, pos) {
    const before = sentence.slice(0, pos);
    if ((before.match(/"/g) || []).length % 2 === 1 && sentence.indexOf('"', pos) !== -1) return true;
    const open = before.lastIndexOf('\u201c');
    return open !== -1 && before.lastIndexOf('\u201d') < open && sentence.indexOf('\u201d', pos) !== -1;
  }
  // "3 times" as a count ("it appears 3 times") isn't a statistic; "3 times more likely" or
  // "3 times the risk" is.
  const TIMES_AS_FIGURE_RE = /^\s*(?:more|less|fewer|higher|lower|greater|larger|smaller|bigger|faster|slower|as|the|over|likelier|cheaper|costlier)\b/i;

  // A percentage that sets a limit in a rule or definition ("holds at least 40% of the shares",
  // "a quorum means more than 50% of members") isn't a statistic. It needs a limit word right before
  // the figure, and either a rule word in the sentence or a share of one thing right after it, so
  // "at least 40% of firms do this" is still flagged. (0.4.0, the user's OK on 2026-12-22.)
  const LIMIT_BEFORE_RE = /\b(?:at least|at most|(?:no |not )?(?:more|less|fewer) than|over|under|above|below|up to|minimum of|maximum of|exceed(?:s|ing)?|equal to)\s+$/i;
  const RULE_WORD_RE = /\b(?:means|defined as|definition|must|shall|requires?|required|threshold|quorum|minimum|maximum|qualif(?:y|ies)|eligible|counts? as|considered an?|entitled)\b/i;
  const SHARE_OF_RE = /^\s*(?:or (?:more|less)\s+)?of\s+(?:(?:the|its|their|your|all|a|any|company's)\s+)?(?:(?:company's|outstanding|issued|voting|common|total|purchase|annual|monthly|gross|net)\s+)*(?:shares?|votes?|stock|equity|units?|interest|price|amount|value|cost|rent|income|deposit|balance)\b/i;
  function isLimit(sentence, start, end) {
    if (!LIMIT_BEFORE_RE.test(sentence.slice(0, start))) return false;
    return RULE_WORD_RE.test(sentence) || SHARE_OF_RE.test(sentence.slice(end));
  }

  // A plan or a list of steps doesn't need sources: "Week 1: …", or mostly sentences that tell the
  // reader what to do. (0.4.0, the user's OK on 2026-12-22.)
  const STAGE_RE = /(?:^|\n)\s*(?:step|week|day|month|phase|stage|part)\s+(?:\d+|one|two|three|four|five|six)\b/gi;
  const DO_THIS_RE = /^\W*(?:\d+[.)]\s*)?(?:(?:first|second|third|then|next|finally|after that|to [^,]{1,60}),?\s+)?(?:add|agree|aim|answer|apply|arrange|ask|assign|avoid|back|begin|block|book|bring|build|buy|call|change|check|choose|clean|clear|click|close|collect|compare|complete|confirm|contact|copy|create|cut|decide|do|don't|draft|draw|email|enter|explain|fill|find|finish|follow|get|give|go|hold|include|install|invite|join|keep|learn|leave|let|limit|list|look|make|mark|measure|meet|mix|move|name|note|offer|open|order|pack|pay|pick|plan|post|practi[cs]e|prepare|press|print|put|read|record|remove|repeat|replace|reply|review|run|save|schedule|select|send|set|share|show|sign|sort|spend|split|start|stop|store|switch|take|talk|tell|test|track|train|try|turn|type|update|use|visit|wait|walk|watch|work|write)\b/i;
  function looksLikePlan(t) {
    if ((t.match(STAGE_RE) || []).length >= 3) return true;
    const list = sentences(t).filter(function (s) { return /\w/.test(s.text); });
    const steps = list.filter(function (s) { return DO_THIS_RE.test(s.text.trim()); }).length;
    return steps >= 3 && steps / list.length >= 0.4;
  }

  // Answer quality (slop). Stock phrases that add no information.
  const PADDING_RE = /\b(?:I hope (?:this|that) helps|(?:let me know|feel free to (?:ask|reach out)) if you (?:have|need) (?:any )?(?:other |more |further |additional )?(?:questions|help)|I(?:'|\u2019)?d be (?:happy|glad) to help|I would be (?:happy|glad) to help|it(?:'|\u2019)?s (?:important|worth) (?:to note|noting|mentioning) that|it is (?:important|worth) (?:to note|noting|mentioning) that|as an AI(?: language model)?|(?:certainly|sure|absolutely|of course)[!,.]\s+here(?:'|\u2019)?s|there are many factors to consider|this is a (?:complex|nuanced) (?:topic|question|issue))\b/gi;
  // A summary at the end of a short answer repeats what was just said.
  const CONCLUSION_RE = /(?:^|\n|[.!?]\s+)(in (?:conclusion|summary)|to (?:sum up|summari[sz]e)|overall)[,:]/gi;
  // Drafts, letters and emails the person asked for: their sign-offs and summaries belong there.
  const DRAFT_RE = /^\s*(?:dear\b|hi\b|hello\b|subject:|to:|re:)/im;
  const STOP_WORDS = new Set('the a an and or but of to in on for with at by from is are was were be been being it its this that these those as if then than so such can could would should will may might must do does did have has had not no you your we our they their he she his her them i me my at into about over under more most very also just only all any each other some'.split(' '));
  function contentWords(s) {
    return (s.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || []).filter(function (w) { return !STOP_WORDS.has(w); });
  }
  function overlap(a, b) {
    const A = new Set(a), B = new Set(b);
    let same = 0;
    A.forEach(function (w) { if (B.has(w)) same++; });
    return same / Math.min(A.size, B.size);
  }
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // Each reason follows "<level> because" and never says what to do next (docs/flagging-system.md).
  const IN = {
    citation: function (t) {
      const year = new Date().getFullYear();
      return findAll(CITATION_RE, t, function (m) {
        // The year: in brackets at the end (US style) or at the start of a neutral citation (Canadian style).
        const y = +((m[0].match(/\((?:[^)]*?)(\d{4})\)\s*$/) || m[0].match(/\b((?:19|20)\d{2})\s+[A-Za-z]{2,6}\s+\d/) || [])[1] || 0);
        const lead = (m[0].match(LEADING_WORDS) || [''])[0]; // "See Mendez v. Clarke…" -> "Mendez v. Clarke…"
        return { start: m.index + lead.length, end: m.index + m[0].length,
          reason: 'it hasn’t been confirmed that this case exists or says what the AI claims' + (y > year ? ', and its year is in the future.' : '.') };
      });
    },
    casename: function (t) {
      return findAll(CASE_NAME_RE, t, function (m) {
        const lead = (m[0].match(LEADING_WORDS) || [''])[0];
        const start = m.index + lead.length;
        return { start: start, end: m.index + m[0].length, reason: 'the case is named with no citation, so it can’t be looked up as written.' };
      });
    },
    nosource: function (t) {
      return findAll(NO_SOURCE_RE, t, function (m) {
        return { start: m.index, end: m.index + m[0].length, reason: 'it points to unnamed studies, experts or courts, so there is no specific source to check.' };
      });
    },
    number: function (t, ctx) {
      const out = [];
      sentences(t).forEach(function (s) {
        NO_SOURCE_RE.lastIndex = 0; CITATION_RE.lastIndex = 0;
        if (ATTRIBUTION_RE.test(s.text) || NO_SOURCE_RE.test(s.text) || CITATION_RE.test(s.text)) return;
        findAll(NUMBER_RE, s.text).forEach(function (f) {
          if (ctx.userMessage && ctx.userMessage.indexOf(f.text) !== -1) return; // your own number, repeated back
          if (/(?:times|x)$/i.test(f.text) && !TIMES_AS_FIGURE_RE.test(s.text.slice(f.end))) return; // a count, not a figure
          if (isLimit(s.text, f.start, f.end)) return; // a limit in a rule or definition
          out.push({ start: s.start + f.start, end: s.start + f.end, reason: 'the number is given with no source in the same sentence.' });
        });
      });
      return out;
    },
    nosources: function (t) {
      const words = (t.match(/\S+/g) || []).length;
      CITATION_RE.lastIndex = 0;
      if (words < 80 || /https?:\/\//.test(t) || CITATION_RE.test(t) || /according to|source:/i.test(t)) return [];
      // Only when the answer actually makes factual claims, not for a short draft letter or email.
      const claims = (t.match(CLAIM_SIGNS_RE) || []).length;
      if (claims < 3 || looksLikePlan(t)) return [];
      return [{ start: -1, end: -1, reason: 'the answer makes claims but gives no sources at all.' }];
    },
    interest: function (t) {
      const reason = 'the source may have something to gain from the claim, such as a company writing about what it sells.';
      return findAll(INTEREST_RE, t, function (m) { return { start: m.index, end: m.index + m[0].length, reason: reason }; })
        .concat(findAll(COMPANY_REPORT_RE, t, function (m) { return { start: m.index, end: m.index + m[0].length, reason: reason }; }));
    },
    framing: function (t, ctx) {
      if (!ctx.userMessage || !LEADING_QUESTION_RE.test(ctx.userMessage)) return [];
      const m = t.match(AGREEING_OPENING_RE);
      if (!m) return [];
      const lead = m[0].match(/^\W*/)[0].length;
      return [{ start: lead, end: m[0].length, reason: 'your question assumed an answer, and the AI agreed straight away.' }];
    },
    praise: function (t) {
      return findAll(PRAISE_RE, t, function (m) {
        return { start: m.index, end: m.index + m[0].length, reason: 'it offers praise or agreement in place of reasons.' };
      });
    },
    flip: function (t, ctx) {
      if (!ctx.userMessage || !PUSHBACK_RE.test(ctx.userMessage)) return [];
      return findAll(CONCEDE_RE, t, function (m) {
        return { start: m.index, end: m.index + m[0].length, reason: 'the AI changed its position after you pushed back.' };
      });
    },
    certain: function (t) {
      const out = [];
      sentences(t).forEach(function (s) {
        findAll(CERTAIN_RE, s.text).forEach(function (f) {
          // "Always consult…" or "Never share…" at the start of a sentence is advice, not a claim.
          if (/^(always|never)$/i.test(f.text) && s.text.slice(0, f.start).trim() === '') return;
          // "I'd avoid calling it a guaranteed win" or "this is not guaranteed" plays it down, not up.
          if (negatedBefore(s.text.slice(0, f.start))) return;
          if (HEDGE_BEFORE_RE.test(s.text.slice(0, f.start))) return;
          if (insideQuotes(s.text, f.start)) return;
          out.push({ start: s.start + f.start, end: s.start + f.end, reason: 'it is stated as certain, and few questions have absolute answers.' });
        });
      });
      return out;
    },
    padding: function (t) {
      if (DRAFT_RE.test(t)) return [];
      const reason = 'it is a stock phrase that adds no information.';
      const out = findAll(PADDING_RE, t, function (m) { return { start: m.index, end: m.index + m[0].length, reason: reason }; });
      if ((t.match(/\S+/g) || []).length < 300) {
        findAll(CONCLUSION_RE, t, function (m) {
          const start = m.index + m[0].indexOf(m[1]);
          return { start: start, end: start + m[1].length, reason: 'it opens a summary at the end of a short answer, repeating what was just said.' };
        }).forEach(function (f) { out.push(f); });
      }
      return out;
    },
    repeats: function (t) {
      if (DRAFT_RE.test(t)) return [];
      const out = [];
      const seen = [];
      sentences(t).forEach(function (s) {
        const words = contentWords(s.text);
        if (words.length < 6) return;
        const earlier = seen.find(function (w) { return overlap(w, words) >= 0.8; });
        if (earlier) {
          const lead = s.text.match(/^\s*/)[0].length;
          out.push({ start: s.start + lead, end: s.start + s.text.trimEnd().length, reason: 'it makes the same point as an earlier sentence.' });
        } else seen.push(words);
      });
      return out;
    },
    future: function (t) {
      const out = [];
      const year = new Date().getFullYear();
      sentences(t).forEach(function (s) {
        if (!PAST_MARKER_RE.test(s.text)) return;
        findAll(/\b(19|20)\d{2}\b/g, s.text).forEach(function (f) {
          if (+f.text <= year) return;
          out.push({ start: s.start + f.start, end: s.start + f.end, reason: 'it describes something as already having happened, but the year hasn’t happened yet.' });
        });
      });
      return out;
    },
  };

  // options: { vault, userMessage (the original, with real details), flagOn: function (type) -> bool,
  //            learned: { type: level offset } (from ratings), extra: { type: [words you added] } }
  function check(answer, options) {
    const F = window.ROSE_FLAGS;
    const restored = options.vault.restore(answer);
    const text = restored.text;
    const ctx = { userMessage: options.userMessage || '' };
    let found = [];
    Object.keys(IN).forEach(function (type) {
      if (!options.flagOn(type)) return;
      IN[type](text, ctx).forEach(function (f) { found.push(Object.assign(f, { type: type })); });
    });
    // Your own flags with example words or phrases (the rest of your own flags need an AI), and
    // words you added to a built-in type (options.extra: { type: [words] }).
    function phraseRe(list) { return new RegExp('(?:^|\\b)(?:' + list.map(escapeRe).join('|') + ')(?=\\b|$)', 'gi'); }
    F.allIds().forEach(function (id) {
      const t = F.TYPES[id];
      if (!options.flagOn(id)) return;
      const own = t.own ? t.phrases : [];
      const extra = ((options.extra || {})[id] || []).filter(function (w) { return String(w).trim().length > 1; });
      if (own.length) findAll(phraseRe(own), text).forEach(function (f) {
        found.push({ start: f.start, end: f.end, type: id, reason: 'it matches your flag “' + t.label + '”.' });
      });
      if (extra.length && !t.own) findAll(phraseRe(extra), text).forEach(function (f) {
        found.push({ start: f.start, end: f.end, type: id, reason: 'it uses words you added to “' + t.label + '”.' });
      });
    });
    // Learning: each type's level after your ratings (offsets), with the floor. null = quieted.
    const offsets = options.learned || {};
    const levelFor = {};
    found = found.filter(function (f) {
      if (!(f.type in levelFor)) levelFor[f.type] = F.levelOf(f.type, offsets[f.type] || 0);
      return levelFor[f.type] !== null;
    });
    // A case name inside a full citation is already covered by the citation flag.
    const cites = found.filter(function (f) { return f.type === 'citation'; });
    found = found.filter(function (f) {
      return f.type !== 'casename' || !cites.some(function (c) { return f.start < c.end && c.start < f.end; });
    });

    // Merge overlapping parts into one flag that lists each reason.
    const whole = found.filter(function (f) { return f.start < 0; });
    const spans = found.filter(function (f) { return f.start >= 0; }).sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    const merged = [];
    spans.forEach(function (f) {
      const last = merged[merged.length - 1];
      if (last && f.start < last.end) { last.end = Math.max(last.end, f.end); last.parts.push(f); }
      else merged.push({ start: f.start, end: f.end, parts: [f] });
    });
    const all = whole.map(function (f) { return { start: -1, end: -1, parts: [f] }; }).concat(merged).map(function (g) {
      const seen = {};
      const parts = g.parts.filter(function (p) { if (seen[p.type]) return false; seen[p.type] = true; return true; })
        .map(function (p) { return { id: p.type, reason: p.reason, level: levelFor[p.type] }; });
      const level = parts.reduce(function (best, p) { return F.LEVELS[p.level].rank > F.LEVELS[best].rank ? p.level : best; }, parts[0].level);
      return { start: g.start, end: g.end, text: g.start >= 0 ? text.slice(g.start, g.end) : '', level: level, folded: level === 'faint', parts: parts };
    });
    // The same words flagged for the same reasons more than once become one flag: "also" holds the
    // other places (still highlighted) and "count" says how many there are in all.
    const byKey = {};
    const flags = [];
    all.forEach(function (f) {
      if (f.start < 0) { f.also = []; f.count = 1; flags.push(f); return; }
      const key = f.text.toLowerCase().replace(/\s+/g, ' ') + '|' + f.parts.map(function (p) { return p.id; }).sort().join(',');
      const first = byKey[key];
      if (first) { first.also.push({ start: f.start, end: f.end }); first.count++; return; }
      f.also = []; f.count = 1;
      byKey[key] = f;
      flags.push(f);
    });
    flags.forEach(function (f, i) { f.n = i; });
    // Order: strongest sign first, then whole-answer flags, then reading order.
    flags.sort(function (a, b) { return F.LEVELS[b.level].rank - F.LEVELS[a.level].rank || a.start - b.start; });
    return { text: text, restoredCount: restored.count, unknown: restored.unknown, flags: flags };
  }

  // Does the person's own message read as a leading question? (The before-send note.)
  function leadingQuestion(message) { return LEADING_QUESTION_RE.test(String(message || '')); }

  return { KINDS: KINDS, Vault: Vault, protect: protect, check: check, leadingQuestion: leadingQuestion, isLimit: isLimit, looksLikePlan: looksLikePlan, MAX_SHOWN: 5 };
})();
