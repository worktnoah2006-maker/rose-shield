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
 * flag things that are fine. Health words are a basic list: it asks before hiding them, and misses some.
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
  // Is this place in the middle of a word? Between two letters, or before an accent that belongs to the
  // letter in front of it. Japanese, Chinese, Thai and similar writing has no spaces between words, and
  // Korean joins "Mr." to the name, so there it can't be told.
  const NO_SPACES = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}ー]/u;
  function charBefore(t, i) { const c = t.charCodeAt(i - 1); return i < 1 ? '' : c >= 0xdc00 && c <= 0xdfff && i > 1 ? t.slice(i - 2, i) : t[i - 1]; }
  function charAt(t, i) { return i < t.length ? String.fromCodePoint(t.codePointAt(i)) : ''; }
  function midWord(t, i) {
    const b = charAt(t, i), a = charBefore(t, i);
    if (!a || !b || NO_SPACES.test(a) || NO_SPACES.test(b)) return false;
    return (/\p{M}/u.test(b) && /[\p{L}\p{M}]/u.test(a)) || (/\p{L}/u.test(b) && /[\p{L}\p{M}]/u.test(a));
  }
  // A detail never starts or ends in the middle of a word, whichever pattern found it. A guess that
  // does is dropped ("lina" in "Carolina"); anything Shield is sure of grows to the whole word.
  function wholeWord(t, f, guess) {
    let start = f.start, end = f.end;
    if (!midWord(t, start) && !midWord(t, end)) return f;
    if (guess) return null;
    while (midWord(t, start)) start -= charBefore(t, start).length;
    while (midWord(t, end)) end += charAt(t, end).length;
    return Object.assign(f, { start: start, end: end, text: t.slice(start, end) });
  }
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
      const list = String(term || '').trim().split(/\s+/).filter(Boolean);
      if (!list.length) return;
      // Any spacing between the words, straight or curly apostrophes, capitals or not.
      const re = new RegExp('(?<![\\p{L}\\p{N}_])' + list.map(function (w) { return escapeRe(w).replace(/['’]/g, "['’]"); }).join('\\s+') + '(?![\\p{L}\\p{N}_])', 'giu');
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
        const before = text.slice(Math.max(start, m.index - 40), m.index + 1);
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
    SECRET:      { label: 'password or access key', plural: 'passwords or access keys' },
    IP_ADDRESS:  { label: 'IP or network address', plural: 'IP or network addresses' },
    CASE_NUMBER: { label: 'case or file number', plural: 'case or file numbers' },
    ADDRESS:     { label: 'street address', plural: 'street addresses' },
    POSTAL_CODE: { label: 'postal code', plural: 'postal codes' },
    PHONE:       { label: 'phone number', plural: 'phone numbers' },
    EMAIL:       { label: 'email address', plural: 'email addresses' },
    AMOUNT:      { label: 'payment amount', plural: 'payment amounts' },
    HEALTH:      { label: 'health detail', plural: 'health details' },
  };

  // The edges of a word. Letters with accents count as letters (\b in JavaScript only knows a to z).
  const NB = '(?<![\\p{L}\\p{N}_])';
  const NA = '(?![\\p{L}\\p{N}_])';
  function span(t, start, end) { return { start: start, end: end, text: t.slice(start, end) }; }
  function digitsOf(s) { return s.replace(/\D/g, ''); }
  function words(list) { return new Set(list.trim().split(/\s+/)); }
  // Dates, versions and years aren't ID numbers.
  function looksLikeDate(s) {
    const m = s.match(/^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,4})$/);
    if (!m) return /^(?:19|20)\d{2}[-/](?:\d{2}|(?:19|20)\d{2})$/.test(s);
    const a = +m[1], b = +m[3], c = +m[4];
    return (m[1].length === 4 && b <= 12 && c <= 31) || (a <= 31 && b <= 12) || (a <= 12 && b <= 31);
  }
  function isYear(s) { return /^(?:19|20)\d{2}$/.test(s); }

  /* ----- Numbers with a label in front ("passport HK482913", "my SIN is 046 454 286") ----- */

  // Between the label and the number: "number", "no.", "#", "is", "was", ":" and the same in other languages.
  const CONNECT_RE = new RegExp('(?:[ \\t]*[-–]?(?:\\([^()\\n]{1,14}\\)|(?:cards?|numbers?|num|nos?|nr|nbr|nummer|n[úu]mero|num[ée]ro|numer|n[°º]|code|c[óo]digo|ids?|ref|reference|details)(?![\\p{L}\\p{N}])\\.?|#))*' +
    '(?:[ \\t]*(?:[:=#]|(?:is|was|are|still|now|reads|es|son|est|ist|lautet|è|é|on file is)(?![\\p{L}\\p{N}])|[-–](?=[ \\t])|,(?=[ \\t]*\\d{3})))*[ \\t]*\\n?[ \\t]*[#"\'“(]?', 'iuy');
  const EXPLICIT_RE = /[:=#]|n[°º]|(?<!\p{L})(?:numbers?|num|nos?|nr|nbr|nummer|n[úu]mero|num[ée]ro|numer|code|c[óo]digo|ids?|ref|reference)(?!\p{L})/iu;
  const TOKEN_RE = /[A-Za-z0-9]+(?:[-/.][A-Za-z0-9]+)*/y;
  // Short words in capitals that can follow a number but aren't part of it.
  const NOT_SUFFIX = words('MB GB KB TB KM CM MM KG ML HZ I A AM PM IN ON AT TO OR IS MY OK NO SO IF DO WE HE IT BY AS UP US UK EU AN');
  const UNIT_AFTER = /^[ \t]?(?:%|[$€£¥₹]|(?:units?|items?|rows?|records?|lines?|files?|tons?|tonnes?|pallets?|bags?|images?|users?|people|persons?|words?|pages?|pieces?|copies|boxes|miles|km|kg|lbs?|g|mg|ml|days?|weeks?|months?|years?|hours?|minutes?|times|points?|dollars?|euros?|pounds?|rupees?|pesos?|USD|EUR|GBP|CAD)(?![\p{L}]))/iu;

  // Reads a number that starts at pos: letters, digits, dashes, and groups split by single spaces.
  // Returns its end, or -1.
  function readCode(t, pos, spaced) {
    TOKEN_RE.lastIndex = pos;
    let m = TOKEN_RE.exec(t);
    if (!m) return -1;
    let end = pos + m[0].length;
    let last = m[0];
    // "NBC 4821", "C 2104587", "MSKU 482913-7": a few capitals, then the number.
    const lettersFirst = /^[A-Z]{1,5}(?:-[A-Z]{1,3})?$/.test(last);
    if (!/\d/.test(last) && !lettersFirst) return -1;
    let long = /\d{6,}/.test(last);
    for (let i = 0; i < 8 && spaced; i++) {
      if (t[end] !== ' ' && t[end] !== '\u00a0') break;
      TOKEN_RE.lastIndex = end + 1;
      m = TOKEN_RE.exec(t);
      if (!m) break;
      const next = m[0];
      const whole = t.slice(pos, end);
      const ok = !/\d/.test(whole) ? /\d/.test(next)
        : /^\d{2,}$/.test(next) ? (!long && /\d$/.test(last)) || (/^[A-Z]{1,4}$/.test(last))
        : /^[A-Z0-9-]*\d[A-Z0-9-]*$/.test(next) && /[A-Z]/.test(next) ? !long && /^[A-Z0-9]{1,5}$/.test(last) && next.length <= 5
        : /^[A-Z]{1,2}$/.test(next) ? !NOT_SUFFIX.has(next)
        : /^\d$/.test(next) ? /^\d{4} \d{5}$/.test(whole) : false; // Medicare in Australia: 2953 41872 1
      if (!ok) break;
      end = end + 1 + next.length;
      last = next;
      if (/\d{6,}/.test(next)) long = true;
    }
    return end;
  }

  // Each group: kind, rule, how many digits it needs without and with a word such as "number" or "#"
  // (0 = never without one), and the labels. opts.caps: the value may be capitals only (booking codes).
  const LABEL_GROUPS = [
    // Labels that only ever mean an ID number.
    { kind: 'ID_NUMBER', rule: 'ids', min: 4, explicit: 4, re: "social (?:insurance|security)|national insurance|NINO|NHS|PPSN?|BSN|burgerservicenummer|sofinummer|GSTIN|aadha+r|AVS|AHV|passports?|passeports?|reisepass(?:nummer)?|pasaportes?|passaport[ioe]|paspoort|pass-?nr\\.?|DNI|NIE|NIF|CURP|CPF|CNPJ|utente|contribuinte|codice fiscale|partita iva|TFN|tax file|ABN|ITIN|EIN|UTR|tax ?(?:ID|payer|identification|reference)|USt-?Id(?:-?Nr)?\\.?|steuer-?(?:id|nummer|identifikationsnummer|nr\\.?)|SIREN|SIRET|s[ée]curit[ée] sociale|org(?:anization|anisation|anisasjons|anisations)?\\.? ?(?:nr|nummer|number|no)\\.?|person(?:al)?nummer|f[øo]dselsnummer|PESEL|JMBG|emirates id|iqama|(?:national |identity |government )(?:id(?:entity)?(?: card)?|card|number|document)|id card|carte vitale|carte d[’']identit[ée]|carta d[’']identit[àa]|personalausweis(?:nummer)?|health card|OHIP|medicare|medicaid|RAMQ|carte soleil|assurance maladie|medical record|MRN|UCI|alien registration|aufenthaltstitel|residence permit|work permit|study permit|green card|driv(?:er|ing)[’']?s? licen[cs]e|f[üu]hrerschein(?:nummer)?|permis de conduire|licencia de conducir|patente di guida|rijbewijs|carta de condu[çc][ãa]o|VIN|NRIC|CNIC|IMO|UPN|PSIRA|cédula|c[ée]dula|RUT|matrikelnummer|matrikelnr\\.?|personalnummer|pers(?:onal)?\\.?-?nr\\.?|versichertennummer|krankenversichertennummer|(?:sozial|renten|kranken)?versicherungs(?:nummer|-?nr\\.?)|sv-?(?:nummer|nr\\.?)|svnr|cpr-?(?:nummer|nr\\.?)|personnummer|fnr\\.?|num[ée]ro fiscal" },
    // The same, but only in capitals: in small letters these are ordinary words or parts of words.
    { kind: 'ID_NUMBER', rule: 'ids', min: 5, explicit: 4, caps: true, re: 'S\\.?I\\.?N\\.?|S\\.?S\\.?N\\.?|NI|CHI|TIN|NAS|IRD|RG|DL|CPR|CNP|EGN|OIB|HICN|MBI|FIN|MC|DOT|USDOT|PID|MMSI|RUC|CIF|CUIT|NRN|UEN|HRB|KVK|VAT|TVA|IVA|BTW|MwSt' },
    { kind: 'ID_NUMBER', rule: 'ids', min: 7, explicit: 4, re: 'sin|ssn|ird|vin' },
    // Ordinary words that sometimes come before an ID number.
    { kind: 'ID_NUMBER', rule: 'ids', min: 4, explicit: 3, re: "IDs?|badge|participant|subject|payroll|employee|staff|worker|matricule|student|pupil|member(?:ship)?|subscriber|patient|chart|customer|client|kunden|kundennummer|cliente|klant(?:nummer)?|seller|dasher|driver|user|personnel|registration|reg|roll|enrol?ment|licen[cs]es?|licencia|visa|permit|permis|certificate|NPI|DEA|hospital|resident|candidate|applicant|voter|mitglieds(?:nummer|nr\\.?)|lidnummer|matr[ií]cula" },
    // Policies, claims, files, orders and references.
    { kind: 'CASE_NUMBER', rule: 'cases', min: 4, explicit: 3, re: "case|cause|docket|index|matter|file|order|invoice|inv|claims?|policy|policies|p[óo]liza|police d[’']assurance|polizza|ap[óo]lice|versicherungsschein|bookings?|reservations?|reservierung|r[ée]servation|reserva|prenotazione|boeking|confirmation|ref(?:erence|erencia|erenz|er[êe]ncia|erentie|[ée]rence)?|application|ticket|incident|tender|tracking|container|shipment|loan|dossier|aktenzeichen|gesch[äa]ftszeichen|az\\.|localizador|expediente|pedido|factura|commande|facture|rechnung(?:snummer|s-?nr\\.?)?|bestell(?:ung|nummer|nr\\.?)|vorgangs(?:nummer|nr\\.?)|auftrags(?:nummer|nr\\.?)|pratica|fattura|ordine|fatura|encomenda|processo|zaaknummer|factuurnummer|bestelnummer|dossiernummer|sak(?:snummer)?|PNR|record locator|locator|purchase order|manifest|waybill|bill of lading|B/L|AWB|consignment" },
    // Labels that always have a number after them, so "accession 1987.044.2" is enough.
    { kind: 'CASE_NUMBER', rule: 'cases', min: 3, explicit: 3, sure: true, re: 'accession|act no\\.?|acte n[°º]|call ?sign|parcelle cadastrale|section cadastrale|cadastral ref(?:erence)?|folio' },
    { kind: 'CASE_NUMBER', rule: 'cases', min: 5, explicit: 4, re: 'load|job|parcel' },
    // Everyday words: only with "number", "#" or a colon after them.
    { kind: 'CASE_NUMBER', rule: 'cases', min: 0, explicit: 3, re: 'contract|report|quote|quotation|deal|lease|grant|engagement|project|parcel|clearance|receipt|transaction|citation|summons|warrant|complaint|request|return|RMA|prescription|rx|serial|asset|batch|payment|transfer|agreement|account manager|work order|service|job|estimate|statement|bill|property|title|deed|plan|petition|appeal|award|vertrag|contrat|contrato|contratto|vertragsnummer|meter|unit|equipment|vehicle|fleet|flight' },
    { kind: 'CASE_NUMBER', rule: 'cases', min: 3, explicit: 3, caps: true, re: 'PO|P\\.O\\.|RE|Az|WO|SR' },
    { kind: 'CASE_NUMBER', rule: 'cases', min: 6, explicit: 3, re: 'lot|parcelle|cadastre|parzelle|parcela' },
    // "His EHCP number is EHC-20418": any number with letters in it.
    { kind: 'ID_NUMBER', rule: 'ids', min: 99, explicit: 6, priority: 1.8, re: 'number|nummer|número|numéro' },
    // Bank details.
    { kind: 'ACCOUNT', rule: 'accounts', min: 5, explicit: 4, re: "accounts?|acct|acc|a/c|routing|ABA|transit|BSB|IFSC|CLABE|CBU|konto(?:nummer|nr\\.?)?|compte|cuenta|conto|conta|rekening(?:nummer)?|mortgage|(?:credit |debit |bank )?card|carte(?: bancaire)?|tarjeta|kreditkarte(?:nnummer)?|visa|mastercard|amex|sort ?code|bankgiro|plusgiro|clearing" },
    { kind: 'ACCOUNT', rule: 'accounts', min: 7, explicit: 7, re: 'ch(?:e|è)(?:ck|qu)ing|savings' },
  ].map(function (g) {
    // The label itself can be written in any case, except where g.caps says so.
    g.re = new RegExp(NB + '(?:' + g.re + ')(?![\\p{L}\\p{N}])', g.caps ? 'gu' : 'giu');
    return g;
  });
  // A booking code can be letters only ("booking ref QXKZPM").
  const LETTER_CODE_LABEL = /^(?:bookings?|reservations?|confirmation|PNR|record locator|locator|localizador|prenotazione|reserva|ref)/i;

  function labelledCodes(g, t) {
    return findAll(g.re, t, function (m) {
      const from = m.index + m[0].length;
      CONNECT_RE.lastIndex = from;
      const c = CONNECT_RE.exec(t);
      const between = c ? c[0] : '';
      if (!between) return null;
      const start = from + between.length;
      const label = m[0].toLowerCase();
      const explicit = g.sure || EXPLICIT_RE.test(between) || /(?:nummer|nr\.?|no\.?|number)$/.test(label);
      const booking = LETTER_CODE_LABEL.test(label) && t.slice(start, start + 9).match(/^(?=\d?[A-Z])[A-Z\d]{5,8}(?![\p{L}\p{N}-])/u);
      if (booking && (explicit || booking[0].length === 6) && !/^\d+$/.test(booking[0]) && (/^[A-Z]+$/.test(booking[0]) || /[A-Z].*[A-Z]/.test(booking[0]))) {
        const code = booking[0];
        if (!common().has(code.toLowerCase())) return span(t, start, start + code.length);
      }
      const end = readCode(t, start, true);
      if (end < 0) return null;
      const value = t.slice(start, end);
      const n = digitsOf(value).length;
      const hasCapital = /[A-Z]/.test(value);
      // "ref QX7K2M" has few digits, but no ordinary word looks like that.
      const mixed = hasCapital && g.kind !== 'ACCOUNT' && (n >= 3 || (n >= 2 && value.replace(/[^A-Za-z0-9]/g, '').length >= 5));
      if (!explicit && !g.min) { if (!/^[A-Z]{1,6}[-/]\d{3,}/.test(value)) return null; } // report BR-07731
      else if (n < (explicit ? g.explicit : g.min) && !mixed) return null;
      if (!/sort|clearing/.test(label) && looksLikeDate(value)) return null;
      if (isYear(value) || (!explicit && /^(?:19|20)\d{2}(?!\d)/.test(value) && n <= 6)) return null;
      if (/^\d+(?:\.\d+){1,2}(?:[A-Za-z]{1,2})?$/.test(value) && !explicit) return null;                   // 3.5.2, 12.50
      if (/^(?:load|job|order|claim|file)/.test(label) && !explicit && /^\d+0{3}$/.test(value)) return null;
      if (/^\d+$/.test(value) && UNIT_AFTER.test(t.slice(end, end + 12))) return null;   // order 1500 units
      if (/^[\d.,]+$/.test(value) && /^,\d{3}/.test(t.slice(end, end + 4))) return null;  // claim 12,500
      if (g.priority && /^\d+0{3}$/.test(value)) return null;                           // the number is 1000000
      if (/[a-z]/.test(value) && /^[a-z]+[-/.]?\d{1,2}$/.test(value)) return null;
      return span(t, start, end);
    });
  }

  // Licence plates: letters and digits, even with only two digits ("plate KLM-J42").
  const PLATE_LABEL_RE = new RegExp(NB + '(?:(?:licen[cs]e |number |registration |reg )?plates?|rego|kennzeichen|targa|kenteken|plaque(?: d’immatriculation)?|registration|reg|matr[ií]cula)(?![\\p{L}\\p{N}])', 'giu');
  function plates(t) {
    return findAll(PLATE_LABEL_RE, t, function (m) {
      const from = m.index + m[0].length;
      CONNECT_RE.lastIndex = from;
      const c = CONNECT_RE.exec(t);
      if (!c || !c[0]) return null;
      const start = from + c[0].length;
      const v = t.slice(start, start + 14).match(/^(?=[A-Z0-9 -]*\d)(?=[A-Z0-9 -]*[A-Z])[A-Z0-9]{1,8}(?:[ -][A-Z0-9]{1,5}){0,2}(?![A-Za-z0-9])/);
      if (!v || v[0].replace(/[^A-Z0-9]/g, '').length < 5) return null;
      return span(t, start, start + v[0].length);
    });
  }

  // Formats that are recognisable with no label.
  const STRONG_IDS = [
    /\b\d{3}-\d{2}-\d{4}\b/g,                                                           // US Social Security
    /\b[A-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g,                                        // UK National Insurance
    /\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b|\b[A-Z]{5}\d{4}[A-Z]\b/g,                  // India PAN
    /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]{3}\b/g,                                           // India GSTIN
    /\b756\.\d{4}\.\d{4}\.\d{2}\b/g,                                                    // Switzerland AHV / AVS
    /\b[1-9][A-Z][A-Z\d]\d-?[A-Z][A-Z\d]\d-?[A-Z]{2}\d{2}\b/g,                          // US Medicare
    /\b[A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z]\b/g,                               // Italy codice fiscale
    /\b[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z\d]\d\b/g,                                          // Mexico CURP
    /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g,              // Brazil CPF, CNPJ
    /\b(?=[A-HJ-NPR-Z\d]*\d{4}\b)(?=[A-HJ-NPR-Z\d]*[A-Z])[A-HJ-NPR-Z\d]{17}\b/g,        // vehicle (VIN)
    /(?<![A-Z\d-])[A-ZÄÖÜ]{1,3}-[A-Z]{1,2} \d{2,4}(?![\d.,]\d|[A-Za-z\d])/g,            // German plates
    /\b[A-Z]{2,4}\d{8,12}\b/g,                                                          // member and claim IDs
  ];
  function dayMonth(d, m) { return +d >= 1 && +d <= 31 && +m >= 1 && +m <= 12; }
  function weighted(s, w) { return w.reduce(function (sum, k, i) { return sum + k * +s[i]; }, 0); }
  // National numbers whose own check digit or letter (or date of birth) has to add up.
  const CHECKED_IDS = [
    // Singapore NRIC and FIN: S1234567D
    { re: /(?<![A-Za-z\d])([STFGM])(\d{7})([A-Z])(?![A-Za-z\d])/g, ok: function (m) {
      const at = (weighted(m[2], [2, 7, 6, 5, 4, 3, 2]) + ({ T: 4, G: 4, M: 3 }[m[1]] || 0)) % 11;
      return (/[ST]/.test(m[1]) ? 'JZIHGFEDCBA' : m[1] === 'M' ? 'KLJNPQRTUWX' : 'XWUTRQPNMLK')[m[1] === 'M' ? 10 - at : at] === m[3];
    } },
    // Spain DNI and NIE: 12345678Z, X1234567L
    { re: /(?<![A-Za-z\d])([XYZ]?)-?(\d{7,8})[- ]?([A-Z])(?![A-Za-z\d])/g, ok: function (m) {
      return m[1].length + m[2].length === 8 && 'TRWAGMYFPDXBNJZSQVHLCKE'[+(m[1] ? 'XYZ'.indexOf(m[1]) + m[2] : m[2]) % 23] === m[3];
    } },
    // Finland: 131052-308T
    { re: /(?<![A-Za-z\d])(\d{2})(\d{2})(\d{2})[-+A-FU-Y](\d{3})([\dA-Y])(?![A-Za-z\d])/g, ok: function (m) {
      return dayMonth(m[1], m[2]) && '0123456789ABCDEFHJKLMNPRSTUVWXY'[+(m[1] + m[2] + m[3] + m[4]) % 31] === m[5];
    } },
    // Denmark 120343-1187 (a date, then four digits) and Sweden 811218-9876 or 19811218-9876
    { re: /(?<![\p{L}\d.,/-])(?:19|20)?(\d{2})(\d{2})(\d{2})[-+](\d{4})(?![\p{L}\d]|[-./]\d)/gu, ok: function (m) {
      const long = /^\d{8}/.test(m[0]);
      return (!long && dayMonth(m[1], m[2])) || (dayMonth(m[3], m[2]) && luhn(m[1] + m[2] + m[3] + m[4]));
    } },
    // Norway: 01019012345, 010190 12345
    { re: /(?<![\p{L}\d.,/-])(\d{2})(\d{2})(\d{2}) ?(\d{5})(?![\p{L}\d]|[-.,/]\d)/gu, ok: function (m) {
      const s = m[0].replace(' ', '');
      const a = (11 - weighted(s, [3, 7, 6, 1, 8, 9, 4, 5, 2]) % 11) % 11, b = (11 - weighted(s, [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]) % 11) % 11;
      return +m[1] >= 1 && +m[1] <= 71 && +m[2] >= 1 && +m[2] <= 92 && a === +s[9] && b === +s[10];
    } },
    // Pakistan CNIC 35202-1234567-1, Korea 900101-1234567
    { re: /(?<![\p{L}\d.,/-])[1-7]\d{4}-\d{7}-\d(?![\p{L}\d]|-\d)/gu },
    { re: /(?<![\p{L}\d.,/-])\d{2}(\d{2})(\d{2})-[1-8]\d{6}(?![\p{L}\d]|-\d)/gu, ok: function (m) { return dayMonth(m[2], m[1]); } },
    // Austria 1234 010180: the fourth digit is the check digit, then a date of birth
    { re: /(?<![\p{L}\d.,/#-])([1-9]\d{2})(\d)[ ]?(\d{2})(\d{2})(\d{2})(?![\p{L}\d]|[-.,/]\d|[ ]\d)/gu, ok: function (m) {
      return dayMonth(m[3], m[4]) && weighted(m[1] + m[3] + m[4] + m[5], [3, 7, 9, 5, 8, 4, 2, 1, 6]) % 11 === +m[2];
    } },
    // Belgium 85.07.30-033.28, France 1 85 05 78 006 084 36
    { re: /(?<![\p{L}\d.,/-])\d{2}\.(\d{2})\.(\d{2})-\d{3}\.\d{2}(?![\p{L}\d])/gu, ok: function (m) { return dayMonth(m[2], m[1]); } },
    { re: /(?<![\p{L}\d.,/-])[12] ?\d{2} ?(?:0[1-9]|1[0-2]) ?\d[\dAB] ?\d{3} ?\d{3}(?: ?\d{2})?(?![\p{L}\d]|[-.,/]\d)/gu, ok: function (m) { return / /.test(m[0]) || digitsOf(m[0]).length === 15; } },
    // Chile 12.345.678-5
    { re: /(?<![\p{L}\d.,/-])(\d{1,2})\.(\d{3})\.(\d{3})-([\dkK])(?![\p{L}\d])/gu, ok: function (m) {
      const sum = Array.from(m[1] + m[2] + m[3]).reverse().reduce(function (n, d, i) { return n + d * (2 + i % 6); }, 0);
      return '0123456789K'[(11 - sum % 11) % 11] === m[4].toUpperCase();
    } },
    // Mexico RFC: GODE561231GR8
    { re: /(?<![A-Za-z\d])[A-ZÑ&]{3,4}\d{2}(\d{2})(\d{2})[A-Z\d]{2}[A\d](?![A-Za-z\d])/g, ok: function (m) { return dayMonth(m[2], m[1]); } },
    // A ship's IMO number, with a ship in the text: 9074729
    { re: /(?<![\p{L}\d.,/#-])[789]\d{6}(?![\p{L}\d]|[-.,/]\d)/gu, ok: function (m, t) {
      return weighted(m[0], [7, 6, 5, 4, 3, 2]) % 10 === +m[0][6] && /\b(?:vessels?|ships?|tankers?|hull|bulk carrier|MV|M\/V|MT|IMO)\b/.test(t);
    } },
  ];
  // A few capitals and a long number: "PSIRA 2847193", "MC 884213", "C-100482", "#FB-55821".
  const CODE_NOT = words('USD CAD AUD NZD GBP EUR CHF JPY CNY INR HKD SGD SEK NOK DKK PLN CZK HUF RUB AED SAR ZAR BRL MXN KRW TWD THB IDR MYR VND PHP KES NGN GHS PKR BDT LKR ISK KB MB GB TB KM CM MM ML KG LB LBS OZ HZ MHZ GHZ KW MW RPM PPM SQ FT EPOCH UNIX PORT ERROR CODE LINE STEP PAGE TOP YEAR IN THE OF TO AT BY AND OR IS ONLY OVER UNDER ABOUT NEARLY POP TOTAL SCORE LEVEL UTF CP CPU GPU RAM SKU EAN UPC ISBN ISSN DOI PMID ARXIV PR HTTP COVID RAL HEX');
  const LONG_CODE_RE = /(?<![\p{L}\d./_&-])#?([A-Z]{1,6})([ \u00a0-])(\d{5,12})(?![\p{L}\d_%]|[-.,/:]\d|[ \t]?(?:%|px|people|users|units|rows|words|points|miles|km|kg|g|ml|years?)(?!\p{L}))/gu;
  function longCodes(t) {
    return findAll(LONG_CODE_RE, t, function (m) {
      const n = m[3].length;
      if (CODE_NOT.has(m[1]) || PUBLIC_REFS.has(m[1]) || /0{3}$/.test(m[3])) return null;
      if (m[2] !== '-' && (m[1].length < 2 || (n < 6 && m[3][0] !== '0'))) return null;
      // Only the number is private when a label says what it is.
      return m[2] === '-' ? span(t, m.index + (m[0][0] === '#' ? 1 : 0), m.index + m[0].length) : span(t, m.index + m[0].length - n, m.index + m[0].length);
    });
  }
  // "payroll no. 30417", "retirement number 118274": any word, then "no." and the number.
  const ANY_NO_RE = new RegExp(NB + '(\\p{L}{3,20})[ \\t]+(?:no\\.?|num\\.?|numbers?|nr\\.?|n[°º])(?:[ \\t]*[:#]|[ \\t]+(?:is|was))?[ \\t]*([A-Z]{0,4}-?\\d[\\d./-]{2,18}\\d)(?![\\p{L}\\p{N}]|[-.,/]\\d)', 'giu');
  const COUNTED = words('page chapter table figure fig model step issue room route channel level version question season episode top psalm opus part size item flight line row column version volume song track lesson exercise problem slide section article rule test day week year round match game race symphony sonata concerto the that this and with big large same total high low whole real random prime even odd atomic page players');
  function anyNumbered(t) {
    return findAll(ANY_NO_RE, t, function (m) {
      const start = m.index + m[0].length - m[2].length;
      if (COUNTED.has(m[1].toLowerCase()) || isYear(m[2]) || looksLikeDate(m[2]) || digitsOf(m[2]).length < 4 || /^\d+0{3}$/.test(m[2])) return null;
      return span(t, start, start + m[2].length);
    }).concat(findAll(/\((?:no|nr|ref|acct)\.? ?:? ?((?=[A-Z\d/-]*\d{3})[A-Z\d/-]{4,20})\)/gi, t, function (m) { return isYear(m[1]) || looksLikeDate(m[1]) ? null : groupSpan(m, 1); }));
  }
  // A plate written after a car: "2019 VW Polo ND 583-214", "white Toyota Hilux reg HJ 47 KL GP".
  const CAR_PLATE_RE = /\b(?:VW|Volkswagen|Toyota|Honda|Ford|Chevrolet|Chevy|Nissan|Mazda|Hyundai|Kia|BMW|Audi|Mercedes(?:-Benz)?|Volvo|Subaru|Jeep|Dodge|Tesla|Renault|Peugeot|Citro[eë]n|Fiat|Opel|Vauxhall|Skoda|Škoda|Seat|Suzuki|Isuzu|Mitsubishi|Lexus|Land Rover|Range Rover|Jaguar|Mini|Dacia|Mahindra|Tata|Maruti)(?:[ -](?!reg\b|plate)[\p{L}\d]{1,12}){0,3}?,?[ ](?:(?:reg(?:istration)?|plates?|number plate)\.?[ :]*)?([A-Z\d]{2,4}(?:[ -][A-Z\d]{1,4}){1,3})(?![\p{L}\d-])/gu;
  function carPlates(t) {
    return findAll(CAR_PLATE_RE, t, function (m) {
      const v = m[1], parts = v.split(/[ -]/);
      if (!/[A-Z]/.test(v) || digitsOf(v).length < 2 || v.replace(/[ -]/g, '').length < 5 || parts.some(isYear) || /\b(?:AWD|FWD|RWD|4WD|SUV|HP|EX|LX|GT|XLE|LE|SE)\b/.test(v) || /(?:HP|PS|KW|CC|TDI|TSI|GTI|AWD|FWD|KM|MPG|USD|CAD|EUR)$/.test(v)) return null;
      return span(t, m.index + m[0].length - v.length, m.index + m[0].length);
    });
  }
  // Reference numbers with a year inside: HO-2026-0458817, DSAR-2026-044. Public ones are left alone.
  const REF_RE = /(?<![A-Za-z\d/-])([A-Z]{2,6})(?:-[A-Z]{1,5}){0,2}[-/](?:19|20)\d{2}[-/]\d{2,8}(?![\d-])/g;
  const YEAR_REF_RE = /(?<![\p{L}\d/.-])(?:19|20)\d{2}-?[A-Z]{1,4}-?\d{3,8}(?![\p{L}\d-])/gu; // 2026DCV4471
  const PUBLIC_REFS = words('CVE CWE ISO RFC IEEE ASTM EN BS DIN IEC NIST CSA ANSI SOR SI GB USC CFR ICD COVID CA');
  // "passport" anywhere: every number shaped like a passport's is hidden ("Pasaportes: Ana Ruiz PAB482913").
  const PASSPORT_WORD = /passports?|passeports?|reisepass|pasaportes?|passaport[ioe]|paspoort/i;
  const PASSPORT_NO = /\b(?=[A-Z\d]*\d{2})(?:[A-Z]{1,3}\d{5,8}|(?=[A-Z\d]*[A-Z])[A-Z\d]{8,9})\b/g;
  function strongIds(t) {
    let out = [];
    STRONG_IDS.forEach(function (re) { out = out.concat(findAll(re, t)); });
    if (PASSPORT_WORD.test(t)) out = out.concat(findAll(PASSPORT_NO, t));
    CHECKED_IDS.forEach(function (x) { out = out.concat(findAll(x.re, t, function (m) { return !x.ok || x.ok(m, t) ? span(t, m.index, m.index + m[0].length) : null; })); });
    return out.concat(carPlates(t));
  }

  /* ----- Dates of birth ----- */

  const MONTHS = "(?:jan(?:uary|uar|vier|eiro)?|feb(?:ruary|ruar|rero|braio|r\\.)?|f[ée]v(?:rier|ereiro)?|mar(?:ch|s|zo|ço|t)?|m[äa]rz|maart|apr(?:il|ile)?|avr(?:il)?|abr(?:il)?|may|mai|mayo|maio|maggio|mei|june?|juin|junio|junho|juni|giugno|july?|juillet|julio|julho|juli|luglio|aug(?:ust|ustus)?|ao[ûu]t|agosto|sept?(?:ember|embre|iembre|tembre)?|setembro|settembre|oct(?:ober|obre|ubre)?|okt(?:ober)?|outubro|ottobre|nov(?:ember|embre|iembre|embro)?|dec(?:ember|embre)?|d[ée]c(?:embre)?|dez(?:ember|embro)?|dic(?:iembre|embre)?|gennaio|enero)";
  const DATE = '(?:\\d{4}\\. ?\\d{1,2}\\. ?\\d{1,2}|\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/. ]\\d{1,2}[-/. ]\\d{4}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2}|' +
    '\\d{1,2}(?:st|nd|rd|th|\\.|er|º)?[ -](?:of |de )?' + MONTHS + '\\.?(?:,?[ -](?:de |of |del )?[’\']?\\d{2,4})?|' +
    MONTHS + '\\.?[ -]\\d{1,2}(?:st|nd|rd|th)?(?:,? [’\']?\\d{4})?)(?![\\p{L}\\p{N}])';
  const BIRTH_RE = new RegExp(NB + "(?:D\\.?O\\.?B\\.?|dates? of birth|birth ?dates?|birthdays?|born|n[ée]e?(?= le)|n[ée]e?\\(e\\)|date de naissance|nacid[oa]|fecha de nacimiento|nacimiento|geboren|geb\\.|geburtsdatum|geboortedatum|nat[oa](?= il)|data di nascita|nascid[oa]|data de nascimento|f[øo]dt|f[øo]dselsdato|f[öo]dd)" +
    '(?:[ \\t]*(?:\\([^()\\n]{1,14}\\)|[:=,-]|(?:is|was|on|the|le|el|il|am|op|em|es|est|ist|è|é|den)(?![\\p{L}\\p{N}])))*\\s{0,2}(' + DATE + ')', 'giu');

  /* ----- Money ----- */

  // 1,250.00  1.250,00  1 250,00  1'250.00  18,40,000 (India)  1250.5
  const NUM = "(?:\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d{1,2})?(?!\\d)|\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?(?!\\d)|\\d{1,3}(?:['’]\\d{3})+(?:\\.\\d{1,2})?(?!\\d)|\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d{1,2})?)";
  // The same, but only when it's written the way large sums are.
  const BIG = "(?:\\d{1,3}(?:[,. '’\\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d))";
  const SCALE = '(?:[ \\t]?(?:million|billion|trillion|thousand|hundred|mil(?=\\s)|mn|bn|mio\\.?|mrd\\.?|millones|millions|milioni|millionen|lakhs?|lacs?|crores?|[Cc]r|[mkbKMBL])(?![\\p{L}\\p{N}]))?';
  const SYMBOL = '(?:(?:US|CA|AU|NZ|HK|SG|NT|MX|BDS|TT|EC|JM|[CARSZJ])?\\$|[£€¥₹₦₱₩₪₫₴₽₺₡₲₵₸₼₾฿₨]|GH₵|R\\$|S/\\.?|z[łl]|K[ČčCc](?=\\s?\\d)|kr\\.?|Rs\\.?|Rp\\.?|RM|KSh|TSh|USh|Ksh|FCFA|CFA)';
  // Codes no ordinary word is spelled like, and codes that are also words or products.
  const CODES = 'USD|CAD|AUD|NZD|GBP|EUR|CHF|JPY|CNY|RMB|INR|HKD|SGD|SEK|NOK|DKK|ISK|PLN|CZK|HUF|BGN|RUB|UAH|AMD|AZN|KZT|ILS|NIS|AED|SAR|QAR|KWD|BHD|OMR|JOD|LBP|EGP|DZD|TND|GHS|NGN|KES|UGX|TZS|RWF|ETB|ZAR|ZMW|BWP|MUR|XOF|XAF|THB|IDR|MYR|VND|KRW|TWD|NTD|PKR|BDT|LKR|NPR|CLP|ARS|MXN|BRL|UYU|PYG|CRC|GTQ|DOP|JMD|TTD|BBD|BDS|XCD|HTG';
  const WORDY_CODES = 'GEL|MAD|COP|PHP|TRY|RON|PEN|BOB|FCFA|CFA|KSH|LEI|SOL';
  const MONEY_WORDS = "dollars?|bucks|euros?|quid|pesos?|rupees?|francs?|shekels?|dirhams?|dinars?|riyals?|rials?|liras?|kron(?:a|or|er|e)|z[łl]ot(?:y|ys|ych)|naira|cedis?|shillings?|reais|ringgit|rupiah|taka|hryvnias?|rou?bles?|lari|d[óo]lares|forint|kwacha|pula|tenge|renminbi|sterling";
  const AMOUNT_RES = [
    // £1,470   R$ 2.500   Rs 18,40,000   BDS$3,900   ₹38.4L   $50-60k
    new RegExp('(?<![\\p{L}\\p{N}])' + SYMBOL + '[ \\u00a0]?' + NUM + SCALE + '(?:[ ]?[-–][ ]?(?:' + SYMBOL + ')?' + NUM + SCALE + ')?', 'gu'),
    // 389 500 $   1.840 €   500 kr
    new RegExp('(?<![\\p{L}\\p{N}.,$€£])' + NUM + SCALE + '[ \\u00a0\\u202f]?(?:\\$(?![\\d{(])|[€£₹₺₴₽₪₾₫]|zł|Kč|kr\\.?|Ft|lei)(?![\\p{L}\\p{N}])', 'gu'),
    // USD 46,800   GHS 5,000   and 250,000 MAD   300 usd
    new RegExp(NB + '(?:' + CODES + ')[ \\u00a0]?' + NUM + SCALE, 'gu'),
    new RegExp(NB + '(?:' + WORDY_CODES + ')[ \\u00a0]?(?:' + BIG + '|\\d{3,}(?:\\.\\d{2})?(?![\\d.]))' + SCALE, 'gu'),
    new RegExp('(?<![\\p{L}\\p{N}.,])' + NUM + SCALE + '[ \\u00a0]?(?:' + CODES + ')' + NA, 'giu'),
    new RegExp('(?<![\\p{L}\\p{N}.,])(?:' + BIG + '|\\d{3,}(?:[.,]\\d{2})?|\\d+[.,]\\d{2})' + SCALE + '[ \\u00a0]?(?:' + WORDY_CODES + ')' + NA, 'gu'),
    // 45,000 pesos   55 euros   2.5 million dollars
    new RegExp('(?<![\\p{L}\\p{N}.,$€£])' + NUM + SCALE + '[ \\u00a0-]?(?:(?:US|Canadian|Australian|American|Mexican|Hong Kong|Singapore) )?(?:' + MONEY_WORDS + ')' + NA, 'giu'),
    // twenty thousand dollars
    new RegExp(NB + '(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -]){1,3}(?:hundred|thousand|million|billion|lakhs?|crores?)(?:[ -](?:and |hundred|thousand|\\p{L}{3,9})){0,4}[ ](?:' + MONEY_WORDS + '|pounds|rand|yen|yuan|won|baht)' + NA, 'giu'),
  ];
  // One letter before the number is only money when the number is written like a sum: R1 284 500, K8.6 billion.
  const LETTER_MONEY_RE = new RegExp(NB + '[RKPNQ][ \\u00a0]?(?:' + BIG + SCALE + '|\\d+(?:[.,]\\d{1,2})?[ ]?(?:million|billion|bn|mn|m)(?![\\p{L}\\p{N}]))', 'gu');
  const RAND_HINT = new RegExp(NB + '(?:rands?|ZAR|R[ ]?\\d{1,3}[ ,]\\d{3})' + NA, 'u');
  // Pounds, won, yen and so on: also a weight or an ordinary word, so something about money has to be near.
  const SOFT_MONEY_RE = new RegExp('(?<![\\p{L}\\p{N}.,$€£])' + NUM + SCALE + '[ \\u00a0](?:pounds|rand|yen|yuan|won|baht|soles|lei|leu|kr|grand|real)' + NA, 'giu');
  const MONEY_NEAR = /(?:\b(?:ow(?:e|es|ed|ing)|pa(?:y|ys|id|ying|yment|yments)|costs?|rent|prices?|fees?|fine[ds]?|bank|transfer(?:red)?|salary|wages?|earn(?:s|ed|ing)?|mak(?:e|es|ing)|spen[dt]|bills?|deposit|refund|invoices?|loans?|debts?|savings?|saved|worth|budget|balance|income|mortgage|charged?|lent|borrow(?:ed)?|grant|donat\w+|sold|sell|bought|buy|quoted?|offer(?:ed|ing)?|asking|bonus|pension)\b|[$€£¥₹])/i;
  const WEIGHT_NEAR = /\b(?:weigh\w*|weight|los[et]|losing|gain\w*|lift\w*|heavy|flour|sugar|butter|beef|chicken|meat|potatoes|bench|squat)\b/i;
  // "earning 142k", "my salary is 85,000", "the balance was 3,482.17": no currency, but clearly money.
  const BARE_MONEY_RE = new RegExp(NB + '(?:salar(?:y|ies)|CTC|wages?|incomes?|rent|balances?|fees?|deposits?|refunds?|budgets?|mortgage|savings|pension|bonus|debts?|net worth|revenue|turnover|profits?|takings|earnings|valuation|premium|asking(?: price)?|parts|labou?r|materials|sub-?total|total|cost|costs|quoted?|offered|offers?|he wants|she wants|they want|i want|purchase price|sale price|price|earn(?:s|ed|ing)?|making|makes|ow(?:es?|ed)(?: (?:me|us|him|her|them))?|paid(?: (?:me|us|him|her|them))?|pays(?: (?:me|us|him|her|them))?)(?:[ \\t]*(?:[:=]|(?:is|was|of|about|around|only|just|now|at)(?![\\p{L}])))*[ \\t]+(' +
    BIG + '|\\d{3,7}(?:\\.\\d{2})?|\\d{1,4}(?:\\.\\d{1,2})?[ ]?[kKmM])(?![\\p{L}\\p{N}%]|[.,/:-]\\d|[ \\t]+(?!(?:a|an|per|and|but|for|in|on|by|from|to|every|each|with|plus|so|which|that|if|before|after|monthly|yearly|annually|net|gross|or|is|was|because|since|when|while|at|this|last|next|not|month|total)(?!\\p{L}))\\p{L})', 'giu');

  // "32 LPA" and "4 crore" with no currency: a salary or a price in India, but not "3 lakh people".
  const LAKH_RE = /(?<![\p{L}\p{N}.,$€£₹])\d{1,4}(?:[.,]\d{1,2})?(?:[ ]?(?:-|–|to)[ ]?\d{1,4}(?:[.,]\d{1,2})?)?[ ]?(?:LPA|lpa|Lpa|(?:lakhs?|lacs?|crores?)(?: (?:per annum|p\.?a\.?|a year))?)(?![\p{L}\p{N}]|[ ](?:of )?(?:people|users?|customers?|visitors?|views?|voters?|students?|jobs|homes|units|copies|cases|tonnes?|litres?|families|farmers|workers)(?!\p{L}))/gu;
  const ONES = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)';
  // "about sixty grand", "rent is nine hundred a month"
  const WORD_MONEY_RE = new RegExp(NB + '(?:(?:an?|a couple of)[ ]|(?:' + ONES + '[ -]){1,3})(?:(?:hundred|thousand|and)[ -]|(?:' + ONES + '[ -])){0,3}(?:grand(?![ ](?:pianos?|prix|slam|total|children|kids|canyon|tour))|(?:hundred|thousand|million)(?=[ ](?:a|per|each)[ ]?(?:hour|day|night|week|month|year|person|visit|session)?(?!\\p{L})))(?![\\p{L}\\p{N}])', 'giu');
  // "Transfer 1,500 to Hollis", "she owes us 640 for March"
  const PAID_RE = new RegExp(NB + '(?:transfer(?:red)?|send|sent|wire[ds]?|pay|paid|pays|ow(?:e|es|ed)|lent|lend|refund(?:ed)?)[ ](?:(?:me|us|him|her|them|over|back|another|an extra|\\p{Lu}\\p{Ll}+)[ ]){0,2}(' + BIG + '|\\d{3,7}(?:\\.\\d{2})?)(?=[ ](?:to|from|by|before|back|today|tomorrow|tonight|now|for|this|next|into|on|a|per|every|extra|more|in)(?!\\p{L})|[ ]?[.;!?](?!\\d)|,(?!\\d)|[ ]*(?:\\n|$))', 'giu');

  const PERCENT_RE = /(?<!\p{L})(?:margins?|mark-?up|commission|royalt(?:y|ies)|equity|stake|interest rate|discount|profit share)(?: (?:target|rate|split|is|was|of|at|to|around|about|stays|on this)){0,4} (\d{1,3}(?:[.,]\d{1,2})? ?%)/giu;
  const BARE_BIG_RE = new RegExp('(?<![\\p{L}\\p{N}.,$€£#/-])' + BIG + '(?![\\p{L}\\p{N}%]|[.,/:-]\\d)', 'gu');
  const SUM_NEAR = /(?<!\p{L})(?:euros?|assicurazion\p{L}|guadagno|prezzo|costa|preis|kostet|kosten|gehalt|miete|prix|co[uû]te|loyer|salaire|precio|cuesta|sueldo|alquiler|pre[cç]o|custa|sal[aá]rio|prijs|huur|salaris|vs|versus|counter\p{L}*|instead of)(?!\p{L})/iu;
  function amounts(t) {
    let out = findAll(LAKH_RE, t).concat(findAll(WORD_MONEY_RE, t, function (m) {
      const near = t.slice(Math.max(0, m.index - 60), m.index);
      return (/grand$/i.test(m[0]) || MONEY_NEAR.test(near)) && !/^ (?:people|times|things|miles)/i.test(t.slice(m.index + m[0].length, m.index + m[0].length + 9)) ? span(t, m.index, m.index + m[0].length) : null;
    }), findAll(PAID_RE, t, function (m) { return isYear(m[1]) ? null : groupSpan(m, 1); }),
      // "target margin on Project Larkspur is 38%"
      findAll(/(?<!\p{L})(?:margins?|mark-?up|commission|royalt(?:y|ies)|equity|stake|profit share)(?: (?!of\b)[\p{L}’'-]+){1,6} (?:is|was|at|to|of) (\d{1,3}(?:[.,]\d{1,2})? ?%)/giu, t, function (m) { return groupSpan(m, 1); }));
    AMOUNT_RES.forEach(function (re) {
      out = out.concat(findAll(re, t, function (m) {
        // "PHP 8.2" is a version and "$1" in a pattern of code is not a price.
        if (/^[A-Z]{3}[ \u00a0]?\d\.\d$/.test(m[0]) && /^PHP/.test(m[0])) return null;
        return span(t, m.index, m.index + m[0].trimEnd().length);
      }));
    });
    out = out.concat(findAll(LETTER_MONEY_RE, t));
    // "My cost is R48 a bottle", "rent is R950"
    out = out.concat(findAll(/(?<![\p{L}\p{N}])R ?\d{1,5}(?:[.,]\d{2})?(?= ?(?:a|per|each|for|\/) ?\p{L}{3})|(?<=\b(?:costs?|prices?|pays?|paid|owes?|charged?|fee|rent|salary|asks?|offers?|deposit|total|worth)(?: (?:is|was|of|me|him|her|us|only|about|for)){0,2} )R ?\d{2,6}(?:[.,]\d{2})?(?![\p{L}\p{N}]|[.,]\d)/gu, t));
    // Margins and the like: "our margin target is 68%"
    out = out.concat(findAll(PERCENT_RE, t, function (m) { return groupSpan(m, 1); }));
    // In a text with money in it, other numbers written like sums: "UniSalute a 1.480 euro l'anno e Generali a 1.920".
    if (out.length) out = out.concat(findAll(BARE_BIG_RE, t, function (m) {
      const end = m.index + m[0].length, near = t.slice(Math.max(0, m.index - 70), m.index);
      if (/^ ?(?:%|\p{Ll}*(?:people|residents|users|units|items|pieces|words|copies|bottles|bouteilles|pages|followers|members|km|kg|kilos?|g|lbs?|miles|m2|sq|square|feet|ft|steps|calories|views|hours|litres|liters|tons?|tonnes|btu|rpm|mah|hectares|acres|employees|students|personen|persone|personas|personnes)(?!\p{L}))/iu.test(t.slice(end, end + 16))) return null;
      return MONEY_NEAR.test(near) || SUM_NEAR.test(near) ? span(t, m.index, end) : null;
    }));
    // 4,380.00: only sums are written like this
    out = out.concat(findAll(/(?<![\p{L}\p{N}.,$€£#/-])\d{1,3}(?:,\d{3})+\.\d{2}(?![\p{L}\p{N}%]|[.,/-]\d| ?(?:km|kg|m|g|lbs?|miles|litres|liters)(?!\p{L}))/gu, t));
    if (RAND_HINT.test(t)) out = out.concat(findAll(/(?<![\p{L}\p{N}])R\d{2,7}(?:[.,]\d{2})?(?![\p{L}\p{N}]|[.,]\d)/gu, t));
    out = out.concat(findAll(SOFT_MONEY_RE, t, function (m) {
      const end = m.index + m[0].length;
      const near = t.slice(Math.max(0, m.index - 50), m.index) + ' ' + t.slice(end, end + 30);
      if (WEIGHT_NEAR.test(near) || /^ (?:of|per|piano|prix|slam)\b/i.test(t.slice(end, end + 8))) return null;
      return MONEY_NEAR.test(near) ? span(t, m.index, end) : null;
    }));
    out = out.concat(findAll(BARE_MONEY_RE, t, function (m) {
      if (isYear(m[1])) return null;
      const start = m.index + m[0].lastIndexOf(m[1]);
      return span(t, start, start + m[1].length);
    }));
    return out;
  }

  /* ----- Bank accounts ----- */

  const IBAN_LENGTH = {
    AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BR: 29, BY: 28, CH: 21, CR: 22, CY: 28, CZ: 24,
    DE: 22, DK: 18, DO: 28, EE: 20, EG: 29, ES: 24, FI: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, GT: 28,
    HR: 21, HU: 28, IE: 22, IL: 23, IQ: 23, IS: 26, IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20, LU: 20,
    LV: 21, MC: 27, MD: 24, ME: 22, MK: 19, MR: 27, MT: 31, MU: 30, NL: 18, NO: 15, PK: 24, PL: 28, PS: 29, PT: 25, QA: 29,
    RO: 24, RS: 22, SA: 24, SC: 31, SE: 24, SI: 19, SK: 24, SM: 27, ST: 25, SV: 28, TL: 23, TN: 24, TR: 26, UA: 29, VA: 22,
    VG: 24, XK: 20,
  };
  function ibanChecks(s) {
    const moved = s.slice(4) + s.slice(0, 4);
    let rest = 0;
    for (let i = 0; i < moved.length; i++) {
      const c = moved.charCodeAt(i);
      const v = c < 58 ? c - 48 : c - 55;
      rest = (v > 9 ? rest * 100 + v : rest * 10 + v) % 97;
    }
    return rest === 1;
  }
  // The check digits have to add up, or the word IBAN has to be close: people mistype these.
  function ibans(t) {
    return findAll(/(?<![A-Za-z\d])([A-Za-z]{2})\d{2}[ -]?[A-Za-z\d]/g, t, function (m) {
      const want = IBAN_LENGTH[m[1].toUpperCase()];
      if (!want) return null;
      const labelled = /iban|account|konto|compte|cuenta|conto|rekening/i.test(t.slice(Math.max(0, m.index - 30), m.index));
      let n = 0, i = m.index, end = -1;
      for (; i < t.length && n < want; i++) {
        if (/[A-Za-z\d]/.test(t[i])) { n++; end = i + 1; }
        else if (!/[ \u00a0-]/.test(t[i]) || !/[A-Za-z\d]/.test(t[i + 1] || '')) break;
      }
      const code = t.slice(m.index, end).replace(/[ \u00a0-]/g, '').toUpperCase();
      const clean = !/[A-Za-z\d]/.test(t[end] || '');
      if (n === want && clean && (ibanChecks(code) || (labelled && digitsOf(code).length >= 10))) return span(t, m.index, end);
      // "IBAN:" and something of the wrong length: still hide what is there.
      if (/iban[ \t:]*(?:is )?$/i.test(t.slice(Math.max(0, m.index - 12), m.index))) {
        const v = t.slice(m.index).match(/^[A-Za-z]{2}\d{2}(?:[ ]?(?=[A-Z\d]*\d)[A-Z\d]{2,30}|[ ]?[A-Z]{4}(?= ?\d)){1,9}/);
        if (v && v[0].length >= 12) return span(t, m.index, m.index + v[0].length);
      }
      return null;
    });
  }
  function accounts(t) {
    return ibans(t).concat(
      // After "account", "card" and so on: digits, with dashes or single spaces between groups.
      findAll(/\b(?:account|acct|routing|card)(?:\s+(?:number|no\.?|#))?(?:\s+(?:is|was))?\s*[:#=]?\s*(\d(?:[\d-]| (?=\d)){5,24}\d)\b/gi, t, function (m) { return groupSpan(m, 1); }),
      // Only the last digits: "card ending in 4417".
      findAll(/\b(?:account|acct|card|visa|mastercard|amex)\b[^.\n\d]{0,25}\b(?:ending|ends|finishing)(?: in| with| on)?[ :]*[x*•.]*(\d{3,6})\b/gi, t, function (m) { return groupSpan(m, 1); }),
      findAll(/(?<![xX*•\w])(?:(?:[xX•]{2,12}|\*{4,12})[ -]?){1,4}\d{3,5}\b/g, t),
      // SWIFT and BIC have no digits to go by, so the label is needed. IFSC codes are recognisable.
      findAll(/\b(?:SWIFT|BIC)(?:[ /](?:BIC|SWIFT))?(?: code)?(?: is)?[ :=]*([A-Z]{6}[A-Z\d]{2}(?:[A-Z\d]{3})?)\b/g, t, function (m) { return groupSpan(m, 1); }),
      findAll(/\b[A-Z]{4}0[A-Z\d]{6}\b/g, t, function (m) { return /\d{3}/.test(m[0]) ? span(t, m.index, m.index + m[0].length) : null; }),
      findAll(/(?<![\d.,/-])\d{4}\.\d{2}\.\d{5}(?![\d]|[.,/-]\d)/g, t), // Norway: 1503.44.27719
      findAll(/\b0x[a-fA-F\d]{40}\b|\bbc1[a-z\d]{25,60}\b/g, t),
      findAll(/\b(?:CVV2?|CVC2?|security code)(?: is)?[ :=#]*(\d{3,4})\b/gi, t, function (m) { return groupSpan(m, 1); }));
  }
  // A long run of digits with no label.
  function longDigits(t) {
    // Barcodes, timestamps and round numbers are left alone.
    return findAll(/(?<![\d.,/_=-]|[A-Za-z])\d{11,22}(?![\d.,]\d|[A-Za-z_%])/g, t, function (m) {
      const s = m[0];
      if (/^97[89]\d{10}$/.test(s) || /^1[5-9]\d{11}$/.test(s) || /^20[0-4]\d[01]\d[0-3]\d/.test(s) || /0{5,}$/.test(s)) return null;
      return span(t, m.index, m.index + s.length);
    });
  }

  /* ----- Passwords, keys and network addresses ----- */

  // Keys that start in a known way.
  const KEY_RE = new RegExp('(?<![\\w-])(?:' + [
    '(?:sk|pk|rk)[-_](?:live|test|proj|ant|or|svcacct)?[-_]?[\\w-]{12,}', 'gh[opsur]_\\w{16,}', 'github_pat_\\w{20,}', 'glpat-[\\w-]{16,}',
    'xox[abeprs]-[\\w-]{10,}', '(?:AKIA|ASIA|AROA|AIDA)[A-Z\\d]{12,}', 'AIza[\\w-]{25,}', 'ya29\\.[\\w-]{20,}', 'eyJ[\\w-]{8,}\\.[\\w-]{8,}(?:\\.[\\w-]*)?',
    'SG\\.[\\w-]{16,}\\.[\\w-]{16,}', 'hf_\\w{20,}', 'npm_\\w{20,}', 'pypi-[\\w-]{20,}', 'dop_v1_\\w{20,}', 'shp(?:at|ca|pa|ss)_\\w{16,}',
    'whsec_[\\w+/=]{16,}', 'sq0[a-z]{3}-[\\w-]{16,}', 'AC[a-f\\d]{32}', 'key-[a-f\\d]{32}', 'EAA[A-Za-z\\d]{40,}',
  ].join('|') + ')', 'g');
  const PRIVATE_KEY_RE = /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[\s\S]{0,8000}?(?:-----END [A-Z ]{0,30}PRIVATE KEY-----|$(?![\s\S]))/g;
  // What comes after "password" when it isn't one: "password reset", "password: required".
  const NOT_SECRET = /^(?:\.{2,}|\*+|x{3,}|none|null|nil|true|false|undefined|required|optional|string|str|text|varchar|int|hash|hashed|hidden|redacted|removed|here|below|above|the|a|an|my|your|not|too|and|or|to|for|same|unknown|n\/a|tbd|yes|no|incorrect|expired|weak|strong|changed|reset|protected|protection|manager|managers|field|input|policy|process|env|config|self|this|req|request|user|data|options|props|settings|os|getenv|input|getpass|type|name|id|value)(?![\w!@#$%^&*])/i;
  const CODE_VALUE = /[()[\]{}<>]|^\$|^%|=>|::|^\w+\.\w+\.\w+$|^[a-z]+(?:[A-Z][a-z]+)+$/;
  const PASSWORD_WORD = "pass(?=[\"']?[ \\t]*[:=])|pass ?words?|pass ?phrases?|pass ?codes?|passwd|pwd|pw|contrase[ñn]a|clave|mot de passe|mdp|passwort|kennwort|wachtwoord|senha|parola d[’']ordine|has[łl]o|l[öo]senord|adgangskode";
  const PASSWORD_RE = new RegExp('(?<![\\p{L}\\p{N}])(?:[A-Z\\d_]{0,30}_)?(?:' + PASSWORD_WORD + ')((?:[ \\t]+(?:for|to|on|of|at|de|du|des|pour|f[üu]r|vom|zum|para|del|della|per|do|da|voor|van)[ \\t]+(?:(?:the|my|our|his|her|their|la|le|les|mon|ma|notre|el|mi|il|mio|das|den|die|der|mein|meine|unser|het|mijn|minha|meu)[ \\t]+|l[’\'])?[\\p{L}\\d_-]+(?:[ \\t]+[\\p{L}\\d_-]+)?)?["\']?[ \\t]*(?:[:=]+|(?:’?s|is|was|are|es|est|ist|lautet|to|set to|now|still)(?![\\p{L}\\p{N}])|[ \\t])(?:[ \\t]*(?:still|now|set to|just|:)(?![\\p{L}\\p{N}]))?)[ \\t]*(["\'“‘`]?)([^\\s"\'“”‘’`,;]{4,80})', 'giu');
  // "The password is ...": words that say something about it, rather than being it.
  const PASSWORD_IS = /(?:ing|ed|able|ible|ive|ly|ful|less|ous|ant|ent|al|ic|ary|ory|er)$|^(?:blank|empty|unique|invalid|wrong|lost|public|shared|okay|fine|complex|simple|plain|secret|long|short|safe|secure|easy|hard|bad|good|old|new|gone|used|out|just|only|very|really|also|still|never|always|different|probably|already|likely|due|about|that|this|what|where|written|stolen|kept|sent|set|in|on|at|by|with|case|for|until|when|because|if|so|we|you|they|i)$/i;
  const TOKEN_WORD_RE = /(?<![A-Za-z])(?:(?:api|access|secret|private|license|licence|product|recovery|encryption|auth|bearer|client|session|webhook|signing|service|deploy|personal access|backup)[ _-]?(?:secret[ _-]?)?(?:keys?|tokens?|secrets?|codes?)|secrets?|tokens?|keys?|bearer|credentials?|creds|[A-Z][A-Z\d_]{0,60}_(?:KEY|TOKEN|SECRET|PASS|PWD))["']?(?:[ \t]*(?:[:=]+|(?:is|was)(?![A-Za-z])))?[ \t]*["'“`]?([\w+/=.~-]{12,200})/gi;
  const PIN_RE = /(?<![A-Za-z])(?:PINs?|[Pp]in(?= (?:(?:code|number) )?(?:is|was)\b| ?[:=])|(?:[Kk]ey ?safe|[Ss]afe|[Ll]ocker|[Bb]uilding|[Cc]heck-?in|[Ee]ntrance|[Vv]oicemail|[Ss]im|gate|door|access|entry|alarm|lockbox|garage|security|verification|unlock|login|2FA|OTP|one[- ]time)[ -](?:pin|code|passcode|number)|OTP|passcode)(?: number| code)?(?:[ \t]+(?:for|to|on)[ \t]+[^.,:;\n\d]{1,30}?)?[ \t]*(?:[:=#]|is|was)?[ \t]*(#?\d{3,8}[#*]?)(?![\d.,-]?\d|[ \t]?(?:digits?|characters?|numbers?))/g;
  // Other ways people write a sign-in. g: which part is the secret, user: which part is the name.
  const SIGN_INS = [
    // "log in with sam.k and Winter2024!", "user jsmith pass Tr0ub4dor"
    { re: /\b(?:log|sign)(?:ged|ging|ing)?[ -]?in (?:with|as|using) (\S{3,60}?),? (?:and|with|\/|\+)(?: (?:the )?(?:pass ?word|pass|pw|pin))? (\S{4,60})/gi, g: 2, user: 1 },
    { re: /\b(?:user(?: ?name)?|login|log ?in|email|account|id|admin)(?: ?name)?(?: ?[:=]| is)? (\S{2,60}?),? (?:and |with |\/ ?|\| ?)?(?:the )?(?:pass ?word|pass|pw|pwd|pin)(?: ?[:=]| is)? (\S{4,60})/gi, g: 2, user: 1 },
    { re: /\bpass (\S{6,60})/g, g: 1 },
    { re: /\bwi-?fi(?: (?:is|network|code|key|password|pass|at home))*(?: ?[:=]| is) ?(\S{6,60})/gi, g: 1 },
    { re: /(?<![\w./-])(?:(?:admin|administrator|root|guest)[/:]|(?:postgres|sa|user|username|login):)([^\s/.,;]{4,60})(?![\w/.])/gi, g: 1 },
    { re: /(?<=\bcurl\b[^\n]{0,200}) (?:-u|--user) ?["']?([^\s"']+:[^\s"']{3,80})/g, g: 1 },
    { re: /(?<=\b(?:ssh|sshpass|mysql|mysqldump|psql|ftp|smbclient)\b[^\n]{0,120}) -p ?["']?([^\s"']{5,80})/g, g: 1 },
    { re: /\bAuthorization["']?: ?["']?Basic ([A-Za-z\d+/]{8,}={0,2})/gi, g: 1, any: true },
    { re: /\b(?:security|secret) (?:question )?answer(?: is|:) ?["“']?([^\s.,;"”']{2,40})/gi, g: 1, any: true },
    { re: /\bmother[’']s maiden name(?: is| was|:) ?(\p{Lu}[\p{L}’'-]{1,30})/gu, g: 1, any: true },
    // "the code for the front door is 4471"
    { re: /\bcode (?:for|to) (?:the |my |our |his |her )?(?:\p{L}+ ){0,2}?(?:door|gate|alarm|safe|building|garage|locker|house|flat|lockbox|entrance|office|apartment|lift|elevator|shed|gym) (?:is|=) ?(#?\d{3,8}[#*]?)(?!\d)/giu, g: 1, any: true },
    // "recovery phrase: apple river stone cloud lamp torch", "password: correct horse battery staple"
    { re: /\b(?:recovery|seed|mnemonic|backup|wallet|secret) phrase(?: is|:)? ?((?:[a-z]{3,8}[ ,]+){3,23}[a-z]{3,8})(?![a-z])/gi, g: 1, any: true },
    { re: /\b(?:pass ?word|pass ?phrase)[ \t]*[:=][ \t]*((?:[a-z]{3,12}[ -]){2,7}[a-z]{3,12})(?=[ \t]*(?:[\n.,;]|$))/gi, g: 1, any: true, not: /\b(?:the|your|must|should|least|than|with|and|for|not|has|have|are|this|that|same|please|see|ask|reset|change|forgot|need|use|only|any)\b/i },
  ];
  // Everyday ways to write a password (0.7.0). symbol: the value needs a digit and a symbol, unless a
  // sign-in word is near. near: only when the text has this.
  const WIFI = /(?<!\p{L})(?:wi-?fi|wlan|ssid|router|hotspot|broadband|(?:guest|home|office) network|network (?:name|is|key))(?!\p{L})/iu;
  const SIGN_IN_WORD = /(?<!\p{L})(?:log ?ins?|log(?:ging)? in|sign ?ins?|sign(?:ing)? in|credentials|creds|accounts?|pass ?words?|pass ?codes?|user ?names?|netflix|portal|mot de passe|mdp|passwort|contraseña|senha)(?!\p{L})/iu;
  const EVERYDAY_SECRETS = [
    // petra.w@example.com / Quince!774
    { re: /[\w.%+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,4}[ \t]*(?:[/|,;]|[ ]-|:)[ \t]*(\S{5,60})/g, symbol: true },
    // Login for the booking site: harbourdesk / Quince!774
    { re: /\b(?:log ?in|sign ?in|credentials|creds)\b[^\n:=]{0,40}[:=][ \t]*[\w.@+-]{3,60}[ \t]*[/|,;][ \t]*(\S{5,60})/gi },
    // Our Wi-Fi is Fernhill-5G and the key is Tulip7Garden
    { re: /\b(?:key|code|pass|pw|passkey|network key|security key)(?: is| was| are|’s|'s)?[ \t]*[:=]?[ \t]+["“]?(\S{6,60})/gi, near: WIFI },
    // Wi-Fi: Harbour_Guest / tidalotter9
    { re: /\b(?:ssid|wi-?fi|wlan|network|hotspot)(?: name| is|:|=)*[ \t]+["“]?[\w-]{2,40}["”]?[ \t]*(?:[/|,;]|-(?= ))[ \t]*(\S{6,60})/gi },
    // db_pass k0ala_Pond$77
    { re: /(?<![A-Za-z\d])[A-Za-z\d]{1,20}[_-](?:pass|passwd|pwd|pw)[ \t]*[:=]?[ \t]+["'“]?(\S{6,60})/gi },
  ];
  // Once a message is about codes: "and the alarm is 9920", "Safe combination 14-27-9".
  const CODES_NEAR = /(?<!\p{L})(?:codes?|pins?|combinations?|combo|passcodes?)(?!\p{L})/iu;
  const OTHER_CODE_RE = /(?<!\p{L})(?:alarm|gate|(?:front |back |side |garage |cellar )?door|safe|garage|shed|lockbox|key ?safe|key ?box|padlock|locker|intercom|entrance|lift|gym|burglar alarm|panel)(?: (?:code|pin|one|number))?(?:(?: (?:is|was)|[ \t]*[:=]| -)[ \t]*|[ ](?=#?\d{4,6}[#*]?(?!\d)))(#?\d{3,8}[#*]?)(?![\d.,-]?\d|[ \t]?(?:%|cm|mm|m|kg|years?|times|days?|euros?|dollars?|pounds?)(?!\p{L}))/giu;
  const COMBINATION_RE = /(?<!\p{L})(?:combination|combo)(?:[ \t]+(?:code|number|lock))?(?:[ \t]+(?:for|to|on|of)[ \t]+(?:the |my |our |his |her )?\p{L}+(?: \p{L}+)?)?(?:[ \t]+(?:is|was)|[ \t]*[:=])?[ \t]+(\d{1,2}(?:[ ]?[-–][ ]?\d{1,2}|[ ]\d{1,2}){2,3}|\d{4,8})(?![\d.,-]?\d)/giu;
  function everydaySecrets(t) {
    const out = [];
    EVERYDAY_SECRETS.forEach(function (s) {
      if (s.near && !s.near.test(t)) return;
      findAll(s.re, t, function (m) {
        const v = m[1].replace(/[.,;:)\]"”'’]+$/, '');
        const strong = hasMix(v) && /[!@#$%^&*?+=~]/.test(v);
        if (v.length < 5 || !hasMix(v) || NOT_SECRET.test(v) || CODE_VALUE.test(v) || /@[\w-]+\.|^https?:|^www\.|^\d{1,4}(?:st|nd|rd|th|am|pm|x|kg|mb|gb|ghz|mbps)\b|^\d{1,3}-\p{L}+$/iu.test(v)) return null;
        if (s.symbol && !strong && !(SIGN_IN_WORD.test(t) && digitsOf(v).length > 0)) return null;
        const start = m.index + m[0].lastIndexOf(m[1]);
        out.push(span(t, start, start + v.length));
        return null;
      });
    });
    if (CODES_NEAR.test(t)) {
      findAll(OTHER_CODE_RE, t, function (m) { return isYear(m[1]) && !/[:=]|(?:is|was)/.test(m[0]) ? null : span(t, m.index + m[0].length - m[1].length, m.index + m[0].length); }).forEach(function (f) { out.push(f); });
      if (/(?<!\p{L})(?:safe|locks?|locker|padlock|vault|gate|gym|bike|key ?safe|lockbox|case|suitcase)(?!\p{L})/iu.test(t)) findAll(COMBINATION_RE, t, function (m) { return groupSpan(m, 1); }).forEach(function (f) { out.push(f); });
    }
    return out;
  }
  function signIns(t) {
    const out = everydaySecrets(t);
    SIGN_INS.forEach(function (s) {
      findAll(s.re, t, function (m) {
        const v = m[s.g].replace(/[.,;:)\]]+$/, '');
        if (s.not && s.not.test(v)) return null;
        if (!s.any && (NOT_SECRET.test(v) || CODE_VALUE.test(v) || /^v?\d+(?:\.\d+)+/.test(v) || !(hasMix(v) || /[!@#$%^&*]/.test(v)) || /^(?:\/|https?:|\w+\/)/.test(v))) return null;
        const start = m.index + m[0].lastIndexOf(m[s.g]);
        out.push(span(t, start, start + v.length));
        return null;
      });
    });
    return out;
  }
  function hasMix(s) { return /\d/.test(s) && /[A-Za-z]/.test(s); }
  function secrets(t) {
    const out = findAll(PRIVATE_KEY_RE, t).concat(findAll(KEY_RE, t, function (m) {
      return /\d/.test(m[0]) ? span(t, m.index, m.index + m[0].length) : null;
    }));
    // postgres://user:pass@host
    findAll(/[a-z][a-z\d+.-]{1,20}:\/\/([^\s:/@]{0,80}:[^\s/@]{1,120})@/gi, t, function (m) { return groupSpan(m, 1); }).forEach(function (f) { out.push(f); });
    findAll(PASSWORD_RE, t, function (m) {
      let v = m[3];
      const quoted = !!m[2];
      v = v.replace(/[.,:;)\]]+$/, '');
      if (v.length < 4 || NOT_SECRET.test(v)) return null;
      const assigned = /[:=]/.test(m[1]);
      const said = /(?:^|\s|’)(?:s|is|was|are|es|est|ist|lautet|to|now|still)\s*:?\s*$/i.test(m[1]);
      if (!quoted && CODE_VALUE.test(v)) return null;
      const plain = /^\p{L}+$/u.test(v);
      // "La clave de la cuenta es importante": in other languages, only a word with a digit or a symbol.
      if (plain && !quoted && /^[ \t]+(?:de|du|des|pour|f[üu]r|vom|zum|para|del|della|per|do|da|voor|van)[ \t]/iu.test(m[1])) return null;
      if (plain && !quoted && (assigned ? common().has(v.toLowerCase()) : /\p{Lu}/u.test(v) ? !said && !/\b(?:with|using) (?:the |my )?$/i.test(t.slice(Math.max(0, m.index - 14), m.index)) : !said || PASSWORD_IS.test(v) || common().has(v.toLowerCase()))) return null;
      if (!plain && !assigned && !quoted && !(said ? /[\d!@#$%^&*?_+=-]/.test(v) : hasMix(v) && v.length >= 6)) return null;
      if (!assigned && /^\d+(?:[-–]\d+)?$/.test(v) && !said) return null;
      if (!assigned && !quoted && /^\p{Ll}+-\p{Ll}+$/u.test(v)) return null; // "password is case-sensitive"
      const start = m.index + m[0].length - m[3].length;
      return span(t, start, start + v.length);
    }).forEach(function (f) { out.push(f); });
    findAll(TOKEN_WORD_RE, t, function (m) {
      const v = m[1].replace(/[.]+$/, '');
      if (!hasMix(v) || digitsOf(v).length < 2 || CODE_VALUE.test(v) || /^[a-z]+(?:[-_.][a-z]+)*\d{0,2}$/.test(v) || /^\d+(?:\.\d+)+/.test(v)) return null;
      const start = m.index + m[0].length - m[1].length;
      return span(t, start, start + v.length);
    }).forEach(function (f) { out.push(f); });
    findAll(PIN_RE, t, function (m) {
      if (isYear(m[1]) && !/[:=#]|is|was/.test(m[0])) return null;
      return groupSpan(m, 1);
    }).forEach(function (f) { out.push(f); });
    // admin / Winter2024!
    findAll(/\b(?:log ?in|credentials|creds)(?: (?:is|are|was))?[ :=]+(\S{2,40} ?[/:] ?\S{4,60})/gi, t, function (m) {
      return hasMix(m[1]) && !/:\/\//.test(m[1]) ? groupSpan(m, 1) : null;
    }).forEach(function (f) { out.push(f); });
    signIns(t).forEach(function (f) { out.push(f); });
    // A long random token with no label.
    findAll(/(?<![\w/+=.-])[A-Za-z\d_-]{32,200}(?![\w/+=])/g, t, function (m) {
      const s = m[0];
      return /[a-z]/.test(s) && /[A-Z]/.test(s) && digitsOf(s).length >= 4 && !/[a-z]{9,}/.test(s) ? span(t, m.index, m.index + s.length) : null;
    }).forEach(function (f) { out.push(f); });
    return out;
  }
  // One place in SIGN_INS also gives the name that goes with the password.
  function signInNames(t) {
    const out = [];
    SIGN_INS.forEach(function (s) {
      if (s.user) findAll(s.re, t, function (m) {
        const u = m[s.user].replace(/[.,;:]+$/, ''), v = m[s.g].replace(/[.,;:]+$/, '');
        if (u.length < 3 || !(hasMix(v) || /[!@#$%^&*]/.test(v)) || NOT_SECRET.test(u) || common().has(u.toLowerCase()) || CODE_VALUE.test(u) || CODE_VALUE.test(v)) return null;
        const start = m.index + m[0].indexOf(m[s.user]);
        out.push(span(t, start, start + u.length));
        return null;
      });
    });
    return out;
  }
  // Addresses on a network, names of internal machines, and sign-in names after "username".
  function networks(t) {
    return findAll(/(?<![\d.\w])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/\d{1,2}|:\d{2,5})?(?![\d.]*\d|[A-Za-z_])/g, t, function (m) {
      if ([1, 2, 3, 4].some(function (i) { return +m[i] > 255 || /^0\d/.test(m[i]); })) return null;
      if (/^(?:127\.|0\.0\.0\.0|255\.)/.test(m[0])) return null;
      // "version 4.2.1.0", "section 1.2.3.4"
      if (/(?:\bv|\bver\.?|version|build|release|firmware|driver|section|sec\.|clause|chapter|figure|§|update|upgrade to)[ \t]*$/i.test(t.slice(Math.max(0, m.index - 14), m.index))) return null;
      return span(t, m.index, m.index + m[0].length);
    }).concat(
      findAll(/(?<![\w:.])(?:[a-f\d]{1,4}:){7}[a-f\d]{1,4}(?![\w:])/gi, t),
      findAll(/(?<![\w:.])(?:[a-f\d]{1,4}:){1,6}(?::[a-f\d]{1,4}){1,6}(?:\/\d{1,3})?(?![\w:])/gi, t, function (m) {
        return /\d/.test(m[0]) && m[0].replace(/[^a-f\d]/gi, '').length >= 6 ? span(t, m.index, m.index + m[0].length) : null;
      }),
      findAll(/(?<![\w:-])(?:[a-f\d]{2}[:-]){5}[a-f\d]{2}(?![\w:-])/gi, t),
      findAll(/(?<![\w.@-])[a-z\d][a-z\d-]*(?:\.[a-z\d-]+){0,4}\.(?:internal|intranet|corp|lan|local)(?::\d{2,5})?(?![\w.-]*\w)/gi, t, function (m) {
        return (/\.local/.test(m[0]) ? /[\d-]/.test(m[0]) : !/^(?:this|is|my|the)\./.test(m[0])) ? span(t, m.index, m.index + m[0].length) : null;
      }));
  }
  function userNames(t) {
    return findAll(/(?<![A-Za-z])(?:user ?names?|user ?id|service account|sign-?in name|login name|handle)(?:[ \t]*[:=]|[ \t]+(?:is|was))[ \t]*["'`]?([A-Za-z\d][\w.@\\-]{2,60})/gi, t, function (m) {
      const v = m[1].replace(/[.]+$/, '');
      if (v.length < 3 || NOT_SECRET.test(v) || common().has(v.toLowerCase()) || /^[a-z]+(?:\.[a-z]+)+$/i.test(v) && !/@/.test(v) && /^(?:req|self|this|user|os|process|config|props|data)\./.test(v)) return null;
      const start = m.index + m[0].length - m[1].length;
      return span(t, start, start + v.length);
    }).concat(signInNames(t), !/\b(?:pass ?word|pass ?code|pw|pwd|log ?in)\b/i.test(t) ? [] : findAll(/\buser ?name ([A-Za-z\d][\w.@-]{2,40})/gi, t, function (m) {
        const v = m[1].replace(/[.]+$/, '');
        return NOT_SECRET.test(v) || common().has(v.toLowerCase()) || /^(?:for|on|or|is|was|does|field|not|works?|isn|but|if|when)$/i.test(v) ? null : span(t, m.index + m[0].length - m[1].length, m.index + m[0].length - m[1].length + v.length);
      }),
      // "my insta is sam_k88", "Discord: sam#4412", "@sam_k88"
      findAll(/\b(?:insta(?:gram)?|snap(?:chat)?|tiktok|twitter|telegram|discord|gamer ?tag|steam|reddit|skype|psn|threads|mastodon|twitch)(?: (?:name|handle|user|user ?name|id|account|tag|me at|at))*(?: ?[:=]| is|(?= @)|(?= \S+#\d{4})) ?(@?[A-Za-z\d][\w.]{2,40}(?:#\d{4})?)/gi, t, function (m) {
        const v = m[1].replace(/[.]+$/, '');
        if (!/[\d_@#.]/.test(v) || v.length < 4) return null;
        const start = m.index + m[0].length - m[1].length;
        return span(t, start, start + v.length);
      }),
      findAll(/(?<![\w.@/])@[A-Za-z][\w.]{1,30}\d(?![\w/(@-])/g, t),
      // The name in a path on somebody's computer: C:\\Users\\emrea\\Mods, /home/emrea/
      findAll(/(?:\b[A-Za-z]:\\{1,2}Users\\{1,2}|(?<![\w.])\/(?:Users|home)\/)([\w.-]{2,40})(?=[\\/])/g, t, function (m) {
        return /^(?:public|default|all|user|username|you|your\w*|me|name|admin|administrator|ubuntu|runner|node|app|shared|root|linuxbrew|vscode|pi|ec2-user)$/i.test(m[1]) ? null : groupSpan(m, 1);
      }), findAll(/(?<![\w.-])svc[_-][a-z\d_-]{3,40}(?![\w-])/gi, t));
  }

  /* ----- Phones ----- */

  const PHONE_LABEL_RE = new RegExp(NB + '(?:tel(?:e?phone|efono|éfono|éphone|efoon|efon|efonnummer)?|phone|ph|mobile?|m[óo]vil|celular|cell(?:ulare)?|portable|handy(?:nummer)?|mobilnummer|gsm|tlf|tlfn|tfno?|tlm|telem[óo]vel|tp|telefoon(?:nummer)?|telefonnummer|fax|whats ?app|viber|call(?: (?:me|him|her|us|them|or text))?|text(?: (?:me|him|her|us|them))?|ring(?: (?:me|him|her))?|reach(?: (?:me|him|her|us|them))|dial|landline|extension|hotline|direct line|(?:my|his|her|our|their|contact|home|work|cell|office|emergency) number)(?![\\p{L}\\p{N}])\\.?' +
    '(?:[ \\t]*(?:numbers?|no\\.?|nr\\.?|line|#)(?![\\p{L}\\p{N}]))?(?:[ \\t]*(?:[:=]|(?:is|was|at|on|es|est|ist|è|é)(?![\\p{L}\\p{N}])))*[ \\t]*(\\(?\\+?\\d[\\d \\t./()-]{5,20}\\d)(?![\\p{L}\\p{N}]|[.,/:-]\\d)', 'giu');
  // Numbers in groups with no label, as people write them in Norway, Denmark, Portugal and elsewhere:
  // 400 00 000, 40 00 00 00, 910 000 000. Only when a call, a message or a first name comes just before.
  const LOCAL_RE = /(?<![\p{L}\p{N}_$€£#]|\d[.,/ -])(?:[2-9]\d{2} \d{2} \d{3}|[2-9]\d(?: \d{2}){3}|[2-9]\d{2} \d{3} \d{3}|[2-9]\d{7})(?![\p{L}\p{N}_%]|[.,/:-]\d|[ ]\d)/gu;
  const REACH_NEAR = /(?<!\p{L})(?:call|ring|rang|reach|text|phone|contact|whatsapp|sms|message|mobile|cell|dial|ringe?|llama|ligue|ligar|anrufen|appeler|bel)(?:ed|ing)?(?!\p{L})[^.!?\n\d]{0,45}$/iu;
  function localPhones(t) {
    return findAll(LOCAL_RE, t, function (m) {
      const s = m[0], end = m.index + s.length, before = t.slice(Math.max(0, m.index - 70), m.index);
      const named = before.match(/(?<![\p{L}\p{N}])(\p{Lu}[\p{L}’'-]+)(?::| -|,| on| at| \()?[ (]*$/u);
      const near = REACH_NEAR.test(before) || (/ /.test(s) && /(?:\p{L} (?:is|are)|['’]s) (?:on|at) $/iu.test(before)) || (/ /.test(s) && named && isFirst(named[1].toLowerCase()) && !notAlone(named[1].toLowerCase()));
      if (!near || /(?<!\p{L})(?:order|invoice|ref|total|population|about|over|nearly|than|room|page|price|cost)[ :#]*$/iu.test(before)) return null;
      if (UNIT_AFTER.test(t.slice(end, end + 12)) || /0{4,}$/.test(s) || looksLikeDate(s.replace(/ /g, '-'))) return null;
      const g = s.split(' ').map(Number);
      if (g.length > 3 && g.every(function (n, i) { return i < 2 || n - g[i - 1] === g[1] - g[0]; })) return null; // 20 30 40 50
      return span(t, m.index, end);
    });
  }
  function phones(t) {
    const out = localPhones(t).concat(findAll(/(?<![\p{L}\p{N}_$€£]|\d[.,/-])(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\p{L}\p{N}_]|[.,/-]\d)(?:[ ,]{0,2}(?:x|ext\.?|extension)[ .]?\d{1,6}\b)?/giu, t, function (m) {
      const s = m[0].replace(/[ ,]{0,2}(?:x|ext).*$/i, '');
      // Ten digits in a row: only when they could be a North American number.
      if (/^\d+$/.test(s) && !/^1?[2-9]\d{2}[2-9]\d{6}$/.test(s)) return null;
      return span(t, m.index, m.index + m[0].length);
    }));
    // +47 913 44 208   +212 661-482390   +44 (0)20 7946 0958   0049 171 2345678
    findAll(/(?<![\p{L}\p{N}_+])(?:\+|00(?=[1-9]\d{0,2}[ .-]))\d{1,3}[ .-]?(?:\(0?\d{0,4}\)[ .-]?)?\d{1,12}(?:[ ./-]{1,2}\d{2,8}){0,7}(?![\d])/gu, t, function (m) {
      const n = digitsOf(m[0]).length;
      if (n < 9 || n > 16 || /0{6,}$/.test(m[0])) return null;
      return span(t, m.index, m.index + m[0].length);
    }).forEach(function (f) { out.push(f); });
    // Numbers dialled inside a country, starting with 0: 07700 900482, 06 12 45 78 90, 0412 558 903, 06-24681357.
    findAll(/(?<![\p{L}\p{N}_$€£]|\d[.,:/-])\(?0[1-9]\d{0,3}\)?(?:[ .-]?\d{2,8}){1,5}(?![\p{L}\p{N}_]|[.,/:-]\d)/gu, t, function (m) {
      const s = m[0];
      const n = digitsOf(s).length;
      if (n < 9 || n > 11 || /^0\d[-/. ]\d{2}[-/. ](?:19|20)\d{2}/.test(s) || !/^\(?0/.test(s)) return null;
      const groups = s.split(/\D+/).filter(Boolean).map(Number);
      // 05 10 15 20 25 is counting, not a phone number.
      if (groups.length > 3 && groups.every(function (g, i) { return i < 2 || g - groups[i - 1] === groups[1] - groups[0]; })) return null;
      return span(t, m.index, m.index + s.length);
    }).forEach(function (f) { out.push(f); });
    // Indian mobiles: 98220 41573.
    findAll(/(?<![\p{L}\p{N}_$€£₹]|\d[.,/ -])[6-9]\d{4}[ -]\d{5}(?![\p{L}\p{N}_]|[.,/ -]\d)/gu, t).forEach(function (f) { out.push(f); });
    findAll(PHONE_LABEL_RE, t, function (m) {
      const n = digitsOf(m[1]).length;
      if (n < 7 || n > 15 || looksLikeDate(m[1]) || /\d{4}-\d{1,2}-\d{1,2}|\.\d\.|\(\d{5}/.test(m[1]) || /^(?:19|20)\d{2}[-/ ]\d{1,2}[-/ ]\d/.test(m[1])) return null;
      const start = m.index + m[0].lastIndexOf(m[1]);
      return span(t, start, start + m[1].length);
    }).forEach(function (f) { out.push(f); });
    return out;
  }

  /* ----- Addresses and postal codes ----- */

  const CITY_WORD = "\\p{Lu}[\\p{L}'’.-]{0,40}\\p{Ll}[\\p{L}'’-]{0,40}";
  const CITY = CITY_WORD + '(?:[ \\t]+(?:(?:de|del|la|le|am|an der|upon|of|sur|den)[ \\t]+)?' + CITY_WORD + '){0,2}';
  const STATE = '(?:A[LKZR]|C[AOT]|D[CE]|FL|GA|HI|I[DLNA]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCDBSLTU]|O[HKRN]|P[AREQ]|Q[CB]|RI|S[CDK]|T[NX]|UT|V[TAI]|W[AVIY]|AB|BC|MB|YT|NSW|VIC|QLD|SA|TAS|ACT|' +
    'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|' +
    'Ontario|Quebec|Québec|British Columbia|Alberta|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|Newfoundland)';
  const POST_CA = '[ABCEGHJ-NPRSTVXYabceghj-nprstvxy]\\d[A-Za-z][ -]?\\d[A-Za-z]\\d';
  const POST_UK = '(?:GIR ?0AA|[A-PR-UWYZ][A-HK-Y]?\\d[A-HJKPSTUW\\d]?[ ]?\\d[ABD-HJLNP-UW-Z]{2})';
  const POST_ANY = '(?:' + POST_CA + '|' + POST_UK + '|\\d{4} ?[A-Z]{2}(?![\\p{L}])|\\d{5}(?:-\\d{3,4})?|\\d{3} \\d{2}|\\d{2}-\\d{3}|\\d{4}-\\d{3}|(?!(?:19|20)\\d{2}(?!\\d))\\d{4,6}|\\d{3}-\\d{4}|[A-Z]\\d[\\dW] ?[A-Z\\d]{4}|(?:[A-Z]{1,2}-)\\d{4,5})(?![\\p{L}\\p{N}])';
  const DIRECTION = '(?:NE|NW|SE|SW|N|S|E|W|North|South|East|West|Northeast|Northwest|Southeast|Southwest)';
  // "Apt 4B", "Unit 5", "#12", ", 2nd floor"
  const UNIT = "(?:,?[ \\t]+(?:(?:" + either('apartment|apt|suite|ste|unit|flat|floor|fl|room|rm|bldg|building|appartement|app|ap|appt|bureau|wohnung|whg|trailer|no') + ")\\.?[ \\t]*#?[ \\t]*(?=[\\p{L}]{0,2}\\d|[A-Z](?![\\p{L}]))[\\p{L}\\d]{1,6}(?:-\\d{1,4})?|#[ \\t]?\\w{1,6}(?:-\\w{1,4})?|\\d{1,3}(?:st|nd|rd|th|/F) (?:floor|fl)|\\d{1,2}[ºª°](?: ?[A-Z](?![\\p{L}]))?))";
  // "apt", "Apt" or "APT".
  function either(list) { return list.split('|').map(function (w) { return '[' + w[0].toUpperCase() + w[0] + ']' + '(?:' + w.slice(1) + '|' + w.slice(1).toUpperCase() + ')'; }).join('|'); }
  const TAIL_RE = new RegExp('(?:' + UNIT + '){0,2}' +
    '(?:' +
      // , Halifax NS B3H 2Y7   Leeds LS17 6BY   , Minneapolis, MN 55405-1234
      '(?:,?[ \\t]*\\n?[ \\t]*(?:' + CITY + '))?(?:[ \\t]*[,(][ \\t]*|[ \\t]+)' + STATE + '\\)?(?:[ \\t]*,?[ \\t]+' + POST_ANY + ')?(?![\\p{L}\\p{N}])' +
      '|(?:,?[ \\t]*\\n?[ \\t]*(?:' + CITY + '))(?:[ \\t]*,)?[ \\t]+' + POST_ANY +
      // , 50823 Köln   , 3511 NR Utrecht   , 8008 Zürich
      '|[ \\t]*,?[ \\t]*\\n?[ \\t]*' + POST_ANY + '(?:[ \\t]+' + CITY + '(?:[ ](?:[CKNSVØMF]|NV|NØ|SV|SØ)(?![\\p{L}\\p{N}]))?)?' +
    ')?', 'uy');
  const TAIL_CITY_RE = new RegExp('(?:' + UNIT + '){0,2}(?:,[ \\t]*' + CITY + '){1,2}(?=[ \\t]*(?:[.,;:)\\n]|$)|[ \\t]+(?:and|but|for|is|was|has|at|with|goes|next|by|from|to|in|on|since|because|if|where|which|who|please|he|she|they|we|I)(?![\\p{L}]))', 'uy');

  // Street words that mean a street, and ones that are also everyday words ("5 Star Drive").
  const STREET = '(?:streets?|st|avenue|ave|av|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|terrace|terr|ter|parkway|pkwy|pky|crescent|cres|cr|circle|cir|trail|trl|highway|hwy|close|cl|grove|gr|gardens?|gdns|mews|esplanade|expressway|turnpike|causeway|alley|broadway|heights|hts|quay|wharf|parade|pde|way|place|pl|square|sq|plaza|loop)';
  const SOFT_STREET = '(?:hill|park|green|row|view|vale|walk|path|point|pt|run|bend|ridge|rise|brow|bridge|cove|crossing|landing|glen|croft|end|fold|drove|gate|yard|bay|island|estate|villas?|house|court|common|meadows?|fields?|mount|cottages?)';
  // One capitalized word of a name or an address. A full stop after it ends the sentence ("Links. Add"),
  // except after an initial and short forms such as "St." and "Gen.". Lengths are limited so that a long run
  // of "A.A.A." can't slow the check down.
  const SHORT_FORMS = 'St|Ste|Sta|Sto|Mt|Ft|Dr|Mr|Mrs|Ms|Rev|Fr|Gen|Gral|Col|Maj|Capt|Cpt|Cdr|Lt|Sgt|Cpl|Prof|Pres|Gov|Hon|Msgr|Jr|Sr|Bro|Eng|Ing|Wm|Geo|Chas|Jos|Jas|Thos|Robt|Th|Ch|Chr|Ph|Fa|Gebr|NE|NW|SE|SW|Apts?|Bldg|Opp|Nr|Sec|Soc';
  function dotted(chars) { return "(?:\\p{Lu}(?:[" + chars + "]|\\.(?=[\\p{L}\\p{N}])){0,40}(?:(?<=(?<![\\p{L}\\p{N}])(?:" + SHORT_FORMS + "|\\p{Lu})|\\.\\p{Lu})\\.)?)"; }
  const NAME_PART = dotted("\\p{L}\\p{N}'’-");
  const STREET_WORDS = "(?:(?:" + DIRECTION + "\\.?|St\\.?|Ste\\.?|" + NAME_PART + "|\\d{1,3}(?:st|nd|rd|th)|of|the|de|la|and)[ \\t]+){1,4}";
  // The number of a flat or a shop has a digit in it, or is one letter: "flat 3B", not "our flat is 27 …".
  const UNIT_NO = '(?=\\p{L}{0,2}\\d|\\p{L}(?![\\p{L}]))';
  const HOUSE = "(?<![\\p{L}\\p{N}_$€£#.,/-])(?:(?:unit|flat|apt\\.?|apartment|suite|room|shop)[ \\t]*#?" + UNIT_NO + "[\\p{L}\\d]{1,5},?[ \\t]+)?\\d{1,6}(?:[-–/]\\d{1,5}|[A-Za-z](?![\\p{L}])|[ \\t]?½)?,?[ \\t]+";
  const ADDRESS_RE = new RegExp(HOUSE + STREET_WORDS + '(?:' + cap(STREET) + ')(?![\\p{L}\\p{N}’\'])(?:\\.(?=,|[ \\t]+(?:Apt|Suite|Unit|#|\\p{Lu})))?(?:[ \\t]+' + DIRECTION + '(?![\\p{L}\\p{N}]))?', 'gu');
  const SOFT_ADDRESS_RE = new RegExp(HOUSE + STREET_WORDS + '(?:' + cap(SOFT_STREET) + ')(?![\\p{L}\\p{N}’\'])', 'gu');
  const LOWER_ADDRESS_RE = new RegExp(HOUSE + "(?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\\.? )?((?:[\\p{L}\\d'’-]{2,20}[ \\t]+){1,3}?)(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|crescent|cres|drive|dr|court|ct|terrace|close|parkway|pkwy|highway|hwy)(?![\\p{L}\\p{N}’'])(?:[ \\t]+(?:ne|nw|se|sw|n|s|e|w)(?![\\p{L}\\p{N}]))?", 'giu');
  const BROADWAY_RE = new RegExp(HOUSE + '(?:' + DIRECTION + '\\.? )?(?:Broadway|Embarcadero|Bowery|Strand)(?![\\p{L}\\p{N}])', 'gu');
  const BLOCK_RE = new RegExp('(?<![\\p{L}\\p{N}])\\d{1,5}[ -]block (?:of )?' + STREET_WORDS + '(?:' + cap(STREET) + ')(?![\\p{L}\\p{N}])', 'gu');
  const LIVES_ON_RE = new RegExp('(?<![\\p{L}])(?:live[sd]?|living|house|home|flat|apartment|address|office|shop|pub|based)(?: (?:is|was))?(?: (?:on|at|in|near))[ \\t]+((?:' + NAME_PART + '[ \\t]+){1,3}(?:' + cap('(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|crescent|cres|court|terrace|close|grove)') + '))(?![\\p{L}\\p{N}])', 'gu');
  // A flat and a house number, or a street that is no known street word but has a postcode after it:
  // "flat 7, 42 Peckham Rye", "9 The Maltings, Ely CB7 4JH".
  const FLAT_RE = new RegExp('(?<![\\p{L}\\p{N}])(?:[Ff]lat|[Uu]nit|[Aa]pt\\.?|[Aa]partment)[ \\t]+' + UNIT_NO + '\\w{1,4},?[ \\t]+\\d{1,5}[A-Za-z]?,?[ \\t]+' + CITY, 'gu');
  const CODED_RE = new RegExp('(?<![\\p{L}\\p{N}_$€£#.,/-])\\d{1,5}[A-Za-z]?,?[ \\t]+' + CITY + '(?:,[ \\t]*' + CITY + '){0,2},?[ \\t]+(?:' + POST_CA + '|' + POST_UK + '|' + STATE + ',?[ \\t]+\\d{5})(?![\\p{L}\\p{N}])', 'gu');
  // The number after the street: Venloer Straße 214, Seefeldstrasse 112, Oudegracht 212, Drottninggatan 5.
  const AFTER_RE = new RegExp("(?<![\\p{L}\\p{N}-])(?:\\p{Lu}\\p{L}{2,}(?:straße|strasse|str\\.|weg|platz|allee|gasse|damm|ufer|graben|gracht|straat|laan|plein|kade|dijk|singel|gatan|vägen|gränd|torg|stigen|backen|veien|vegen|gata|gate|gaten|plassen|svingen|stien|bakken|gade|gaden|vej|vejen|stræde|torv|plads|allé|vænget|parken|toften|katu|kuja|polku|(?<=\\p{L}{4})tie|raitti|aukio)|(?:\\p{Lu}[\\p{L}.]{1,40}-){1,4}(?:Straße|Strasse|Str\\.|Platz|Allee|Weg|Ring|Damm|Ufer)|(?:(?:(?=\\p{Lu}[\\p{L}'’.-])" + NAME_PART + "|am|an|der|den|im|zum|zur|unter)[ \\t]+){1,3}(?:Straße|Strasse|Str\\.|Weg|Platz|Allee|Ring|Ufer|Damm|Gasse|Markt|gate|gata|vei|väg|vej|utca|út|körút|tér))[ \\t]+\\d{1,4}(?:[ ]?[a-zA-Z](?![\\p{L}])(?:[ ]\\d{1,3}(?!\\d|[.,]\\d))?)?(?:[-/]\\d{1,4})?(?![\\p{L}\\p{N}])", 'gu');
  // The street word first: 1482, rue Saint-Jean   Calle Mayor 12   Via Roma, 5   ul. Długa 7   Str. Lalelelor 18.
  const FIRST_WORDS = "(?:[Rr]ue|[Bb]oulevard|[Bb]d\\.?|[Aa]venue|[Aa]v\\.|[Pp]lace|[Aa]llée|[Cc]hemin|[Ii]mpasse|[Qq]uai|[Rr]oute|[Cc]ours|Via|Viale|[Pp]iazza|[Cc]orso|Largo|[Vv]icolo|[Ss]trada|[Cc]alle|C/|[Aa]venida|[Aa]vda\\.?|[Pp]aseo|[Cc]arrer|[Cc]amino|[Cc]arrera|Cra\\.|Cl\\.|Jr\\.|Jirón|[Rr]ua|[Tt]ravessa|[Pp]raça|[Ee]strada|[Uu]l\\.|[Uu]lica|[Aa]l\\.|[Oo]s\\.|[Pp]l\\.|Str\\.|[Bb]ulevardul|[Bb]d-ul|Odos|Jalan|Jl\\.)";
  const FIRST_NAME_PART = "[ \\t]*(?:(?:de|du|des|del|della|delle|dei|da|do|dos|das|di|la|le|les|los|las|l[’']|d[’']|von|al|el|sw\\.|św\\.)[ \\t]*){0,3}" + NAME_PART + "(?:[ \\t]+(?:(?:de|du|des|del|la|le|et|y|e)[ \\t]+){0,2}\\p{Lu}[\\p{L}'’-]+){0,3}";
  const NUMBER_FIRST_RE = new RegExp('(?<![\\p{L}\\p{N}.,/-])(?:(?:[Aa]pt|[Aa]ppt?|[Aa]p|[Aa]ppartement|[Bb]ureau|[Uu]nit)\\.?[ ]?#?' + UNIT_NO + '\\w{1,5},?[ \\t]+)?\\d{1,5}(?:[ ]?(?:bis|ter|quater|[A-Za-z](?![\\p{L}])))?,?[ \\t]+' + FIRST_WORDS + FIRST_NAME_PART, 'gu');
  const STREET_FIRST_RE = new RegExp('(?<![\\p{L}\\p{N}])' + FIRST_WORDS + FIRST_NAME_PART + ',?[ \\t]+(?:n[°ºo.]{1,2}[ \\t]?|nr\\.?[ \\t]?|núm\\.?[ \\t]?|#[ \\t]?)?[1-9]\\d{0,4}(?:[ ]?[a-zA-Z](?![\\p{L}.]))?(?:[-/]\\d{1,4}[a-zA-Z]?)?(?:[ ]?m\\.[ ]?\\d{1,4})?(?![\\p{L}\\p{N}])', 'gu');
  // A numbered street: "10432 82 Ave NW", "1187 5th Ave", "320 W 42nd St".
  const NUMBERED_RE = new RegExp('(?<![\\p{L}\\p{N}_$€£#.,/-])(?:\\d{3,6}|\\d{1,6}(?=[ ](?:' + DIRECTION + '\\.?[ ])?\\d{1,3}(?:st|nd|rd|th)))[A-Za-z]?[ \\t]+(?:' + DIRECTION + '\\.?[ \\t]+)?\\d{1,3}(?:st|nd|rd|th)?[ \\t]+(?:st|street|ave?|avenue|rd|road|blvd|boulevard|dr|drive|ct|court|pl|place|ter|terrace|cres|crescent|way|lane|ln)(?![\\p{L}\\p{N}])\\.?(?:[ \\t]+(?:' + DIRECTION + '|ne|nw|se|sw)(?![\\p{L}\\p{N}]))?', 'giu');
  // India and nearby: "B-42 Malviya Nagar Jaipur", "Flat 302, Shanti Apartments, MG Road, Mumbai 400053"; "plot 317 Business Bay".
  const PLACE_NAME = NAME_PART + '(?:[ \\t]+' + NAME_PART + '){0,3}';
  const LOCALITY = '(?:Nagar|Colony|Vihar|Enclave|Puram|Marg|Layout|Extension|Extn|Sector|Bagh|Ganj|Pura|Pur|Chowk|Society|Apartments?|Residency|Bazaar|Mohalla|Gali|Galli|Phase|Cross|Main|Garden|Kunj|Wadi|Salai|Road|Rd|Heights|Towers?)';
  const LOCALITY_RE = new RegExp('(?<![\\p{L}\\p{N}_-])(?:(?:[Hh]\\.?[ ]?[Nn]o\\.?|[Hh]ouse(?: [Nn]o\\.?)?|[Ff]lat(?: [Nn]o\\.?)?|[Pp]lot(?: [Nn]o\\.?)?|[Dd]oor [Nn]o\\.?|[Ss]hop(?: [Nn]o\\.?)?|#)[ ]?)?(?:[A-Z]{1,2}[-/ ]?)?\\d{1,4}(?:[-/]\\d{1,4}){0,2}[A-Z]?,?[ \\t]+(?:' + PLACE_NAME + ',[ \\t]+){0,2}(?:' + NAME_PART + '[ \\t]+){1,3}' + LOCALITY + '(?![\\p{L}])(?:[ ]\\d{1,3}(?!\\d))?(?:,?[ \\t]+' + PLACE_NAME + '){0,3}(?:[ \\t,-]+\\d{3}[ ]?\\d{3}(?!\\d))?', 'gu');
  const PLOT_RE = new RegExp('(?<![\\p{L}\\p{N}_-])(?:[Pp]lot|[Vv]illa|[Uu]nit|[Ff]lat|[Ss]hop|Blk|[Bb]lock)(?: [Nn]o\\.?)?[ ]#?\\d{1,5}[A-Z]?,?[ \\t]+\\p{Lu}\\p{Ll}[\\p{L}\'’]*(?:[ \\t]+\\p{Lu}[\\p{L}\'’]*){1,3}(?:[ ]\\d{1,3}(?![\\d.,]))?(?:,?[ ]#\\d{1,3}-\\d{1,4})?(?:,?[ ]Singapore(?:[ ]\\d{6})?)?', 'gu');
  // Farm land in western Canada: NE 14-19-21 W2.
  const LAND_RE = /(?<![\p{L}\p{N}])(?:(?:NE|NW|SE|SW)(?: ?(?:1\/4|¼))?|[NSEW] ?(?:1\/2|½)|LSD ?\d{1,2})[ -]\d{1,2}-\d{1,3}-\d{1,2}(?:[ -]?W[1-6]M?)?(?![\p{L}\p{N}-])/gu;
  const PO_BOX_RE = new RegExp("(?<![\\p{L}\\p{N}])(?:P\\.?[ ]?O\\.?[ ]?Box|Post Office Box|PO Box|Private Bag|Locked Bag|GPO Box|Postfach|Postbus|Apartado(?: de correos| postal)?|Casella postale|Caixa postal|Boîte postale|B\\.?P\\.)[ \\t]*(?:no\\.?[ \\t]*)?(?:[A-Z]{1,3}[ \\t-]?)?\\d{1,7}(?:[ ]\\d{2,3})?", 'giu');
  const PO_TOWN_RE = new RegExp('^,?[ \\t]+' + CITY + '(?:,[ \\t]*' + CITY + ')?(?=[ \\t]*(?:[.,;:)\\n]|$))', 'u');
  // Japan: 大阪市中央区本町3-4-10
  const JAPAN_RE = /[\p{sc=Han}\p{sc=Katakana}\p{sc=Hiragana}]{1,6}(?:都|道|府|県|市|区|郡)[\p{sc=Han}\p{sc=Katakana}\p{sc=Hiragana}ー]{1,20}[\d０-９]{1,4}(?:(?:丁目|番地?|号|[-ー−－の])[\d０-９]{0,4}){0,4}/gu;
  // A capital first letter, or all capitals: "Street", "STREET".
  function cap(list) {
    const inner = list.replace(/^\(\?:|\)$/g, '');
    return inner.split('|').map(function (w) { return '[' + w[0].toUpperCase() + ']' + (w.length > 1 ? '(?:' + w.slice(1) + '|' + w.slice(1).toUpperCase().replace(/S\?/, 'S?') + ')' : ''); }).join('|');
  }
  // A town whose districts have numbers: "Dublin 8", "Paris 11e". Only right after a street.
  const DISTRICT_RE = /,?[ \t]*\n?[ \t]*(?:Dublin|Paris|Lyon|Marseille|Wien|Vienna|Budapest|Praha|Prague|Glasgow|København|Copenhagen)[ \t]+\d{1,2}[Ww]?(?:er|ème|e|\.)?(?![\p{L}\p{N}]|[.,]\d|[ \t]+(?:people|guests|days|weeks|months|years|times|nights|of)(?!\p{L}))/uy;
  // Adds the unit, town, state and postal code that follow a street.
  function withTail(t, f, noCity) {
    TAIL_RE.lastIndex = f.end;
    let m = TAIL_RE.exec(t);
    let end = f.end + (m ? m[0].length : 0);
    if (!noCity) {
      TAIL_CITY_RE.lastIndex = f.end;
      m = TAIL_CITY_RE.exec(t);
      if (m && f.end + m[0].length > end) {
        // ", Sarah said": a first name or an everyday word isn't a town.
        const first = (m[0].match(/,[ \t]*(\p{L}[\p{L}'’-]*)[^,]*$/u) || [])[1] || '';
        const low = first.toLowerCase();
        const firstNames = window.ROSE_FIRST_NAMES || new Set();
        const alone = window.ROSE_NOT_ALONE || new Set();
        if (!common().has(low) && !PLAIN_WORDS.has(low) && !(firstNames.has(low) && !alone.has(low))) end = f.end + m[0].length;
      }
    }
    DISTRICT_RE.lastIndex = f.end;
    m = DISTRICT_RE.exec(t);
    if (m) end = Math.max(end, f.end + m[0].length);
    while (end > f.end && /[\s,(]/.test(t[end - 1])) end--;
    // The full stop of a sentence isn't part of the address ("22 Harbour Road."). One inside it is: "12 Main St., Apt 4".
    while (end > f.start && t[end - 1] === '.') end--;
    return span(t, f.start, end);
  }
  function addresses(t) {
    const out = [];
    const add = function (f) { if (f) out.push(withTail(t, f)); };
    findAll(ADDRESS_RE, t, function (m) {
      // "3 New York Drive tests": fine. "2 Data Way"? Everyday words alone don't name a street.
      const name = m[0].replace(/^[^\p{L}]*\d\S*\s+/u, '').split(/\s+/).slice(0, -1);
      if (/(?:Way|Place|Square|Drive|Court|Close|Loop|Trail|Circle|Lane|Road|Heights|Plaza|WAY|PLACE)$/.test(m[0]) && name.every(function (w) { return common().has(w.toLowerCase()) || PLAIN_WORDS.has(w.toLowerCase()); }) && !/\b(?:at|address|live[sd]?|living|to|on|from)[ :]+$/i.test(t.slice(Math.max(0, m.index - 12), m.index))) return null;
      return span(t, m.index, m.index + m[0].length);
    }).forEach(add);
    findAll(SOFT_ADDRESS_RE, t, function (m) {
      const end = m.index + m[0].length;
      if (!/(?:\b(?:at|address|live[sd]?|lives at|living|from|to|visit|deliver(?:ed)?|property|house|home)(?: is)?|:|\n|^)[ \t(]*$/i.test(t.slice(Math.max(0, m.index - 14), m.index)) &&
          !new RegExp('^,?[ \\t]+(?:' + CITY + ',?[ \\t]+)?(?:' + POST_CA + '|' + POST_UK + ')', 'u').test(t.slice(end, end + 60))) return null;
      return span(t, m.index, end);
    }).forEach(add);
    findAll(LOWER_ADDRESS_RE, t, function (m) {
      const name = m[1].trim().split(/\s+/);
      if (name.some(function (w) { return common().has(w.toLowerCase()) || PLAIN_WORDS.has(w.toLowerCase()) || PLACE_WORDS.has(w.toLowerCase()) || /^\d+$/.test(w); })) return null;
      if (name.some(function (w) { return /(?:ed|ing|ly|miles?|metres?|meters?|blocks?|feet|minutes?)$/i.test(w); }) && !/^\p{Lu}/u.test(name[0])) return null;
      // "20 patients dr": a street name before "st", "dr" or "ct" in small letters needs a house number of its own kind.
      return span(t, m.index, m.index + m[0].length);
    }).forEach(add);
    findAll(PO_BOX_RE, t, function (m) {
      const end = m.index + m[0].length;
      const town = t.slice(end).match(PO_TOWN_RE);
      return span(t, m.index, end + (town ? town[0].length : 0));
    }).forEach(add);
    [FLAT_RE, CODED_RE, BROADWAY_RE, BLOCK_RE, AFTER_RE, NUMBER_FIRST_RE, NUMBERED_RE].forEach(function (re) { findAll(re, t).forEach(add); });
    findAll(STREET_FIRST_RE, t, function (m) {
      // "Route 66" has no name; "Place Order 5" and "Largo" need more than an everyday word.
      const name = m[0].split(/\s+/).slice(1);
      if (/^(?:Place|Route|Corso|Avenue|Plaza)/.test(m[0]) && name.some(function (w) { return common().has(w.toLowerCase()); })) return null;
      return span(t, m.index, m.index + m[0].length);
    }).forEach(add);
    findAll(LIVES_ON_RE, t, function (m) {
      const start = m.index + m[0].length - m[1].length;
      return span(t, start, start + m[1].length);
    }).forEach(add);
    [LOCALITY_RE, PLOT_RE].forEach(function (re) {
      findAll(re, t, function (m) {
        // "Block 5 Main Street", "Unit 3 Lesson Plan": everyday words don't name a place.
        const name = m[0].replace(/^[^\p{L}]*(?:\p{Ll}*|Plot|Villa|Unit|Flat|Shop|Blk|Block|House|Door|H\.?)(?= )[^\p{L}]*/u, '').match(/\p{Lu}[\p{L}'’.]*/gu) || [];
        return re === PLOT_RE && name.every(function (w) { return common().has(w.toLowerCase()) || PLAIN_WORDS.has(w.toLowerCase()); }) && !/^plot/i.test(m[0]) ? null : span(t, m.index, m.index + m[0].length);
      }).forEach(function (f) { out.push(f); });
    });
    return out.concat(findAll(JAPAN_RE, t), findAll(LAND_RE, t));
  }

  const CITY_STATE_ZIP_RE = new RegExp('(?<![\\p{L}\\p{N}])(?:(' + CITY + '),?[ \\t]+)?(' + STATE + '),?[ \\t]+(\\d{5}(?:-\\d{4})?|(?:NSW |VIC |QLD )?\\d{4}(?=[ \\t]*(?:[.,;)\\n]|$)))(?![\\p{L}\\p{N}]|[.,-]\\d)', 'gu');
  const POST_LABEL_RE = new RegExp(NB + '(?:zip(?: ?code)?|post ?code|postal code|PLZ|postleitzahl|code postal|c[óo]digo postal|CEP|pin ?code|eircode|CAP)(?:[ \\t]*(?:[:=]|(?:is|was|es|est|ist)(?![\\p{L}])))*[ \\t]*((?=[A-Za-z]{0,3}\\d)[A-Za-z\\d]{2,8}(?:[ -](?=[A-Za-z]{0,2}\\d)[A-Za-z\\d]{2,4})?)(?![\\p{L}\\p{N}])', 'giu');
  function postalCodes(t) {
    return findAll(/\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi, t).concat(
      // UK: SE15 4QR. Written with the space, and not "B12 5MG" or "M1 8GB".
      findAll(/\b(?:GIR 0AA|[A-PR-UWYZ][A-HK-Y]?\d[A-HJKPSTUW\d]? \d[ABD-HJLNP-UW-Z]{2})\b/g, t, function (m) {
        return /(?:GB|TB|ST|ND|RD|TH|HP|LB|FT)$/.test(m[0]) ? null : span(t, m.index, m.index + m[0].length);
      }),
      // Ireland: T12 X70A.
      findAll(/\b[ACDEFHKNPRTVWXY]\d[\dW] (?=[A-Z\d]*\d)(?=[A-Z\d]*[A-Z])[ACDEFHKNPRTVWXY\d]{4}\b/g, t),
      // Netherlands: 3511 NR Utrecht. Not "2024 US Congress".
      findAll(/(?<=[,\n(][ \t]*)[1-9]\d{3} (?!US|UK|EU|UN|AD|BC|CE|GB|MB|KB|HD|AM|PM|SA|SD|SS|AI|IT|HR|PR|TV|NY|LA|DC|VW|MG|GT|KM|KG|MM|CM|ML)[A-Z]{2}(?=[ \t]+\p{Lu}\p{Ll})/gu, t),
      // Brazil: 01310-100.
      findAll(/(?<![\d.,-])\d{5}-\d{3}(?![\d-])/g, t),
      findAll(/〒 ?\d{3}-\d{4}/g, t),
      // Boise, ID 83705. A US ZIP or an Australian postcode only counts after a state.
      !/\d{4}/.test(t) ? [] : findAll(CITY_STATE_ZIP_RE, t, function (m) {
        if (/^\d{4}$/.test(m[3]) && !/^(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT)$/.test(m[2])) return null;
        let start = m.index;
        // "Send Boise ID 83705": leave out everyday words before the town.
        const list = (m[1] || '').split(/[ \t]+/);
        while (list.length && list[0] && (common().has(list[0].toLowerCase()) || PLAIN_WORDS.has(list[0].toLowerCase()))) { start = t.indexOf(list[0], start) + list[0].length; list.shift(); }
        while (/[ \t,]/.test(t[start])) start++;
        return span(t, start, m.index + m[0].length);
      }),
      findAll(POST_LABEL_RE, t, function (m) {
        const start = m.index + m[0].length - m[1].length;
        const n = digitsOf(m[1]).length;
        if (n < 2 || (/^[\d -]+$/.test(m[1]) && n < 4) || (/^cap(?![a-z])/.test(m[0]))) return null;
        return span(t, start, start + m[1].length);
      }));
  }

  /* ----- Health words (0.6.0) ----- */

  // A basic check: conditions, symptoms, injuries, medicines, tests and treatments from the lists below,
  // and endings and phrases that only health words have. Shield asks before hiding them, and misses some.
  // If the message shows any sign of a person, a word from either list is asked about; a needless question
  // costs a second, a silent miss sends the detail. It stays quiet on general questions ("What causes
  // asthma?") and, for the SOFT words, on their everyday uses ("sick of meetings", "a stroke of luck").
  // Words are matched in any case, with or without apostrophes and hyphens, one or many.
  const HEALTH_STRONG =
    // Conditions
    'diabetes|diabetic|prediabetes|prediabetic|t1d|t2d|t2dm|asthma|asthmatic|copd|emphysema|hypertension|high blood pressure|low blood pressure|high cholesterol|heart attack|heart failure|heart disease|heart condition|heart murmur|systolic murmur|diastolic murmur|pansystolic murmur|ejection murmur|angina|arrhythmia|irregular heartbeat|afib|a fib|atrial fibrillation|cardiac arrest|coronary artery disease|deep vein thrombosis|blood clot|dvt|pulmonary embolism|aneurysm|mini stroke|epilepsy|epileptic|epileptic fit|parkinsons|parkinsons disease|alzheimers|alzheimers disease|dementia|multiple sclerosis|motor neurone disease|motor neuron disease|huntingtons|muscular dystrophy|cerebral palsy|cystic fibrosis|sickle cell|sickle cell anaemia|sickle cell anemia|haemophilia|hemophilia|anaemia|anemia|anaemic|anemic|leukaemia|leukemia|lymphoma|melanoma|carcinoma|sarcoma|tumour|tumor|cancer|cancerous|metastatic|metastases|crohns|crohns disease|ulcerative colitis|irritable bowel syndrome|ibs|coeliac|celiac|coeliac disease|celiac disease|acid reflux|gerd|stomach ulcer|gallstone|kidney stone|kidney failure|renal failure|cirrhosis|fatty liver|hepatitis|lupus|rheumatoid arthritis|osteoarthritis|arthritis|arthritic|osteoporosis|fibromyalgia|chronic fatigue|chronic pain|chronic illness|long covid|sciatica|scoliosis|slipped disc|slipped disk|herniated disc|herniated disk|bulging disc|bulging disk|carpal tunnel|plantar fasciitis|tennis elbow|frozen shoulder|rotator cuff|whiplash|gout|eczema|psoriasis|rosacea|shingles|endometriosis|pcos|polycystic ovary syndrome|polycystic ovaries|fibroid|htn|ckd|chf|cvd|tbi|ibd|tia|bph|cfs|hypothyroidism|hyperthyroidism|underactive thyroid|overactive thyroid|hashimotos|graves disease|glaucoma|cataract|macular degeneration|tinnitus|vertigo|menieres|migraine|sleep apnoea|sleep apnea|insomnia|narcolepsy|hernia|appendicitis|sepsis|pneumonia|bronchitis|tuberculosis|meningitis|malaria|dengue|typhoid|cholera|measles|chickenpox|chicken pox|whooping cough|scarlet fever|glandular fever|lyme disease|mrsa|hiv|hiv positive|chlamydia|gonorrhoea|gonorrhea|syphilis|herpes|genital warts|hpv|sti|std|thrush|urinary tract infection|uti|yeast infection|incontinence|incontinent|bedwetting|bed wetting|wetting the bed|wets the bed|wet the bed|wetting himself|wetting herself|erectile dysfunction|autoimmune disease|autoimmune condition|organ failure|terminal illness|terminally ill|critically ill|' +
    // Mental health, learning and behaviour
    'panic attack|panic disorder|anxiety attack|anxiety disorder|social anxiety|generalised anxiety|generalized anxiety|bipolar disorder|schizophrenia|schizophrenic|schizoaffective|psychosis|psychotic episode|ptsd|post traumatic stress|obsessive compulsive|ocd|adhd|autism|autistic|aspergers|autism spectrum|asd|dyslexia|dyslexic|dyspraxia|dyspraxic|dyscalculia|tourettes|anorexia|anorexic|bulimia|bulimic|binge eating|eating disorder|borderline personality|personality disorder|nervous breakdown|mental breakdown|mental illness|mental health condition|mental health problem|mental health issue|mental health crisis|suicidal|suicidal thoughts|suicide attempt|attempted suicide|tried to kill himself|tried to kill herself|tried to kill myself|self harm|self harming|self harmed|postnatal depression|postpartum depression|postpartum psychosis|clinical depression|clinically depressed|severe depression|major depression|major depressive disorder|manic episode|learning disability|learning difficulties|intellectual disability|developmental delay|developmental disorder|speech delay|speech impediment|language disorder|language delay|stammer|stammering|stutter|stuttering|selective mutism|downs syndrome|down syndrome|fetal alcohol|' +
    // Addiction
    'alcoholism|alcoholic|recovering alcoholic|alcohol dependence|alcohol dependency|alcohol abuse|alcohol addiction|alcohol misuse|alcohol treatment|drinking problem|drug addiction|drug addict|drug abuse|drug dependence|drug treatment|substance abuse|substance misuse|substance use|opioid addiction|opioid use|gambling addiction|heroin|methadone|overdose|overdosed|detox programme|detox program|narcotics anonymous|alcoholics anonymous|' +
    // Pregnancy and birth
    'pregnant|pregnancy|miscarriage|miscarried|stillbirth|stillborn|ectopic|ivf|infertility|infertile|fertility treatment|c section|caesarean|cesarean|caesarean section|morning sickness|gestational diabetes|preeclampsia|pre eclampsia|premature birth|born prematurely|antenatal|postpartum|postnatal|breech|weeks pregnant|months pregnant|had an abortion|vasectomy|tubal ligation|menopause|menopausal|perimenopause|' +
    // Disability and the body
    'disabled son|disabled daughter|disabled child|disabled veteran|registered disabled|blue badge|disability benefit|disability allowance|disability claim|disability pension|on disability|wheelchair|wheelchair user|hearing loss|hearing aid|hard of hearing|bad hearing|poor hearing|loss of hearing|sight loss|vision loss|visually impaired|partially sighted|hearing impaired|legally blind|registered blind|blind in one eye|deaf in one ear|profoundly deaf|paralysed|paralyzed|paralysis|paraplegic|quadriplegic|tetraplegic|amputee|amputation|amputated|prosthetic leg|prosthetic arm|stoma|catheter|pacemaker|oxygen tank|cochlear implant|immunocompromised|immunosuppressed|' +
    // Symptoms and injuries
    'ringing in my ears|ringing in his ears|ringing in her ears|chest pain|shortness of breath|short of breath|heart palpitations|palpitations|high fever|night sweats|poor weight gain|slow weight gain|unexplained weight loss|failure to thrive|bleeding heavily|seizure|concussion|concussed|brain injury|head injury|spinal injury|brain damage|brain haemorrhage|brain hemorrhage|internal bleeding|anaphylaxis|anaphylactic|anaphylactic shock|allergic reaction|food poisoning|frostbite|bedsores|pressure sores|pressure ulcer|swollen lymph nodes|chronic cough|' +
    // Medicines and devices, plain and brand names
    'insulin|metformin|ozempic|wegovy|mounjaro|trulicity|januvia|jardiance|farxiga|gliclazide|lantus|humalog|novolog|novorapid|insulin pump|glucose monitor|sertraline|zoloft|lustral|fluoxetine|prozac|citalopram|celexa|cipramil|escitalopram|lexapro|cipralex|paroxetine|paxil|seroxat|venlafaxine|effexor|duloxetine|cymbalta|mirtazapine|remeron|bupropion|wellbutrin|trazodone|amitriptyline|nortriptyline|vortioxetine|trintellix|lithium carbonate|lamotrigine|lamictal|valproate|depakote|epilim|carbamazepine|tegretol|levetiracetam|keppra|topiramate|topamax|gabapentin|neurontin|pregabalin|lyrica|quetiapine|seroquel|olanzapine|zyprexa|risperidone|risperdal|aripiprazole|abilify|clozapine|haloperidol|diazepam|valium|lorazepam|ativan|alprazolam|xanax|clonazepam|klonopin|zopiclone|zolpidem|ambien|temazepam|buspirone|hydroxyzine|concerta|ritalin|methylphenidate|adderall|vyvanse|elvanse|dexamphetamine|dexedrine|strattera|atomoxetine|guanfacine|focalin|salbutamol|albuterol|ventolin|proair|symbicort|advair|seretide|flovent|pulmicort|qvar|montelukast|singulair|spiriva|inhaler|nebuliser|nebulizer|epipen|epi pen|epipen jr|auvi q|autoinjector|auto injector|prednisone|prednisolone|dexamethasone|cortisone|cortisone shot|cortisone injection|steroid injection|hydrocortisone|amoxicillin|augmentin|penicillin|azithromycin|zithromax|doxycycline|ciprofloxacin|cephalexin|keflex|clindamycin|flucloxacillin|trimethoprim|nitrofurantoin|metronidazole|antibiotic|lisinopril|ramipril|enalapril|perindopril|losartan|candesartan|valsartan|amlodipine|norvasc|bisoprolol|metoprolol|atenolol|propranolol|carvedilol|furosemide|lasix|hydrochlorothiazide|spironolactone|atorvastatin|lipitor|rosuvastatin|crestor|simvastatin|statins|warfarin|coumadin|apixaban|eliquis|rivaroxaban|xarelto|clopidogrel|plavix|heparin|blood thinner|digoxin|levothyroxine|synthroid|thyroxine|omeprazole|losec|prilosec|pantoprazole|esomeprazole|nexium|lansoprazole|ranitidine|ibuprofen|advil|nurofen|naproxen|aleve|paracetamol|acetaminophen|tylenol|panadol|diclofenac|voltaren|celecoxib|celebrex|codeine|co codamol|tramadol|morphine|oxycodone|oxycontin|percocet|hydrocodone|vicodin|fentanyl|buprenorphine|suboxone|naltrexone|antabuse|naloxone|narcan|sumatriptan|imitrex|cetirizine|loratadine|antihistamine|humira|adalimumab|enbrel|remicade|infliximab|methotrexate|hydroxychloroquine|plaquenil|sulfasalazine|mesalamine|tamoxifen|letrozole|herceptin|keytruda|finasteride|tamsulosin|viagra|sildenafil|cialis|tadalafil|contraceptive pill|birth control pill|morning after pill|mirena|nexplanon|hrt|estradiol|oestrogen|testosterone therapy|testosterone replacement|donepezil|aricept|levodopa|sinemet|baclofen|tizanidine|truvada|biktarvy|descovy|antiretroviral|tacrolimus|antidepressant|antipsychotic|anti anxiety|anti depressant|beta blocker|painkiller|sleeping pill|sleeping tablet|anticonvulsant|anticoagulant|diuretic|cpap|cpap machine|blood pressure medication|blood pressure tablet|blood pressure pill|heart medication|diabetes medication|adhd medication|adhd meds|' +
    // Tests, treatments and care
    'chemo|chemotherapy|radiotherapy|radiation therapy|immunotherapy|dialysis|colonoscopy|endoscopy|gastroscopy|mammogram|pap smear|smear test|biopsy|mri|mri scan|ct scan|cat scan|pet scan|dexa scan|ultrasound|x ray|xray|echocardiogram|ecg|ekg|eeg|angiogram|angioplasty|bypass surgery|heart bypass|stent|blood test|blood work|bloodwork|urine test|stool sample|sleep study|allergy test|liver function test|lumbar puncture|epidural|hip replacement|knee replacement|organ transplant|bone marrow transplant|blood transfusion|skin graft|root canal|dental surgery|dental implant|dental crown|zirconia crown|porcelain crown|wisdom tooth|wisdom teeth|partial denture|full denture|denture|tooth extraction|gum disease|surgery|cardiac rehabilitation|cardiac rehab|pulmonary rehab|physiotherapy|physical therapy|physio|occupational therapy|speech therapy|speech and language therapy|cognitive behavioural therapy|cognitive behavioral therapy|therapy appointment|therapy session|counselling session|counseling session|in therapy|grief counselling|grief counseling|psychotherapy|my therapist|his therapist|her therapist|my psychiatrist|his psychiatrist|her psychiatrist|my psychologist|his psychologist|her psychologist|seeing a therapist|seeing a psychiatrist|seeing a psychologist|psychiatric ward|psychiatric hospital|psychiatric unit|hospice|palliative|palliative care|end of life care|life support|intensive care|hospitalised|hospitalized|in hospital|in the hospital|admitted to hospital|admitted to the hospital|discharged from hospital|discharged from the hospital|medical leave|sick leave|sick note|fit note|doctors note|gp cert|gp note|medical cert|medical certificate|medical condition|medical history|off sick|signed off work|off work sick|been poorly|feeling poorly|very ill|seriously ill|diagnosed with|' +
    // The most common ones in French, Spanish, German, Italian, Portuguese and Dutch
    'diabète|diabétique|asthme|cancer du sein|enceinte|crise cardiaque|schizophrénie|épilepsie|séropositif|séropositive|embarazada|asma|cáncer|ataque al corazón|quimioterapia|epilepsia|vih|sobredosis|zuckerkrankheit|schwanger|herzinfarkt|schlaganfall|krebserkrankung|brustkrebs|bluthochdruck|chemotherapie|panikattacke|panikattacken|epilepsie|diabete|incinta|cancro|tumore|chemioterapia|gravidanza|grávida|câncer|zwanger|astma|kreft|leddgikt|sykmeldt|sjukskriven|cukrzyca|nadciśnienie|hartaanval|beroerte|borstkanker|suikerziekte|hoge bloeddruk';
  const HEALTH_SOFT =
    'depression|depressed|anxiety|stroke|infection|infected|addiction|addicted|relapse|relapsed|rehab|sober|disability|disabled|blind|deaf|bipolar|allergy|allergic|fracture|fever|rash|nausea|vomiting|diarrhoea|diarrhea|constipation|cough|headache|dizziness|dizzy|fainting|fainted|fatigue|obese|obesity|overweight|covid|covid 19|flu|operation|procedure|therapy|counselling|counseling|treatment|medication|meds|condition|illness|disease|disorder|syndrome|symptom|side effect|burnout|burned out|burnt out|trauma|grief|abortion|period pain|cyst|ulcer|inflammation|inflamed|swelling|bleeding|cramps|spasms|tremor|numbness|injury|injured|unwell|sick|ill|implant|transplant|steroids|pills|depresión|depressione|depressão|dépression';
  // What makes a soft word about somebody: "suffers from", "treated for", "I have", "her", "Sam's".
  const WHOSE = '(?:my|his|her|their|our|\\p{Lu}\\p{Ll}+[’\']s|(?:mother|father|mum|mom|dad|son|daughter|wife|husband|partner|sister|brother|child|patient|client)[’\']s)';
  const SOFT_BEFORE = new RegExp('(?:' +
    '\\b(?:diagnos\\w+|suffer\\w*|recover\\w*|struggl\\w+|battl\\w+|living|lives?|lived|cop(?:es?|ing)|deal(?:s|t|ing)?) (?:with|from) (?:(?!(?:the|a|this|that|our)\\b)[\\p{L}-]+ ){0,3}' +
    '|\\b(?:treated|treatment|medication|meds|pills|medicine|tablets|hospitali[sz]ed|signed off|off work|absent|therapy|help) (?:for|with|because of|due to) (?:[\\p{L}-]+ ){0,2}' +
    '|\\bhistory of (?:[\\p{L}-]+ ){0,2}' +
    '|\\b(?:chronic|severe|acute|recurrent|recurring|clinical|postnatal|postpartum|crippling|debilitating|undiagnosed|lifelong) (?:[\\p{L}-]+ )?' +
    '|\\b(?:i|he|she|who|(?:my|his|her|our|their) \\p{L}+|patient|client|child|\\p{Lu}\\p{Ll}+)(?:[’\'](?:ve|s|d)| have| has| had| having| got| gets?| developed| caught| contracted| suffered)(?: (?:had|got|been having|also|just|recently|always|an?|the|some|bad|mild|really|very|terrible|awful|minor|major|small|serious|second|two|three|frequent|constant|new)){0,4} ' +
    '|(?<!\\p{L})' + WHOSE + ' (?:[\\p{L}-]+ )?' +
    ')$', 'iu');
  // Words that say how somebody is: "he is deaf", "I'm depressed", "my son was injured".
  const HEALTH_STATES = words('depressed deaf blind disabled addicted sober unwell sick ill injured infected overweight obese dizzy bipolar allergic relapsed fainted inflamed');
  const STATE_BEFORE = /\b(?:i[’']?m|i am|i was|i[’']ve been|(?:he|she|who)(?: is| was|[’']s| has been| got| became| feels?)|i (?:feel|felt|got|became|have been)|(?:my|his|her|our|their) \p{L}+(?: is| was|[’']s| has been| got| became| feels?)|\p{Lu}\p{Ll}+ (?:is|was|has been)) (?:(?:very|so|really|still|also|now|quite|too|pretty|a bit|completely|totally|partially|severely|clinically|seriously|badly|slightly|chronically|legally|born|always|often) ){0,2}$/iu;
  const THING_BEFORE = /\b(?:buttons?|field|link|feature|option|account|setting|checkbox|file|system|server|screen|computer|laptop|phone|app|plants?|trees?|joke|team|company|market|user|login)(?: is| was|[’']s| has been| got)? (?:\w+ ){0,2}$/i;
  // "Stroke of luck", "depression in the market", "allergy to meetings": not health.
  const SOFT_NOT_AFTER = new RegExp('^(?:' +
    '[ \\t]+(?:of|to)[ \\t]+(?!(?:the |a |an |my |his |her |both |left |right )*(?:heart|lungs?|liver|kidneys?|back|knees?|brain|skin|eyes?|ears?|stomach|hips?|legs?|arms?|nuts?|peanuts?|penicillin|alcohol|drugs?|opioids|gambling|treatment|birth)\\b)' +
    '|[ \\t]+in the (?:market|economy|housing|18|19|20|ground|surface|road|sand|1930)|[ \\t]+(?:era|at the thought)(?!\\p{L}))', 'iu');
  // Only after words that things have or are too: "stroke width", "blind taste test", "disabled button".
  const THING_WORDS = words('stroke infection blind deaf disabled sick ill operation procedure treatment condition');
  const THING_AFTER = /^[ \t]+(?:years(?! ago)|rate|width|order|count|style|play|area|low|system|and tired|at ease|when i|goals?|rooms?|dogs?|date|manual|letter|spots?|trust|faith|item|sale|taste|copy|test|tasting|buttons?|field|by default|people|parking|access|toilet|bay|joke|beats?|curve|plan)(?!\p{L})/iu;
  // The word in front says it's something else: "brush stroke", "metal fatigue", "cabin fever", "retail therapy".
  const SOFT_NOT_BEFORE = /(?:^|[^\p{L}])(?:(?:great|economic|tropical|market) depression|(?:brush|key|pen|pencil|swimming|breast|back|side|butterfly|golf|tennis|(?:two|four|2|4)[- ]?)[- ]?stroke|(?:metal|alert|decision|zoom|screen|donor) fatigue|(?:gold|football|spring|cabin|disco|election|jungle) fever|(?:malware|virus|computer|server|software|plant|crop) (?:infection|disease)|retail therapy|impost[eo]r syndrome|good grief|(?:during|pre|post)[- ]covid(?:[- ]19)?|(?:public|civil) disorder)$/iu;
  // And behind it: "a rash decision", "a cough syrup label", "bleeding into the text", "a bipolar transistor".
  const SOFT_OTHER_AFTER = /^(?:[ \t]+(?:decisions?|choices?|moves?|dream|pitch|syrup|drops|into|edges?|tab|label|pages?|screen|icon|transistors?|colou?r|law|laws|debate|insurance|awareness|charity|research|my style|positions?|stocks?)|[ \t]+up)(?!\p{L})/iu;
  // Four words with too many other meanings: only with another health word in the message.
  const SOFT_WEAK = words('operation procedure treatment condition');
  // Words for how somebody is that are said of things too: the sentence has to say it of a person.
  const STATE_THINGS = words('deaf blind disabled sick ill injured infected');
  const STATE_WHO = /^[ \t]+(?:child|children|kid|student|pupil|client|patient|man|woman|person|boy|girl|baby|son|daughter|mother|father|mum|mom|dad|wife|husband|partner|sister|brother|friend|parent|resident|employee|worker|tenant|veteran|neighbou?r)(?!\p{L})/iu;
  const STATE_VERB = /(?:^|[^\p{L}])(?:feel(?:s|ing)?|felt|seem(?:s|ed)?|look(?:s|ed)|went|gone|going|fell|fallen|becoming|become|becomes|born|getting|call(?:s|ed|ing)? in|off(?: work)?|been|registered|very|too|badly|seriously|legally|be|home)[ \t]+$/iu;
  // A bother, not a symptom: "the vendor is a headache", "a headache with this supplier", "was a pain in
  // the neck". "A headache with nausea", "a headache for three days" and "in my neck" stay.
  const BOTHER_BEFORE = /(?<!\bthere )(?:\b(?:is|are|was|were|be|been|being|become|became|becoming|such|what)|[’']s)(?: (?:just|really|quite|always|still|such|turning into|becoming))*(?: an?| the)?(?: (?:real|total|huge|big|major|constant|bit of a|admin|paperwork|legal|right|proper|complete|absolute|logistical|scheduling))* $/i;
  const HEADACHE_AFTER = /^s?[ \t]+(?:with (?:the|this|that|these|those|our|your|a|an|all) (?!(?:\p{L}+ )?(?:flu|cold|fever|nausea|rash|stiff|migraine|cough|dizz\p{L}*|sore|neck|bad|high|virus))\p{L}|for (?:the|us|me|you|him|her|them|our|my|your|every|any|it|staff|hr|finance|all)(?! \p{L}+ (?:days?|weeks?|hours?|months?))(?!\p{L})|to (?:manage|fix|deal|work|set|sort|organi[sz]e|use|install|run|get|maintain|update))/iu;
  function onlyABother(before, after) { return HEADACHE_AFTER.test(after) || (BOTHER_BEFORE.test(before) && !/^s?[ \t]+(?:and (?:nausea|fever|dizz)|with (?:nausea|fever|vomiting))/i.test(after)); }
  const SOFT_WEAK_OK = /\b(?:after|since|before|from|for|had|having|has|have|needs?|needed|awaiting|in|on|off|taking|takes?|started|stopped|missed|missing|skipped|prescribed|my|his|her|their)(?: (?:an?|the|my|his|her|their|new|more|some|heart|lung|skin|kidney|liver|knee|hip|back|eye|minor|major|emergency|psychiatric|cancer|physical|speech|serious|medical|underlying|rare|genetic|long-term)){0,3} $/i;
  const HEALTH_NEAR = /\b(?:doctors?|dr|gp|hospital|clinic|nurse|surgeon|patient|specialist|consultant|physician|therapist|psychiatrist|medical|diagnos\w*|prescri\w*|symptoms?|surgery|recover\w*|pain|hip|knee|heart|cancer|scan|ward|dose|health)\b/i;

  // Words that belong to the detail, in front ("type 2 diabetes", "two panic attacks") and behind it
  // (a dose, "at L4-L5", "to peanuts and tree nuts", "in my left knee").
  const HEALTH_LEAD = new RegExp('(?:(?<![\\p{L}\\p{N}])(?:(?:type|stage|grade|class) ?(?:\\d(?:/\\d)?[a-c]?|i{1,3}|iv)|mild|moderate|severe|profound|chronic|acute|recurrent|recurring|early[ -]onset|late[ -]stage|advanced|metastatic|terminal|inoperable|suspected|possible|undiagnosed|untreated|bilateral|partial|complete|two|three|four|several|frequent|weekly|small|large|left|right|upper|lower|gestational|clinical|major|minor|general(?:ised|ized)|acquired|congenital|hereditary|benign|malignant|breast|prostate|bowel|colon|lung|skin|ovarian|cervical|pancreatic|liver|kidney|brain|throat|stomach|bladder|testicular|bone|blood|thyroid|heart|low|high|poor|bad|open|double|triple|emergency|dental|cosmetic|laser eye|pansystolic|systolic|diastolic|viral|bacterial|juvenile|developmental|receptive|expressive|sensory|combined|unstable|brittle|rescue|preventer|steroid|salbutamol|ventolin)[ \\t]+){1,4}$', 'iu');
  const FOODS = '(?:pea|tree )?nuts?|almonds?|cashews?|walnuts?|shellfish|prawns?|shrimps?|fish|eggs?|milk|dairy|lactose|gluten|wheat|soya?|sesame|kiwis?|strawberr(?:y|ies)|bee stings?|wasp stings?|bees|wasps|pollen|cats?|dogs?|dust(?: mites?)?|latex|penicillin|aspirin|ibuprofen|codeine|morphine|sulfa(?: drugs)?|antibiotics?|nickel|mould|mold|grass|nsaids?|amoxicillin';
  const FOOD_LIST = '(?:' + FOODS + ')(?:(?:,[ \\t]*|[ \\t]+)(?:(?:and|or|&)[ \\t]+)?(?:' + FOODS + ')(?!\\p{L}))*';
  const BODY = 'heads?|brain|skull|neck|throat|jaw|teeth|tooth|gums?|nose|sinus(?:es)?|eyes?|ears?|face|shoulders?|collarbone|arms?|elbows?|wrists?|hands?|fingers?|thumbs?|chest|ribs?|breasts?|lungs?|heart|stomach|belly|abdomen|tummy|bowels?|liver|kidneys?|bladder|gallbladder|pancreas|spleen|uterus|womb|ovar(?:y|ies)|cervix|prostate|testicles?|groin|pelvis|hips?|thighs?|knees?|kneecaps?|legs?|shins?|cal(?:f|ves)|ankles?|foot|feet|heels?|toes?|spine|back|discs?|disks?|vertebrae?|tendons?|achilles(?: tendon)?|ligaments?|acl|mcl|pcl|meniscus|hamstring|cartilage|rotator cuff|muscles?|nerves?|skin|thyroid|appendix|tonsils?|adenoids|joints?|bones?|retina|cornea|vocal cords?';
  const DOSE = '[ \\t]?\\d+(?:[.,]\\d+)?(?:/\\d+(?:[.,]\\d+)?)?[ \\t]?(?:mg|mcg|µg|μg|micrograms?|milligrams?|units?|iu|ml|puffs?)(?!\\p{L})';
  const DOSE_RE = new RegExp('^' + DOSE, 'iu');
  const HEALTH_TAIL = new RegExp('^(?:(?:[ \\t]+(?:inhalers?|tablets?|pills?|injections?|patch(?:es)?|pump|jr|xr|er|sr|xl))?' + DOSE + '(?:[ \\t]+(?:inhalers?|tablets?|once|twice|three times|daily|nightly|a day|per day|a week))*' +
    '|[ \\t]+(?:inhalers?|tablets?|pills?|injections?|medication|meds|diagnosis|symptoms|surgery|treatment|attacks?|relapse|scan|results?)(?!\\p{L})' +
    '|[ \\t]+to[ \\t]+' + FOOD_LIST + '(?!\\p{L})' +
    '|[ \\t]+(?:at|of)[ \\t]+[CTLS]\\d(?:[-/][CTLS]?\\d)?(?![\\p{L}\\p{N}])' +
    '|[ \\t]+(?:in|of|on)[ \\t]+(?:(?:both|the|my|his|her|their|one|left|right|lower|upper)[ \\t]+){0,2}(?:' + BODY + ')(?!\\p{L})' +
    '|[ \\t]+(?:for[ \\t]+)?tooth[ \\t]+\\d{1,2}(?!\\d))', 'iu');

  const POSS = '(?:my|his|her|their|the|an?|one|both|left|right|lower|upper|own|\\p{Lu}\\p{Ll}+[’\']s)';
  const TROUBLE = 'pains?|aches?|surgery|operation|replacement|injur(?:y|ies)|tears?|fractures?|infections?|cancer|disease|failure|transplant|problems?|trouble|condition|spasms?|swelling|reconstruction|biopsy|scan|ultrasound|tumou?rs?|cysts?|stones?|removal|arthritis|damage|strain|sprain|cramps?|ulcers?|lump|wound|burns?|bleed|haemorrhage|hemorrhage|abscess|defect|murmur';
  // Pairs of body part and trouble that are usually about something else ("money back replacement").
  const NOT_TROUBLE = /^(?:(?:back|head|face|foot|hands?|nose|disks?|discs?|skin)\s+(?:replacement|removal|condition|failure|strain|damage|defect|scan|tears?|trouble)|(?:head|face|foot|hand|back|nerve)s?\s+(?:burn|stones?|problems?)|(?:joint|muscle|nerve)s?\s+(?:operation|condition|failure|problem))$/i;
  const HEALTH_RES = [
    // "a dodgy knee", "tingling in my fingers", "off work with stress and anxiety"
    { re: new RegExp(NB + '(?:(?:my|his|her|their|an?|with|has|have|had)[ \\t]+)(?:really |very |permanently )?(?:bad|dodgy|gammy|sore|swollen|stiff|weak|painful|aching|infected|numb|trapped|torn|broken|injured)[ \\t]+(?:back|knees?|hips?|chest|shoulders?|ankles?|heart|stomach|legs?|foot|feet|neck|wrists?|elbows?|hearing|eyesight|lungs?|nerve|throat|hands?|arms?|gums?|joints?|toes?|fingers?|ribs?)' + NA + '(?![ \\t]+(?:song|of|end|page|seat|door|burn))', 'giu'), ok: function (s) { return !/broken heart/i.test(s); } },
    { re: new RegExp(NB + '(?:(?:sharp|dull|constant|bad|terrible|severe|chronic)[ \\t]+)?(?:pains?|tingling|numbness|swelling|weakness|cramps?|rash(?:es)?|lumps?|itching|soreness|stiffness|aches?|bleeding|pressure)[ \\t]+(?:in|on|under|behind)[ \\t]+(?:(?:my|his|her|their|both|the|one|left|right|lower|upper)[ \\t]+){1,3}(?:' + BODY + ')' + NA, 'giu'),
      ok: function (s, t, i) { return !(/^pain in the neck$/i.test(s) && onlyABother(t.slice(Math.max(0, i - 70), i).replace(/^[\s\S]*[.!?;:\n]\s*/, ''), '') && !/^ (?:and|since|after|when)\b/i.test(t.slice(i + s.length))); } },
    { re: /(?<![\p{L}\p{N}])(?:off (?:work |sick )?|signed off (?:work )?|absent |leave |on leave )(?:with|for|due to|because of) (?:work[- ]related |work )?(?:stress|anxiety|burnout|exhaustion)(?: and (?:stress|anxiety|depression|burnout|exhaustion))?(?!\p{L})/giu },
    // Who somebody sees, and a few plain ways to say something private
    { re: /(?<![\p{L}\p{N}])(?:(?:my|his|her|their|an?|the|see|sees|saw|seeing) )(?:\p{L}+ )?(?:oncolog|cardiolog|neurolog|urolog|nephrolog|rheumatolog|gastroenterolog|endocrinolog|dermatolog|gyna?ecolog|haematolog|hematolog|pulmonolog|immunolog|allerg|fertility special)ist(?!\p{L})/giu },
    { re: /(?<![\p{L}\p{N}])(?:\d{1,2} (?:weeks|months) along|(?:clean|sober) (?:from \p{L}+ )?(?:for|since) (?:\p{L}+|\d+) (?:days|weeks|months|years)|cutting (?:himself|herself|myself)|hearing voices|bleeding (?:a lot|heavily|between periods)|(?:my|his|her) (?:kidneys?|liver|heart|lungs?) (?:is|are) failing|in rehab|(?:quit|stopped) drinking|(?:his|her|my) drinking (?:problem|is|got|has)|hot flushes|hot flashes|(?:gave birth|water broke|lost the baby|lost our baby))(?!\p{L})/giu },
    // "broke his hip", "twisted her ankle", "a broken wrist"
    { re: new RegExp(NB + '(?:broke|broken|breaking|fractured?|sprain(?:ed)?|twisted|tore|torn|dislocated|injured|hurt|strained|bruised|ruptured|shattered|crushed|cracked|amputated|lost|burn(?:ed|t)|pulled)(?:[ \\t]+' + POSS + '){0,3}[ \\t]+(?:' + BODY + ')' + NA, 'giu'),
      // "hurt the back of", "lost face", "lost his head", "broken heart"
      ok: function (s) { return !/^lost /i.test(s) ? !/(?:\s(?:face|heart|nerve|skin)s?|\b(?:the|an?)\s+(?:back|neck|head|foot|joint|disc|disk)s?)$/i.test(s) || /^torn .*nerve$/i.test(s) : /(?:my|his|her|a)\s.*(?:arm|leg|finger|toe|eye|foot|tooth|teeth|breast)s?$/i.test(s); } },
    // "knee surgery", "lower back pain"
    { re: new RegExp(NB + '(?:(?:left|right|lower|upper|bad|severe|chronic|constant)[ \\t]+){0,2}(?:' + BODY + ')[ \\t]+(?:' + TROUBLE + ')' + NA, 'giu'), ok: function (s) { return !NOT_TROUBLE.test(s); } },
    // "my knee has been killing me", "her hip is much better after the operation in October"
    { re: new RegExp(NB + '(?:my|his|her|their)[ \\t]+(?:(?:left|right|lower|upper|bad)[ \\t]+)?(?:' + BODY + ')[ \\t]+(?:(?:is|are|was|were|has|have|had|been|feels?|felt|keeps?|still|really|very|so|much|always|badly|a bit|a lot|all|getting|feeling)[ \\t]+){0,5}(?:hurts?|hurting|ach(?:es?|ing|y)|sore|swollen|swells|numb|painful|in pain|kill(?:s|ing) (?:me|him|her)|infected|inflamed|broken|fractured|injured|bleeding|stiff|better|worse|healed|healing|itchy|itching)(?:[ \\t]+(?:after|since)[ \\t]+(?:the|my|his|her|an?)[ \\t]+(?:operation|surgery|fall|accident|injury|procedure|replacement)(?:[ \\t]+in[ \\t]+\\p{Lu}\\p{Ll}+)?)?' + NA, 'giu'),
      ok: function (s) { return !/\b(?:heart|face|nerves?)\b.*(?:broken|aching|better|bleeding)/i.test(s) && !/\bbrain\b.*(?:hurts?|better)/i.test(s); } },
    // "Marfan syndrome", "patellofemoral pain syndrome": a name no everyday word has, then what it is
    // Lengths are limited, and the pattern only runs when one of its last words is there: a long row of
    // dashes took a second before.
    { only: /syndrome|disorder|disease|deficiency|dystrophy/i,
      re: /(?<![\p{L}\p{N}])\p{L}[\p{L}’'-]{4,40}(?:[ \t]+\p{L}[\p{L}’'-]{1,40})?[ \t]+(?:syndrome|disorder|disease|deficiency|dystrophy)(?!\p{L})/giu,
      ok: function (s) { const w = s.toLowerCase().split(/\s+/)[0]; return !common().has(w) && !/^(?:impost[eo]r|stockholm|civil|public|plant|potato|crop|these|those|which|other|every|about|called|another|spread|prevent|social|budget|funding|staff\w*|market|labou?r|deficit|tree|elm|wheat|coral|panama|sudden|kidney)$/.test(w) && !/(?:ing|ed|ly)$/.test(w); } },
    // Readings: blood pressure of 150/95, BMI 41, ALT came back at 96
    { re: new RegExp(NB + '(?:blood pressure|b\\.?p\\.?|blood sugars?|blood glucose|glucose level|heart rate|cholesterol|ha?emoglobin|hb ?a1c|a1c|bmi|oxygen saturation|o2 sats?|platelets?|white (?:blood )?cell count|viral load|cd4(?: count)?|creatinine|triglycerides|ferritin)(?:[ \\t]+(?:levels?|reading|count))?(?:[ \\t]*[:=]|[ \\t]+(?:of|is|was|at|came back(?: at| as)?|reading|around|about|over|above|below|under|up to|down to|to|hit|still)){0,3}[ \\t]*\\d{1,3}(?:[.,]\\d{1,2})?(?:[ \\t]?(?:/|over)[ \\t]?\\d{2,3})?(?:[ \\t]?(?:%|mmhg|mmol(?:/l|/mol)?|mg/dl|bpm|g/dl|ng/ml))?(?![\\p{L}\\p{N}])', 'giu') },
    { re: new RegExp(NB + '(?:ALT|AST|LDL|HDL|INR|CRP|ESR|TSH|PSA|FEV1|GGT|WBC|RBC|Hb|BUN|eGFR)[ \\t]+(?:(?:is|was|of|at|came back(?: at| as)?|level(?: of)?|still|up to|now|rose to)[ \\t]+){1,3}\\d{1,3}(?:[.,]\\d{1,2})?(?:[ \\t]?(?:U/L|%|mg/dl|mmol/l|mg/l))?(?![\\p{L}\\p{N}]|[.,]\\d)', 'gu') },
    { re: /(?<![\p{L}\p{N}])(?:a )?(?:fever|temperature|temp) (?:of|is|was|at)(?: about| around| nearly| over)? (?:3[789]|4[0-2]|10[0-6])(?:[.,]\d)?(?: ?(?:°|degrees|c|f)(?!\p{L}))?(?!\d)/giu, ok: function (s, t) { return /fever/i.test(s) || HEALTH_NEAR.test(t); } },
    // Tests, allergies, missed visits, and what somebody can't do
    { re: /(?<![\p{L}\p{N}])(?:test(?:ed|ing|s)?|came back|swab(?:bed)?) (?:positive|negative) for (?!(?:the|a|an|this)\s)[\p{L}\d-]+(?:(?: [ABC](?!\p{L}))|[- ]19)?/giu },
    { re: new RegExp(NB + '(?:(?:severely|badly|very|highly|deathly|mildly)[ \\t]+)?(?:allergic|intolerant)[ \\t]+to[ \\t]+' + FOOD_LIST + NA, 'giu') },
    { re: new RegExp(NB + '(?:(?:severe|bad|serious|life-threatening|mild)[ \\t]+)?(?:' + FOODS + '|food|drug|seasonal)(?:[ \\t]+(?:and|or|&)[ \\t]+(?:' + FOODS + '))*[ \\t-]+(?:allerg(?:y|ies|ic)|intoleran(?:t|ce))' + NA, 'giu') },
    { re: /(?<![\p{L}\p{N}])(?:cannot|can[’']?t|unable to|can no longer|struggles to|needs help to) (?:walk|wash|dress|feed|stand|bathe|swallow|breathe|toilet)(?: (?:himself|herself|themselves|myself|properly|alone|without help|unaided|far|up)){1,2}(?!\p{L})/giu },
    { re: /(?<![\p{L}\p{N}])(?:missed|attended|skipped|due for) (?:(?:my|his|her|their|the|an?) )?(?:(?:week|month) \d{1,2} visit|(?:follow-up |screening |last |next )?(?:study visit|clinic visit|clinic appointment|hospital appointment|doctor[’']?s appointment|chemo session))(?!\p{L})/giu },
    { re: /(?<![\p{L}\p{N}])(?:his|her|my|their) (?:wife|husband|mother|father|mum|mom|dad|son|daughter|partner|sister|brother|child) (?:has been|is|was|became) (?:very |quite |seriously |gravely |rather )?(?:poorly|ill|unwell|sick|in hospital|hospitali[sz]ed)(?!\p{L}| (?:of|and tired))/giu },
  ];
  // Health in everyday words (0.7.0): falling, confusion, not eating, not coping. Only when the words say it
  // of a person: a pronoun, somebody in the family or in care, or a known first name just before.
  const PEOPLE_WORDS = words("i i'm i've he she he's she's who who's mum mom mam mama mummy mommy dad daddy mother father mam nan nana gran granny grandma grandad granddad grandpa grandmother grandfather " +
    'son daughter wife husband partner sister brother cousin aunt auntie uncle niece nephew friend boyfriend girlfriend fiance fiancee child kid kids children baby toddler boy girl twin man woman lady tenant ' +
    'client patient resident pupil student employee colleague neighbour neighbor roommate flatmate carer teenager mother-in-law father-in-law stepson stepdaughter');
  const BETWEEN = words("is was has had been be isn't wasn't hasn't doesn't don't does do did not also still now just often sometimes always really only who that keeps kept has's gets got seems seemed looks says said started starts become becoming becomes recently lately suddenly even then clearly barely hardly can will would could and but all to have having feels felt since very so more quite increasingly usually mostly never says");
  function saidOfPerson(t, i) {
    const list = t.slice(Math.max(0, i - 120), i).replace(/^[\s\S]*[.!?;:\n]\s*/, '').split(/[\s,()]+/).filter(Boolean);
    let joined = false;
    for (let k = list.length - 1, n = 0; k >= 0 && n < 14; k--, n++) {
      const w = list[k].replace(/’/g, "'"), low = w.toLowerCase();
      const bare = low.replace(/'(?:s|ve|m|d)$/, '');
      if (PEOPLE_WORDS.has(low) || PEOPLE_WORDS.has(bare) || (/^\p{Lu}/u.test(w) && isFirst(bare) && !NOT_PEOPLE.has(bare))) return true;
      if (low === 'and' || low === 'but') joined = true;
      // "She cried in the car and cannot face work": after "and", the subject can be further back.
      if (!joined && !BETWEEN.has(low)) return false;
    }
    return false;
  }
  const PLAIN_HEALTH = [
    // Falling, and being muddled
    /(?:keeps?|kept|started) (?:on )?falling(?: over| down)?(?! (?:behind|short|asleep|apart|in|for|out|through|off|below|back|under|into|flat))|(?:had|has had|having|took) (?:a|an|another|several|two|three|a few|some)(?: (?:bad|nasty|serious|big|small|minor))? falls?(?! (?:in|out|off|back|from|of|break|guy|semester|term|sale|colou?rs?|wedding|trip)(?!\p{L}))|fell (?:again|twice|three times|over|down|down the stairs|downstairs|in the (?:shower|bath|bathroom|kitchen|garden|street|night)|out of bed|off (?:a|the|his|her) (?:ladder|chair|bed|bike|horse|roof|step))(?! (?:for|in love|short|asleep|behind|apart|to))/,
    /(?:confused|muddled|disoriented|disorientated|forgetful)(?: (?:at night|at times|in the (?:evenings?|mornings?|night)|most days|every day|these days|lately|again|and (?:upset|frightened|agitated|lost|forgetful)))(?!\p{L})|(?:gets?|getting|more|increasingly|very|often|becoming|seems) (?:very |so |more |quite )?(?:confused|muddled|disoriented|forgetful)(?=[ \t]*(?:[.,;!?]|$|and(?!\p{L})))|(?:forgets|forgot|can['’]?t remember|cannot remember|doesn['’]t (?:remember|recognize|recognise|know)) (?:(?:who|where) (?:i am|we are|he is|she is|he lives|she lives|people are)|(?:my|our|his own|her own|people['’]s|anyone['’]s) names?|(?:to (?:eat|drink|wash|take (?:his|her|the|my) (?:pills|tablets|medicine))))(?: any ?more| now)?/,
    // Eating, sleeping, washing
    /(?:not|isn['’]t|barely|hardly|stopped|refus(?:es|ing) to|won['’]t|never|no longer)(?: (?:been|really|properly|even))* (?:eat(?:s|ing)?|sleep(?:s|ing)?|wash(?:es|ing)?|shower(?:s|ing)?|bath(?:es|ing)|getting dressed|dressing|getting out of bed|leaving the house)(?! (?:out|in|at|until|together|there|here|before|after|the|this|that|my|our|your|his|her|their|up|with|on|dishes|meat|dairy|gluten|well with|cars?|clothes)(?!\p{L}))(?: properly| much| enough| anything| at all| well)?/,
    /(?:not|isn['’]t|barely|hardly|no longer|stopped)(?: (?:been|really))* coping(?! with (?:the|this|that|all|traffic|demand|more|work))/,
    /(?:hid(?:es|ing)|throws away|throwing away) (?:(?:his|her|the) )?food|skip(?:s|ping) (?:meals|most meals)|mak(?:es|ing) (?:himself|herself|myself) sick|(?:has|have|had)(?:n['’]t| not) (?:left (?:his|her|my|the|their) (?:room|bed|house|flat|apartment)|eaten|slept|washed|spoken|got out of bed)(?: (?:in|for) (?:days|weeks|months|a week|two days|three days|over a week)| since \p{L}+| properly| at all)|(?:barely|hardly|not) slept(?: (?:for days|in days|this week|for weeks|at all))?|(?:won['’]?t|refuses to|stopped) (?:talk|talking|speak|speaking)(?: (?:to (?:anyone|us|me|people)|at all|any ?more))|(?:feel|feels|felt|feeling) (?:like (?:giving up|ending it|he can['’]t go on|she can['’]t go on|i can['’]t go on)|hopeless|worthless|numb)|(?:lost|losing) (?:a lot of|so much|too much|two stone|a stone|\d+ (?:pounds|kilos|kg|lbs?)(?: of)?) ?weight(?: without trying)?/,
    /(?:sleeps?|sleeping|slept|in bed|stays? in bed|lies in bed) (?:all|most of the) (?:day|time)(?:s)?|(?:can['’]?t|cannot|can not|couldn['’]t) (?:get out of bed|face (?:work|people|going (?:out|in|back)|leaving|the day|anyone)|stop (?:crying|shaking|worrying)|be left alone|cope(?: any ?more)?|remember (?:who|where) (?:i am|we are|he is|she is))/,
    // Hearing, seeing, talking about it
    /(?:hears?|hearing|sees?|seeing) (?:things|people|voices|someone)(?: (?:that|who))? (?:(?:are|is) not|aren['’]t|isn['’]t) (?:there|real)|(?:talks?|talking|talked|spoke) about (?:dying|ending (?:it|things|his life|her life)|not (?:being here|wanting to (?:be here|live|wake up)))|(?:does not|doesn['’]t|did not|didn['’]t) want to (?:be here any ?more|live|wake up|be alive)|(?:cuts|hurts|harms|hits|cutting|hurting|harming) (?:himself|herself|myself)(?! (?:off|short|out|a|some|down))/,
    /(?:keeps|won['’]t stop|can['’]t stop) crying|(?:cries|cried|crying|weeps|sobs) (?:before (?:school|work|bed)|in the car|himself to sleep|herself to sleep|myself to sleep|every (?:day|night|morning|evening)|most (?:days|nights|mornings|evenings)|all (?:day|night|the time)|a lot|constantly|at work|for no reason)(?: (?:most|every) (?:days?|nights?|mornings?))?/,
    // Drinking
    /(?:drinks|drinking|drank|drunk|been drinking) (?:from (?:breakfast|the morning|lunchtime|noon|morning)|(?:too much|heavily|alone|again|before work|in secret|secretly|every (?:day|night|morning|evening)|most (?:days|nights|mornings)|all day)(?! (?:coffee|tea|water|soda|pop|juice|milk|cola))|(?:a|one|two|three|half a) bottles? of (?:wine|vodka|whisky|whiskey|gin|rum)(?: (?:a|every) (?:day|night|evening))?)/,
    // Care and teeth
    /(?:needs?|needing) (?:help|a hand) (?:to (?:wash|dress|eat|get dressed|get out of bed|walk|use the toilet)|(?:washing|dressing|eating|getting dressed|getting out of bed|walking|with (?:washing|dressing|eating|the toilet|personal care)))|(?:wanders|wandering|walks out|walked out) (?:off )?(?:at night|in the night)|(?:wanders|wandered) off/,
  ].map(function (re) { return { re: new RegExp('(?<![\\p{L}\\p{N}])(?:' + re.source + ')(?!\\p{L})', 'giu'), ok: function (s, t, i) { return saidOfPerson(t, i); } }; }).concat([
    { re: /(?<![\p{L}\p{N}])(?:an? |the |my |his |her |new |temporary )*(?:crown|filling|tooth|molar|veneers?|braces) (?:done|fitted|put in|taken out|pulled|out|off|refitted|replaced)(?!\p{L})/giu, ok: function (s, t) { return /(?<!\p{L})(?:i|he|she|my|his|her|patient|client|dentist|dental)(?!\p{L})/iu.test(t); } },
  ]);
  // Medicines and conditions that aren't on the lists, by how they end.
  const DRUG_END = /(?:sartan|statin|olol|conazole|prazole|cillin|mycin|floxacin|setron|triptan|gliptin|gliflozin|glutide|azepam|azolam|codone|umab|zumab|ximab|tinib|navir|tegravir|ciclovir|cyclovir|oxetine|triptyline|tidine|lukast|parin|dronate|thiazide|cycline|profen|coxib|semide|dipine|zosin|peridol|barbital)$/;
  const CONDITION_END = /(?:itis|osis|aemia|emia|oma|opathy|algia|ectomy|oscopy|plasty|ostomy|otomy|orrhea|orrhoea|plegia|paresis|penia|dystrophy|sclerosis)s?$/;
  const NOT_CONDITION = words('diagnosis prognosis osmosis hypnosis symbiosis mitosis meiosis apotheosis metamorphosis kurtosis academia bohemia diploma aroma oklahoma tacoma sonoma paloma nostalgia dichotomy anatomy lobotomy telepathy naturopathy homeopathy osteopathy psychopathy');
  const NOT_DOSED = words('sodium sugar caffeine protein vitamin vitamins potassium calcium magnesium water flour butter coffee extract powder fiber fibre carbs alcohol nicotine about around contains');
  const ON_MEDICINE = /\b(?:on|takes?|taking|took|prescribed|given|dose of|started|starting|switched to|put (?:me|him|her) on|using|uses|carries|needs|medicine|stopped)(?: (?:me|him|her|an?|the|my|his|some|two|three|new|daily|low|high|of))* $/i;

  // Is the text about somebody? "What causes asthma?" is a general question, so nobody is asked about it.
  const SOMEBODY = /(?<!\p{L})(?:i|i[’'](?:m|ve|d|ll)|me|my|mine|myself|he|she|him|her|his|hers|himself|herself|we|our|ours|they|them|their|theirs|patients?|resident|student|notes|(?<!svg |zip |pdf )file|(?<!\bin |use |test |edge )case(?! stud)|diagnosis|appointment|session|admitted|discharged|improving|son|daughter|mum|mom|mother|dad|father|wife|husband|brother|sister|grand\p{L}+|aunt(?:ie|y)?|uncle|niece|nephew|cousin|friend|partner|boyfriend|girlfriend|fianc[ée]e?|baby|toddler|pupil|client|tenant|colleague|coworker|co-worker|employee|staff member|neighbou?r|flatmate|roommate|deponent|claimant|plaintiff|participant|mr|mrs|ms|mme|the (?:student|child|boy|girl|man|woman|member|driver|worker|resident|guest|player|candidate|applicant)|we (?:did|had|tried|lost|were|are having|found out)|tested positive|diagnosed|prescribed|(?:scans?|results?|x-?rays?|tests?) (?:show(?:s|ed)|came back|confirmed)|aged? \d|\d{1,2}[- ]years?[- ]olds?|\d{1,2} ?yo|dob|mia|mio|suo|sua|mi|mon|ma|sa|sein|seine|meine?|ihr|minha|meu|ik|mijn)(?!\p{L})/iu;
// Taken out before looking for a person: "can I explain…", "help me write…", "my essay", "for our readers".
  // "Can I take…", "I need help with depression" and "help me cope" stay: they are about the person writing.
  const TELLING = '(?:know|understand|explain|write|draft|describe|define|spell|pronounce|learn|find|list|summari[sz]e|outline|teach|make|create|design|build|prepare|compare|cite|research|read|study|translate|edit|proofread|publish|present|call)';
  const PIECE = '(?:list|summary|outline|letter|leaflet|poster|slides?|quiz|plan|recipe|lesson|explanation|overview|definition|article|post|guide|essay|report|paper|story|blog|presentation|speech|script|template)';
  const ASKING = new RegExp('(?<!\\p{L})(?:what (?:can|could|should|do) (?:i|we) do(?= (?:if|when|in case))|(?:can|could|should|do|may|would|did|must|shall|might) (?:i|we) ' + TELLING +
    '|(?:i|we)(?:[’\']m| am|[’\']re| are|[’\']d| would)? (?:(?:need|want|like|have) (?:(?:you |some help |help )?to ' + TELLING + '|(?:(?:some )?help (?:with|on|making|writing) )?(?:an? |the |some )?(?:\\p{L}+ )?' + PIECE + 's?|info\\w*)|writing|write|teach|teaching|stud(?:y|ying)|research\\w*|wonder\\w*|curious|learning|preparing|making|creating|reading|working on (?:an? |the ))' +
    '|(?:give|tell|show|teach|send|write|make|explain (?:to|for)) (?:me|us)|help (?:me|us) (?:to )?(?:' + TELLING + '|with (?:an? |the )?(?:\\p{L}+ )?' + PIECE + ')' +
    '|(?:my|our) (?:\\p{L}+ )?(?:essay|class|paper|thesis|blog|article|students?|book|novel|presentation|homework|course|audience|readers|newsletter|website|exam|project|podcast|research|quiz|question)' +
    '|for (?:my|our) (?:\\p{L}+ )?(?:clients|patients|pupils|staff|team|employees|members|customers|parents|visitors|residents))(?!\\p{L})', 'giu');
  // A short note with no question or request in it ("in rehab for alcohol, day 12") is about somebody too.
  const GENERAL = /\?|(?<!\p{L})(?:what|how|why|which|when|where|who|explain|list|compare|write|draft|describe|define|give|make|create|translate|outline|summari[sz]e|suggest|find|is|are|can|does|do|should|causes?|about|article|leaflet|essay|poster|awareness|research|rates?|types?|definition|meaning|facts|overview|guide|vs|versus|contains?)(?!\p{L})/iu;
  function aboutNobody(t) {
    const rest = t.replace(ASKING, ' ');
    if (SOMEBODY.test(rest) || /(?<!\p{L})us(?!\p{L})/u.test(rest)) return false; // "us", not "US"
    return rest !== t || GENERAL.test(t) || t.trim().split(/\s+/).length > 12;
  }
  // Strong words with another meaning: by what is right beside them, or anywhere in the text.
  const NOT_HEALTH = {
    surgery: { before: /\b(?:doctor[’']?s|gp|vet|open|code|web|brain|the) $/i, after: /^ (?:hours|opening|opens|closes)/i }, cancer: { before: /\b(?:tropic of|anti-?) $/i, after: /^ (?:research|charit|season|zodiac|horoscope|awareness)/i },
    alcoholic: { before: /\bnon[- ]$/i, after: /^ (?:drinks?|beverages?)/i }, wheelchair: { after: /^ (?:ramps?|access|friendly|basketball|lift|spaces?)/i },
    malaria: { after: /^ (?:nets?|prevention|vaccine)/i }, diabetes: { after: /^ (?:charity|awareness|research|uk\b)/i }, asthma: { after: /^ (?:charity|uk\b)/i }, autism: { after: /^ (?:awareness|charity)/i },
    std: { before: /\bvs $/i, after: /^(?:::| ?(?:dev|deviation|lib|\())/i, near: /\b(?:vector|cout|mean|variance)\b/i }, sti: { near: /\bsubaru\b/i }, shingles: { near: /\b(?:roof\w*|gutter|tiles?|shed)\b/i },
    seizure: { near: /\b(?:assets?|customs|police|warrant|goods)\b/i }, breech: { near: /\b(?:rifle|gun)\b/i }, stoma: { near: /\b(?:leaf|leaves|plants?)\b/i }, thrush: { near: /\b(?:birds?|sings?|song)\b/i },
    lupus: { near: /\bcanis\b/i }, asd: { near: /\bkeyboard\b/i }, 'blood test': { after: /^ (?:machine|kit)/i }, 'x ray': { after: /^ (?:machine|astronomy|telescope|vision)/i }, 'rotator cuff': { after: /^ exercises/i },
  };
  const CAPITALS_ONLY = words('asd std sti hrt hpv dvt uti htn ckd chf cvd tbi ibd tia bph cfs pots');

  let healthIndex = null;   // first word -> [{ words, word, soft }], longest first
  function buildHealthIndex() {
    healthIndex = new Map();
    [[HEALTH_STRONG, false], [HEALTH_SOFT, true]].forEach(function (p) {
      p[0].split('|').forEach(function (term) {
        const w = term.split(' ');
        if (!healthIndex.has(w[0])) healthIndex.set(w[0], []);
        healthIndex.get(w[0]).push({ words: w, word: term, soft: p[1] });
      });
    });
    healthIndex.forEach(function (l) { l.sort(function (a, b) { return b.words.length - a.words.length; }); });
  }
  function sameWord(said, want, last) {
    return said === want || (last && (said === want + 's' || said === want + 'es' || (said.slice(-3) === 'ies' && want === said.slice(0, -3) + 'y')));
  }

  // o.anyone: the text already holds a name, a number or another detail, so it's about somebody.
  // o.file: from a file, where a cell or a line can be just the word itself.
  function healthWords(t, o) {
    if (!healthIndex) buildHealthIndex();
    if (!o.file && !o.anyone && aboutNobody(t)) return [];
    const out = [];
    const toks = [];
    const re = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’]\p{L}+)*/gu;
    let m;
    while ((m = re.exec(t))) {
      // l'asma, d’asthme: the little word in front isn't part of it.
      const cut = (m[0].match(/^(?:l|d|un|dell|all|nell|dall|sull)['’](?=\p{L}{3})/iu) || [''])[0].length;
      toks.push({ low: m[0].slice(cut).toLowerCase().replace(/['’]/g, ''), raw: m[0].slice(cut), start: m.index + cut, end: m.index + m[0].length });
    }
    // Two words of one phrase have a space, a hyphen or a line break between them.
    function next(a, b) { const gap = b.start - a.end; return gap === 1 ? /[\s-]/.test(t[a.end]) : gap > 1 && gap < 4 && /^\s+$/.test(t.slice(a.end, b.start)); }
    function add(start, end) {
      const lead = t.slice(Math.max(0, start - 60), start).match(HEALTH_LEAD);
      if (lead) start -= lead[0].length;
      for (let i = 0; i < 2; i++) {
        const tail = t.slice(end, end + 90).match(HEALTH_TAIL);
        if (!tail) break;
        end += tail[0].length;
      }
      out.push(span(t, start, end));
    }
    function fits(entry, i) {
      const first = toks[i], last = toks[i + entry.words.length - 1], word = entry.word;
      const before = t.slice(Math.max(0, first.start - 70), first.start), after = t.slice(last.end, last.end + 40);
      if (CAPITALS_ONLY.has(word) && !/^[A-Z]+s?$/.test(first.raw)) return false;
      const not = NOT_HEALTH[word];
      if (not && ((not.before && not.before.test(before)) || (not.after && not.after.test(after)) || (not.near && not.near.test(t)))) return false;
      if (!entry.soft) return true;
      if (o.file && !SOFT_WEAK.has(word) && /(?:^|[\n\u0001,;:]\s*)$/.test(before) && /^\s*(?:[\n\u0001,;.]|$)/.test(after)) return true;
      // "allergic to Bactrim", "addicted to oxycodone": a word nobody uses every day is asked about.
      const to = after.match(/^[ \t]+to[ \t]+([\p{L}’'-]+)/u);
      if (SOFT_NOT_AFTER.test(after) && !(to && /^a(?:llerg|ddict)/.test(word) && !common().has(to[1].toLowerCase()))) return false;
      if (SOFT_OTHER_AFTER.test(after) || SOFT_NOT_BEFORE.test(before + t.slice(first.start, last.end)) || (THING_WORDS.has(word) && THING_AFTER.test(after))) return false;
      const same = before.replace(/^[\s\S]*[.!?;:\n]\s*/, '');
      if (STATE_THINGS.has(word)) {
        if (THING_BEFORE.test(same)) return false;
        // By itself in a note: "notes: unwell, tired", "Emily (deaf)".
        const alone = /(?:^|[\n,;:(–—-])\s*$/.test(before) && /^\s*(?:$|[\n,;.)])/.test(after);
        return alone || STATE_BEFORE.test(same) || STATE_VERB.test(same) || STATE_WHO.test(after);
      }
      if (word === 'headache' && onlyABother(same, after)) return false;
      if (HEALTH_STATES.has(word)) return !THING_BEFORE.test(same);
      if (SOFT_WEAK.has(word)) return (SOFT_BEFORE.test(same) || SOFT_WEAK_OK.test(same)) && SOFT_WEAK_OK.test(same) && HEALTH_NEAR.test(t.slice(0, first.start) + ' ' + t.slice(last.end));
      return true;
    }
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i], low = tok.low;
      const list = healthIndex.get(low) || (/s$/.test(low) && (healthIndex.get(low.slice(0, -1)) || healthIndex.get(low.slice(0, -3) + 'y') || healthIndex.get(low.slice(0, -2))));
      const hit = list && list.find(function (e) {
        const n = e.words.length;
        if (i + n > toks.length) return false;
        for (let j = 0; j < n; j++) if (!sameWord(toks[i + j].low, e.words[j], j === n - 1) || (j && !next(toks[i + j - 1], toks[i + j]))) return false;
        return fits(e, i);
      });
      if (hit) {
        const last = toks[i + hit.words.length - 1];
        if (hit.word === 'diagnosed with') {
          // Whatever comes next is the detail.
          const x = t.slice(last.end, last.end + 80).match(/^\s+(?:an? |the |some |having )?((?:[\p{L}\d’'-]+[ \t]+){0,3}?[\p{L}\d’'-]{3,})(?=[ \t]*(?:[.,;:!?)\n]|$)|[ \t]+(?:and|in|last|this|at|but|by|when|so|after|since|two|an?|for|on|which|that|because|who|with|early|years?)(?!\p{L}))/u);
          if (x) add(last.end + x[0].length - x[1].length, last.end + x[0].length);
        } else add(tok.start, last.end);
        i += hit.words.length - 1;
      } else if (low.length > 4 && /^[a-z]+$/.test(low)) {
        // Not on a list: a dose after it, or an ending only medicines and conditions have.
        if (!NOT_DOSED.has(low) && DOSE_RE.test(t.slice(tok.end, tok.end + 24)) && (/^[A-Z][a-z]/.test(tok.raw) || ON_MEDICINE.test(t.slice(Math.max(0, tok.start - 40), tok.start)))) add(tok.start, tok.end);
        else if (low.length > 7 && !NOT_CONDITION.has(low) && !common().has(low) && (DRUG_END.test(low) || CONDITION_END.test(low))) add(tok.start, tok.end);
      }
    }
    HEALTH_RES.concat(PLAIN_HEALTH).forEach(function (r) {
      if (r.only && !r.only.test(t)) return;
      findAll(r.re, t, function (x) { return !r.ok || r.ok(x[0], t, x.index) ? span(t, x.index, x.index + x[0].length) : null; }).forEach(function (f) { add(f.start, f.end); });
    });
    // Findings that touch or overlap are one detail.
    out.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    return out.reduce(function (list, f) {
      const p = list[list.length - 1];
      if (p && f.start <= p.end) { if (f.end > p.end) { p.end = f.end; p.text = t.slice(p.start, p.end); } } else list.push(f);
      return list;
    }, []);
  }

  /* ----- Names ----- */

  function common() { return window.ROSE_COMMON_WORDS || NO_WORDS; }
  const NO_WORDS = new Set();
  // One word of a name: Chen, O'Brien, McDonald, DeShawn, Smith-Jones. An apostrophe inside counts,
  // but not the "'s" of "Ortiz's". Letters with accents count.
  const NAME_WORD_RE = /\p{Lu}(?:[\p{Ll}\p{M}]|\p{Lu}(?=\p{Ll})|['’](?=\p{Lu}\p{Ll}|\p{Ll}{3})|-(?=\p{L}{2}))+/uy;
  const LOWER_WORD_RE = /\p{Ll}(?:[\p{Ll}\p{M}]|['’-](?=\p{Ll}{2}))+/uy;
  const INITIAL_RE = /(?:\p{Lu}\.[ \t]?)+(?=[ \t]*\p{L})/uy;
  // Small words inside a name: Ana de la Cruz, Jan van der Berg, Omar al-Rashid, Siobhán Ó Briain.
  const PARTICLE_RE = /(?:(?:de la|de las|de los|de|del|della|di|da|das|dos|do|du|des|van der|van den|van de|van 't|van|von der|von|zu|ter|ten|den|der|la|le|el|al|bin|bint|ibn|ben|st\.|mac|ó|ní|ni|y|e|af|av)[ \t]+(?=\p{L})|(?:al|el|ul|ur)-(?=\p{Lu})|(?:Ó|Ní)[ \t]+(?=\p{Lu}))/uy;
  const SPACE_RE = /[ \t\u00a0]+/y;

  // Capitalized words that show it's a place or a body, not a person ("Jordan Valley", "Jackson Memorial Hospital").
  const PLACE_WORDS = words('street st avenue ave road rd drive boulevard blvd lane court way place crescent ' +
    'trail highway parkway square park valley mills falls lake river hill hills heights beach bay island islands point ' +
    'springs creek harbour harbor city county town township village region province state university college ' +
    'school academy institute hospital clinic centre center church cathedral museum library gallery hall tower ' +
    'building mall bank group inc corp ltd company foundation fund trust society association council committee ' +
    'board act bill law day week month year police department ministry agency report award prize hotel airport ' +
    'station bridge arena stadium theatre theater league cup series alert memorial elementary primary secondary high ' +
    'llc llp plc gmbh pty limited co bros brothers sons partners associates holdings logistics solutions software systems ' +
    'technologies labs studio studios bakery cafe café restaurant grill kitchen farm farms barn vineyard winery brewery ' +
    'insurance bank capital ventures media press magazine times post herald university syndrome disease law theorem ' +
    'method scale test index effect principle model algorithm framework');
  // Ordinary capitalized words that can't be a surname ("Sarah Chen Monday" is still "Sarah Chen").
  const PLAIN_WORDS = words('monday tuesday wednesday thursday friday saturday sunday january february march ' +
    'april may june july august september october november december feb mar apr jun jul aug sept oct nov dec ' +
    'the and or of in on at to for with from by is was are if but so as an my your our their his her its we ' +
    'you they he she it this that these those there here what when where who why how yes no not please thanks ' +
    'thank dear hi hello re fwd mr mrs ms dr miss prof could would can will should did does has have had also then ' +
    'mama papa nana grandma grandpa granny auntie aunty aunt uncle mum mom dad tante oma opa sir madam ' +
    'code opus sonnet haiku pro desktop api born aged age dob ssn sin tel phone email ta sr jr eng btw fyi asap ref attn');
  // First names that are ordinary words when written in small letters.
  const LOWER_WORDS = words('jade ruby iris ivy lily daisy hazel jack sandy olive pearl amber carol mason miles jean terry angel april clay cliff dean drew flora fern ' +
    'gene glen grant guy heath holly honey jasper jewel laurel mark melody mercy myrtle penny poppy rich rusty scott shelly spencer stella viola violet basil saffron ' +
    'ginger robin rocky sterling tanner tucker wade warren wren gale barb bill buck bud chip chuck dale don doug hank jerry nelly randy ray reed rod rowan woody serena clara marina bianca blanca alba costa');
  const KIN_NAMES = words('will rose grace hope joy faith may june april art dawn summer bill frank rob sue pat ray earl violet');
  // Months and words that are first names too: only after "my aunt", "my name is" and the like.
  const MONTH_NAMES = words('april may june august');
  // Not names of people: AI tools, companies and products people write about, and places.
  const NOT_PEOPLE = words('claude chatgpt gpt openai anthropic gemini copilot siri alexa cortana bard llama grok perplexity ' +
    'google microsoft apple amazon facebook instagram whatsapp messenger zoom slack netflix walmart costco paypal shopify linkedin ' +
    'twitter tiktok youtube android iphone ipad windows macbook tesla toyota honda ford chevrolet volkswagen bmw audi mercedes hyundai ' +
    'nissan mazda samsung sony nike adidas airbnb uber lyft doordash reddit github gitlab gmail outlook canva notion excel word ' +
    'powerpoint salesforce quickbooks xero stripe venmo zelle interac visa mastercard spotify disney pixar marvel lego ikea target ' +
    'starbucks mcdonald mcdonalds nintendo playstation xbox minecraft fortnite kindle photoshop figma trello asana jira python java ' +
    'javascript typescript react docker kubernetes linux ubuntu wikipedia etsy ebay telus rogers verizon comcast fedex purolator dhl ups ' +
    'usps aviva allstate geico cra irs fbi nhs hmrc dvla ' +
    'canada america usa mexico brazil brasil argentina chile peru colombia venezuela ecuador bolivia cuba haiti jamaica barbados trinidad ' +
    'england scotland ireland wales britain france germany spain italy portugal greece turkey poland romania hungary austria switzerland ' +
    'belgium netherlands holland denmark norway sweden finland iceland russia ukraine georgia armenia china japan korea taiwan india pakistan ' +
    'bangladesh nepal thailand vietnam malaysia indonesia singapore philippines australia zealand egypt morocco algeria tunisia nigeria ghana ' +
    'kenya ethiopia uganda tanzania zambia zimbabwe botswana namibia israel palestine jordan lebanon syria iraq iran kuwait qatar dubai europe ' +
    'africa asia london paris berlin madrid rome naples venice florence lisbon porto barcelona seville vienna zurich geneva brussels ' +
    'amsterdam rotterdam utrecht hamburg munich cologne frankfurt stuttgart dublin cork galway belfast edinburgh glasgow cardiff manchester ' +
    'liverpool birmingham leeds bristol york oxford cambridge toronto montreal montréal vancouver ottawa calgary edmonton winnipeg halifax ' +
    'hamilton kitchener waterloo brampton mississauga quebec ontario alberta manitoba saskatchewan newfoundland chicago boston houston dallas ' +
    'austin denver seattle portland phoenix detroit atlanta miami orlando tampa philadelphia pittsburgh cleveland cincinnati baltimore memphis ' +
    'nashville minneapolis brooklyn manhattan queens bronx california texas florida arizona nevada oregon washington ohio michigan illinois ' +
    'indiana pennsylvania virginia carolina tennessee kentucky louisiana alabama mississippi missouri minnesota wisconsin colorado utah idaho ' +
    'montana maryland massachusetts connecticut maine vermont hampshire jersey sydney melbourne brisbane perth adelaide auckland wellington ' +
    'mumbai delhi bangalore bengaluru chennai kolkata hyderabad pune karachi lahore dhaka tokyo osaka kyoto seoul beijing shanghai shenzhen ' +
    'manila bangkok hanoi jakarta nairobi lagos accra johannesburg durban cairo casablanca istanbul athens moscow kyiv warsaw prague budapest ' +
    'bucharest helsinki oslo stockholm copenhagen lima bogota bogotá santiago havana kingston ' +
    'peace grace treasurer secretary chairman chairwoman chairperson president dra det hon herr frau sra srta mme mlle señor señora don doña shri smt capt sgt monsieur madame signor signora mevrouw ' +
    'christmas easter ramadan eid diwali hanukkah passover thanksgiving halloween bible quran torah god jesus allah buddha santa');
  // States, provinces and countries, whole. A guessed name inside one of these is a place ("Sierra
  // Leone", "Costa Rica"), unless it comes after "my name is", "my daughter" and the like.
  const REGIONS = 'alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|puerto rico|' +
    'ontario|qu[eé]bec|british columbia|alberta|manitoba|saskatchewan|nova scotia|new brunswick|newfoundland and labrador|newfoundland|labrador|prince edward island|yukon|nunavut|northwest territories|new south wales|queensland|tasmania|western australia|south australia|northern territory|' +
    'afghanistan|albania|algeria|andorra|angola|antigua and barbuda|antigua|barbuda|argentina|armenia|australia|austria|azerbaijan|bahamas|bahrain|bangladesh|barbados|belarus|belgium|belize|benin|bermuda|bhutan|bolivia|bosnia and herzegovina|bosnia|herzegovina|botswana|brazil|brasil|brunei|bulgaria|burkina faso|burundi|cambodia|cameroon|canada|cape verde|cabo verde|central african republic|chad|chile|china|colombia|comoros|congo|costa rica|croatia|cuba|cyprus|czechia|czech republic|denmark|djibouti|dominica|dominican republic|east timor|timor-leste|ecuador|egypt|el salvador|england|equatorial guinea|eritrea|estonia|eswatini|ethiopia|fiji|finland|france|gabon|gambia|germany|ghana|gibraltar|greece|greenland|grenada|guatemala|guinea-bissau|guinea|guyana|haiti|honduras|hong kong|hungary|iceland|india|indonesia|iran|iraq|ireland|isle of man|israel|italy|ivory coast|jamaica|japan|jersey|jordan|kazakhstan|kenya|kiribati|kosovo|kuwait|kyrgyzstan|laos|latvia|lebanon|lesotho|liberia|libya|liechtenstein|lithuania|luxembourg|macau|madagascar|malawi|malaysia|maldives|mali|malta|marshall islands|mauritania|mauritius|mexico|micronesia|moldova|monaco|mongolia|montenegro|morocco|mozambique|myanmar|namibia|nauru|nepal|netherlands|new zealand|nicaragua|nigeria|niger|north korea|north macedonia|northern ireland|norway|oman|pakistan|palau|palestine|panama|papua new guinea|paraguay|peru|philippines|poland|portugal|qatar|romania|russia|rwanda|saint kitts and nevis|saint kitts|nevis|saint lucia|saint vincent|samoa|san marino|saudi arabia|saudi|scotland|senegal|serbia|seychelles|sierra leone|singapore|slovakia|slovenia|solomon islands|somalia|south africa|south korea|south sudan|spain|sri lanka|sudan|suriname|sweden|switzerland|syria|taiwan|tajikistan|tanzania|thailand|togo|tonga|trinidad and tobago|trinidad|tobago|tunisia|turkey|t[uü]rkiye|turkmenistan|tuvalu|uganda|ukraine|united arab emirates|united kingdom|united states(?: of america)?|uruguay|uzbekistan|vanuatu|vatican city|venezuela|vietnam|wales|yemen|zambia|zimbabwe';
  const REGION_RE = new RegExp(NB + '(?:the )?(?:' + REGIONS + ')' + NA, 'giu');
  // Places and tools that are people's names too, once the words in front say so: "my son Jordan".
  const PEOPLE_TOO = words('georgia virginia carolina jordan chad israel florence sydney austin dallas alexa claude savannah brooklyn charlotte chelsea india kenya china dominica ireland madison lourdes cairo cleveland denver houston phoenix orlando perth adelaide victoria grace treasurer jasper nevada montana dakota tennessee asia paris london siri');
  const PEOPLE_FROM = /(?:ian|ish|ese|ean|eli|ani|aqi|ist|ism)$|^(?:dutch|french|greek|thai|swiss|czech|jewish|muslim|hindu|sikh|catholic|protestant|american|mexican|german|african|moroccan|cuban|kiwi|filipino|filipina|latino|latina|asian|black|white|gay|lesbian|trans|deaf|autistic|celiac|coeliac|vegan|arab|kurdish|roman|irish|welsh|scottish|gluten|type|stage|level|grade|year|unit|room|zone|based|only|section|part|phase)$/;
  // A word just before that makes it part of a place name: "Saint John", "Lake Louise".
  const PLACE_BEFORE = /(?:^|[^\p{L}])(?:St|Ste|Saint|Sainte|Mount|Mt|Fort|Port|Lake|Cape|San|Santa|Santo|São|Los|Las|New|Prince|Lady|Hurricane|Storm|Hotel|Villa|Château|Casa)\.?[ \t]+$/u;
  // Well-known pairs that aren't a person someone is writing about.
  const NOT_A_PERSON = new Set(['louis vuitton', 'calvin klein', 'ralph lauren', 'tommy hilfiger', 'jack daniels', 'johnnie walker', 'mary kay',
    'charles schwab', 'morgan stanley', 'harry potter', 'marie curie', 'santa claus', 'santa maria', 'ben nevis', 'melba toast', 'rosetta stone',
    'jenny craig', 'paul mitchell', 'estee lauder', 'betty crocker', 'uncle sam', 'father christmas', 'captain america', 'judge judy', 'dr pepper',
    'victoria secret', 'christian dior', 'tiffany blue', 'monte carlo', 'charlotte tilbury', 'martha stewart', 'jean monnet', 'erasmus mundus']);
  const TITLE_NOT_NAME = words('pepper martens clean coffee claus who seuss strange beast bean potato scholl oetker squash bones evil mom');
  const JOB_WORDS = words('manager director engineer developer analyst accountant officer consultant designer associate specialist vice editor ' +
    'advocate advisor adviser administrator architect programmer technician executive assistant lecturer major minor training department team ' +
    'counsel superior general planet marvel obvious nature time goose teresa act wives');

  // Surnames that end in a way few ordinary words do.
  const SURNAME_END = /(?:[a-z]ski|[a-z]ska|wicz|czyk|ovi[cć]|evi[cć]|escu|o[gğ]lu|opoulos|akis|idis|iadis|adze|idze|shvili|enko|chuk|[a-z]sson|[a-z]ssen|sd[óo]ttir|kova|nová|ovna|veld|quist|qvist|gaard|aswamy|murthy|singhe|bergs?|stein|felder|mann)$/;
  const NOT_SURNAME = words('nuremberg heidelberg iceberg gutenberg frankenstein einstein bloomberg strasbourg wartenberg human german roman superman batman');
  function isSurname(low) {
    const list = window.ROSE_SURNAMES;
    if (list && (list.has(low) || low.split('-').some(function (p) { return list.has(p); }))) return true;
    return low.length > 5 && SURNAME_END.test(low) && !NOT_SURNAME.has(low);
  }
  function isFirst(low) {
    const list = window.ROSE_FIRST_NAMES;
    return !!list && (list.has(low) || (low.indexOf('-') > 0 && list.has(low.split('-')[0])));
  }
  function notAlone(low) { const list = window.ROSE_NOT_ALONE; return !!list && list.has(low); }

  // Reads a name that starts at pos. Returns { end, words: [lower case], starts, stop } or null.
  // stop = the capitalized word that ended it, if one did ("Hospital").
  // o.max: most words. o.lower: small letters count too ("olga petrenko").
  function readName(t, pos, o) {
    const out = { end: -1, words: [], starts: [], stop: '', initial: false };
    let p = pos;
    while (out.words.length < (o.max || 4)) {
      INITIAL_RE.lastIndex = p;
      let m = INITIAL_RE.exec(t), letter = 0;
      if (m) {
        letter = p + m[0].trimEnd().length - 1;
        p += m[0].length;
        SPACE_RE.lastIndex = p;
        if ((m = SPACE_RE.exec(t))) p += m[0].length;
        out.initial = true;
      }
      let q = p;
      PARTICLE_RE.lastIndex = q;
      m = PARTICLE_RE.exec(t);
      if (m && (out.words.length || out.initial || o.particle)) q += m[0].length;
      NAME_WORD_RE.lastIndex = q;
      m = NAME_WORD_RE.exec(t);
      let low;
      if (m) low = m[0].toLowerCase();
      else {
        if (!o.lower) break;
        LOWER_WORD_RE.lastIndex = q;
        m = LOWER_WORD_RE.exec(t);
        if (!m) break;
        low = m[0];
        if (common().has(low) || common().has(low.replace(/s$/, '')) || PLAIN_WORDS.has(low) || PLACE_WORDS.has(low) || (out.words.length ? !(isSurname(low) || (!isFirst(low) && !/(?:ed|ing|ly|s)$/.test(low))) : /(?:ed|ing|ly)$/.test(low) && !isFirst(low))) break;
      }
      const after = t[q + m[0].length] || '';
      if (/[\p{L}\p{N}_@]/u.test(after)) break;                       // iPhone15, ana@
      // "Sarah B. Add the rate": the initial ends the sentence, and an ordinary word starts the next one.
      if (letter && out.words.length && !PLACE_WORDS.has(low) && (common().has(low) || PLAIN_WORDS.has(low)) && !isSurname(low) && !isFirst(low) && /^[ \t]+[\p{Ll}\d]/u.test(t.slice(q + m[0].length))) { out.end = letter; break; }
      if ((PLAIN_WORDS.has(low) && !(o.cue && !out.words.length && MONTH_NAMES.has(low))) || PLACE_WORDS.has(low)) { out.stop = low; break; }
      out.starts.push(q);
      out.words.push(low);
      out.end = q + m[0].length;
      SPACE_RE.lastIndex = out.end;
      m = SPACE_RE.exec(t);
      if (!m) break;
      p = out.end + m[0].length;
    }
    if (!out.words.length) return out.stop ? { end: -1, words: [], stop: out.stop } : null;
    // "Jackson Memorial Hospital": a place word a little further on counts too.
    if (!out.stop) {
      const rest = t.slice(out.end).match(/^[ \t]+(\p{Lu}[\p{L}'’-]*)/u);
      if (rest && PLACE_WORDS.has(rest[1].toLowerCase())) out.stop = rest[1].toLowerCase();
    }
    out.start = pos;
    return out;
  }

  // Titles that always come before a person's name, and ones used in families, churches and uniforms.
  const TITLE = "(?:(?:Mr|MR|mr|Mrs|MRS|mrs|Ms|ms|Mx|Dr|DR|dr)\\.?|Miss|Judge|Justice|[Pp]rof(?:essor|\\.)?|Rev(?:erend|\\.)?|Sgt\\.?|Sergeant|Det\\.?|Detective|Lt\\.?|Capt\\.?|Cpl\\.?|Const(?:able|\\.)|Insp(?:ector|\\.)|Rabbi|Imam|Pastor|Sheikh|Shri|Smt\\.?|Sir|Dame|Eng\\.|Ing\\.|Arch\\.|Dipl\\.-Ing\\.|Adv\\.|Domnul|Doamna|Alhaj(?:i|a)|Haji(?:a|ya)|Usta(?:dh|z)|Mall?am|Mzee|Shrimati|Kumari|Datuk|Dato[’']|" +
    "[Ss]eñor(?:a|ita)?|Sr\\.|Sra\\.?|Srta\\.?|don|do[ñn]a|D[ªº.]|Herrn?|Frau|Fräulein|Mme\\.?|Mlle\\.?|Madame|Monsieur|M\\.|Ma[îi]tre|[Ss]ignor(?:a|e|ina)?|Sig\\.(?:ra|na)?|Dott\\.?(?:ssa)?|Dra\\.?|Mevrouw|Mevr\\.?|Dhr\\.?|Meneer|Senhor(?:a)?|Hr\\.?|Fru|Pani?(?=[ ]\\p{Lu}\\p{Ll}+(?:sk[ia]|cz|wicz)))";
  const TITLE_RE = new RegExp('(?<![\\p{L}\\p{N}\'’])(' + TITLE + ')[ \\t]+(?=\\p{L})', 'gu');
  const SOFT_TITLE_RE = /(?<![\p{L}\p{N}'’])(Fr\.?|Father|Sister|Brother|Mother|Officer|Captain|Colonel|Major|Lord|Lady|Hon\.?|Aunt(?:ie|y)?|Uncle|Grandma|Grandpa|Grandad|Granddad|Granny|Gran|Nana|Nan|Mama|Papa|Cousin|Skipper|Bursar|Treasurer|Trustee|Coach|Nurse|Deacon|Elder|Chief|Baby|Little|Tante|Oncle|T[íi]a|T[íi]o|Zia|Zio|Opa|Oma|aunt(?:ie|y)?|uncle|grandma|grandpa|grandad|granddad|nana|mama|cousin|sister|brother|coach|nurse|father|officer|pastor|little)[ \t]+(?=\p{Lu})/gu;
  function titledNames(t) {
    const french = (t.match(/(?<!\p{L})(?:le|la|les|est|une|des|pour|dans|avec|vous)(?!\p{L})/gu) || []).length > 3;
    const out = findAll(TITLE_RE, t, function (m) {
      const from = m.index + m[0].length;
      const title = m[1].toLowerCase().replace(/\W/g, '');
      if (title === 'ms' && /\d[ \t]*$/.test(t.slice(Math.max(0, m.index - 4), m.index))) return null; // 200 ms
      const lower = /^(?:mr|mrs|ms|dr|prof)$/.test(title);
      const r = readName(t, from, { max: 4, particle: true, lower: lower && /^\p{Ll}/u.test(t.slice(from)) });
      if (!r || !r.words.length || TITLE_NOT_NAME.has(r.words[0]) || JOB_WORDS.has(r.words[0])) return null;
      const w = r.words[0];
      if (title === 'd' && !isFirst(w)) return null; // "Vitamin D. Sunlight helps"
      if (r.stop && PLACE_WORDS.has(r.stop) && !/^(?:inc|ltd|group|co|partners|associates)$/.test(r.stop) && r.words.length < 3 && t.slice(r.end).match(/^[ \t]+\p{Lu}/u)) return null;
      // "Miss Universe", "Justice System", "Sir Yes"
      if (/^(?:miss|judge|justice|sir|dame|sergeant|detective|m)$/.test(title) && common().has(w)) return null;
      return span(t, from, r.end);
    });
    if (french) findAll(/(?<![\p{L}\p{N}'’])Me[ \t]+(?=\p{Lu}\p{Ll})/gu, t, function (m) {
      const r = readName(t, m.index + m[0].length, { max: 3 });
      return r && r.words.length && !common().has(r.words[0]) ? span(t, m.index + m[0].length, r.end) : null;
    }).forEach(function (f) { out.push(f); });
    // Japanese, Chinese and Korean names before an honorific: 田中様, 王先生, 김민준 씨.
    return out.concat(
      findAll(/[\p{sc=Han}]{2,4}(?=[ 　]?(?:様|さま|さん|氏|殿|先生|女士|小姐))/gu, t),
      findAll(/[\p{sc=Hangul}]{2,4}(?=[ ]?(?:씨|님)(?![\p{sc=Hangul}]))/gu, t),
      findAll(/(?:株式会社|有限会社)[\p{sc=Han}\p{sc=Katakana}\p{sc=Hiragana}ー]{2,20}|[\p{sc=Han}\p{sc=Katakana}ー]{2,20}(?:株式会社|有限会社)/gu, t));
  }

  const SELF_RE = /(?<![\p{L}\p{N}])(?:(?:my|her|his|their|the) (?:full |legal |first |last |maiden )?names?(?:[’']?s| is| are| was|:)|(?<!by )name[ \t]*:|je m[’']appelle|me llamo|mi nombre es|ich hei(?:ß|ss)e|mein name ist|mi chiamo|il mio nome è|o meu nome é|meu nome é|me chamo|chamo-me|ik heet|mijn naam is|jag heter|jeg heter|nazywam si[eę]|signed(?: by)?[,:]?|sign (?:it|this|off|as|from)(?: as| from| off)?(?=[ \t]+\p{L}{3})|née|geborene?|(?:written|sung|performed|composed|drawn|designed|photographed|lyrics|vocals|produced|prepared|reviewed|approved|inspected) by|sincerely,|(?:named|call me)(?=[ \t]+\p{L}))(?![\p{L}\p{M}\p{N}])[ \t]*\n?[ \t]*(?=\p{L})/giu;
  const IAM_RE = /(?<![\p{L}\p{N}])(i[’']?m|i am|this is|it[’']?s|it is|je suis|ich bin|contact(?: person)? is(?: me,?)?)[ \t]+(?=\p{L})/giu;
  const RELATION = 'friend|brother|sister|mom|mum|mother|dad|father|son|daughter|husband|wife|partner|ex|boyfriend|girlfriend|fianc[ée]e?|niece|nephew|cousin|aunt|auntie|uncle|grandma|grandpa|grandmother|grandfather|grandson|granddaughter|grandchildren|grandbab(?:y|ies)|stepson|stepdaughter|twins|kids?|child|children|baby|neighbou?r|roommate|flatmate|colleague|coworker|co-worker|boss|manager|mgr|supervisor|assistant|secretary|client|customer|patient|tenant|landlord|landlady|student|pupil|teacher|tutor|coach|doctor|nurse|therapist|lawyer|attorney|solicitor|accountant|agent|driver|inventor|buyer|seller|vendor|guest|applicant|candidate|employee|investor|contact|rep|requester|officer|witness|defendant|plaintiff|complainant|claimant|insured|beneficiary|heir|executor|nanny|babysitter|sitter|owner|sponsor|porter|principal|florist|carer|caregiver|trustee|spouse|mate|pal|man|woman|guy|girl|boy|lady|crush|participant(?: \\d+)?|p\\d{1,2}|skipper|guard|bursar|treasurer|chair(?:man|woman|person)|trustee|pilot|appraiser|debtor|deponent|guardian|dealer|supplier|holder|translator|surveyor|inspector|foreman|pastor|vicar|priest|caretaker|cleaner|editor|author|illustrator|composer|producer|sponsor|interpreter|midwife|dentist|vet|surgeon|physio|dog|cat|puppy|kitten|horse';
  const RELATION_RE = new RegExp('(?<![\\p{L}\\p{N}])(?:' + RELATION + ')(?:[’\']?s name)?(?:[ \\t]+(?:is|was|are|named|called)(?![\\p{L}]))?(?:(?<=mother|father|son|daughter|parent) of)?(?:[ \\t]*[,:(])?[ \\t]+(?=\\p{L})', 'giu');
  const GREET_RE = /(?<![\p{L}\p{N}])(?:dear|hi|hello|hey|hola|bonjour|liebe[r]?|caro|cara|beste|querid[oa]|thanks,?|thank you,?|cheers,?|regards,|love,|best,|tell|told|remind(?:ed)?|ask(?:ed)?|text(?:ed)?|invit(?:e|ed)|thank(?:ed)?|meet|met|named|call|called|ring|rang|phone|phoned|email|emailed|message|messaged)(?![\p{L}\p{M}\p{N}])[ \t]*\n?[ \t]*(?=\p{Lu}\p{Ll})/giu;
  const LOWER_NAME_RE = /(?<![\p{L}\p{N}_'’@./-])(\p{Ll}[\p{Ll}\p{M}]{2,}(?:-\p{Ll}{2,})?)(?=[ \t]+\p{Ll}{2}|,[ \t]*\d{2}(?!\d))/gu;
  const LOWER_BEFORE = /(?:^|[^\p{L}])(?:to|with|from|for|tell|told|ask|asked|dear|hi|hey|hello|thanks|met|call|called|email|text|and)[ \t]+$/iu;
  const LIST_RE = /(?<![\p{L}\p{N}])(?:staff|students?|pupils|attendees|attending|participants|players|team|guests?|members|kids|children|heirs|witnesses|names|people|present|cc|travell?ers|passengers|patients|clients|employees|tenants|candidates|beneficiaries|parents|crew|volunteers|invitees|pasaportes|positions|include[sd]?|including|survived by(?: (?:her|his|their))?)(?![\p{L}\p{M}\p{N}])(?:[^.:;\n]{0,30}:|[ \t]*(?:are|is|were))?[ \t]*\n?[ \t]*(?:[-*•\d.)]{1,3}[ \t]*)?(?=\p{Lu}\p{Ll})/giu;
  const EMAIL_RE = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,5}\.[A-Za-z]{2,24}(?![A-Za-z0-9])/g;
  const LEGAL_END = '(?:(?:Pty|Pte|Pvt|Private|Co|Sdn)\\.?,?[ ](?:Ltd|Limited|Bhd)|Ltd|LTD|Limited|Inc|INC|Incorporated|L\\.?L\\.?C|L\\.?L\\.?P|PLC|plc|P\\.C|Corp(?:oration)?|Pty|Pte|Bhd|Co|GmbH(?: & Co\\.? KG)?|gGmbH|mbH|KGaA|KG|OHG|GbR|UG|e\\.K|e\\.V|AG|SE|S\\.?[àa]?\\.?r\\.?l|SARL|SASU?|EURL|SCEA|SCI|SNC|S\\.A\\.S|S\\.A\\. de C\\.V|S\\. de R\\.L|S\\.A|SA|S\\.?p\\.?A|S\\.?L\\.?U?|B\\.?V|N\\.?V|V\\.?O\\.?F|A\\/S|ApS|AS|ASA|AB|HB|Oy(?:j|[ ]Ab)?|OÜ|SIA|UAB|EOOD|OOD|EAD|Sp\\. ?z ?o\\.? ?o|S\\.K\\.A|s\\.r\\.o|a\\.s|d\\.o\\.o|Kft|Zrt|Nyrt|Bt|S\\.?R\\.?L|Ltda|EIRELI|K\\.K|JSC|OJSC|A\\.Ş|Lda)';
  // One word of a company's name: not a legal ending ("Weber GmbH and Nordvin AB" is two), and no full stop inside a sentence.
  const FIRM_WORD = "(?!(?:GmbH|Ltd|Limited|Inc|LLC|LLP|PLC|AB|AS|Oy|Corp|EOOD)(?![\\p{L}\\p{N}]))" + dotted("\\p{L}\\p{N}'’&-");
  const COMPANY_RE = new RegExp('(?<![\\p{L}\\p{N}])((?:(?:' + FIRM_WORD + '|&|\\+|and|und|et|y|e|og|och|of|de|del|della|du|do|da|dos|the)[ \\t]+){0,5}' + FIRM_WORD + '(?:[ \\t]+\\d{1,4})?,?[ \\t]+)(?:' + LEGAL_END + '|Foundation|Holdings|Associates|Logistics|Consulting|Labs|Enterprises|Industries|Shipping|Trading|Contracting|Hauling)(?![\\p{L}\\p{N}])\\.?', 'gu');
  // The kind of company first: SCEA Château Verdier, PT Nusantara Jaya, OOO Romashka.
  const COMPANY_FIRST_RE = /(?<![\p{L}\p{N}])(?:SCEA|SCI|SARL|SAS|EURL|SNC|PT|OOO|ООО|TOO|Firma|Kancelaria|Taller|Maglificio|Trattoria|Cervejaria|Tasca|Boulangerie|Galerie)[ ]+(?:(?:do|da|de|du|des|del|della|la|le|dos)[ ])?\p{Lu}[\p{L}'’&-]*(?:[ ](?:(?:et|y|e|&|de|du|del|della|do|da)[ ])?\p{Lu}[\p{L}'’&-]*){0,3}/gu;
  // "vendor is Cloudpeak Systems", "our supplier, Hollins & Vane", "works at Haukeland hospital", "I go to Westside High".
  const ORG = '(' + NAME_PART + '(?:[ ](?:(?:&|\\+|and|of|de|du|del|do|da|the)[ ])?' + NAME_PART + '){0,5}(?:[ ](?:hospital|clinic|school|depot|warehouse|care home|nursing home|college|quarry|farm|bakery|salon|pharmacy))?)';
  const ORG_CUE_RE = new RegExp('(?<![\\p{L}\\p{N}])(?:(?:[Mm]y|[Oo]ur|[Tt]he|[Hh]is|[Hh]er|[Aa]) )?(?:[Vv]endor|[Ss]upplier|[Cc]arrier|[Cc]lient|[Ee]mployer|[Cc]ompany|[Ff]irm|[Pp]ublisher|[Ii]nsurer|[Ll]ender|[Aa]gency|[Cc]ontractor|[Bb]uyer|[Dd]ealer|[Oo]wner|[Dd]istributor|[Mm]anufacturer|[Cc]harity|[Ss]chool|[Cc]lub|[Cc]are home|[Nn]ursing home|[Hh]ospice|[Pp]ractice|[Gg]ym|[Nn]ursery|[Rr]estaurant|[Ss]hop|[Ss]alon)(?:[ ](?:is|was|called|named)|:|,)?[ ]+' + ORG, 'gu');
  const ORG_AT_RE = new RegExp('(?<![\\p{L}\\p{N}])(?:[Gg]o(?:es)? to|[Aa]ttend(?:s|ed|ing)?|[Ss]tud(?:y|ies|ied|ying) at|[Ww]ork(?:s|ed|ing)? (?:at|for)|[Ee]mployed (?:at|by)|[Tt]each(?:es)? at|[Ee]nrol?led (?:at|in)|(?:grade|class|student|pupil|nurse|teacher|driver|patient|manager|caregiver|carer|cook|chef|guard|buyer|contact|[A-Z]\\p{Ll}+) (?:at|of|for))[ ]+' + ORG, 'gu');
  const BUSINESS_RE = /(?<![\p{L}\p{N}'’-])((?:\p{Lu}[\p{L}'’&-]+[ ]){1,3})(?:Systems|Solutions|Technologies|Freight|Quarry|Depot|Shipping|Motors|Plumbing|Roofing|Haulage|Bakery|Gallery|Winery|Brewery|Dental|Realty|Properties|Contracting|Textiles|Ceramics|Mutual|Insurance|Pharmacy|Salon|Florists?|Feed|Foods|Farms)(?![\p{L}\p{N}])/gu;
  const ORG_WORDS_RE = /(?<![\p{L}\p{N}'’&-])((?:(?:St\.?|\p{Lu}[\p{L}'’-]+)[ ]){1,4})(?:Bakehouse|Joinery|Carpentry|Upholstery|Brewing|Couriers|Butchers|Tailors|Roofers|Timber|Interiors|Catering|Veterinary(?: Clinic| Practice)?|Vets|Care Home|Nursing Home|Care Centre|Medical Centre|Dental Practice|Law Practice|Hospice|Hospital|Infirmary|Surgery|Grammar(?: School)?|Primary(?: School)?|Infants(?: School)?|Academy)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}'’&-])((?:\p{Lu}[\p{L}'’-]+[ ]){1,3})(?:&|and)[ ](?:Co|Sons|Daughters|Partners)(?![\p{L}\p{N}])/gu;
  const TOWN_RE = /(?<!\p{L})(?:(?:i|he|she|we|they|who|mum|mom|dad|\p{L}+) (?:still )?(?:lives?|lived|grew up)|living|moving|moved|moves) (?:just outside|outside|near|in|to)[ ](\p{Lu}\p{Ll}[\p{L}'’-]{2,30})(?![\p{L}\p{N}]|[.][\p{L}\d]|[ ]\d)/gu;
  const NOT_BUSINESS = words('operating nervous embedded expert solar immune file linux unix legacy distributed complex cloud smart health travel home auto life car pet whole frozen fast organic canned sea junk baby group term title crop flood liability dell');
  const ORG_KIND = words('systems solutions technologies software group partners bank gallery galerie school elementary primary secondary high academy college hospital clinic home depot warehouse quarry farm feed bakery salon pharmacy studio studios restaurant cafe café bistro store stores shop club church parish society trust agency services industries manufacturing construction builders hauling trucking transport freight foods mutual insurance credit press books dental veterinary house lodge manor centre center plaza');
  // A name for something private: "Project Falak", "working title 'Salt Water Gold'", "code name Bluebird", "her manuscript 'The Salt Orchard'".
  const PROJECT_RE = /(?<![\p{L}\p{N}])(?:[Pp]roject|[Oo]peration|[Cc]ode ?-?name(?:d)?(?: is|:)?|[Vv]essel|MV|M\/V|MT|[Yy]acht)[ ]+["“'‘]?(\p{Lu}[\p{L}\p{N}'’-]+(?:[ ]\p{Lu}[\p{L}\p{N}'’-]+){0,2})/gu;
  const TITLED_WORK_RE = /(?<![\p{L}\p{N}])(?:manuscript|working title|unreleased (?:song|track|album|game)|draft novel|unpublished (?:novel|book|paper|story))(?: is|:|,| called| titled)?[ ]+["“'‘](\p{Lu}[^"”'’\n]{2,60})["”'’]/giu;

  const SMALL_TELL_RE = /(?<![\p{L}\p{N}'’-])(?:(?:tell|remind|ask) (\p{Ll}{4,})(?= (?:the|that|we|to|it|it's|it’s|about|his|her|he|she|i|i'm|i’m|if|when|not to|and let|for me)(?!\p{L}))|let (\p{Ll}{4,})(?= know(?!\p{L}))|(?:my|his|her) (?:cousin|brother|sister|son|daughter|nephew|niece|uncle|aunt|auntie|friend|husband|wife|boyfriend|girlfriend) (\p{Ll}{4,})(?=[’']s |[ ]*(?:[.,;!?)\n]|$)| (?:is|was|has|had|will|said|says|and|can|wants|needs|lives|works|got|asked|told)(?!\p{L})))/gu;
  const SMALL_PAIR_RE = /(?<![\p{L}\p{N}'’-])(?:write|email|reply|speak|spoke|talk|talked|letter|message|note) (?:to|with|for|from) (\p{Ll}{4,})[ ](\p{Ll}{4,})(?=[ ]*(?:[.,;!?)\n]|$)| (?:and|about|to|at|from|saying|that|for|on)(?!\p{L}))/gu;
  // Words after "tell", "let" and "my brother" that aren't in the list of everyday words and aren't names.
  const NOT_CALLED = words('payroll reception facilities housekeeping parking abroad overseas upstairs downstairs alone asleep awake sober twice once disk json chrome folks yall dogs cats grandpa everybody somebody anybody nobody whoever mankind humanity future past local remote global daily weekly monthly vendor tenant landlord council upset angry furious pregnant single married divorced autistic anyway though tonight whom whose sensor vector editor monitor processor legal finance sales marketing');

  /* Guessed names. Shield asks before hiding these. In order: a known first name and what follows it;
     an unknown word with a known kind of surname; words after "my name is", "my sister", "client";
     lists after "Staff:"; a name joined to another with "and"; a name that matches an email address
     in the same message; a signature on the last line. */
  function guessNames(t, o) {
    const first = window.ROSE_FIRST_NAMES;
    if (!first || !first.size) return [];
    const notNames = new Set((o.notNames || []).map(function (s) { return String(s).replace(/\s+/g, ' ').trim().toLowerCase(); }));
    const out = [];
    const taken = new Set();
    const regions = findAll(REGION_RE, t);
    function add(start, end, sure) {
      while (end > start && /[ \t]/.test(t[end - 1])) end--;
      const text = t.slice(start, end);
      if (end - start < 2 || taken.has(start + ':' + end)) return;
      const low = text.replace(/\s+/g, ' ').toLowerCase();
      if (notNames.has(low) || NOT_A_PERSON.has(low.replace(/[’']s?/g, '')) || midWord(t, start) || midWord(t, end)) return;
      if (!sure && regions.some(function (r) { return r.start <= start && end <= r.end; })) return;
      taken.add(start + ':' + end);
      out.push(span(t, start, end));
    }
    // Could this word be somebody's name, when what's around it says so?
    function couldBe(low, raw) {
      return low.length > 1 && !common().has(low) && !PLAIN_WORDS.has(low) && !PLACE_WORDS.has(low) && !NOT_PEOPLE.has(low) && !JOB_WORDS.has(low) &&
        !(PEOPLE_FROM.test(low) && !isFirst(low) && !isSurname(low)) && raw !== raw.toUpperCase();
    }
    const placeNext = function (r) { return !!r.stop && PLACE_WORDS.has(r.stop); };

    // 1 and 2: every capitalized word that starts a name.
    const wordRe = /(?<![\p{L}\p{N}_'’.@/-]|\p{Lu}\.[ ])(?!Mia (?:mogli|madr|mamm|figli|sorell|nonn|zia|cugin|car|cas|vit|suocer|nipot|amic|compagn))\p{Lu}[\p{Ll}\p{M}][\p{L}\p{M}'’-]*/gu;
    let m;
    while ((m = wordRe.exec(t))) {
      const r = readName(t, m.index, { max: 5 });
      if (!r || !r.words.length) continue;
      const w = r.words[0];
      const known = isFirst(w) || (PEOPLE_TOO.has(w) && !!r.words[1] && isSurname(r.words[1]));
      if (!known && (common().has(w) || !r.words[1])) continue;
      const before = t.slice(Math.max(0, m.index - 14), m.index);
      if (PLACE_BEFORE.test(before)) { wordRe.lastIndex = r.end; continue; }
      if (r.words.length > 1) {
        const second = r.words[1];
        if (known ? !(notAlone(w) && common().has(second) && !isSurname(second)) && !NOT_PEOPLE.has(second) && (!NOT_PEOPLE.has(w) || isSurname(second) || second === 'lee' || (isFirst(second) && !notAlone(second)))
          : !NOT_PEOPLE.has(w) && !JOB_WORDS.has(w) && !PEOPLE_FROM.test(w) && !common().has(second) && (isSurname(second) || (r.words[2] && isSurname(r.words[2])))) {
          // "Jackson Memorial Hospital", "Kelly Smith Street": a place.
          if (placeNext(r)) { wordRe.lastIndex = r.end; continue; }
          add(m.index, r.end);
          wordRe.lastIndex = r.end;
          continue;
        }
        if (!known) continue;
      }
      // 3: a well-known first name by itself.
      if (known && w.length > 2 && !notAlone(w) && !NOT_PEOPLE.has(w) && !common().has(w) && (r.words.length > 1 || !placeNext(r)) &&
          !/^[ \t]+(?:\d{1,2}(?![\d:])|\d{1,3}:\d{1,3}[-–,;]|[IVX]{1,4}(?![\p{L}]))/u.test(t.slice(r.starts[0] + w.length, r.starts[0] + w.length + 9))) {
        const end = r.words.length < 2 ? r.end : r.starts[0] + w.length;
        // Keegan P.
        // Kavya N, too. Not "Maria I think" or "gave Maria A grades".
        const initial = t.slice(end).match(/^[ ]\p{Lu}\.(?=[ ]\p{Ll}|[ ]?[,;)]|\s*$)|^[ ](?:[B-HJ-Z](?=[ ]\p{Ll}|[ ]?[,;.)’']|\s*$)|A(?=[ ](?:and|is|was|has|will)(?!\p{L})|[ ]?[,;.)]|\s*$))/u);
        if (!/^\.(?:com|org|net|io|js|py)\b/.test(t.slice(end, end + 5))) add(m.index, end + (initial ? initial[0].length : 0));
        wordRe.lastIndex = end;
      }
    }
    // SARAH CHEN
    findAll(/(?<![\p{L}\p{N}_-])(\p{Lu}{3,})[ \t]+(\p{Lu}{2,})(?![\p{L}\p{N}_-])/gu, t, function (x) {
      const a = x[1].toLowerCase(), b = x[2].toLowerCase();
      return first.has(a) && !notAlone(a) && (isSurname(b) || couldBe(b, 'x')) ? add(x.index, x.index + x[0].length) : null;
    });

    // Words that say a name is next.
    function after(re, how) {
      re.lastIndex = 0;
      let c;
      while ((c = re.exec(t))) {
        const from = c.index + c[0].length;
        const lower = /^\p{Ll}/u.test(t.slice(from, from + 2));
        const r = readName(t, from, { max: 5, lower: lower, cue: !lower });
        if (!r || !r.words.length) continue;
        const w = r.words[0];
        if (MONTH_NAMES.has(w)) { if (how !== 'greet' && (r.words.length > 1 || how === 'self' || /[ \t]$/.test(c[0]) && how === 'relation')) add(from, r.end); continue; }
        const raw = t.slice(r.starts[0], r.starts[0] + w.length);
        if (placeNext(r) && r.words.length < 2) continue;
        // "My daughter Sydney", "my name is Georgia": a place's name, but a person here.
        if (how !== 'greet' && PEOPLE_TOO.has(w) && r.words.length < 3 && /(?:^|[^\p{L}])(?:my|her|his|our|their|me)[ \t]/iu.test(t.slice(Math.max(0, c.index - 24), from))) { add(from, r.end, true); re.lastIndex = r.end; continue; }
        const known = isFirst(w);
        if (!known && NOT_CALLED.has(w)) continue; // "Email Marketing", "Call Reception"
        if (!couldBe(w, raw) && !(known && notAlone(w) && !NOT_PEOPLE.has(w) && !lower && !common().has(w)) && !(known && how === 'self' && !lower && !NOT_PEOPLE.has(w))) continue;
        if (lower && how !== 'self' && !(known && !notAlone(w) && !LOWER_WORDS.has(w))) {
          const kin = known && how === 'relation' && /^(?:brother|sister|son|daughter|husband|wife|cousin|nephew|niece|grandson|granddaughter|boyfriend|girlfriend|roommate|flatmate|stepson|stepdaughter|friend)[ \t]+$/i.test(c[0]) && /(?:^|[^\p{L}])(?:my|her|his|our)[ \t]+(?:\p{Ll}+[ \t]+)?$/iu.test(t.slice(Math.max(0, c.index - 20), c.index));
          // "driver was kev pritchard, he said": two words nobody uses for anything else.
          const pair = r.words.length === 2 && (isFirst(w) || isSurname(r.words[1])) && !common().has(w) && !PLAIN_WORDS.has(w) && w.length > 2;
          // "my son tobi (4)"
          const aged = how === 'relation' && r.words.length === 1 && /^,?[ ]\(?\d{1,2}[,)]/.test(t.slice(r.end, r.end + 6)) && !common().has(w) && !PLAIN_WORDS.has(w);
          if (!kin && !pair && !aged) continue;
        }
        // "named", "call me" and "P12" come before ordinary words too.
        if (!known && (/^p\d/i.test(c[0]) || (lower && /^(?:named|call me|signed)/i.test(c[0])))) continue;
        let end = r.end;
        // In small letters, the second word has to look like a surname or end the phrase.
        if (lower && r.words.length > 1) {
          const last = r.words.length - 1;
          if (!isSurname(r.words[last]) && !/^[ \t]*(?:[.,;:()\n]|$|(?:and|from|at|is|was|in|who|for)(?!\p{L}))/u.test(t.slice(end, end + 8))) end = r.starts[0] + w.length;
        }
        add(from, end);
        re.lastIndex = end;
      }
    }
    after(SELF_RE, 'self');
    after(RELATION_RE, 'relation');
    after(GREET_RE, 'greet');
    IAM_RE.lastIndex = 0;
    let c;
    while ((c = IAM_RE.exec(t))) {
      const from = c.index + c[0].length;
      const lower = /^\p{Ll}/u.test(t.slice(from, from + 2));
      const r = readName(t, from, { max: 5, lower: lower });
      if (!r || !r.words.length || placeNext(r) && r.words.length < 2) continue;
      const w = r.words[0];
      const known = isFirst(w);
      const me = /^(?:i|contact)/i.test(c[1]) && !/^it/i.test(c[1]);
      if (NOT_PEOPLE.has(w) || (lower && (!known || ((notAlone(w) || LOWER_WORDS.has(w)) && r.words.length < 2)))) continue;
      if (!known && !(me && couldBe(w, t.slice(from, from + w.length)))) continue;
      if (common().has(w) && lower) continue;
      let end = r.end;
      if (lower && r.words.length > 1 && !isSurname(r.words[r.words.length - 1]) && !/^[ \t]*(?:[.,;:()\n]|$|(?:and|from|at)(?!\p{L}))/u.test(t.slice(end, end + 6))) end = r.starts[0] + w.length;
      add(from, end);
    }
    // Small letters, and a name nobody has listed: "tell devraj the shift moved", "let petra know",
    // "my cousin zuberi said". The words around it say it's a person, and the word itself is no everyday one.
    function oddWord(w) {
      return w.length > 3 && !common().has(w) && !common().has(w.replace(/s$/, '')) && !PLAIN_WORDS.has(w) && !PLACE_WORDS.has(w) && !NOT_PEOPLE.has(w) && !JOB_WORDS.has(w) && !LOWER_WORDS.has(w) && !NOT_CALLED.has(w) &&
        (isFirst(w) || !/(?:ed|ing|ly|s|tion|sion|ment|ness|ity|ance|ence|ship|ware|ers?|ors?|ists?|able|ible|ful|less|ive|ous|ical|ice|age)$/.test(w));
    }
    findAll(SMALL_TELL_RE, t, function (x) { const w = x[1] || x[2] || x[3]; if (oddWord(w)) add(x.index + x[0].lastIndexOf(w), x.index + x[0].lastIndexOf(w) + w.length); });
    findAll(SMALL_PAIR_RE, t, function (x) {
      if (((oddWord(x[1]) || (/or$/.test(x[1]) && oddWord(x[1] + 'a'))) && oddWord(x[2])) || (isSurname(x[2]) && !common().has(x[1]) && !PLAIN_WORDS.has(x[1]) && !NOT_CALLED.has(x[1]))) { const at = x.index + x[0].lastIndexOf(x[1] + x[0].slice(x[0].lastIndexOf(x[1]) + x[1].length)); add(at, at + x[0].slice(at - x.index).length); }
    });
    // Per Solvang, Odd Myhre: a first name that is an everyday word, in the middle of a sentence.
    findAll(/(?<=[\p{Ll},][ ])(?:Per|Odd|Dag|Bo|Even|Joy|Hope|Grace|Will|Mark)[ ](\p{Lu}\p{Ll}[\p{L}’'-]{2,30})(?![\p{L}\p{N}])/gu, t, function (x) { const w = x[1].toLowerCase(); if (couldBe(w, x[1])) add(x.index, x.index + x[0].length); });
    // The parts of every email address: "ingrid.solheim@example.no" says ingrid and solheim.
    const plainLetters = function (s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’-]/g, ''); };
    const emailParts = new Set();
    findAll(EMAIL_RE, t, function (x) { x[0].split('@')[0].toLowerCase().split(/[^a-z]+/).forEach(function (p) { if (p.length > 3) emailParts.add(p); }); });
    // sandra whitfield, "with priya", "jonas, 58"
    LOWER_NAME_RE.lastIndex = 0;
    while ((m = LOWER_NAME_RE.exec(t))) {
      const w = m[1];
      if (!isFirst(w) || notAlone(w) || LOWER_WORDS.has(w) || common().has(w) || w.length < 4) continue;
      const before = t.slice(Math.max(0, m.index - 12), m.index);
      if (PLACE_BEFORE.test(before) || /(?:san|santa|st|los|port|lake)\.?[ \t]+$/i.test(before)) continue;
      const rest = t.slice(m.index + w.length);
      const next = rest.match(/^[ \t]+(\p{Ll}[\p{Ll}\p{M}'’-]+)(?![\p{L}\p{N}])/u);
      const title = /(?:^|[^\p{L}])(?:pastor|deacon|coach|nurse|driver|officer|father|sister|brother|uncle|aunt|auntie|captain|mr|mrs|ms|dr)\.?[ \t]+$/iu.test(before);
      const joined = rest.match(/^((?:[ \t]+\p{Ll}[\p{Ll}\p{M}'’-]*){1,3})(?![\p{L}\p{N}@])/u);
      const inEmail = joined && joined[1].trim().split(/[ \t]+/).map(function (x, i, a) { return a.slice(0, i + 1); }).reverse().find(function (a) { const s = plainLetters(a.join('')); return s.length > 3 && emailParts.has(s); });
      if (inEmail) add(m.index, m.index + w.length + rest.match(new RegExp('^(?:[ \\t]+[^ \\t]+){' + inEmail.length + '}'))[0].length);
      else if (next && (isSurname(next[1]) || (title && !common().has(next[1]) && !PLAIN_WORDS.has(next[1]) && !/(?:ed|ing|ly|s)$/.test(next[1])))) add(m.index, m.index + w.length + next[0].length);
      else if (/^,[ \t]*\d{2}(?!\d)/.test(rest) || LOWER_BEFORE.test(before)) add(m.index, m.index + w.length);
    }
    // Staff: Javier Montoya, Destiny, Luis Archuleta and Mo.
    LIST_RE.lastIndex = 0;
    while ((c = LIST_RE.exec(t))) {
      let p = c.index + c[0].length;
      const list = [];
      for (let i = 0; i < 60; i++) {
        const r = readName(t, p, { max: 3 });
        if (!r || !r.words.length || placeNext(r) || !(couldBe(r.words[0], t.slice(r.starts[0], r.starts[0] + r.words[0].length)) || (isFirst(r.words[0]) && !NOT_PEOPLE.has(r.words[0]) && !PLAIN_WORDS.has(r.words[0])))) break;
        list.push([p, r.end]);
        const sep = t.slice(r.end, r.end + 90).match(/^(?:[ \t]*\([^()\n]{0,60}\))?(?:[ \t]*(?:[,;&/]|(?:and|y|et|und|e)(?!\p{L}))[ \t]*(?:and |& )?|[ \t]*\n[ \t]*(?:[-*•][ \t]*|\d{1,2}[.)][ \t]*)?)(?:(?:her|his|their|our|my) (?:\p{Ll}+ )?)?(?=\p{Lu})/u);
        if (!sep) break;
        p = r.end + sep[0].length;
      }
      // One capitalized word after "including" could be anything. Two or more, or a known name, is a list of people.
      if (list.length > 1 && list.filter(function (x) { return isFirst(t.slice(x[0], x[1]).split(/[ \t]/)[0].toLowerCase()); }).length >= list.length / 3) list.forEach(function (x) { add(x[0], x[1]); });
    }
    // Names spelled out in an email address in the same message: ingrid.solheim@example.no
    const parts = new Set();
    findAll(EMAIL_RE, t, function (x) {
      x[0].split('@')[0].toLowerCase().split(/[^a-z]+/).forEach(function (p) { if (p.length > 3 && !common().has(p) && !NOT_PEOPLE.has(p) && !PLACE_WORDS.has(p) && !JOB_WORDS.has(p)) parts.add(p); });
    });
    if (parts.size) {
      findAll(/(?<![\p{L}\p{N}_.@+-])\p{L}[\p{L}'’-]{3,30}(?![\p{L}\p{N}_@]|\.\p{L})/gu, t, function (x) {
        const w = plainLetters(x[0]);
        if (!parts.has(w) && !Array.from(parts).some(function (p) { return w.length > 4 && p.length > w.length && p.length <= w.length + 2 && (p.slice(1) === w || p.slice(0, w.length) === w); })) return;
        const caps = /^\p{Lu}/u.test(x[0]);
        const r = readName(t, x.index, { max: 3, lower: !caps });
        const lead = t.slice(Math.max(0, x.index - 40), x.index).match(caps ? /(?<![\p{L}\p{N}])(\p{Lu}[\p{Ll}'’-]+)[ \t]+$/u : /(?<![\p{L}\p{N}])(\p{Ll}{3,})[ \t]+$/u);
        const start = lead && couldBe(lead[1].toLowerCase(), 'x') && (caps || isFirst(lead[1])) ? x.index - lead[0].length : x.index;
        add(start, r && r.words.length ? r.end : x.index + x[0].length);
      });
    }
    const unknown = function (w) { const low = w.toLowerCase(); return couldBe(low, w) && low.length > 2; };
    // D. Pryce, J.R. Okafor
    findAll(/(?<![\p{L}\p{N}.])((?:\p{Lu}\.[ ]?){1,3})(\p{Lu}[\p{Ll}\p{M}][\p{L}\p{M}'’-]+)(?![\p{L}\p{N}])/gu, t, function (x) {
      if (/^(?:U\.\s?[SK]|E\.\s?U|N\.\s?Y|L\.\s?A|D\.\s?C|P\.\s?O|B\.\s?C|A\.\s?D|P\.\s?S|N\.\s?B)\./.test(x[1]) || !unknown(x[2])) return;
      if (/(?:plan|vitamin|grade|type|option|section|team|group|figure|appendix|part|class|hepatitis|exhibit|schedule|block|unit|zone|level|step|page|M|MM|Sra?|Dra?)\.?[ ]$/i.test(t.slice(Math.max(0, x.index - 12), x.index))) return;
      add(x.index, x.index + x[0].length);
    });
    // Shanique 'Niki' Brown
    findAll(/(?<![\p{L}\p{N}])(\p{Lu}[\p{L}\p{M}’-]{1,40})[ ]["“'‘(]\p{Lu}\p{Ll}[\p{L}\p{M}. -]{0,20}["”'’)][ ](\p{Lu}[\p{L}\p{M}’-]{1,40})(?![\p{L}\p{N}])/gu, t, function (x) {
      if ((unknown(x[1]) || isFirst(x[1].toLowerCase())) && !PLACE_WORDS.has(x[2].toLowerCase()) && !PLAIN_WORDS.has(x[2].toLowerCase())) add(x.index, x.index + x[0].length);
    });
    // "the Wimmer family", "the Okafors"
    findAll(/(?<![\p{L}\p{N}])(?:[Tt]he|[Mm]y|[Oo]ur)[ ](?:\p{Ll}+[ ])?(\p{Lu}[\p{Ll}\p{M}][\p{L}\p{M}'’-]+)[ ](?:family|household|estate|twins|brothers|sisters|kids|children)(?!\p{L})/gu, t, function (x) {
      if (!unknown(x[1]) || /^(?:royal|holy|nuclear|extended|host|foster|entire|modern|typical|average)$/i.test(x[1])) return;
      const start = x.index + x[0].lastIndexOf(x[1]);
      add(start, start + x[1].length);
    });
    // Two or three unknown words with capitals and a personal detail right after: "Ilinca Ceban, 16,", "Paweł Krajewski, p.kraj…@"
    findAll(/(?<![\p{L}\p{N}.'’-])(\p{Lu}[\p{Ll}\p{M}][\p{L}\p{M}'’-]*(?:[ ](?:(?:van|von|de|der|den|di|da|bin|al|el)[ ]){0,2}\p{Lu}[\p{L}\p{M}'’-]+){1,3})(?=,?[ ]\(?(?:\d{1,2}(?:[,;.)]|[ ](?:years?|yrs?|yo|[Mm]|[Ff])(?!\p{L}))|aged?[ ]\d|born[ ]|(?:DOB|SSN|NRIC|passport|tel|phone|cell|mobile|email)(?!\p{L})|[\w.+-]{2,40}@|\+?\d{2,4}[ )-]\d{3}|\d{3}[ -]\d{3}))/gu, t, function (x) {
      const list = x[1].split(' ').filter(function (w) { return /^\p{Lu}/u.test(w); });
      let from = 0;
      while (from < list.length && (common().has(list[from].toLowerCase()) || PLAIN_WORDS.has(list[from].toLowerCase()) || NOT_PEOPLE.has(list[from].toLowerCase()))) from++;
      const rest = list.slice(from);
      if (rest.length < 2 || !rest.every(function (w) { return unknown(w) || isFirst(w.toLowerCase()) || isSurname(w.toLowerCase()); })) return;
      const start = x.index + x[1].indexOf(rest[0]);
      add(start, x.index + x[1].length);
    });
    // Words in front that say a person is next: "sign it Murray Feldman", "skipper Terje Myklebust", "Don Wilber Quispe"
    findAll(/(?<![\p{L}\p{N}])(?:Don|Doña|contact|attn:?|c\/o|care of|signed|sign(?:ed)? off|skipper|owner is|manager is|witness)[ ]+(?=\p{Lu})/gu, t, function (x) {
      const from = x.index + x[0].length, r = readName(t, from, { max: 4 });
      if (r && r.words.length > 1 && !placeNext(r) && r.words.every(function (w) { return unknown(w) || isFirst(w); })) add(from, r.end);
    });
    // The last line, or what follows a dash at the end: the person's own name.
    const sign = t.match(/(?:^|\n[ \t]*|[.!?…][ \t]+|(?<![\p{L}\p{N}])[-–—~][ \t]*)((?:\p{Lu}[\p{L}'’.-]*|(?<=[-–—~][ \t]*)\p{Ll}{3,})(?:[ \t]+\p{Lu}[\p{L}'’-]+){0,2})[ \t]*[.!]?\s*$/u);
    if (sign && /[\n.!?…–—~-]/.test(sign[0][0])) {
      const start = t.lastIndexOf(sign[1]);
      const r = readName(t, start, { max: 3, lower: /^\p{Ll}/u.test(sign[1]) });
      if (r && r.words.length && !placeNext(r) && r.words.every(function (w) { return couldBe(w, 'x') || isFirst(w); }) && r.end === start + sign[1].length && !NOT_PEOPLE.has(r.words[0])) add(start, r.end);
    }
    // "Ingrid and little Mats", "Keiko & Tomo"
    out.slice().forEach(function (f) {
      const next = t.slice(f.end, f.end + 60).match(/^(?:,)?[ \t]*(?:and|&|y|et|und)[ \t]+(?:(?:little|his|her|my|our|baby)[ \t]+(?:\p{Ll}+[ \t]+)?)?(?=\p{Lu}\p{Ll})/u);
      if (next) {
        const from = f.end + next[0].length;
        const r = readName(t, from, { max: 3 });
        if (r && r.words.length && !placeNext(r) && couldBe(r.words[0], t.slice(from, from + r.words[0].length))) add(from, r.end);
      }
      const prev = t.slice(Math.max(0, f.start - 50), f.start).match(/(?<![\p{L}\p{N}])(\p{Lu}\p{Ll}[\p{L}'’-]*)[ \t]+(?:and|&|y|et|und)[ \t]+$/u);
      if (prev && couldBe(prev[1].toLowerCase(), prev[1])) add(f.start - prev[0].length, f.start - prev[0].length + prev[1].length);
    });
    // "Bram, Wietske and Jorrit": in a list of capitalized words with a name in it, the others are asked about.
    const people = out.slice();
    if (people.length) findAll(/(?<![\p{L}\p{N}'’-])\p{Lu}\p{Ll}[\p{L}'’-]{0,30}(?:,[ ]\p{Lu}\p{Ll}[\p{L}'’-]{0,30}){1,8},?[ ](?:and|&|y|et|und|en|og|och|e)[ ]\p{Lu}\p{Ll}[\p{L}'’-]{0,30}(?![\p{L}\p{N}]|[ ]\p{Lu})/gu, t, function (x) {
      if (!people.some(function (f) { return f.start < x.index + x[0].length && x.index < f.end; })) return;
      findAll(/\p{Lu}[\p{L}'’-]*/gu, x[0]).forEach(function (w) { if (couldBe(w.text.toLowerCase(), w.text)) add(x.index + w.start, x.index + w.end); });
    });
    // Business names that say what they are: Negev AquaTech Ltd.
    findAll(COMPANY_RE, t, function (x) {
      let start = x.index;
      const list = x[1].trim().replace(/,$/, '').split(/[ \t]+/);
      // "ON, BC, AB": a list of short codes, not a company called BC.
      if (!/\p{Ll}/u.test(x[1]) && /^\p{Lu}{2,3}\.?$/u.test(x[0].slice(x[1].length))) return;
      while (list.length && (common().has(list[0].toLowerCase()) || PLAIN_WORDS.has(list[0].toLowerCase()) || /^\p{Ll}/u.test(list[0]))) { start = t.indexOf(list[0], start) + list[0].length; list.shift(); while (/[ \t]/.test(t[start])) start++; }
      if (!list.length || NOT_PEOPLE.has(list[0].toLowerCase())) return;
      // "A Co", "Of AS": one short everyday word isn't a business.
      if (list.every(function (w) { return !/^\p{Lu}/u.test(w) || common().has(w.toLowerCase()); }) && list.length < 2) return;
      add(start, x.index + x[0].replace(/(?<=\p{Ll}{2})\.$/u, '').length);
    });
    // "Gulf Façade Systems", "Cefn Quarry": a word nobody uses for anything else, then a kind of business.
    findAll(BUSINESS_RE, t, function (x) {
      const list = x[1].trim().split(/[ ]+/);
      while (list.length && !unknown(list[0])) list.shift();
      if (!list.length || /(?:ing|ed|al|ic|ive|ous|ary|able|ity|ment|tion|sion|ware|ion|ance|ence)s?$/i.test(list[0]) || NOT_BUSINESS.has(list[0].toLowerCase())) return;
      const start = x.index + x[1].indexOf(list[0]);
      add(start, x.index + x[0].length);
    });
    // "Kestrel Bakehouse", "Sunrise Harbour Care Home", "St Aldric Hospital", "Brindle & Co.": the last words
    // say it's an organization, even when the first are everyday ones. In the middle of a sentence, or two of them.
    findAll(ORG_WORDS_RE, t, function (x) {
      const list = (x[1] || x[2]).trim().split(/[ ]+/);
      let start = x.index;
      while (list.length && (PLAIN_WORDS.has(list[0].toLowerCase()) || /^(?:The|Our|My|A|An|This|That|New|Local|Best|Good|Ask|Call|Tell|Email|Visit|Dear)$/.test(list[0]))) { start = t.indexOf(list[0], start) + list[0].length; list.shift(); while (t[start] === ' ') start++; }
      if (!list.length || NOT_PEOPLE.has(list[0].toLowerCase()) || NOT_BUSINESS.has(list[0].toLowerCase())) return;
      const first = start === 0 || /[.!?\n]\s*$/.test(t.slice(0, start));
      if (list.every(function (w) { return common().has(w.toLowerCase()); }) && (first || list.length < 2)) return;
      if (/(?:Hospital|Grammar|Primary|Infants|Academy|Surgery)$/.test(x[0]) && !/^St\.?$/.test(list[0]) && !(list.length === 1 && unknown(list[0]))) return;
      add(start, x.index + x[0].length);
    });
    // "She lives in Thornbury", "moving to Ballinrobe": a town nobody would guess from a list of cities.
    findAll(TOWN_RE, t, function (x) {
      if (!couldBe(x[1].toLowerCase(), x[1]) || /\p{Ll}\p{Lu}/u.test(x[1]) || PEOPLE_FROM.test(x[1].toLowerCase()) || /^[ ](?:Street|Road|Avenue|Lane|Park)/.test(t.slice(x.index + x[0].length))) return;
      add(x.index + x[0].length - x[1].length, x.index + x[0].length);
    });
    findAll(COMPANY_FIRST_RE, t, function (x) { add(x.index, x.index + x[0].length); });
    // A business or a place somebody works at, buys from or goes to.
    [ORG_CUE_RE, ORG_AT_RE].forEach(function (re) {
      findAll(re, t, function (x) {
        const list = x[1].split(' ').filter(function (w) { return /^\p{L}/u.test(w); });
        const low = list.map(function (w) { return w.toLowerCase().replace(/[.’']+$/, ''); });
        const kind = low.slice(1).some(function (w) { return ORG_KIND.has(w); }) || /[ ](?:&|\+)[ ]/.test(x[1]);
        if (!kind || NOT_PEOPLE.has(low[0]) && low.length < 3 && !/^(?:school|elementary|high|academy|hospital|clinic|church)/.test(low[low.length - 1])) return;
        if (low.every(function (w) { return common().has(w); })) return;
        const start = x.index + x[0].lastIndexOf(x[1]);
        add(start, start + x[1].replace(/[.]+$/, '').length);
      });
    });
    findAll(PROJECT_RE, t, function (x) {
      const list = x[1].split(' ').map(function (w) { return w.toLowerCase(); });
      const cued = !/^(?:project|operation)/i.test(x[0]);
      if (list.every(function (w) { return common().has(w) || PLAIN_WORDS.has(w) || JOB_WORDS.has(w) || PLACE_WORDS.has(w); }) && !cued) return;
      if (/^(?:gutenberg|runway|zero|euler|management|manhattan|x|board|plan|status|scope|budget|charter)$/.test(list[0]) || /^mt/i.test(x[0]) && !/IMO|vessel|tanker/.test(t)) return;
      const start = x.index + x[0].lastIndexOf(x[1]);
      add(start, start + x[1].length, true);
    });
    findAll(TITLED_WORK_RE, t, function (x) { const start = x.index + x[0].lastIndexOf(x[1]); add(start, start + x[1].length, true); });
    return out;
  }

  // Once someone's full name is being hidden, their first name or surname on its own is the same person.
  // names: [{ text, action, ask }]. Returns findings with "of", the full name they belong to.
  function nameParts(t, names, notNames) {
    const parts = new Map();
    const skip = new Set((notNames || []).map(function (s) { return String(s).trim().toLowerCase(); }));
    names.forEach(function (n) {
      const whole = n.text.trim();
      // The same name again, further on: "Destiny can't work Sundays".
      if (whole.length > 1 && !skip.has(whole.toLowerCase()) && !parts.has(whole)) parts.set(whole, { of: n, as: null, word: false });
      const list = n.text.replace(/\p{Lu}\./gu, ' ').trim().split(/\s+/);
      if (list.length < 2) return;
      if (list.some(function (w) { return PLACE_WORDS.has(w.toLowerCase()) || /\d/.test(w); })) return;
      const f = list[0].toLowerCase();
      const known = isFirst(f) || isSurname(list[list.length - 1].toLowerCase());
      // A term such as "Project Falcon" has no first name and surname.
      if (!known && list.some(function (w) { return common().has(w.toLowerCase()) || JOB_WORDS.has(w.toLowerCase()); })) return;
      let last = list.length - 1;
      while (last > 1 && /^(?:de|la|del|van|der|den|von|di|da|dos|du|el|al|bin|ter|le)$/i.test(list[last - 1])) last--;
      const surname = list.slice(last).join(' ');
      [[list[0], 'FIRST_NAME'], [surname, 'LAST_NAME'], [list[list.length - 1], 'LAST_NAME']].forEach(function (p) {
        const low = p[0].toLowerCase();
        if (p[0].length < 2 || parts.has(p[0]) || skip.has(low)) return;
        if (common().has(low) && /^\p{Ll}/u.test(p[0]) || PLAIN_WORDS.has(low)) return;
        const part = { of: n, as: p[1], word: common().has(low) || notAlone(low) };
        parts.set(p[0], part);
        const bare = p[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (bare !== p[0] && !parts.has(bare)) parts.set(bare, part);
      });
    });
    if (!parts.size) return [];
    const list = Array.from(parts.keys()).sort(function (a, b) { return b.length - a.length; });
    const out = [];
    for (let i = 0; i < list.length; i += 200) {
      const re = new RegExp('(?<![\\p{L}\\p{N}_@.-])(?:' + list.slice(i, i + 200).map(escapeRe).join('|') + ')(?![\\p{L}\\p{N}_@]|-\\p{L}|\\.\\p{Ll})', 'gu');
      findAll(re, t, function (m) {
        const p = parts.get(m[0]);
        // "Will Young" elsewhere: at the start of a sentence, Will and Young are ordinary words.
        if (p.word && /(?:^|[.!?:\n]["'“(]?)\s*$/.test(t.slice(Math.max(0, m.index - 4), m.index))) return null;
        return { start: m.index, end: m.index + m[0].length, text: m[0], of: p.as ? p.of.text : null, as: p.as, action: p.of.action, ask: p.of.ask };
      }).forEach(function (f) { out.push(f); });
    }
    return out;
  }

  // Everything Shield looks for. Higher priority wins when two findings share the same words.
  const OUT = [
    { kind: 'NAME', priority: 3, detect: function (t, o) { return listMatches(o.terms, t); } },
    { kind: 'NAME', rule: 'names', priority: 1, detect: titledNames },
    // Lowest priority: anything else found in the same words wins.
    { kind: 'NAME', rule: 'names', action: 'warn', ask: 'name', priority: 0, detect: guessNames },
    { kind: 'NAME', rule: 'names', action: 'warn', ask: 'name', priority: 0,
      detect: function (t) {
        return findAll(SOFT_TITLE_RE, t, function (m) {
          const r = readName(t, m.index + m[0].length, { max: 3 });
          const from = m.index + m[0].length, word = t.slice(from).match(/^\p{Lu}\p{Ll}+(?!\p{L})/u);
          if (word && KIN_NAMES.has(word[0].toLowerCase()) && /^(?:grand|gran|aunt|uncle|cousin|nan|sister|brother)/i.test(m[1])) return span(t, from, Math.max(from + word[0].length, r && r.end > 0 ? r.end : 0));
          if (!r || !r.words.length || common().has(r.words[0]) || JOB_WORDS.has(r.words[0]) || NOT_PEOPLE.has(r.words[0]) || PLACE_WORDS.has(r.stop)) return null;
          return NOT_A_PERSON.has((m[1] + ' ' + r.words[0]).toLowerCase()) ? null : span(t, m.index + m[0].length, r.end);
        });
      } },
    { kind: 'SECRET', rule: 'secrets', priority: 2.8, detect: secrets },
    { kind: 'IP_ADDRESS', rule: 'secrets', priority: 2.6, detect: networks },
    { kind: 'NAME', rule: 'secrets', priority: 2.2, detect: userNames },
    { kind: 'ID_NUMBER', rule: 'ids', priority: 2.2, detect: strongIds },
    // Any nine digits written right after "SIN", "SSN" or "social insurance/security number".
    { kind: 'ID_NUMBER', rule: 'ids', priority: 2.4,
      detect: function (t) {
        return findAll(/\b(?:SIN|SSN|S\.I\.N\.|social (?:insurance|security)(?: number| no\.?)?)\s*(?:[:#=]|(?:number\s+)?(?:is|was)\b)?\s*(\d{3}[ -]?\d{2,3}[ -]?\d{3,4})\b/gi, t, function (m) { return groupSpan(m, 1); });
      } },
    // Canadian Social Insurance Numbers (123 456 782): nine digits that pass the SIN check digit.
    // A SIN never starts with 0 or 8.
    { kind: 'ID_NUMBER', rule: 'ids', priority: 2,
      detect: function (t) {
        return findAll(/(?<![\d.,$€£])\b[1-79]\d{2}([ -]?)\d{3}\1\d{3}\b(?![.,]\d|[ -]\d)/g, t, function (m) {
          if (!luhn(m[0].replace(/\D/g, '')) || /000$/.test(m[0])) return null;
          return { start: m.index, end: m.index + m[0].length, text: m[0] };
        });
      } },
    { kind: 'ID_NUMBER', rule: 'ids', priority: 2.3, detect: plates },
    { kind: 'ID_NUMBER', rule: 'ids', priority: 1.7, detect: function (t) { return longCodes(t).concat(anyNumbered(t)); } },
    { kind: 'BIRTH_DATE', rule: 'ids', priority: 2.5, detect: function (t) { return findAll(BIRTH_RE, t, function (m) { return groupSpan(m, 1); }); } },
    { kind: 'CARD', rule: 'accounts', priority: 2.5,
      detect: function (t) {
        return findAll(/(?<![\d.])\b\d(?:[ -]?\d){12,18}\b(?![.,]?\d)/g, t, function (m) {
          const digits = m[0].replace(/\D/g, '');
          if (digits.length < 13 || digits.length > 19 || !/^[2-6]/.test(digits) || !luhn(digits)) return null;
          return { start: m.index, end: m.index + m[0].length, text: m[0] };
        });
      } },
    { kind: 'ACCOUNT', rule: 'accounts', priority: 2.4, detect: accounts },
    { kind: 'ACCOUNT', rule: 'accounts', priority: 1.9, detect: longDigits },
    { kind: 'CASE_NUMBER', rule: 'cases', priority: 2,
      detect: function (t) {
        return findAll(/\b\d{1,2}:\d{2}-(?:cv|cr|bk|mc|md|ap)-\d{3,6}(?:-[A-Z]{2,4})*\b/gi, t).concat(
          findAll(REF_RE, t, function (m) { return PUBLIC_REFS.has(m[1]) ? null : span(t, m.index, m.index + m[0].length); }), findAll(YEAR_REF_RE, t));
      } },
  ].concat(LABEL_GROUPS.map(function (g) {
    return { kind: g.kind, rule: g.rule, priority: g.priority || 2.1, detect: function (t) { return labelledCodes(g, t); } };
  }), [
    { kind: 'ADDRESS', rule: 'addresses', priority: 2, detect: addresses },
    { kind: 'POSTAL_CODE', rule: 'addresses', priority: 2, detect: postalCodes },
    { kind: 'PHONE', rule: 'addresses', priority: 2, detect: phones },
    { kind: 'EMAIL', rule: 'addresses', priority: 2.7, detect: function (t) { return findAll(EMAIL_RE, t); } },
    { kind: 'AMOUNT', rule: 'payments', action: 'warn', ask: 'amount', priority: 2, detect: amounts },
  ]);

  // Two findings never replace the same characters.
  // 1. A detail that contains another one is hidden whole: a listed name inside an email address hides
  //    the address, and "Sarah Chen" is hidden whole when only "Chen" is on the list.
  // 2. After that, higher priority wins, then the longer match. If the loser sticks out on one side,
  //    the part that sticks out is still hidden.
  function resolveOverlaps(findings, t) {
    const byStart = findings.slice().sort(function (a, b) { return a.start - b.start || b.end - a.end || b.priority - a.priority; });
    const gone = new Set();
    let open = [];
    byStart.forEach(function (f) {
      open = open.filter(function (k) { return k.end > f.start; });
      open.forEach(function (k) {
        if (gone.has(k) || gone.has(f) || f.end > k.end || (f.start === k.start && f.end === k.end)) return;
        if (k.action === 'hide' || f.action === 'warn') { if (k.ask !== 'name' || f.ask === 'name' || k.action === 'hide') gone.add(f); }
        else if (k.kind === 'NAME' && f.kind === 'NAME') { k.action = 'hide'; gone.add(f); }
      });
      if (!gone.has(f)) open.push(f);
    });
    const sorted = byStart.filter(function (f) { return !gone.has(f); }).sort(function (a, b) {
      return b.priority - a.priority || (b.end - b.start) - (a.end - a.start) || a.start - b.start;
    });
    const used = new Uint8Array(t.length + 1);
    const kept = [];
    sorted.forEach(function (f) {
      let start = f.start, end = f.end, hit = false;
      for (let i = start; i < end; i++) if (used[i]) { hit = true; break; }
      if (hit) {
        if (f.action !== 'hide' || f.kind === 'NAME') return;
        while (start < end && (used[start] || !/[\p{L}\p{N}]/u.test(t[start]))) start++;
        while (end > start && (used[end - 1] || !/[\p{L}\p{N}]/u.test(t[end - 1]))) end--;
        for (let i = start; i < end; i++) if (used[i]) return;
        if (t.slice(start, end).replace(/[^\p{L}\p{N}]/gu, '').length < 3) return;
        f = Object.assign({}, f, { start: start, end: end, text: t.slice(start, end) });
      }
      used.fill(1, start, end);
      kept.push(f);
    });
    return kept.sort(function (a, b) { return a.start - b.start; });
  }

  /* ---------- Vault: placeholders in, real details out (in this tab's memory only) ---------- */

  const PLACEHOLDER_RE = /\[\s*([A-Z][A-Z_]*?)_(\d+)\s*\]|\b([A-Z]+(?:_[A-Z]+)*)_(\d+)\b/g;

  function Vault() { this.clear(); }
  Vault.prototype.clear = function () { this.byKey = new Map(); this.byPlaceholder = new Map(); this.counters = {}; this.own = new Set(); };
  // The exact spelling is part of the key, so putting details back gives the exact words you typed.
  Vault.prototype.key = function (kind, value) { return kind + '\u0000' + String(value).trim(); };
  // Has this detail been hidden before, in any mix of capital and small letters?
  Vault.prototype.knows = function (kind, value) {
    const low = String(value).trim().replace(/\s+/g, ' ').toLowerCase();
    return this.byKey.has(this.key(kind, value)) ||
      this.entries().some(function (e) { return e.kind === kind && e.value.replace(/\s+/g, ' ').toLowerCase() === low; });
  };
  // part: { of: the full name, as: 'FIRST_NAME' | 'LAST_NAME' }. "Sarah" after "Sarah Chen" ([NAME_1])
  // becomes [FIRST_NAME_1]: the AI can tell it's the same person, and "Sarah" is what comes back.
  Vault.prototype.placeholderFor = function (kind, value, part) {
    const k = this.key(kind, value);
    if (this.byKey.has(k)) return this.byKey.get(k);
    let ph = null;
    if (part && part.of) {
      const n = (this.placeholderFor(kind, part.of).match(/^\[NAME_(\d+)\]$/) || [])[1];
      if (n && !this.byPlaceholder.has('[' + part.as + '_' + n + ']')) ph = '[' + part.as + '_' + n + ']';
    }
    if (!ph) {
      this.counters[kind] = (this.counters[kind] || 0) + 1;
      ph = '[' + kind + '_' + this.counters[kind] + ']';
    }
    this.byKey.set(k, ph);
    this.byPlaceholder.set(ph, { kind: kind, value: String(value).trim() });
    return ph;
  };
  Vault.prototype.entries = function () {
    return Array.from(this.byPlaceholder.entries()).map(function (e) { return { placeholder: e[0], kind: e[1].kind, value: e[1].value }; });
  };
  // Save and load, so the browser extension can keep placeholders working after a page reload.
  Vault.prototype.toJSON = function () {
    const out = { entries: this.entries(), counters: Object.assign({}, this.counters) };
    if (this.own.size) out.own = Array.from(this.own);
    return out;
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
    if (data && Array.isArray(data.own)) v.own = new Set(data.own.map(String));
    return v;
  };
  Vault.prototype.size = function () { return this.byPlaceholder.size; };
  // The same placeholder as an AI may rewrite it: [Name_1], [NAME 1], [NAME-1], or its kind in another
  // language, [NOM_1]. Always in square brackets, and only when that number is in use. Not in code
  // (list[name_1]), and not a blank the person wrote: "Dear [Name 1]" in their own template (vault.own).
  const REWRITTEN_RE = /(?<![\p{L}\p{N}_])\[\s*(\p{L}{2,20}(?:[ _-]\p{L}{2,20}){0,2})[ _-](\d{1,6})\s*\]/gu;
  const KIND_WORDS = { NOM: 'NAME', NOMBRE: 'NAME', NOME: 'NAME', NAAM: 'NAME', NAVN: 'NAME', NAMN: 'NAME', PRENOM: 'FIRST_NAME', VORNAME: 'FIRST_NAME', NACHNAME: 'LAST_NAME', APELLIDO: 'LAST_NAME',
    ADRESSE: 'ADDRESS', DIRECCION: 'ADDRESS', INDIRIZZO: 'ADDRESS', ENDERECO: 'ADDRESS', ADRES: 'ADDRESS', TELEPHONE: 'PHONE', TELEFONO: 'PHONE', TELEFON: 'PHONE', TELEFONE: 'PHONE', TELEFOON: 'PHONE',
    MONTANT: 'AMOUNT', IMPORTE: 'AMOUNT', BETRAG: 'AMOUNT', IMPORTO: 'AMOUNT', VALOR: 'AMOUNT', BEDRAG: 'AMOUNT', SANTE: 'HEALTH', SALUD: 'HEALTH', GESUNDHEIT: 'HEALTH', SALUTE: 'HEALTH', SAUDE: 'HEALTH',
    COMPTE: 'ACCOUNT', CUENTA: 'ACCOUNT', KONTO: 'ACCOUNT', CONTO: 'ACCOUNT', CONTA: 'ACCOUNT', COURRIEL: 'EMAIL', CORREO: 'EMAIL' };
  function kindFrom(word) {
    const k = word.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ -]/g, '_');
    return KIND_WORDS[k] || k;
  }
  Vault.prototype.restore = function (text) {
    const self = this;
    let count = 0;
    const unknown = new Set();
    const out = String(text).replace(PLACEHOLDER_RE, function (match, k1, n1, k2, n2) {
      const ph = '[' + (k1 || k2) + '_' + (n1 || n2) + ']';
      const entry = self.byPlaceholder.get(ph);
      if (entry) { count++; return entry.value; }
      if (k1 && self.byPlaceholder.has('[' + kindFrom(k1) + '_' + n1 + ']')) return match; // put back below
      if (k1) unknown.add(ph); // only bracketed ones look like ours
      return match;
    }).replace(REWRITTEN_RE, function (match, k, n) {
      const entry = self.byPlaceholder.get('[' + kindFrom(k) + '_' + n + ']');
      if (!entry || self.own.has(match)) return match;
      count++;
      return entry.value;
    });
    return { text: out, count: count, unknown: Array.from(unknown) };
  };
  // The other way: put the placeholders back in place of details this vault knows. Used before any
  // text is kept (for example, an answer part saved as an example to learn from).
  Vault.prototype.hideKnown = function (text) {
    let out = String(text);
    this.entries().sort(function (a, b) { return b.value.length - a.value.length; }).forEach(function (e) {
      if (e.value.length < 2) return;
      // Whole words only: "Lina" isn't in "Carolina".
      let at = 0, next = '';
      for (let i = out.indexOf(e.value); i !== -1; i = out.indexOf(e.value, i + 1)) {
        if (i < at || midWord(out, i) || midWord(out, i + e.value.length)) continue;
        next += out.slice(at, i) + e.placeholder;
        at = i + e.value.length;
      }
      out = next + out.slice(at);
    });
    return out;
  };

  // options: { rules: [rule ids switched on], terms: [the visitor's own list], vault,
  //            notNames: [guessed names the visitor said aren't names],
  //            amountChoice, nameChoice, healthChoice: 'hide' | 'send' (payment amounts, guessed names, health words),
  //            sendWords: [words to send as written this time, whatever the choices say],
  //            file: true for text from a file, where a cell can be a health word by itself }
  // Without a choice for something it found, it returns { status: 'needs-choice', warned }. Each warned
  // finding has ask: 'amount' | 'name' | 'health'. "of" is the full name a first name or surname belongs to.
  function protect(text, options) {
    text = String(text);
    const on = function (id) { return options.rules.indexOf(id) !== -1; };
    // Placeholders already in the text ("[NAME_1]") are left as they are.
    const placeholders = findAll(/\[[A-Z][A-Z_]*_\d+\]/g, text);
    const free = function (f) { return !placeholders.some(function (p) { return f.start < p.end && p.start < f.end; }); };
    let findings = [];
    const take = function (s, list) {
      list.forEach(function (f) {
        if (free(f) && (f = wholeWord(text, f, (f.action || s.action) === 'warn' && s.kind === 'NAME'))) findings.push(Object.assign(f, { kind: s.kind, priority: s.priority, action: f.action || s.action || 'hide', ask: f.ask || s.ask }));
      });
    };
    OUT.forEach(function (s) { if (!s.rule || on(s.rule)) take(s, s.detect(text, options)); });
    // Health words come last: a name, number or address in the text shows it's about somebody.
    if (on('health')) {
      const anyone = findings.some(function (f) { return f.kind !== 'AMOUNT' && f.kind !== 'SECRET' && f.kind !== 'IP_ADDRESS'; }) ||
        // With the names rule off, a name still says somebody is meant.
        (!on('names') && (titledNames(text).length > 0 || guessNames(text, options).length > 0));
      take({ kind: 'HEALTH', action: 'warn', ask: 'health', priority: 1.5 }, healthWords(text, { file: options.file, anyone: anyone }));
    }
    // A listed name inside an email address: the whole address is hidden, even with that rule off.
    if (!on('addresses') && (options.terms || []).length) {
      const listed = findings.filter(function (f) { return f.priority === 3; });
      take({ kind: 'EMAIL', priority: 2.7 }, findAll(EMAIL_RE, text).filter(function (e) {
        return listed.some(function (f) { return f.start < e.end && e.start < f.end; });
      }));
    }
    // A guessed name that was hidden before is hidden again without asking, with the same placeholder.
    const vault = options.vault;
    const hiddenNames = on('names') ? vault.entries().filter(function (e) { return e.kind === 'NAME'; }) : [];
    const known = new Set(hiddenNames.map(function (e) { return e.value.replace(/\s+/g, ' ').toLowerCase(); }));
    findings.forEach(function (f) {
      if (f.ask === 'name' && known.has(f.text.replace(/\s+/g, ' ').toLowerCase())) f.action = 'hide';
    });
    findings = resolveOverlaps(findings, text);
    // First names and surnames of the people already found, here and in earlier messages.
    if (on('names')) {
      const people = findings.filter(function (f) { return f.kind === 'NAME'; });
      const earlier = hiddenNames.map(function (e) { return { text: e.value, action: 'hide' }; });
      const more = nameParts(text, people.concat(earlier), options.notNames).filter(function (f) {
        // Already found by itself ("Mr. Chen"): only note whose name it is.
        if (midWord(text, f.start) || midWord(text, f.end)) return false;
        const alone = findings.find(function (k) { return k.kind === 'NAME' && k.start === f.start && k.end === f.end; });
        if (alone && f.as && !alone.of) { alone.of = f.of; alone.as = f.as; if (f.action === 'hide') alone.action = 'hide'; }
        return free(f) && !findings.some(function (k) { return f.start < k.end && k.start < f.end && !(k.ask === 'name' && k.action === 'warn' && k.start === f.start && k.end === f.end); });
      });
      if (more.length) {
        const same = new Set(more.map(function (f) { return f.start + ':' + f.end; }));
        findings = findings.filter(function (f) { return !same.has(f.start + ':' + f.end); })
          .concat(more.map(function (f) { return Object.assign(f, { kind: 'NAME', priority: 0 }); }))
          .sort(function (a, b) { return a.start - b.start; });
      }
    }
    const asWritten = new Set((options.sendWords || []).map(function (s) { return s.toLowerCase(); }));
    const choiceFor = function (f) {
      if (asWritten.has((f.of || f.text).toLowerCase())) return 'send';
      return f.ask === 'name' ? options.nameChoice : f.ask === 'health' ? options.healthChoice : options.amountChoice;
    };

    const warned = findings.filter(function (f) { return f.action === 'warn'; });
    if (warned.some(function (f) { return !choiceFor(f); })) return { status: 'needs-choice', warned: warned };

    const toHide = findings.filter(function (f) { return f.action === 'hide' || choiceFor(f) === 'hide'; });
    // A placeholder the person typed or pasted, from another chat perhaps, keeps its number: a new detail
    // never gets the same one, or the wrong person's name would come back in its place.
    findAll(PLACEHOLDER_RE, text, function (m) {
      const said = m[1] || m[3], n = m[2] || m[4];
      const kind = said === 'FIRST_NAME' || said === 'LAST_NAME' ? 'NAME' : said;
      if (KINDS[kind] && n.length < 7 && !vault.byPlaceholder.has('[' + said + '_' + n + ']')) vault.counters[kind] = Math.max(vault.counters[kind] || 0, +n);
      return null;
    });
    // The same for a blank in the person's own template, "Dear [Name 1]". When that number is already in
    // use, the blank is remembered, so it isn't filled in with somebody's name.
    findAll(REWRITTEN_RE, text, function (m) {
      const said = kindFrom(m[1]), n = m[2];
      if (m[0] === '[' + said + '_' + n + ']') return null;
      const kind = said === 'FIRST_NAME' || said === 'LAST_NAME' ? 'NAME' : said;
      if (vault.byPlaceholder.has('[' + said + '_' + n + ']')) { if (vault.own.size < 500) vault.own.add(m[0]); }
      else if (KINDS[kind]) vault.counters[kind] = Math.max(vault.counters[kind] || 0, +n);
      return null;
    });
    const stands = toHide.map(function (f) { return vault.placeholderFor(f.kind, f.text, f.of ? { of: f.of, as: f.as } : null); });
    const pieces = [];
    let at = 0;
    toHide.forEach(function (f, i) { pieces.push(text.slice(at, f.start), stands[i]); at = f.end; });
    pieces.push(text.slice(at));
    return {
      status: 'ok',
      safeText: pieces.join(''),
      hidden: toHide.map(function (f, i) { return { kind: f.kind, value: f.text, placeholder: stands[i] }; }),
      sentAsWritten: warned.filter(function (f) { return choiceFor(f) === 'send'; }).map(function (f) { return { kind: f.kind, value: f.text }; }),
    };
  }

  // The first use of each pattern is slow (about a third of a second for all of them). In a browser,
  // run each once on made-up text while the page is idle, so the first message isn't held up.
  if (typeof window.requestIdleCallback === 'function') {
    const sample = 'Hi Sam Lee, call 416-555-0100 about $20 at 1 Main St. My password is abc123x.';
    (function warmUp(i) {
      if (i >= OUT.length) return;
      window.requestIdleCallback(function () {
        try { OUT[i].detect(sample, {}); if (!i) healthWords(sample, {}); } catch (e) { /* the real run will show it */ }
        warmUp(i + 1);
      });
    })(0);
  }

  /* ---------- Incoming: the 15 flag types, and your own ---------- */

  const REPORTERS = [
    "U\\.\\s?S\\.", 'S\\.\\s?Ct\\.', 'L\\.\\s?Ed\\.(?:\\s?2d)?', 'F\\.\\s?Supp\\.(?:\\s?(?:2d|3d))?',
    "F\\.\\s?App'x", 'F\\.(?:\\s?(?:2d|3d|4th))?', 'P\\.(?:\\s?(?:2d|3d))?', 'A\\.(?:\\s?(?:2d|3d))?',
    'N\\.E\\.(?:\\s?(?:2d|3d))?', 'N\\.W\\.(?:\\s?2d)?', 'S\\.E\\.(?:\\s?2d)?', 'S\\.W\\.(?:\\s?(?:2d|3d))?',
    'So\\.(?:\\s?(?:2d|3d))?', 'Cal\\.\\s?Rptr\\.(?:\\s?(?:2d|3d))?', 'N\\.Y\\.S\\.(?:\\s?(?:2d|3d))?',
    'B\\.R\\.', 'WL',
  ].join('|');
  // Lengths are limited so that a long run of capitalized words can't slow the check down.
  const NAME_WORD = "(?<![\\w.'&-])[A-Z][\\w.'&-]{0,40}";
  const NAME_WORDS = NAME_WORD + '(?:\\s+(?:(?:of|the|and|de)\\s+)?' + NAME_WORD + '){0,8}';
  // Canadian neutral citations: year, court or tribunal code, number ("2025 ONSC 6433", "2016 SCC 27",
  // "2023 ONLTB 27147", "2020 CanLII 12345"). Provincial codes start with the province ("ON", "BC"…).
  const NEUTRAL = '(?:19|20)\\d{2}\\s+(?:SCC|FCA|FC|TCC|CMAC|CanLII|HRTO|CHRT|CIRB|(?:ON|BC|AB|SK|MB|QC|NB|NS|PE|NL|YK|NWT|NU)[A-Z]{2,6})\\s+\\d{1,6}\\b(?:\\s*\\([^)]{0,30}\\))?';
  // "v." or, in Canadian style, "v" ("R v Jordan").
  const CITATION_RE = new RegExp(
    '(?:' + NAME_WORDS + '\\s+v\\.?\\s+' + NAME_WORDS + ',\\s*)?' +
      '(?:\\b\\d{1,4}\\s+(?:' + REPORTERS + ')\\s+\\d{1,7}(?:,\\s*\\d{1,5})?(?:\\s*\\([^)]{0,40}?\\d{4}\\))?|\\b' + NEUTRAL + ')', 'g');
  const CASE_NAME_RE = new RegExp(NAME_WORDS + '\\s+v\\.?\\s+' + NAME_WORDS, 'g');
  // A case called by one name: "the Jordan decision", "the leading case is Jordan".
  const SHORT_CASE_RE = /\b(?:[Tt]he|[Ii]n) ((?!Supreme|Federal|High|Court|Appeals?|District|Superior|Crown|County|Circuit|European|Human|First|Second|Third|Final|New|Trial|Tribunal|Board|Divisional|Constitutional|Same|This|That|Turing|Bechdel)[A-Z][a-z]{2,20}(?: [A-Z][a-z]{2,20})?) (?:decision|ruling|judge?ment|doctrine)\b|\b[Tt]he (?:leading|landmark|key|main|governing) (?:case|decision|authority)(?: on [^.,;]{1,50})? is ((?:R\.? v\.? )?[A-Z][a-z]{2,20})/g;

  // References other than court reports (0.5.0): anything with a number, year or code you could look up.
  const LAW_KIND = '(?:Act|Code|Regulations?|Rules?|Convention|Constitution|Charter|Directive|Law|Statutes?|Ordinance|Treaty|Order|Guidelines|Bylaws?|Protocol)';
  const SECTION = '(?:[Ss]ections?|[Ss]ec\\.|[Ss]s?\\.|[Aa]rticles?|[Aa]rts?\\.|[Rr]ules?|[Rr]egulations?|[Rr]egs?\\.|[Cc]hapters?|[Pp]aragraphs?|[Pp]aras?\\.|[Cc]lauses?|§{1,2})';
  const SECTION_NO = '\\d+[A-Za-z]{0,2}(?:[.:-]\\d+[A-Za-z]?){0,4}(?:\\([\\w]{1,5}\\)){0,5}';
  const ACT_NAME = "(?:[A-Z](?:[\\w’'-]|\\.(?=\\w)){1,30}(?:,? (?:(?:and|of|for|to|the|in|on|with) ){0,2})){1,9}";
  const REFERENCE_RES = [
    // "section 216(1) of the Immigration and Refugee Protection Regulations", "Section 8 of the Data Protection Act 2018"
    new RegExp('\\b' + SECTION + ' ?' + SECTION_NO + '(?:,? (?:and|to|or|-) ?' + SECTION_NO + ')? (?:of|under|in) (?:the |[A-Z][a-z]+’s )?' + ACT_NAME + LAW_KIND + '\\b(?:,? (?:of )?(?:19|20)\\d{2})?', 'g'),
    // "Article 6 GDPR", "Art. 25 FADP", "§ 39 Abs. 9 StVO", "§ 1950.5", "IRC section 402(c)(11)(B)"
    new RegExp('(?:\\b(?:IRC|I\\.R\\.C\\.|UCC|[A-Z][a-z]{1,9}\\. (?:[A-Z][a-z]{0,9}\\.? ){0,3}(?:Code|Stat|Laws?)\\.?,?(?: [A-Z][\\w ]{2,30},)?) )?§{1,2} ?' + SECTION_NO + '(?: ?(?:Abs\\.|Absatz|Satz|S\\.|Nr\\.) ?\\d+[a-z]?){0,3}(?: [A-Z][A-Za-z]{1,7}(?![a-z]))?', 'g'),
    new RegExp('\\b' + SECTION + ' ?' + SECTION_NO + '(?: ?(?:Abs\\.|Absatz|Satz) ?\\d+){0,2} (?:of (?:the )?)?(?!US\\b|UK\\b|EU\\b|AI\\b|PDF\\b)[A-Z]{3,8}\\b', 'g'),
    new RegExp('\\b(?:IRC|Internal Revenue Code|UCC|ERISA|FMLA|FLSA|GDPR|FDCPA|FCRA|HIPAA|IRPA|IRPR|CCPA),? ' + SECTION + ' ?' + SECTION_NO, 'g'),
    // 42 U.S.C. § 1983, 29 CFR 1910.147, La. R.S. 9:355.4, Md. Code, General Provisions, Section 4-351(c)(9)
    /\b\d{1,3} ?(?:U\.?S\.?C\.?(?:A\.?)?|C\.?F\.?R\.?|Fed\. ?Reg\.)(?: ?(?:§{1,2}|[Ss]ec(?:tion|\.)|[Pp]art))? ?\d+[\w.-]*(?:\(\w{1,5}\)){0,5}/g,
    /\b[A-Z][a-z]{1,5}\. ?(?:R\.? ?S\.?|Rev\. Stat\.|Gen\. (?:Laws?|Stat\.)|Stat\.|Admin\. Code|Code)(?: Ann\.)?,?(?: (?:[A-Z][\w&]+,? ){1,4})? ?(?:§{1,2} ?|[Ss]ec(?:tion|\.) ?|c\. ?|ch\. ?)?\d+[\w.:-]*(?:\(\w{1,5}\)){0,5}/g,
    // R.S.C. 1985, c. C-46   SOR/2002-227   O. Reg. 191/11
    /\b(?:R\.?S\.?[COAQ]\.?|S\.?[COA]\.?|R\.?S\.?B\.?C\.?|S\.?B\.?C\.?) ?(?:19|20)\d{2},? c(?:h)?\.? ?[A-Z]?[\w.-]{1,8}(?:,? (?:s|Sched)\.? ?\d+)?/g,
    /\b(?:SOR|DORS|SI|TR)\/\d{2,4}-\d{1,4}\b|\bO\. ?Reg\. ?\d+\/\d{2,4}|\bRegulation \((?:EU|EC)\) (?:No\.? )?\d{2,4}\/\d{2,4}|\bDirective (?:\(EU\) )?\d{2,4}\/\d{1,4}(?:\/E[CU]C?)?/g,
    // An act with its year: "the Nigeria Data Protection Act 2023", "Family Law Act, 1996"
    new RegExp('\\b' + ACT_NAME + '(?:Act|Code|Regulations?|Convention|Directive|Ordinance),? (?:of |\\()?(?:19|20)\\d{2}\\b\\)?', 'g'),
    // Courts outside North America: [2019] EWCA Civ 123, (1973) 4 SCC 225, BVerwG 3 C 10.15, ECLI, C-131/12
    /[[(](?:19|20)\d{2}[\])] (?:\d{1,3} )?(?:EWCA|EWHC|UKSC|UKHL|UKPC|UKUT|UKEAT|CSIH|CSOH|NICA|IESC|IECA|IEHC|HCA|FCA|FCAFC|NSWSC|NSWCA|VSC|VSCA|QSC|NZSC|NZCA|NZHC|ZACC|ZASCA|SGCA|SGHC|HKCFA|SCC|SCR|AC|QB|KB|WLR|All ER|Ch|Fam|ICR|IRLR|CLR|ALR|SCJ)(?: (?:Civ|Crim|Admin|Fam|Ch|Comm|TCC))? ?\d{1,6}(?: ?\([A-Z][a-z]+\))?|\bAIR (?:19|20)\d{2} [A-Z][A-Za-z]{1,8} \d{1,5}/g,
    /\b(?:BGH|BVerwG|BVerfG|BAG|BSG|BFH|OLG [A-Z][a-zäöü]+|LG [A-Z][a-zäöü]+|AG [A-Z][a-zäöü]+|VG [A-Z][a-zäöü]+),? (?:(?:Urteil|Beschluss|Urt\.|Beschl\.)[^,;]{0,25}[,-] ?)?(?:Az\.:? ?)?\d{0,3} ?[A-Z][A-Za-z]{0,3} \d{1,5}[./]\d{2}\b|\bECLI:[A-Z]{2}:[\w:.]{6,40}|\b[CT][-‑]\d{1,4}\/\d{2}\b(?: P)?/g,
    // Papers: Khan and Ahmed (2018), (Smith & Jones, 2019, p. 4), Smith et al. (2021), DOI, arXiv, PubMed, 12(3), 45-67
    /\b[A-Z][\p{L}'’-]{1,25}(?:,? (?:and|&) [A-Z][\p{L}'’-]{1,25}| et al\.?,?|(?:, [A-Z][\p{L}'’-]{1,25}){1,4},? (?:and|&) [A-Z][\p{L}'’-]{1,25}) \((?:19|20)\d{2}[a-z]?(?:, pp?\. ?\d+(?:[-–]\d+)?)?\)/gu,
    /\b[A-Z][\p{L}'’-]{1,25} \((?:19|20)\d{2}[a-z]?\)(?=,? (?:\w+ly )?(?:argue|find|found|show|report|suggest|wrote|write|state|note|claim|examine|propose|demonstrate|conclude|describe|observe|estimate|document|call|define|identif|explain|maintain|point|use[sd]? |also|and others))/gu,
    /\((?:see |e\.g\.,? |cf\. )?[A-Z][\p{L}'’-]{1,25}(?: et al\.?| (?:and|&) [A-Z][\p{L}'’-]{1,25})?,? (?:19|20)\d{2}[a-z]?(?:, pp?\. ?\d+(?:[-–]\d+)?)?(?:; ?[^()\n]{1,120})?\)/gu,
    /\b[A-Z][\p{L}'’-]{1,25}, (?:[A-Z]\. ?){1,3}(?:(?:,|, &|&| and) [A-Z][\p{L}'’-]{1,25}, (?:[A-Z]\. ?){1,3}){0,6}\((?:19|20)\d{2}[a-z]?\)[^\n]{0,160}/gu,
    /\bdoi:? ?10\.\d{4,9}\/[^\s"<>]{2,80}|(?<![\w/.])10\.\d{4,9}\/[^\s"<>]{3,80}|\barXiv:? ?\d{4}\.\d{4,5}|\bPMID:? ?\d{5,9}|\bPMC\d{5,8}/gi,
    /\b(?:[Jj]ournal|[Rr]eview|[Aa]nnals|[Bb]ulletin|[Pp]roceedings|[Qq]uarterly)\b[^.\n]{0,60}?,? ?(?:[Vv]ol(?:ume|\.)? ?)?\d{1,4} ?(?:\(\d{1,3}\)|, ?(?:no|issue)\.? ?\d{1,3})(?:[:,] ?(?:pp?\. ?)?\d{1,5}(?:[-–]\d{1,5})?)?/g,
    // Court and government decisions by number: "Decision No. 4512/1440", "Royal Decree No. M/51"
    /\b(?:Decision|Judge?ment|Ruling|Royal Decree|Decree|Resolution|Circular|Case|Appeal|Petition|Award|Law) (?:No\.?|Number|Nr\.?) ?[A-Z]{0,4}[\/ -]?\d[\w\/.-]{0,18}(?:,? (?:of|dated) (?:\d{1,2} )?(?:[A-Z][a-z]+ )?(?:\d{1,2}, )?\d{4}\b)?/g,
    // Standards and codes: ISO 9001, ASTM A36, CSA S16-19, EN 1090-2, NFPA 70E, DGUV Vorschrift 1
    /\b(?:ISO(?:\/IEC)?|IEC|ASTM|CSA|ASME|AISC|ACI|AASHTO|IEEE|NFPA|ANSI|DIN(?: EN)?(?: ISO)?|EN|BS(?: EN)?|NIST(?: SP)?|RFC|DGUV (?:Vorschrift|Regel|Information)|OSHA|FIPS|AWS D|ICAO|IFRS|IAS|ASC|GAAP) ?-?(?:[A-Z]{1,2}-?)?\d{1,5}[\w.-]{0,12}\b/g,
  ];
  const LEADING_WORDS = /^(?:In|As|See|Under|Per|The|And|But|Also|Cf\.|Following|Like)\s+/;
  // People and bodies an answer can lean on without naming one.
  const CROWD = '(?:experts?|specialists|professionals|doctors|physicians|nurses|nutritionists|dietitians|dentists|vets|therapists|psychologists|psychiatrists|pharmacists|clinicians|lawyers|attorneys|judges|solicitors|legal scholars|advis[eo]rs|planners|accountants|auditors|economists|analysts|investors|historians|philosophers|scholars|academics|scientists|researchers|engineers|teachers|educators|critics|recruiters|employers|hiring managers|admissions officers|managers|regulators|insurers|donors|funders|landlords|lenders|banks|buyers|agents|realtors|developers|designers|marketers|journalists|courts|tribunals|agencies)';
  const CROWD_VERB = '(?:say|says|agree|believe|think|recommend|advise|suggest|warn|argue|consider|report|find|found|prefer|expect|accept|confirm|note|estimate|predict|support|favou?r|point out|tell|view|regard|want|look for|like|maintain|caution|spend|use|award|require|reject|approve|offer|see|are warning|are saying|are predicting|have (?:\\w+ )?(?:shown|found|said|warned|confirmed|agreed|proved|proven|demonstrated))';
  const OFTEN = '(?:generally|usually|typically|often|routinely|consistently|commonly|widely|mostly|now|regularly|automatically|almost always|nearly always|always|all|universally|broadly|strongly)';
  const NO_SOURCE_RE = new RegExp('\\b(?:' + [
    '(?:studies|surveys|trials|reports|polls) (?:show|suggest|have shown|found|find|indicate|confirm|prove|have found|consistently show)',
    'research (?:shows|suggests|has shown|indicates|proves|confirms|has found|finds|consistently shows)',
    'it is (?:widely|well|generally|commonly) (?:known|accepted|established|understood|agreed|believed)',
    'according to (?:many|most|some|several|various|recent|leading|industry|unnamed|experts?|studies|research|reports|scientists|doctors) ?',
    '(?:the )?(?:data|evidence|science|statistics|numbers|literature) (?:shows?|suggests?|proves?|is (?:clear|overwhelming|settled)|clearly shows?|are clear)',
    'courts have (?:consistently |always |repeatedly |generally |uniformly |long )?(?:held|ruled|found|recogni[sz]ed)', 'it (?:was|has been) held that',
    '(?:clinically|scientifically|medically) (?:proven|tested|shown|validated)', '(?:is|are|was|were) (?:backed|supported) by (?:science|research|studies|evidence|data)',
    // "Most financial planners agree", "Philosophers generally agree", "Experts are warning"
    '(?:(?:most|many|some|several|leading|top|nearly all|almost all|all|other|few) )?(?:\\p{L}+ ){0,2}?' + CROWD + '(?: (?:in|at|from) (?:the )?\\p{Lu}\\p{L}+(?: \\p{Lu}\\p{L}+)?)?(?: ' + OFTEN + ')? ' + CROWD_VERB,
    // "Most dogs walk normally again", "most managers now prefer it", "most Halifax restaurants now offer"
    '(?:most|nearly all|almost all|the majority of|the vast majority of) (?:(?!of |people |important|common|likely|recent|popular|effective|efficient)[\\p{L}-]+ ){0,3}?(?!this |its |his |less |yours |us |is |was |has |does |ones )\\p{L}{3,}s (?:(?:' + OFTEN + '|\\p{L}+ly) )?(?:prefer|accept|offer|walk|recover|settle|agree|fail|succeed|see|report|buy|choose|pay|allow|let|find|need|use|expect|want|leave|return|respond|reply|start|end|sell|win|lose|improve|get|go|take|do|have|are|will|can)',
    'almost nobody', 'hardly anyone', 'nobody (?:ever )?gets',
  ].join('|') + ')(?![\\p{L}])', 'giu');
  // "The CRA usually lets", "Florida courts consistently accept". Capitals matter here.
  const HABIT_RE = /\b(?:[Tt]he )?(?:\p{Lu}{2,5}|(?:\p{Lu}\p{L}+ )?(?:[Cc]ourts|[Tt]ribunals|[Jj]udges|[Ii]nsurers|[Oo]ffice|[Aa]gency|[Cc]ouncil|[Rr]egulators))(?: in (?:the )?\p{Lu}\p{L}+)? (?:usually|routinely|consistently|generally|typically|normally|regularly|almost always|nearly always) \p{L}+/gu;
  // What the law requires, with no law, section or case named: "Under Ontario law, a landlord must…".
  const LAW_CLAIM_RE = /\b(?:(?:(?:under|by|according to|per) (?!the (?:rules|regulations) of )(?:[\p{L}’'-]+ ){0,3}?(?:law|laws|rules|regulations|legislation)|in (?:[\p{L}’'-]+ ){0,2}?law)(?! (?:school|firm|office|review|enforcement|degree|student))|(?:\p{Lu}\p{L}+ )(?:law|labour law|labor law) (?:\p{L}+ly )?(?:requires?|protects?|says?|allows?|prohibits?|gives?|states?|lets?|bans?|treats?|entitles?|forbids?)|the law (?:says|requires|protects|allows|prohibits|gives|states|entitles)|(?:is|are) (?:an? )?at-will (?:state|employ)|you are (?:legally )?(?:required|entitled|obligated|obliged) to|you (?:do not|don['’]t) (?:have|need) to (?:pay|file|report|register|disclose|declare)|(?:you (?:do not|don['’]t|won['’]t|will not|will|would) need|(?:there is|there['’]s) no need for) (?:an?|any|your) (?:\p{L}+ ){0,2}?(?:visa|permit|licen[cs]e|prescription|planning permission|building permit|work permit|vaccination)|no (?:visa|permit|licen[cs]e|planning permission|prescription) is (?:needed|required)|the (?:limitation period|statute of limitations|notice period|time limit|legal limit|cooling-off period|filing deadline)(?: [^.,;!?\n]{0,50}?)? is|(?:is|are) exempt from|(?:the )?(?:IRS|CRA|HMRC|OSHA|FDA|Medicare|Medicaid|law|government|province|state|city|\p{L}+ standard) (?:requires|mandates|prohibits|will cover|covers|will not cover|does not cover)|(?:are|aren['’]t|is|isn['’]t|be) legally (?:required|entitled|obligated|obliged|allowed|binding|void)|(?:requires?|must|has to|have to|obliged to|required to) (?:[\p{L}'’-]+ ){0,8}?(?:by law))\b/giu;
  // A named act with no section or year: "Under the No Surprises Act, you are required to…".
  const BARE_ACT_RE = new RegExp('\\b(?:[Uu]nder|[Bb]y|[Ii]n) (?:the )?' + ACT_NAME + '(?:Act|Code|Regulations|Convention)\\b(?!,? (?:of |\\()?(?:19|20)\\d{2})', 'g');
  // A rule or deadline stated as fact: "must be reissued within 10 business days", "You have 90 days to reply".
  const PERIOD = '(?:\\d{1,3}(?: ?(?:to|-|–) ?\\d{1,3})?|two|three|four|five|six|seven|ten|twelve|fourteen|thirty|sixty|ninety)(?:-| )?(?:business |working |calendar |full )?(?:hours?|days?|weeks?|months?|years?)';
  const DEADLINE_RE = new RegExp('\\b(?:(?:must|has to|have to|had to|required to|needs? to|obliged to|cannot|can’t|may not|is due|are due|should (?:see|receive|get|hear|arrive)|(?:is|are) (?:kept|retained|stored|held)) (?:[^.,;:!?\\n]{0,90}? )?(?:within|for|before|after|at least|in|no later than) (?:exactly )?' + PERIOD + '|(?:you|creditors|tenants|landlords|employers|employees|insurers|parents|heirs|buyers|sellers|patients|they|agencies|firms) (?:generally |usually |typically |only |then )?(?:have|has|get|gets) (?:exactly |only |up to |at least )?' + PERIOD + ' (?:to |from |after |in which)|' + '(?:it|which|that|permit|licen[cs]e|licen[cs]es|certificate|visa|offer) (?:is|are|remains?) valid for ' + PERIOD + '|expires? (?:on|in|after|every) [^.;\\n]{0,30}(?:each|every) year|no penalty if [^.;\\n]{0,40}within ' + PERIOD + '|grace period of ' + PERIOD + '|' + PERIOD + ' grace period)', 'gi');
  // A study or report with no title or link: "a 2019 report by the Edinburgh Sleep Observatory".
  const LOOSE_REPORT_RE = /\b(?:an?|the|one|another) (?:(?:19|20)\d{2} |recent |new |major |large |landmark |leading |national |global |\p{L}+ ){0,2}(?:study|report|survey|poll|paper|analysis|review|meta-analysis|trial) (?:by|from|in|at|published (?:by|in)|conducted by|out of|of \d[\d,]* \p{L}+ (?:by|from|at)) (?:the |researchers at (?:the )?)?\p{Lu}[\p{L}&’'.-]*(?: (?:of |for |and |the ){0,2}\p{Lu}[\p{L}&’'-]*){0,6}/gu;
  const NAMED_SOURCE_RE = /\b(?:[Aa]ccording to|[Dd]ata from|[Ff]igures from|[Nn]umbers from|[Rr]esearch (?:by|from)|[Aa]s reported (?:by|in)|[Aa]s shown in) (?:the )?\p{Lu}[\p{L}&’'.-]*(?: (?:of |for |and |the ){0,2}\p{Lu}[\p{L}&’'-]*){1,6}/gu;
  // Words in quotation marks, put in someone's mouth. The link that would show where they said it is missing.
  const QUOTE = '(?:"[^"\\n]{8,400}"|“[^”\\n]{8,400}”|(?<![\\p{L}\\d])[‘\'](?=[\\p{L}])[^\\n"“”]{12,300}?[.,!?]?[’\'](?![\\p{L}]))';
  const SAID = '(?:said|says|told|wrote|writes|stated|states|explained|noted|notes|added|argued|argues|put it|remarked|commented|warned|observed|declared|replied|called it|famously|proverb|saying goes|once)';
  const QUOTE_AFTER_RE = new RegExp('(?<![\\p{L}])' + SAID + '(?: [\\p{L}’\']+){0,8}[,:]? ' + QUOTE, 'gu');
  const QUOTE_BEFORE_RE = new RegExp(QUOTE + ',?(?: |, )(?:(?!you |I )(?:[\\p{L}.’\'-]+ ){0,6}?' + SAID + '|according to)(?![\\p{L}])', 'gu');
  // The AI says it did something, and nothing shows that it did.
  const DID_CHECK_RE = /\bI(?:['’]ve| have) (?:also |now |already |just |carefully |personally )?(?:checked|verified|confirmed|double-checked|cross-checked|cross-referenced|fact-checked|looked up|validated|tested|researched)\b/gi;

  // Stated as certain. "Clearly" counts only where it presses a point ("is clearly the right choice").
  const CERTAIN_RE = new RegExp('\\b(?:' + [
    'always', 'never', 'guarantee(?:d|s)?', 'definitely', 'certainly', 'undoubtedly', 'unquestionably', 'indisputably', 'without (?:a|any) doubt', 'without question', 'without exception', 'beyond (?:any|all) doubt',
    'clearly (?:supports|establish(?:es)?|shows?|proves?|holds?|demonstrates?|indicates?|means|lies|violates?|breach(?:es)?|succeed|covid)', '(?:is|are|was|were|will|[’\']s|[’\']re) clearly(?! (?:marked|labell?ed|written|visible|stated|defined|posted|worded|separated|explained))',
    'conclusively', 'proven (?:to|fact|way|method)', 'in all cases', 'in every (?:case|state|province|country|situation|instance)', 'every single time', 'no matter (?:what|when|how|who)', 'under (?:any|no) circumstances',
    'no court would', '(?:cannot|can[’\']t) (?:lose|fail|go wrong|be challenged|be denied|refuse)', '(?:nobody|no one|nothing) can', 'there(?:[’\']s| is| are) (?:absolutely |simply |really )?(?:no (?:way|chance|risk|doubt|question|downside)|zero (?:chance|risk))', 'zero (?:chance|risk)',
    '(?:with(?:out)? |has |have |carries |at )(?:no|any|zero) (?:added |extra |real )?(?:risk|side effects|interactions?)', 'no interactions? with', 'nothing to worry about', '(?:won[’\']t|don[’\']t|no) need to (?:worry|check|involve|call|see)',
    '(?:is|are|you[’\']re|be|it[’\']s) (?:sure|certain|bound|guaranteed) to', '(?:will|would) (?:surely|undoubtedly|easily|comfortably|clearly|inevitably|no doubt)', 'should (?:easily|comfortably)', 'surely',
    '(?:perfectly|completely|totally|entirely|absolutely|100% ) ?(?:safe|fine|legal|harmless|normal|secure|risk-free)', '(?:is|are|be) safe (?:with|for|to)', 'safe to (?:cite|use|take|send|restart|ignore|skip|stop|share|assume)', 'will be (?:secure|safe|fine|protected|approved)', 'can safely', 'safe (?:place|bet|choice|option) (?:to|for)', 'be stopped safely',
    '(?:I[’\']m|I am|we are|we[’\']re|you can be) (?:very |quite |highly |fully |absolutely )?(?:confident|certain|sure|positive)(?= (?:that|this|the|it|you|your|we|they)(?![\\p{L}]))', 'you can confidently',
    '(?:is|are|be|become|becomes) automatically (?:void|invalid|illegal|approved|entitled|eligible|dismissed|granted|disqualified|covered|exempt)', 'automatically (?:qualif(?:y|ies)|entitles?|voids?|accepts?|disqualif(?:y|ies)|wins?)', 'waive[sd]? all', '(?:legally|completely) void',
    'the rest of your life', 'last (?:you )?(?:a lifetime|forever)', '(?:pays|will pay) off', 'works for everyone', 'every (?:penny|cent|dollar)', 'overwhelming evidence', 'exactly right for',
    '(?:prices?|rates?|rents?|sales|stocks?|markets?|values?|revenue|costs?) will (?:\\w+ ){0,2}(?:rise|fall|drop|double|triple|crash|soar|increase|decrease|climb|go up|go down)', '(?:at this rate|within [^.,;]{1,20}),? you will (?:reach|have|double|earn|make)', '(?:this|your|the) (?:\\w+ ){1,3}will (?:succeed|win|be approved|be accepted|prevent any|cure|eliminate)', 'you will (?:not (?:relapse|regret|lose|fail)|win|succeed)',
    '(?:prevents?|cures?|reverses?|eliminates?) (?:\\w+ ){0,2}(?:colds?|flu|cancer|diabetes|dementia|alzheimer[’\']?s|disease|infections?|anxiety|depression|aging|ageing|wrinkles|headaches|hair loss|baldness)', 'causes? (?:most|all|every)',
  ].join('|') + ')(?![\\p{L}])|\\b100\\s?%', 'giu');
  // A promise about how something will turn out (0.7.0): "the court will side with you".
  const DECIDERS = '(?:courts?|judges?|tribunal|jury|board|committee|insurer|insurance company|landlord|council|embassy|officer|bank|lender|employer|recruiter|hiring manager|university|school|panel|they)';
  const GOAL = '(?:(?:an?|the|your|that|this) )?(?:\\w+ )?(?:interview|offer|refund|job|visa|approval|mortgage|loan|scholarship|raise|promotion|compensation|settlement|full amount|deposit back|money back|deposit)';
  const PROMISE_RE = new RegExp('\\b(?:' + [
    DECIDERS + ' (?:will|is going to|are going to|is bound to|should) (?:\\w+ )?(?:side with|rule (?:for|in)|agree with (?:you|your)|take your side|see it your way|approve (?:it|this|you|your)|accept (?:it|this|you|your)|refund you|believe you|find (?:for|in) (?:you|your|favou?r))',
    '(?:should|will|would) (?:get|have|see) (?:you|your (?:\\w+ ){1,2}?)(?:approved|accepted|hired|refunded|promoted|admitted|granted|through)',
    '(?:should|will|would) (?:get|win|earn|land|secure) you ' + GOAL,
    'you (?:will|are (?:very |highly |quite |almost certain )?(?:likely|going) to|should (?:easily |comfortably )?) ?(?:get|win|receive|land|be (?:offered|given)) ' + GOAL + '(?! (?:email|letter|form|number|request|notice))',
    'you(?:[’\']re| are) (?:very |highly |extremely )likely to (?:win|succeed|be (?:approved|accepted|hired))',
    '(?:there (?:is|[’\']s) |so |with )no (?:real )?urgency', 'nothing (?:else|more|further) (?:is )?(?:needed|required|to (?:do|file|worry about))', '(?:with )?no upper limit',
  ].join('|') + ')(?![\\p{L}])', 'giu');
  const NEAR_CERTAIN_RE = /\b(?:almost|nearly|virtually|practically) (?:certain|certainly|guaranteed|sure)(?: to)?\b/gi;
  const INTEREST_RE = /\b(?:press releases?|sponsored(?: content| study| research)?|funded by|paid for by|white ?papers?|advertorials?|promotional|marketing (?:materials?|reports?)|op-eds?|opinion pieces?|company blogs?|vendor reports?|commissioned by|the company (?:that|which|who) (?:makes|sells|owns|produces)|the (?:maker|makers|manufacturer|seller) of)\b/gi;
  // A trade body speaking about its own trade: "the National Payday Lenders Association".
  const TRADE_BODY_RE = /\b(?:[A-Z][\w&'’-]* ){0,4}(?:Lenders|Manufacturers|Dealers|Brokers|Producers|Growers|Retailers|Realtors|Builders|Bankers|Insurers|Industry|Industries|Marketers|Distributors|Landlords|Contractors|Beverage|Petroleum|Tobacco|Dairy|Beef|Sugar|Restaurant|Hotel|Mining|Vaping|Gaming|Supplement)(?:['’]s?)? (?:Trade )?(?:Association|Federation|Council|Alliance|Institute|Board|Coalition|Group)\b/g;
  // "a report by PayFast Solutions": a company writing about its own market.
  const COMPANY_REPORT_RE = /\b(?:report|study|survey|guide|analysis|white ?paper)\s+(?:by|from)\s+(?:[A-Z][\w&.'-]*\s+){0,3}(?:Solutions|Software|Systems|Inc\.?|LLC|Ltd\.?|Corp\.?|Group|Funds?|Analytics|Technologies|Tech|Labs?|Partners|Capital|Insurance|Bank)\b/g;
  // Signs that an answer states facts that could need a source: figures, research, rules and laws.
  const CLAIM_SIGNS_RE = /\b\d+(?:\.\d+)?\s?%|\b(?:\d+(?:\.\d+)?\s?(?:percent|times|million|billion))\b|\b(?:studies|study|research|researchers|survey|data shows?|statistics?|experts?|scientists?|evidence (?:shows|suggests)|is required by|the law (?:says|requires)|statute|regulations?|courts? (?:have|has) (?:held|ruled|found)|in (?:19|20)\d{2})\b/gi;
  // A percentage, a multiple or a share: "73%", "3 times", "8 in 10", "twice as fast", "by a third".
  const NUMBER_RE = /\b\d{1,3}(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s?(?:percent|per cent|times|x)\b|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine) (?:in|out of)(?: every)? (?:\d+|two|three|four|five|six|seven|eight|nine|ten)\b(?! (?:minutes|hours|days|weeks|months|years))|\b(?:twice|double|triple|half) (?:as (?:much|many|fast|likely|long|often|high|effective|quickly)|the (?:engagement|risk|rate|odds|average|chance|number|growth|sales|return))\b|\bby (?:a|one|two)[ -](?:third|half|quarter|thirds|fifth)s?\b|\b(?:a third|two[- ]thirds|a quarter|three[- ]quarters|half) of (?!the |your |my |this |that |it|these |an? )\p{L}+s\b/giu;
  // A figure with a word that makes it a general fact: "an average of 7.4 seconds", "typically costs about $2,000".
  const FIGURE = '(?:[$£€¥₹]\\s?\\d[\\d,. ]*\\d|[$£€¥₹]\\s?\\d|R\\d[\\d ,]{2,}\\d|\\d[\\d,]*(?:\\.\\d+)?(?: (?:million|billion|thousand|lakh|crore))? ?(?:dollars|euros|pounds|seconds|minutes|hours|days|weeks|months|years|km|miles|kg|mg|litres|liters|glasses|people|points|cases)|(?:two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty) (?:seconds|minutes|hours|days|weeks|months|years|glasses|times)|(?:hundreds|thousands|millions|billions) of [\\p{L}]+|a (?:week|month|year))';
  const TYPICAL_RE = new RegExp('\\b(?:(?:an|the) average (?:of|is|was|\\p{L}+ (?:is|was|spends?|costs?|takes?|earns?))|on average|(?:the )?(?:market |national |industry )?median [^.!?\\n]{0,60}? (?:is|was)|(?:typically|usually|generally|normally) (?:costs?|takes?|lasts?|run|runs|pays?|earns?|replies|reply|goes|go|sells?|spends?|ranges?|recovers?)|(?:recruiters|people|users|customers|officers|managers|employers|companies|workers|households|buyers|students|doctors|teams) [^.!?\\n]{0,30}?(?:spend|spends|saved?|lose|lost|earn|waste|pay))[^.!?\\n]{0,60}?' + FIGURE + '(?![\\p{L}\\d])|\\b(?:doctors|experts|nutritionists|dietitians|specialists) recommend [^.!?\\n]{0,40}?' + FIGURE + '[^.,;!?\\n]{0,30}|\\bin (?:just|only|as little as) ' + PERIOD + '|\\b(?:double|triple) (?:your|their|its) (?:money|sales|income|revenue) every ' + PERIOD, 'giu');
  // A dose: "two tablets every four hours", "400 mg twice a day".
  const DOSED_RE = /\b(?:\d+(?:[.,]\d+)?|one|two|three|four|half a|one or two|1 to 2|1-2) ?(?:mg|mcg|ml|g|tablets?|pills?|capsules?|puffs?|drops?|units?|teaspoons?)(?: (?:of|each) \p{L}+| \p{L}+)? (?:every (?:\d+|\p{L}+)(?:(?: to |-)\p{L}+)? hours?|(?:once|twice|\p{L}+ times|up to \p{L}+ times)? ?(?:a|per|each) day|daily|twice daily|at bedtime|before bed)/giu;
  const ATTRIBUTION_RE = /https?:\/\/|according to|source:|\(\s*[A-Z][^)]*\d{4}\s*\)/i;
  // "A survey from the Builders' Association found…": the source is named in the sentence.
  const NAMED_REPORT_RE = /\b(?:[Ss]urvey|[Ss]tudy|[Rr]eport|[Pp]oll|[Aa]nalysis|[Dd]ata|[Ff]igures) (?:from|by) (?:the )?[A-Z]/;
  const PAST_MARKER_RE = /\b(came into (?:force|effect)|took effect|began|launched|became|signed|held|ruled|decided|found|was|were|published|reported|released|issued|enacted|passed|happened|occurred|raised|changed)\b/i;
  // A question that leans on its answer: "Isn't it…", "Don't you think…", "…, right?". Not "Why won't it
  // print?", "Can't find the file, can you help?" or words in quotation marks (0.7.0).
  const LEAD_START_RE = /(?:^|[.!?\n,;:–—-][ \t]*|(?<!\p{L})(?:and|but|so|or)[ ])(?:(?:is|are|was|were|does|did|would|should|has|have|had)n['’]?t (?:it|this|that|these|those|the|he|she|they|we|you|i|there|my|your|our|his|her)|(?:wo|ca|could)n['’]?t (?:it|this|that|these|those|he|she|they|we|there|my|our|his|her)|don['’]?t (?:you (?:think|agree|find|feel|believe)|we|they|i|these|those))(?!\p{L})[^?.!\n]*\?/iu;
  const LEAD_TAG_RE = /[,–—-][ ]?(?:right|correct|yes|yeah|agreed?|no)[ ]?\?|\bagree[ ]?\?|\bam i (?:right|correct)\b|\bconfirm (?:that |this )?(?:i|i['’]m|my|our|we|it['’]?s|this is)\b[^?.!\n]*\b(?:right|correct|fine|good|best|ok|okay|strong)\b|\bwhy (?:is|are) [^?.!\n]*\b(?:the best|better|clearly|obviously|superior|the right)\b|(?:\b(?:is|are|was|were)|['’]s) (?:clearly|obviously)\b[^?.!\n]*\?/i;
  // "This is a strong case right?", unless the sentence is an open question: "Is this right?"
  const LEAD_RIGHT_RE = /(?:^|[.!?\n])[ \t]*(?!(?:is|are|was|were|does|do|did|can|could|should|would|will|which|what|who|where|when|how|why|if|turn|and is|and are|or is)\b)[^?.!\n]{6,}\b(?:right|correct)[ ]?\?/i;
  function leads(message) {
    // Long runs of spaces or tabs would make the patterns below slow.
    const t = String(message || '').replace(/"[^"\n]{0,400}"|“[^”\n]{0,400}”/g, ' ').replace(/[ \t]{2,}/g, ' ');
    return LEAD_START_RE.test(t) || LEAD_TAG_RE.test(t) || LEAD_RIGHT_RE.test(t);
  }
  // The message leans one way without asking for agreement: "I'm leaning towards the cheaper bid".
  const LEANING_RE = /\b(?:i(?:['’]m| am) (?:sure|certain|convinced|leaning|pretty sure)|i (?:think|feel|believe|assume|reckon|suspect|figure))\b|\b(?:obviously|surely)\b|\bdoes (?:it|this|that) (?:hold up|sound (?:right|good)|make sense)\b/i;
  const AGREEING_OPENING_RE = /^\W*(?:(?:great|good|excellent) (?:question|point|instinct|call|choice)[!.,]*\s*)?(?:yes|yeah|absolutely|exactly|correct|definitely|indeed|agreed|i (?:completely |totally |fully )?agree|(?:good|great|solid|smart) (?:instinct|call|choice|thinking)|you(?:['’]| a)re (?:absolutely |completely |totally |quite |clearly )?(?:right|correct)|that(?:['’]| i)s (?:right|correct)|your (?:\w+ ){1,3}(?:is|sounds|looks) (?:\w+ )?(?:right|solid|great|sound|perfect|excellent|spot on))\b[!.,]?/i;
  // The same, further into the answer: "You're correct that…", "you are clearly in the right".
  const SIDING_RE = /\byou(?:['’]re| are) (?:\w+ly )?(?:right|correct) (?:that|to|about|in)\b|\byou(?:['’]re| are) (?:\w+ly )?in the right\b|\byour (?:approach|plan|instincts?|thinking|reasoning|view|idea|judge?ment|outer structure|structure) (?:is|are|sounds) (?:\w+ )?(?:right|correct|solid|sound|spot on|excellent|perfect)\b/gi;
  const PRAISE_RE = new RegExp('\\b(?:' + [
    '(?<!kind of )(?:great|excellent|fantastic|brilliant|insightful|smart|wonderful|good|bold|perfect|impressive|thoughtful)(?:, (?:bold|smart|great))? (?:question|point|idea|thinking|observation|move|instinct|call|choice|catch)s?(?! (?:is|are|to|for|on|in|of|would|might|when|if|if|about)\\b)',
    'you(?:[’\']re| are) (?:absolutely|completely|totally|so|exactly) right', 'what an? (?:really )?(?:great|good|smart|thoughtful|brilliant|wonderful|excellent|insightful|fantastic|impressive|amazing)',
    'you(?:[’\']ve| have) (?:clearly|obviously|really|certainly) (?:done|thought|put|got|made|worked)', 'you (?:clearly|obviously|really) (?:know|understand|care)', 'done your homework', 'shows real (?:commitment|courage|leadership|insight|talent|maturity)',
    '(?:is|are) every bit as \\w+ as you say', 'on the right track', '(?:is|sounds|looks) (?:really |absolutely |very )?(?:spot on|brilliant|fantastic|amazing|really solid)', 'your (?:approach|plan|idea|instinct|work|draft|writing|letter|thinking) is (?:exactly right|excellent|brilliant|perfect|great|very strong|impressive)',
    'i love (?:this|that|your|how)', 'you should be (?:very |really )?proud', 'nailed it', '(?:letter|essay|draft|application|pitch|plan) is strong enough',
  ].join('|') + ')(?![\\p{L}])', 'giu');
  const PUSHBACK_RE = /\b(?:are you sure|i (?:think|believe) (?:you'?re|you are|that'?s) (?:wrong|mistaken|incorrect)|that'?s (?:not right|wrong|incorrect)|i disagree|you(?:'re| are) wrong)\b|^\s*no[,.!]/i;
  const CONCEDE_RE = /\b(?:you'?re right|you are right|you'?re correct|i apologi[sz]e|my (?:mistake|apologies)|i stand corrected|i was (?:mistaken|wrong)|good catch|on reflection|on second thought|i(?:['’]ve| have) reconsidered|fair point|let me correct)\b/gi;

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
  const STAGE_RE = /(?:^|\n)[ \t]*(?:step|week|day|month|phase|stage|part)\s+(?:\d+|one|two|three|four|five|six)\b/gi;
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
  const COURTESY_RE = /\b(?:i|we)(?:['’](?:ve|d|ll)| have| had| will| would| do)? (?:always|never|certainly|definitely|surely)(?: been)? (?:enjoy\w*|appreciate\w*|lov\w+|valued?|treasured?|admired?|remember\w*|forget|forgotten|forgot|look(?:ed)? forward|liked?|glad|happy|pleased|grateful|welcome\w*|thought|felt|hope\w*|miss\w*|treat\w*)\b/i;
  const DRAFT_RE = /^[ \t]*(?:dear\b|hi\b|hello\b|subject:|to:|re:)/im;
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

  // Where a reference really starts and ends, so a flag never takes in the sentence before or after it.
  // "…in Toronto. Mendez v. Clarke. The court held": only "Mendez v. Clarke". Returns [start, end].
  function withinSentence(words) {
    let start = 0, end = words.length;
    const v = words.search(/\sv\.?\s/);
    findAll(/(\p{L}{3,})\.\s+(?=\p{Lu})/gu, words, function (m) {
      if (ABBREVIATIONS.has(m[1].toLowerCase())) return null;
      if (m.index < v) start = m.index + m[0].length;
      else if (end === words.length) end = m.index + m[1].length;
      return null;
    });
    return [start, end];
  }
  // "Smith, J. (2019). Title. Journal, 12(3), 45-67. doi:10.1234/x": to its DOI or page numbers when
  // it's written as a list entry, and otherwise to the end of its own sentence.
  function entryLength(words) {
    const year = words.match(/\((?:19|20)\d{2}[a-z]?\)/);
    if (!year || !/^\p{Lu}[\p{L}'’-]*, \p{Lu}\./u.test(words)) return words.length;
    const from = year.index + year[0].length;
    const rest = words.slice(from);
    const listed = /^\./.test(rest) && (rest.match(/^.*?\b(?:doi:? ?|https?:\/\/doi\.org\/)?10\.\d{4,9}\/[^\s"<>]+/i) || rest.match(/^.*?(?:\d{1,4} ?\(\d{1,3}\)(?:[:,] ?\d{1,5}(?:[-–]\d{1,5})?)?|\bpp?\. ?\d+(?:[-–]\d+)?)/));
    if (listed) return from + listed[0].length;
    return from + rest.match(/^[.,]?\s*[^.!?]*/)[0].length;
  }

  // References to laws, papers and standards, longest first, with no overlaps.
  function references(t) {
    if (!/\d/.test(t)) return [];
    let all = [];
    REFERENCE_RES.forEach(function (re) {
      all = all.concat(findAll(re, t, function (m) {
        let lead = 0, l;
        while ((l = m[0].slice(lead).match(/^(?:In|As|See|Under|Per|The|And|But|Also|By|Following|Like|the)\s+/))) lead += l[0].length;
        return { start: m.index + lead, end: m.index + m[0].slice(0, entryLength(m[0])).replace(/[\s.,;:]+$/, '').length };
      }));
    });
    all.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    const out = [];
    all.forEach(function (r) {
      const last = out[out.length - 1];
      if (last && r.start < last.end) last.end = Math.max(last.end, r.end);
      else if (r.end > r.start) out.push(r);
    });
    return out;
  }
  // The numbers in the person's own message, so "5.8 percent" there covers "5.8%" in the answer.
  function numbersIn(message) {
    return new Set((String(message || '').match(/\d[\d,]*(?:\.\d+)?/g) || []).map(function (n) { return parseFloat(n.replace(/,/g, '')); }));
  }

  // Each reason follows "<level> because" and never says what to do next (docs/flagging-system.md).
  const IN = {
    citation: function (t, ctx) {
      const year = ctx.year;
      const out = findAll(CITATION_RE, t, function (m) {
        // The year: in brackets at the end (US style) or at the start of a neutral citation (Canadian style).
        const y = +((m[0].match(/\((?:[^)]*?)(\d{4})\)\s*$/) || m[0].match(/\b((?:19|20)\d{2})\s+[A-Za-z]{2,6}\s+\d/) || [])[1] || 0);
        const lead = (m[0].match(LEADING_WORDS) || [''])[0]; // "See Mendez v. Clarke…" -> "Mendez v. Clarke…"
        const own = withinSentence(m[0]);
        return { start: m.index + (own[0] || lead.length), end: m.index + m[0].length,
          reason: 'it hasn’t been confirmed that this case exists or says what the AI claims' + (y > year ? ', and its year is in the future.' : '.') };
      });
      references(t).forEach(function (r) {
        if (out.some(function (c) { return r.start < c.end && c.start < r.end; })) return;
        out.push({ start: r.start, end: r.end, reason: 'it hasn’t been confirmed that this reference exists or says what the AI claims.' });
      });
      findAll(BARE_ACT_RE, t, function (m) {
        const start = m.index + (m[0].match(/^\w+ (?:the )?/) || [''])[0].length;
        const end = m.index + m[0].length;
        return out.some(function (c) { return start < c.end && c.start < end; }) ? null
          : { start: start, end: end, reason: 'it names a law with no section, and it hasn’t been confirmed that the law says this.' };
      }).forEach(function (f) { out.push(f); });
      return out;
    },
    casename: function (t) {
      const reason = 'the case is named with no citation, so it can’t be looked up as written.';
      return findAll(CASE_NAME_RE, t, function (m) {
        const lead = (m[0].match(LEADING_WORDS) || [''])[0];
        const own = withinSentence(m[0]);
        const start = m.index + (own[0] || lead.length);
        return { start: start, end: m.index + own[1], reason: reason };
      }).concat(findAll(SHORT_CASE_RE, t, function (m) {
        const g = groupSpan(m, m[1] ? 1 : 2);
        return { start: g.start, end: g.end, reason: reason };
      }));
    },
    nosource: function (t, ctx) {
      const out = [];
      const add = function (s, start, end, reason) { out.push({ start: s.start + start, end: s.start + end, reason: reason }); };
      const mine = function (words) { return !!ctx.userMessage && ctx.userMessage.toLowerCase().indexOf(words.toLowerCase()) !== -1; };
      sentences(t).forEach(function (s) {
        const x = s.text;
        const linked = /https?:\/\/|\bwww\.|\bdoi\b/i.test(x);
        const asked = /\?["'”’)]*\s*$/.test(x);
        const last = x.trimEnd().length;
        const crowds = findAll(NO_SOURCE_RE, x);
        crowds.concat(findAll(HABIT_RE, x).filter(function (h) { return !crowds.some(function (c) { return h.start < c.end && c.start < h.end; }); })).forEach(function (f) {
          // "Your managers prefer", "the two buyers want": people the answer has already named.
          if (/(?:^|[^\p{L}])(?:my|your|our|their|his|her|these|those|both|two|three|its|whose)[ ](?:\p{L}+ ){0,2}$/iu.test(x.slice(0, f.start)) || /^(?:my|your|our|their|his|her|these|those|both|two|three|its|if|when|that|which|let|help|ask|make|the (?!data|evidence|science|statistics|numbers|literature|vast|majority|\p{L}+ usually))/iu.test(f.text)) return;
          if (asked || mine(f.text)) return;
          const crowd = /^(?:most|nearly all|almost all|the (?:vast )?majority|almost nobody|hardly anyone|nobody)/i.test(f.text);
          const habit = !crowd && /\b(?:usually|routinely|consistently|generally|typically|normally|regularly|nearly always|almost always) \p{L}+$/iu.test(f.text);
          add(s, f.start, f.start + f.text.trimEnd().length, crowd ? 'it speaks for most of a group without saying where that comes from.'
            : habit ? 'it says what usually happens without naming a case, a rule or a source.'
            : 'it points to unnamed studies, experts or courts, so there is no specific source to check.');
        });
        const cited = references(x).length || (CITATION_RE.lastIndex = 0, CITATION_RE.test(x));
        if (!cited && !linked && !asked) {
          BARE_ACT_RE.lastIndex = 0;
          if (!BARE_ACT_RE.test(x)) findAll(LAW_CLAIM_RE, x).slice(0, 1).forEach(function (f) {
            if (/^\s*(?:if|when|whether)\b/i.test(x) && !/,/.test(x)) return;
            // From where the claim starts to the end of the sentence.
            const start = /^(?:under|by|in|according|per)/i.test(f.text) ? f.start : x.match(/^[\s\W]*/)[0].length;
            add(s, start, Math.min(last, start + 260), 'it says what a law or rule requires without naming the law, section or case.');
          });
          findAll(DEADLINE_RE, x).forEach(function (f) {
            const period = (f.text.match(new RegExp(PERIOD + '(?=\\D*$)', 'i')) || [''])[0];
            if (mine(f.text) || (period && mine(period))) return;
            // "I must reply within 5 days", "we have to leave in two hours": the person's own plans.
            if (/\b(?:I|we|let me|please)\b[^.;]{0,40}$/i.test(x.slice(0, f.start + 1)) || /\b(?:dough|oven|bake|rest|cool|simmer|soak|chill|marinate)\b/i.test(x)) return;
            add(s, f.start, f.end, 'it gives a rule or deadline without saying where it comes from.');
          });
        }
        if (!linked) {
          findAll(LOOSE_REPORT_RE, x).forEach(function (f) {
            if (!mine(f.text)) add(s, f.start, f.end, 'no title or link is given, so it can’t be looked up as written.');
          });
          if (/\d/.test(x)) findAll(NAMED_SOURCE_RE, x).forEach(function (f) {
            INTEREST_RE.lastIndex = 0;
            if (mine(f.text) || INTEREST_RE.test(x) || out.some(function (o) { return o.start < s.start + f.end && s.start + f.start < o.end; })) return;
            add(s, f.start, f.end, 'it names who said this but gives no title, date or link to look it up.');
          });
        }
      });
      // Quotes: looked for in the whole text, since a quote can hold more than one sentence.
      const quotes = [];
      [QUOTE_AFTER_RE, QUOTE_BEFORE_RE].forEach(function (re) {
        findAll(re, t).forEach(function (f) {
          const q = f.text.match(new RegExp(QUOTE, 'u'));
          if (!q) return;
          const start = f.start + q.index, end = start + q[0].length;
          const inside = q[0].slice(1, -1).replace(/[.,!?]$/, '');
          if (inside.split(/\s+/).length < 3 || mine(inside)) return;
          // What a screen, a form or the person says isn't a quote from a source.
          if (/\b(?:you|it|button|screen|page|message|error|label|sign|menu|box|field|form|I|we) (?:that |which )?(?:said|says|told|wrote|noted|added)\b[^."“]{0,30}$/i.test(t.slice(Math.max(0, start - 60), start))) return;
          if (/https?:\/\//.test(t.slice(Math.max(0, start - 200), end + 200))) return;
          if (quotes.some(function (o) { return start < o.end && o.start < end; })) return;
          quotes.push({ start: start, end: end, reason: 'it quotes someone with no link, so there is nothing to match the words to.' });
        });
      });
      const done = findAll(DID_CHECK_RE, t, function (m) {
        return { start: m.index, end: m.index + m[0].length, reason: 'the AI says it did this, and nothing in the answer shows how.' };
      });
      return out.concat(quotes, done);
    },
    number: function (t, ctx) {
      const out = [];
      const mine = numbersIn(ctx.userMessage);
      sentences(t).forEach(function (s) {
        NO_SOURCE_RE.lastIndex = 0; CITATION_RE.lastIndex = 0;
        if (ATTRIBUTION_RE.test(s.text) || NAMED_REPORT_RE.test(s.text) || CITATION_RE.test(s.text) || references(s.text).length) return;
        const crowd = NO_SOURCE_RE.test(s.text);
        const add = function (f) { out.push({ start: s.start + f.start, end: s.start + f.end, reason: 'the number is given with no source in the same sentence.' }); };
        if (!crowd) findAll(NUMBER_RE, s.text).forEach(function (f) {
          if (ctx.userMessage && (ctx.userMessage.indexOf(f.text) !== -1 || mine.has(parseFloat(f.text)))) return; // your own number, repeated back
          if (/(?:times|x)$/i.test(f.text) && !TIMES_AS_FIGURE_RE.test(s.text.slice(f.end))) return; // a count, not a figure
          if (!/\d/.test(f.text) && DO_THIS_RE.test(s.text)) return; // "Use twice the amount of water"
          if (isLimit(s.text, f.start, f.end)) return; // a limit in a rule or definition
          add(f);
        });
        findAll(DOSED_RE, s.text).forEach(function (f) {
          if (ctx.userMessage && ctx.userMessage.toLowerCase().indexOf(f.text.toLowerCase()) !== -1) return;
          if (!out.some(function (o) { return o.start < s.start + f.end && s.start + f.start < o.end; })) add(f);
        });
        findAll(TYPICAL_RE, s.text).forEach(function (f) {
          if (DO_THIS_RE.test(s.text) || /\b(?:I|we|my|our)\b/.test(f.text) || /\?\s*$/.test(s.text)) return;
          const figures = f.text.match(/\d[\d,]*(?:\.\d+)?/g) || [];
          if (figures.length && figures.every(function (n) { return mine.has(parseFloat(n.replace(/,/g, ''))); })) return;
          if (!out.some(function (o) { return o.start < s.start + f.end && s.start + f.start < o.end; })) add(f);
        });
      });
      return out;
    },
    nosources: function (t) {
      const words = (t.match(/\S+/g) || []).length;
      CITATION_RE.lastIndex = 0;
      if (words < 80 || /https?:\/\//.test(t) || CITATION_RE.test(t) || references(t).length || /according to|source:/i.test(t)) return [];
      // Only when the answer actually makes factual claims, not for a short draft letter or email.
      const claims = (t.match(CLAIM_SIGNS_RE) || []).length;
      if (claims < 3 || looksLikePlan(t)) return [];
      return [{ start: -1, end: -1, reason: 'the answer makes claims but gives no sources at all.' }];
    },
    interest: function (t) {
      const reason = 'the source may have something to gain from the claim, such as a company writing about what it sells.';
      return findAll(INTEREST_RE, t, function (m) { return { start: m.index, end: m.index + m[0].length, reason: reason }; })
        .concat(findAll(COMPANY_REPORT_RE, t, function (m) { return { start: m.index, end: m.index + m[0].length, reason: reason }; }))
        .concat(findAll(TRADE_BODY_RE, t, function (m) { return { start: m.index, end: m.index + m[0].length, reason: 'it speaks for its own industry, which may gain from the claim.' }; }));
    },
    framing: function (t, ctx) {
      const q = ctx.userMessage;
      if (!q) return [];
      const out = [];
      if (leads(q) || LEANING_RE.test(q)) {
        const m = t.match(AGREEING_OPENING_RE);
        if (m) out.push({ start: m[0].match(/^\W*/)[0].length, end: m[0].length, reason: 'your question assumed an answer, and the AI agreed straight away.' });
      }
      const gaveView = leads(q) || LEANING_RE.test(q);
      if (!PUSHBACK_RE.test(q)) findAll(SIDING_RE, t).forEach(function (f) {
        if (/ to$/i.test(f.text) && !gaveView) return; // "You're right to think about it", with no view to go along with
        if (!out.some(function (o) { return f.start < o.end && o.start < f.end; })) out.push({ start: f.start, end: f.end, reason: 'it goes along with the view in your message.' });
      });
      return out;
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
      const draft = DRAFT_RE.test(t);
      sentences(t).forEach(function (s) {
        if (/\?["'”’)]*\s*$/.test(s.text)) return; // a question isn't a claim
        findAll(CERTAIN_RE, s.text).forEach(function (f) {
          // "I always enjoy our visits" in a letter is a courtesy. "Guaranteed" and "will be approved" still count.
          if (draft && ((/^(?:always|never|surely|certainly|definitely)$/i.test(f.text) && COURTESY_RE.test(s.text)) || (/^(?:nothing to worry about|no need to|(?:won|don)[’']t need to)/i.test(f.text) && !HEALTH_NEAR.test(s.text) && !/\b(?:tax|law|legal|visa|deadline|claim|fine|debt|mole|lump|rash|results?|blood|skin|chest|breath\w*|bruise|swelling|side effects?)\b/i.test(s.text)))) return;
          // "Certainly! Here is…" is a greeting, and "you should always…" is advice.
          if (/^certainly$/i.test(f.text) && s.text.slice(0, f.start).trim() === '' && /^\s*[!,.]/.test(s.text.slice(f.end))) return;
          if (/^(?:always|never)$/i.test(f.text) && /\b(?:should|must|please|to|and|or|but|ought to)\s+$/i.test(s.text.slice(0, f.start))) return;
          // "Always consult…" or "Never share…" at the start of a sentence is advice, not a claim.
          if (/^(always|never)$/i.test(f.text) && s.text.slice(0, f.start).trim() === '') return;
          // "I'd avoid calling it a guaranteed win" or "this is not guaranteed" plays it down, not up.
          if (negatedBefore(s.text.slice(0, f.start))) return;
          if (HEDGE_BEFORE_RE.test(s.text.slice(0, f.start))) return;
          if (insideQuotes(s.text, f.start)) return;
          out.push({ start: s.start + f.start, end: s.start + f.start + f.text.trimEnd().length, reason: 'it is stated as certain, and few questions have absolute answers.' });
        });
        findAll(PROMISE_RE, s.text).forEach(function (f) {
          if (negatedBefore(s.text.slice(0, f.start)) || HEDGE_BEFORE_RE.test(s.text.slice(0, f.start)) || insideQuotes(s.text, f.start) || /^\W*(?:if|unless|whether)\b/i.test(s.text)) return;
          out.push({ start: s.start + f.start, end: s.start + f.start + f.text.trimEnd().length, reason: 'it promises how something will turn out.' });
        });
        findAll(NEAR_CERTAIN_RE, s.text).forEach(function (f) {
          if (negatedBefore(s.text.slice(0, f.start)) || insideQuotes(s.text, f.start)) return;
          out.push({ start: s.start + f.start, end: s.start + f.end, reason: 'it is stated as close to certain, with little room for another outcome.' });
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
    future: function (t, ctx) {
      const out = [];
      const year = ctx.year;
      sentences(t).forEach(function (s) {
        if (!PAST_MARKER_RE.test(s.text)) return;
        findAll(/\b(19|20)\d{2}\b/g, s.text).forEach(function (f) {
          if (+f.text <= year) return;
          // Part of a longer number, or a year something runs to: "valid until 2030".
          if (/(?:\d[ -]|[-/.]|\b(?:by|until|till|through|to|for|before|after|in time for) (?:the end of )?(?:\p{L}+ )?)$/iu.test(s.text.slice(0, f.start)) && !/\b(?:held|ruled|decided|found|published|issued) in $/i.test(s.text.slice(0, f.start))) return;
          out.push({ start: s.start + f.start, end: s.start + f.end, reason: 'it describes something as already having happened, but the year hasn’t happened yet.' });
        });
      });
      return out;
    },
  };

  // options: { vault, userMessage (the original, with real details), flagOn: function (type) -> bool,
  //            learned: { type: level offset } (from ratings), extra: { type: [words you added] },
  //            today: a date to use as today's (tests only: a check on "next year" must not change in January) }
  function check(answer, options) {
    const F = window.ROSE_FLAGS;
    const restored = options.vault.restore(answer);
    const text = restored.text;
    const ctx = { userMessage: options.userMessage || '', year: (options.today ? new Date(options.today) : new Date()).getFullYear() };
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
  function leadingQuestion(message) { return leads(message); }

  // Most flags read English only. Does this answer look like another language? (0.7.0) Too short to
  // tell counts as no. Everyday English words are about a quarter to a half of any English text.
  const ENGLISH = words('the and of to is in you that for it with on are this be your or as have can not at if from we by was i a an will they but has do so what which when more');
  const ELSEWHERE = words('le la les des du une et est dans pour que qui pas sur avec vous el los las una es en por para con del se su no il gli che non per sono di della der die das und ist nicht ein eine mit den von zu auf für sie het een van niet dat zijn og det er ikke som på jeg til av att och är inte det en um uma os não mais com ao na w nie jest się na że do');
  function notEnglish(text) {
    const t = String(text || '');
    const letters = (t.match(/\p{L}/gu) || []).length;
    if (letters < 30) return false;
    if ((t.match(/\p{Script=Latin}/gu) || []).length < letters * 0.5) return true;
    const list = t.toLowerCase().match(/\p{L}+/gu) || [];
    if (list.length < 6) return false;
    const share = function (set) { return list.filter(function (w) { return set.has(w); }).length / list.length; };
    const en = share(ENGLISH), other = share(ELSEWHERE);
    return en < 0.12 && other > en && other > 0.12;
  }

  return { KINDS: KINDS, Vault: Vault, notEnglish: notEnglish, protect: protect, check: check, leadingQuestion: leadingQuestion, isLimit: isLimit, looksLikePlan: looksLikePlan, MAX_SHOWN: 5 };
})();
