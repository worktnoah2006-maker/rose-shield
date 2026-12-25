/*
 * R.O.S.E. for Claude: everything except the connection to Claude (that's index.js), so it can be
 * tested on its own.
 *
 *   checkAnswer  Shield's pattern flags (15 types, 4 levels) on Claude's answer, plus Claude's own flags
 *                held to the same rules as the browser's second opinion (extension/ai-check.js validate).
 *                Levels follow what was learned from the person's Useful / Not useful clicks.
 *   openFile     reads a text, Word, Excel or PDF file and hides details with Shield's rules before Claude sees it.
 *   learning     undo or reset what was learned (the card only).
 *   reveal       gives the card (never Claude) the real details behind placeholders.
 *   ticks        flags the person ticked as checked, kept as short codes with no text (the card only).
 *   feedback     Useful / Not useful / Dismiss counts, kept in a small file on this computer.
 *
 * Real details live only in this program's memory (the vault) and are gone when Claude's app
 * closes. Nothing is sent anywhere: there's no R.O.S.E. server.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Switched off for everyday use. References of every kind (citation) stay on from 0.4.0.
const LEGAL = ['casename'];
const MAX_FILE_BYTES = 1024 * 1024;     // 1 MB for text files
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB for Word, Excel and PDF files
const MAX_TEXT_CHARS = 150000;          // what Claude receives from one file
const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.html', '.htm', '.xml', '.log', '.eml', '.yaml', '.yml', '.ini', '.rtf'];
// Files and folders that usually hold passwords or keys. R.O.S.E. refuses them, even when asked.
const SECRET_NAME_RE = /^(?:\.env(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|.*\.(?:pem|key|p12|pfx|kdbx|keychain|ppk|asc|gpg)|\.npmrc|\.netrc|\.pgpass|\.git-credentials|credentials(?:\..*)?|secrets?(?:\..*)?|.*password.*|.*passwd.*|known_hosts|authorized_keys|anthropic-key\.txt)$/i;
const SECRET_DIRS = ['.ssh', '.aws', '.gnupg', '.azure', '.kube', '.docker', '.config/gcloud'];
function isOn(v) { return /^(?:true|1|yes|on)$/i.test(clean(v)); }
const PLACEHOLDER_ONLY_RE = /^\[[A-Z][A-Z_]*_\d+\]$/;

function clean(v) {
  const s = v == null ? '' : String(v).trim();
  return s.indexOf('${') === 0 ? '' : s;   // an empty setting can arrive unreplaced
}

// Own flags from the set-up, one per line or separated by ";": "Name: what to flag".
function parseOwn(text) {
  return clean(text).split(/[\n;]+/).map(function (line, i) {
    const m = /^\s*([^:]{2,40}):\s*(.{4,300})$/.exec(line);
    return m ? { id: 'own-' + (i + 1), name: m[1].trim(), description: m[2].trim(), phrases: [], level: 'some' } : null;
  }).filter(Boolean);
}

export function createRose(core, env, dataDir) {
  const { FLAGS, VIEW, ENGINE, SETUP, AI, FILES } = core;
  const vault = new ENGINE.Vault();
  const dir = dataDir || path.join(os.homedir(), '.rose-for-claude');
  const feedbackFile = path.join(dir, 'feedback.json');
  const learnedFile = path.join(dir, 'learned.json');
  const ticksFile = path.join(dir, 'ticks.json');
  const own = parseOwn(env.ROSE_OWN_FLAGS).filter(function (o) { return !AI.ownFlagProblem(o.description); });
  FLAGS.setOwn(own);

  // pdf.js, loaded the first time a PDF is opened (build/server/pdfjs, next to index.mjs).
  let pdfjs = null;
  function getPdfjs() {
    if (!pdfjs) {
      const here = path.dirname(fileURLToPath(import.meta.url));
      const dirs = [path.join(here, 'pdfjs'), path.join(here, '..', 'node_modules', 'pdfjs-dist', 'legacy', 'build')];
      const at = dirs.find(function (d) { return fs.existsSync(path.join(d, 'pdf.min.mjs')); });
      if (!at) return Promise.reject(new Error('no pdf reader'));
      pdfjs = import(pathToFileURL(path.join(at, 'pdf.min.mjs')).href).then(function (m) {
        m.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(at, 'pdf.worker.min.mjs')).href;
        return m;
      });
    }
    return pdfjs;
  }

  /* ---------- Learning (counts in feedback.json, examples and undo points in learned.json) ---------- */

  function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; } }
  function writeJson(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); }
  function readLearned() {
    const l = readJson(learnedFile, {});
    return { base: l.base && typeof l.base === 'object' ? l.base : {}, examples: Array.isArray(l.examples) ? l.examples.slice(-30) : [] };
  }
  function counts(fb, id) {
    const a = (fb.pattern || {})[id] || {}, b = (fb.claude || {})[id] || {};
    return { useful: (a.useful || 0) + (b.useful || 0), notuseful: (a.notuseful || 0) + (b.notuseful || 0) };
  }
  function offsets() {
    const fb = readFeedback();
    const l = readLearned();
    const out = {};
    FLAGS.allIds().forEach(function (id) { const o = FLAGS.offsetFrom(counts(fb, id), l.base[id]); if (o) out[id] = o; });
    return out;
  }
  function learning(input) {
    const fb = readFeedback();
    const l = readLearned();
    if (input.action === 'reset') {
      l.examples = [];
      FLAGS.allIds().forEach(function (id) { l.base[id] = counts(fb, id); });
    } else if (input.action === 'undo' && FLAGS.TYPES[input.type]) {
      l.base[input.type] = counts(fb, input.type);
    } else return { ok: false };
    writeJson(learnedFile, l);
    return { ok: true };
  }
  function addExample(type, quote) {
    // What the person typed reaches Claude as it is, so an answer can hold real details: they're
    // swapped out before anything is saved, with every rule on.
    const t = ENGINE.protect(String(quote || ''), { rules: SETUP.RULES.map(function (r) { return r.id; }), terms: settings().terms, vault: new ENGINE.Vault(),
      nameChoice: 'hide', healthChoice: 'hide', amountChoice: 'hide' }).safeText.replace(/\s+/g, ' ').trim().slice(0, 300);
    if (t.length < 3 || !FLAGS.TYPES[type]) return;
    const l = readLearned();
    if (l.examples.some(function (e) { return e.type === type && e.text === t; })) return;
    l.examples.push({ type: type, text: t, at: new Date().toISOString().slice(0, 10) });
    l.examples = l.examples.slice(-30);
    writeJson(learnedFile, l);
  }

  /* ---------- Settings (from the add-on's set-up in Claude's app) ---------- */

  function settings() {
    const everyday = isOn(env.ROSE_EVERYDAY);
    const terms = clean(env.ROSE_NAMES).split(/[,;\n]+/).map(function (t) { return t.trim(); }).filter(function (t) { return t.length > 1; });
    const fromCode = SETUP.readRulesCode(clean(env.ROSE_SETTINGS_CODE));
    const rules = fromCode || SETUP.RULES.map(function (r) { return r.id; });  // every rule starts on
    const flagOn = FLAGS.IDS.filter(function (id) { return rules.indexOf(id) !== -1 && !(everyday && LEGAL.indexOf(id) !== -1); })
      .concat(own.map(function (o) { return o.id; }));
    return { mode: everyday ? 'everyday' : 'work', terms: terms, rules: rules, flagOn: flagOn, fromCode: !!fromCode,
      health: isOn(env.ROSE_HEALTH_AS_WRITTEN) ? 'send' : 'hide', amounts: isOn(env.ROSE_HIDE_AMOUNTS) ? 'hide' : 'send' };
  }

  /* ---------- Checking an answer ---------- */

  function levelLabel(level) { return FLAGS.LEVELS[level].label; }

  function checkAnswer(input) {
    const s = settings();
    const answer = String(input.answer || '');
    const question = String(input.question || '');
    // An empty vault: the check runs on the text as Claude wrote it, placeholders and all, so the
    // card's data never holds a real detail. The card asks for the details itself (reveal).
    const learned = offsets();
    const pattern = ENGINE.check(answer, { vault: new ENGINE.Vault(), userMessage: question, flagOn: function (id) { return s.flagOn.indexOf(id) !== -1; }, learned: learned });
    const mine = AI.validate(Array.isArray(input.flags) ? input.flags : [], pattern.text, pattern.flags, s.flagOn, { hasQuestion: !!question.trim(), learned: learned });

    const flags = pattern.flags.map(function (f) {
      const main = (f.parts.find(function (p) { return p.level === f.level; }) || f.parts[0]).id;
      return {
        source: 'pattern', type: main, level: f.level, levelLabel: levelLabel(f.level), title: FLAGS.TYPES[main].label,
        quote: f.text, start: f.start, end: f.end, also: f.also || [], count: f.count || 1, folded: f.level === 'faint', learned: FLAGS.learnedNote(main, learned[main] || 0),
        reasons: f.parts.map(function (p) { return { title: FLAGS.TYPES[p.id].label, lead: FLAGS.lead(p.id, p.level), reason: p.reason }; }),
      };
    }).concat(mine.kept.map(function (f) {
      return {
        source: 'claude', type: f.type, level: f.level, levelLabel: levelLabel(f.level), title: FLAGS.TYPES[f.type].label,
        quote: f.text, start: f.start, end: f.end, also: f.also || [], folded: f.level === 'faint', learned: FLAGS.learnedNote(f.type, learned[f.type] || 0),
        reasons: [{ title: FLAGS.TYPES[f.type].label, lead: FLAGS.lead(f.type, f.level), reason: f.reason }],
      };
    }));
    flags.sort(function (a, b) {
      return FLAGS.LEVELS[b.level].rank - FLAGS.LEVELS[a.level].rank || (a.start < 0 ? -1 : b.start < 0 ? 1 : a.start - b.start);
    });

    // The map and the ticks are worked out here, so the card gets sizes and codes, never the answer.
    const saved = readTicks();
    flags.forEach(function (f, i) {
      f.n = i + 1;
      f.key = VIEW.key(answer, f.type, f.quote);
      f.ticked = !!saved[f.key];
    });
    const rows = VIEW.layout(pattern.text, flags);
    flags.forEach(function (f) { delete f.also; });

    const foreign = ENGINE.notEnglish(answer);
    const card = {
      view: 'check',
      mode: s.mode,
      summary: flags.length ? FLAGS.countLine(flags.map(function (f) { return f.level; })) : foreign ? 'Checked: no flags, but R.O.S.E.’s own checks read English only.' : 'Checked: no flags in this answer.',
      foreign: foreign,
      flags: flags,
      rows: rows,
      own: own.map(function (o) { return { id: o.id, name: o.name, description: o.description, level: o.level }; }),
      maxShown: ENGINE.MAX_SHOWN,
      fromClaude: mine.kept.length,
      droppedFromClaude: mine.dropped.length,
      placeholders: placeholdersIn(answer),
    };
    const tally = pattern.flags.length + ' from R.O.S.E.\'s own checks, ' + mine.kept.length + ' of yours kept' +
      (mine.dropped.length ? ', ' + mine.dropped.length + ' of yours left out for breaking the flag rules' : '');
    // Learning: parts this person marked useful before, so later self-checks notice similar parts.
    const ex = readLearned().examples.slice(-6).filter(function (e) { return s.flagOn.indexOf(e.type) !== -1; });
    const text = 'R.O.S.E. checked this answer: ' + (flags.length ? flags.length + ' flag' + (flags.length === 1 ? '' : 's') + ' (' + tally + ')' : 'no flags') +
      '. They are shown to the person in the R.O.S.E. card below your answer. Don\'t repeat, reword or argue with them.' +
      (ex.length ? ' When you check later answers, the person found flags like these useful before: ' + ex.map(function (e) { return e.type + ' "' + e.text + '"'; }).join('; ') + '.' : '');
    return { card: card, text: text, dropped: mine.dropped };
  }

  // Placeholders the vault knows, so the card can ask to show their real details.
  function placeholdersIn(text) {
    const seen = [];
    const re = /\[[A-Z][A-Z_]*_\d+\]/g;
    let m;
    while ((m = re.exec(String(text)))) {
      if (seen.indexOf(m[0]) === -1 && vault.byPlaceholder.has(m[0])) seen.push(m[0]);
    }
    return seen;
  }

  /* ---------- Opening a file with details hidden ---------- */

  function refuse(why) { const e = new Error(why); e.refused = true; throw e; }

  // Resolves { card, text }; a refusal rejects with e.refused set.
  function openFile(input) {
    try { return openFileStart(input); } catch (e) { return Promise.reject(e); }
  }
  function openFileStart(input) {
    const s = settings();
    const raw = clean(input.path);
    if (!raw) refuse('No file path was given.');
    const full = path.resolve(raw.replace(/^~(?=$|[\\/])/, os.homedir()));
    const name = path.basename(full);
    const parts = full.split(/[\\/]+/).map(function (p) { return p.toLowerCase(); });
    const joined = parts.join('/');
    if (SECRET_NAME_RE.test(name) || SECRET_DIRS.some(function (d) { return joined.indexOf('/' + d + '/') !== -1; })) {
      refuse('R.O.S.E. doesn\'t open files that usually hold passwords or keys (' + name + ').');
    }
    let stat;
    try { stat = fs.statSync(full); } catch (e) { refuse('There\'s no file at ' + full + '.'); }
    if (!stat.isFile()) refuse(full + ' isn\'t a file.');
    const ext = path.extname(name).toLowerCase();
    const doc = ext === '.docx' || ext === '.xlsx' || ext === '.pdf';
    if (TEXT_EXTENSIONS.indexOf(ext) === -1 && !doc) {
      refuse('R.O.S.E. opens text, Word (.docx), Excel (.xlsx) and PDF files (' + TEXT_EXTENSIONS.join(', ') + ', .docx, .xlsx, .pdf). ' +
        (ext === '.doc' ? 'Older Word files (.doc) aren\'t supported: save it as .docx first.' :
          ext === '.xls' ? 'Older Excel files (.xls) aren\'t supported: save it as .xlsx first.' :
          /^\.(?:png|jpe?g|gif|webp|heic|bmp|tiff?)$/.test(ext) ? 'It can\'t read photos or pictures. Nothing was opened.' : ''));
    }
    if (!doc && stat.size > MAX_FILE_BYTES) refuse(name + ' is larger than 1 MB, the most R.O.S.E. opens at once.');
    if (doc && stat.size > MAX_DOC_BYTES) refuse(name + ' is larger than 10 MB, the most R.O.S.E. opens at once.');
    const bytes = new Uint8Array(fs.readFileSync(full));
    // Word files too: their tables need the words in front of a cell to say what it is.
    if (ext === '.xlsx' || ext === '.csv' || ext === '.tsv' || ext === '.docx') return openTable(bytes, name, s);
    // The shared reader knows older encodings and accents written as codes, so a listed name is found whole.
    return FILES.read(bytes, name, getPdfjs)
      .catch(function () { refuse('R.O.S.E. couldn\'t read ' + name + '. It may be damaged or protected with a password.'); })
      .then(function (read) { return finishOpen(name, read, s); });
  }

  // No one can be asked while Claude reads a file, so guessed names and health words are hidden (the
  // safer choice) and payment amounts are left as written (they're usually what the person wants help
  // with). Set-up has a switch for each of the last two.
  function protectFile(text, s) {
    return ENGINE.protect(text, { rules: s.rules, terms: s.terms, vault: vault, file: true, nameChoice: 'hide', healthChoice: s.health, amountChoice: s.amounts });
  }

  // Spreadsheets and tables in Word files are hidden cell by cell, as Shield does, so a whole "Client" column counts as names
  // even when a name alone wouldn't be spotted. The hidden copy stays in memory: no file is written.
  function openTable(bytes, name, s) {
    const hidden = [];
    const left = [];
    const hide = function (text) {
      const p = protectFile(text, s);
      p.hidden.forEach(function (h) { hidden.push(h); });
      p.sentAsWritten.forEach(function (h) { left.push(h); });
      return p.safeText;
    };
    hide.all = function (text) {
      const p = protectFile(text, s);
      p.hidden.forEach(function (h) { hidden.push(h); });
      return p.hidden;
    };
    if (s.rules.indexOf('names') !== -1) hide.as = function (kind, value) {
      const v = value.replace(/\s+/g, ' ').trim();
      const placeholder = vault.placeholderFor(kind, v);
      hidden.push({ kind: kind, value: v, placeholder: placeholder });
      return placeholder;
    };
    if (s.rules.indexOf('health') !== -1 && s.health === 'hide') hide.asHealth = function (value) {
      const v = value.replace(/\s+/g, ' ').trim();
      const placeholder = vault.placeholderFor('HEALTH', v);
      hidden.push({ kind: 'HEALTH', value: v, placeholder: placeholder });
      return placeholder;
    };
    return FILES.read(bytes, name)
      .then(function (r) { return FILES.safeCopy(bytes, name, hide).then(function (c) { return FILES.read(c.bytes, c.name); }).then(function (c) { return { text: c.text, unchecked: r.unchecked, hidden: hidden, left: left }; }); })
      .catch(function () { refuse('R.O.S.E. couldn\'t read ' + name + '. It may be damaged or protected with a password.'); })
      .then(function (read) { return finishOpen(name, read, s); });
  }

  function finishOpen(name, read, s) {
    const text = read.text;
    if (read.scanned) refuse(name + ' has no text R.O.S.E. can read (it may be a scanned page). R.O.S.E. didn\'t open it, so check it yourself before sharing it.');
    if (text.indexOf('\u0000') !== -1) refuse(name + ' doesn\'t look like a text file.');

    const r = read.hidden ? { safeText: text, hidden: read.hidden, sentAsWritten: read.left } : protectFile(text, s);
    const leftOf = function (kind) { return r.sentAsWritten.filter(function (x) { return x.kind === kind; }).length; };
    let safe = r.safeText;
    const truncated = safe.length > MAX_TEXT_CHARS;
    if (truncated) safe = safe.slice(0, MAX_TEXT_CHARS);

    // Claude has the file's path already, but the name isn't repeated in what R.O.S.E. gives it. The card
    // shows the real one, by asking for it (reveal).
    const seen = {};
    const shown = FILES.hideName(name, function (t) { const p = protectFile(t, s); p.hidden.forEach(function (h) { seen[h.placeholder] = h; }); return p.safeText; });
    const inName = Object.keys(seen).map(function (k) { return seen[k]; }).filter(function (h) { return shown.indexOf(h.placeholder.slice(1, -1)) !== -1; });
    const cardName = inName.reduce(function (n, h) { return n.replace(new RegExp('\\b' + h.placeholder.slice(1, -1) + '(?!\\d)', 'g'), h.placeholder); }, shown);

    const hidden = [];
    inName.concat(r.hidden).forEach(function (h) {
      if (!hidden.some(function (x) { return x.placeholder === h.placeholder; })) {
        hidden.push({ placeholder: h.placeholder, kind: (ENGINE.KINDS[h.kind] || { label: 'detail' }).label });
      }
    });
    const card = { view: 'file', name: cardName, hidden: hidden, amountsLeft: leftOf('AMOUNT'), healthLeft: leftOf('HEALTH'), truncated: truncated };
    const note = 'R.O.S.E. opened ' + shown + (hidden.length ? ' and hid ' + hidden.length + ' private detail' + (hidden.length === 1 ? '' : 's') : ' (nothing to hide)') + '. ' +
      (hidden.length ? 'Words in square brackets such as ' + hidden[0].placeholder + ' stand in for private details. Keep them exactly as written, brackets included, and don\'t guess what they stand for. ' : '') +
      (truncated ? 'Only the first ' + MAX_TEXT_CHARS + ' characters are included. ' : '') +
      ((read.unchecked || []).length ? 'Not included, because R.O.S.E. can\'t read it: ' + read.unchecked.join(', ') + '. ' : '') +
      'After you answer, call rose_check_answer with your full answer, as after every answer.';
    return { card: card, text: note + '\n\n<file name="' + shown + '">\n' + safe + '\n</file>' };
  }

  /* ---------- The card asks for real details (Claude can't call this) ---------- */

  function reveal(input) {
    const out = {};
    (Array.isArray(input.placeholders) ? input.placeholders : []).slice(0, 200).forEach(function (ph) {
      if (typeof ph !== 'string' || !PLACEHOLDER_ONLY_RE.test(ph)) return;
      const e = vault.byPlaceholder.get(ph);
      if (e) out[ph] = e.value;
    });
    return out;
  }

  /* ---------- Feedback counts ---------- */

  function readFeedback() {
    try { return JSON.parse(fs.readFileSync(feedbackFile, 'utf8')); } catch (e) { return { pattern: {}, claude: {} }; }
  }
  function feedback(input) {
    const source = input.source === 'claude' ? 'claude' : 'pattern';
    const choice = ['useful', 'notuseful', 'dismiss'].indexOf(input.choice) !== -1 ? input.choice : null;
    if (!choice || !FLAGS.TYPES[input.type]) return { ok: false };
    // A part marked useful becomes an example to learn from, with details swapped out (addExample).
    if (choice === 'useful' && !input.undo && input.quote) addExample(input.type, input.quote);
    const data = readFeedback();
    data[source] = data[source] || {};
    const row = data[source][input.type] = data[source][input.type] || { useful: 0, notuseful: 0, dismiss: 0 };
    row[choice] += input.undo ? -1 : 1;
    if (row[choice] < 0) row[choice] = 0;
    fs.mkdirSync(path.dirname(feedbackFile), { recursive: true });
    fs.writeFileSync(feedbackFile, JSON.stringify(data, null, 2));
    return { ok: true };
  }

  /* ---------- Ticks on the checklist (0.3.0) ---------- */

  const MAX_TICKS = 500;
  function readTicks() { const t = readJson(ticksFile, {}); return t && typeof t === 'object' && !Array.isArray(t) ? t : {}; }
  // input: { set: { key, on } } saves one tick; { keys } asks which of these are ticked.
  function ticks(input) {
    const t = readTicks();
    if (input.set && /^[a-z0-9]{1,16}$/.test(input.set.key)) {
      delete t[input.set.key];
      if (input.set.on) t[input.set.key] = new Date().toISOString().slice(0, 10);
      const all = Object.keys(t);
      all.slice(0, Math.max(0, all.length - MAX_TICKS)).forEach(function (k) { delete t[k]; });
      writeJson(ticksFile, t);
    }
    return { ticked: (Array.isArray(input.keys) ? input.keys : []).filter(function (k) { return Object.prototype.hasOwnProperty.call(t, k); }) };
  }

  /* ---------- What Claude is told about the flag types ---------- */

  function flagGuide() {
    const s = settings();
    const prompt = AI.systemPrompt(s.flagOn, s.mode, new Date().toISOString().slice(0, 10));
    const start = prompt.indexOf('Flag types');
    const end = prompt.indexOf('Today is');
    return prompt.slice(start, end).replace(/R\.O\.S\.E\. Shield/g, 'R.O.S.E.').trim();
  }

  return { settings: settings, checkAnswer: checkAnswer, openFile: openFile, reveal: reveal, feedback: feedback, learning: learning, ticks: ticks, offsets: offsets, flagGuide: flagGuide, vault: vault, feedbackFile: feedbackFile, learnedFile: learnedFile };
}
