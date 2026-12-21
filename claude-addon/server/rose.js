/*
 * R.O.S.E. for Claude: everything except the connection to Claude (that's index.js), so it can be
 * tested on its own.
 *
 *   checkAnswer  Shield's 11 pattern flags on Claude's answer, plus Claude's own flags held to the
 *                same rules as the browser's second opinion (extension/ai-check.js validate).
 *   openFile     reads a text file and hides details with Shield's rules before Claude sees it.
 *   reveal       gives the card (never Claude) the real details behind placeholders.
 *   feedback     Useful / Not useful / Dismiss counts, kept in a small file on this computer.
 *
 * Real details live only in this program's memory (the vault) and are gone when Claude's app
 * closes. Nothing is sent anywhere: there's no R.O.S.E. server.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LEGAL = ['citation', 'casename'];
const MAX_FILE_BYTES = 1024 * 1024;     // 1 MB
const MAX_TEXT_CHARS = 150000;          // what Claude receives from one file
const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.html', '.htm', '.xml', '.log', '.eml', '.yaml', '.yml', '.ini', '.rtf'];
// Files and folders that usually hold passwords or keys. R.O.S.E. refuses them, even when asked.
const SECRET_NAME_RE = /^(?:\.env(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|.*\.(?:pem|key|p12|pfx|kdbx|keychain|ppk|asc|gpg)|\.npmrc|\.netrc|\.pgpass|\.git-credentials|credentials(?:\..*)?|secrets?(?:\..*)?|.*password.*|.*passwd.*|known_hosts|authorized_keys|anthropic-key\.txt)$/i;
const SECRET_DIRS = ['.ssh', '.aws', '.gnupg', '.azure', '.kube', '.docker', '.config/gcloud'];
const PLACEHOLDER_ONLY_RE = /^\[[A-Z][A-Z_]*_\d+\]$/;

function clean(v) {
  const s = v == null ? '' : String(v).trim();
  return s.indexOf('${') === 0 ? '' : s;   // an empty setting can arrive unreplaced
}

export function createRose(core, env, dataDir) {
  const { FLAGS, ENGINE, SETUP, AI } = core;
  const vault = new ENGINE.Vault();
  const feedbackFile = path.join(dataDir || path.join(os.homedir(), '.rose-for-claude'), 'feedback.json');

  /* ---------- Settings (from the add-on's set-up in Claude's app) ---------- */

  function settings() {
    const everyday = /^(?:true|1|yes|on)$/i.test(clean(env.ROSE_EVERYDAY));
    const terms = clean(env.ROSE_NAMES).split(/[,;\n]+/).map(function (t) { return t.trim(); }).filter(function (t) { return t.length > 1; });
    const fromCode = SETUP.readRulesCode(clean(env.ROSE_SETTINGS_CODE));
    const rules = fromCode || SETUP.RULES.map(function (r) { return r.id; });  // every rule starts on
    const flagOn = FLAGS.IDS.filter(function (id) { return rules.indexOf(id) !== -1 && !(everyday && LEGAL.indexOf(id) !== -1); });
    return { mode: everyday ? 'everyday' : 'work', terms: terms, rules: rules, flagOn: flagOn, fromCode: !!fromCode };
  }

  /* ---------- Checking an answer ---------- */

  function levelLabel(level) { return FLAGS.LEVELS[level].label; }

  function checkAnswer(input) {
    const s = settings();
    const answer = String(input.answer || '');
    const question = String(input.question || '');
    // An empty vault: the check runs on the text as Claude wrote it, placeholders and all, so the
    // card's data never holds a real detail. The card asks for the details itself (reveal).
    const pattern = ENGINE.check(answer, { vault: new ENGINE.Vault(), userMessage: question, flagOn: function (id) { return s.flagOn.indexOf(id) !== -1; } });
    const mine = AI.validate(Array.isArray(input.flags) ? input.flags : [], pattern.text, pattern.flags, s.flagOn, { hasQuestion: !!question.trim() });

    const flags = pattern.flags.map(function (f) {
      const main = (f.parts.find(function (p) { return FLAGS.TYPES[p.id].level === f.level; }) || f.parts[0]).id;
      return {
        source: 'pattern', type: main, level: f.level, levelLabel: levelLabel(f.level), title: FLAGS.TYPES[main].label,
        quote: f.text, start: f.start, count: f.count || 1,
        reasons: f.parts.map(function (p) { return { title: FLAGS.TYPES[p.id].label, lead: FLAGS.lead(p.id), reason: p.reason }; }),
      };
    }).concat(mine.kept.map(function (f) {
      return {
        source: 'claude', type: f.type, level: f.level, levelLabel: levelLabel(f.level), title: FLAGS.TYPES[f.type].label,
        quote: f.text, start: f.start,
        reasons: [{ title: FLAGS.TYPES[f.type].label, lead: FLAGS.lead(f.type), reason: f.reason }],
      };
    }));
    flags.sort(function (a, b) {
      return FLAGS.LEVELS[b.level].rank - FLAGS.LEVELS[a.level].rank || (a.start < 0 ? -1 : b.start < 0 ? 1 : a.start - b.start);
    });

    const card = {
      view: 'check',
      mode: s.mode,
      summary: flags.length ? FLAGS.countLine(flags.map(function (f) { return f.type; })) : 'Checked: no flags in this answer.',
      flags: flags,
      maxShown: ENGINE.MAX_SHOWN,
      fromClaude: mine.kept.length,
      droppedFromClaude: mine.dropped.length,
      placeholders: placeholdersIn(answer),
    };
    const counts = pattern.flags.length + ' from R.O.S.E.\'s own checks, ' + mine.kept.length + ' of yours kept' +
      (mine.dropped.length ? ', ' + mine.dropped.length + ' of yours left out for breaking the flag rules' : '');
    const text = 'R.O.S.E. checked this answer: ' + (flags.length ? flags.length + ' flag' + (flags.length === 1 ? '' : 's') + ' (' + counts + ')' : 'no flags') +
      '. They are shown to the person in the R.O.S.E. card below your answer. Don\'t repeat, reword or argue with them.';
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

  function openFile(input) {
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
    if (TEXT_EXTENSIONS.indexOf(ext) === -1) {
      refuse('R.O.S.E. can only open plain text files for now (' + TEXT_EXTENSIONS.join(', ') + '). ' +
        (ext === '.docx' || ext === '.pdf' ? 'Word and PDF files aren\'t supported yet: save it as a .txt file first.' : ''));
    }
    if (stat.size > MAX_FILE_BYTES) refuse(name + ' is larger than 1 MB, the most R.O.S.E. opens at once.');
    const text = fs.readFileSync(full, 'utf8');
    if (text.indexOf('\u0000') !== -1) refuse(name + ' doesn\'t look like a text file.');

    // No one can be asked while Claude reads a file, so guessed names are hidden (the safer choice)
    // and payment amounts are left as written (they're usually what the person wants help with).
    const r = ENGINE.protect(text, { rules: s.rules, terms: s.terms, vault: vault, nameChoice: 'hide', amountChoice: 'send' });
    let safe = r.safeText;
    const truncated = safe.length > MAX_TEXT_CHARS;
    if (truncated) safe = safe.slice(0, MAX_TEXT_CHARS);

    const hidden = [];
    r.hidden.forEach(function (h) {
      if (!hidden.some(function (x) { return x.placeholder === h.placeholder; })) {
        hidden.push({ placeholder: h.placeholder, kind: (ENGINE.KINDS[h.kind] || { label: 'detail' }).label });
      }
    });
    const card = { view: 'file', name: name, hidden: hidden, amountsLeft: r.sentAsWritten.length, truncated: truncated };
    const note = 'R.O.S.E. opened ' + name + (hidden.length ? ' and hid ' + hidden.length + ' private detail' + (hidden.length === 1 ? '' : 's') : ' (nothing to hide)') + '. ' +
      (hidden.length ? 'Words in square brackets such as ' + hidden[0].placeholder + ' stand in for private details. Keep them exactly as written, brackets included, and don\'t guess what they stand for. ' : '') +
      (truncated ? 'Only the first ' + MAX_TEXT_CHARS + ' characters are included. ' : '') +
      'When you answer, call rose_check_answer as usual.';
    return { card: card, text: note + '\n\n<file name="' + name + '">\n' + safe + '\n</file>' };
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
    const data = readFeedback();
    data[source] = data[source] || {};
    const row = data[source][input.type] = data[source][input.type] || { useful: 0, notuseful: 0, dismiss: 0 };
    row[choice] += input.undo ? -1 : 1;
    if (row[choice] < 0) row[choice] = 0;
    fs.mkdirSync(path.dirname(feedbackFile), { recursive: true });
    fs.writeFileSync(feedbackFile, JSON.stringify(data, null, 2));
    return { ok: true };
  }

  /* ---------- What Claude is told about the flag types ---------- */

  function flagGuide() {
    const s = settings();
    const prompt = AI.systemPrompt(s.flagOn, s.mode, new Date().toISOString().slice(0, 10));
    const start = prompt.indexOf('Flag types');
    const end = prompt.indexOf('Today is');
    return prompt.slice(start, end).replace(/R\.O\.S\.E\. Shield/g, 'R.O.S.E.').trim();
  }

  return { settings: settings, checkAnswer: checkAnswer, openFile: openFile, reveal: reveal, feedback: feedback, flagGuide: flagGuide, vault: vault, feedbackFile: feedbackFile };
}
