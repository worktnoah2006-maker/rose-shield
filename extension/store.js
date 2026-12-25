/*
 * What the extension saves, on this device only. Settings are in chrome.storage.local (a file on the
 * computer). The real details behind placeholders are in chrome.storage.session: the browser's memory,
 * never written to the computer's storage, and gone when the browser closes (from 0.5.0).
 *
 *   settings  { rules: [rule ids switched on], terms: [names and terms to always hide], paused: bool,
 *               notNames: [guessed names the visitor said aren't names, as written; matched ignoring case],
 *               mode: 'work' | 'everyday' (chosen at setup; Everyday switches court cases off),
 *               alwaysCheck: bool (second opinion on every finished answer while the side panel is open; starts off),
 *               setupDone: bool (the welcome page's choice was made),
 *               ask: { amounts: 'ask' | 'hide' | 'send', names: 'ask' | 'hide', health: 'ask' | 'hide' | 'send' }
 *                    (what happens to each kind Shield isn't sure about; all start at 'ask'. Up to 0.5.0 there
 *                    was only autoNames: true, which is now names: 'hide'),
 *               flagsVersion: 5 (older saves are brought up to date once: see settingsFrom),
 *               own: [{ id: 'own-…', name, description, phrases: [..], level }] (your own flags),
 *               extra: { type: [words] } (words you added to a built-in flag type),
 *               leadNote: bool (the before-send note on leading questions; starts on),
 *               uploads: bool (check files you attach before they upload; starts on) }
 *   vault     the hidden details and their placeholders, so answers can be put back. In session storage.
 *   vaultCounters  { NAME: 12, … } the last number used for each kind. No details. It stays when the
 *                 browser closes, so a new [NAME_1] never lands on an old chat's [NAME_1] and shows the
 *                 wrong person there.
 *                 While session storage is closed (the background script doesn't answer), the vault stays in
 *                 the page's own memory instead, and is gone when the page is reloaded (0.7.0).
 *   feedback    counts per flag type, e.g. { citation: { useful: 2, notuseful: 0, dismissed: 1 } }
 *   aiFeedback  the same counts for flags from the AI second opinion
 *   learned     { base: { type: { useful, notuseful } } (counts at the last undo or reset),
 *                 examples: [{ id, type, text, at }] (answer parts you rated useful or chose
 *                 "Flag things like this" on, with details swapped back to placeholders; at most 30) }
 *   reminded    the date the "there may be a newer version" line was last shown on a chat page (0.7.0)
 *   ticks       { code: date } flags you ticked as checked. The code is worked out from the answer and
 *                 the flag (lib/check-view.js key): no chat text is saved. The newest 500 are kept.
 *
 * Outside the extension (the test page), it falls back to this page's localStorage and sessionStorage.
 */
window.ROSE_STORE = (function () {
  const hasChrome = !!(window.chrome && chrome.storage && chrome.storage.local);
  const PREFIX = 'rose-ext-';
  const listeners = [];

  /* The plain storage calls: area 'local' or 'session'. */
  function pageStore(area) { return area === 'session' ? sessionStorage : localStorage; }
  // Once Shield is reloaded, Chrome makes every call from a page opened before throw at once. As a promise that
  // fails, it can't stop a check halfway.
  function local(call) { return Promise.resolve().then(call); }
  function readArea(area, keys) {
    if (hasChrome) return area === 'session' ? withSession(function () { return chrome.storage.session.get(keys); }) : local(function () { return chrome.storage.local.get(keys); });
    const out = {};
    keys.forEach(function (k) {
      try { const v = pageStore(area).getItem(PREFIX + k); if (v !== null) out[k] = JSON.parse(v); } catch (e) { /* ignore */ }
    });
    return Promise.resolve(out);
  }
  function writeArea(area, items) {
    if (hasChrome) return area === 'session' ? withSession(function () { return chrome.storage.session.set(items); }) : local(function () { return chrome.storage.local.set(items); });
    try { Object.keys(items).forEach(function (k) { pageStore(area).setItem(PREFIX + k, JSON.stringify(items[k])); }); } catch (e) { return Promise.reject(e); }
    return Promise.resolve();
  }
  function removeArea(area, keys) {
    if (hasChrome) return area === 'session' ? withSession(function () { return chrome.storage.session.remove(keys); }) : local(function () { return chrome.storage.local.remove(keys); });
    keys.forEach(function (k) { pageStore(area).removeItem(PREFIX + k); });
    return Promise.resolve();
  }

  // On ChatGPT and Claude, session storage is closed to Shield until the background script opens it.
  // That may not have happened yet when the first page of the day loads, so a refused call asks the
  // background (which also wakes it) and tries again. Nobody waits longer than a second for that: until
  // it's open, the details stay in this page's own memory (memory, below), and go nowhere else.
  //   trouble  ''       session storage works, or it isn't known yet
  //            'old'    a background answered that doesn't know the question: Chrome can keep running the
  //                     background of an older version after an update (seen on 24 December 2026)
  //            'silent' nothing answered for about 5 seconds
  //            'gone'   Shield was updated or reloaded after this page was opened
  const WAITS = [0, 100, 300, 600, 1500, 2500];
  const PATIENCE = 900;    // the longest one caller waits, in milliseconds
  const ANSWER = 700;      // the longest one question waits
  let trouble = '';
  let isOpen = false;
  let opening = null, openingSince = 0, settledAt = 0;
  const troubled = [];
  function nap(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function setTrouble(kind) {
    settledAt = Date.now();
    if (trouble === kind) return;
    trouble = kind;
    troubled.forEach(function (fn) { fn(kind); });
  }
  // 'yes' | 'no' (it couldn't open it) | 'old' | 'none' | 'gone'
  function askBackground() {
    let q;
    try { q = chrome.runtime.sendMessage({ type: 'rose-open-session' }); } catch (e) { q = Promise.reject(e); }
    return Promise.race([
      Promise.resolve(q).then(function (r) { return r && r.ok ? 'yes' : r && r.ok === false ? 'no' : 'old'; }, function (e) {
        const m = String(e && e.message);
        return /context invalidated/i.test(m) ? 'gone' : /port closed/i.test(m) ? 'old' : 'none';
      }),
      nap(ANSWER).then(function () { return 'none'; }),
    ]);
  }
  function openSession() {
    if (opening) return opening;
    openingSince = Date.now();
    let heard = 0;
    function attempt(n) {
      return nap(WAITS[n]).then(askBackground).then(function (said) {
        if (said === 'gone') return said;
        return Promise.resolve().then(function () { return chrome.storage.session.get(['vault']); }).then(function () { return 'open'; }, function () {
          // Asked twice, so that one lost answer isn't taken for an old background.
          if ((said === 'old' || said === 'no') && ++heard > 1) return said === 'old' ? 'old' : 'silent';
          return n + 1 < WAITS.length ? attempt(n + 1) : 'silent';
        });
      });
    }
    opening = attempt(0).then(function (end) {
      opening = null;
      if (end !== 'open') { setTrouble(end); return false; }
      isOpen = true;
      setTrouble('');
      // What waited in this page joins what is saved.
      return keepMemory().then(function () { return true; }, function () { return true; });
    });
    return opening;
  }
  function closed() { return new Error('Session storage is closed.'); }
  function withSession(call) {
    return Promise.resolve().then(call).then(function (v) { isOpen = true; return v; }, function (err) {
      if (isFull(err)) throw err;
      isOpen = false;
      // Known not to work: don't hold anybody up. Now and then it's asked again, in the background.
      if (trouble) { if (Date.now() - settledAt > 10000) openSession(); throw closed(); }
      const job = openSession();
      return Promise.race([job, nap(Math.max(0, PATIENCE - (Date.now() - openingSince))).then(function () { return false; })])
        .then(function (yes) { if (!yes) throw closed(); return call(); });
    });
  }
  function isFull(err) { return /quota/i.test(String(err && (err.name + ' ' + err.message))); }

  /* The saved details. Everyone else just asks for "vault"; where it's kept is settled here. */
  let counters = {};   // the last numbers used, as far as this page knows
  let memory = [];     // the details as this page last saw them. Used while session storage is closed
  let blanks = [];     // blanks such as [Name 1] in the person's own text (engine.js, vault.own), kept with them
  function countersFrom(a, b) {
    const out = {};
    [a, b].forEach(function (c) {
      Object.keys(c && typeof c === 'object' ? c : {}).forEach(function (k) { if (/^[A-Z_]{1,30}$/.test(k) && c[k] > 0) out[k] = Math.max(out[k] || 0, Math.floor(c[k])); });
    });
    return out;
  }
  function packed(entries) { return blanks.length ? { entries: entries, counters: counters, own: blanks } : { entries: entries, counters: counters }; }
  function vaultFrom(saved) {
    counters = countersFrom(counters, saved && saved.counters);
    if (saved && Array.isArray(saved.own)) blanks = Array.from(new Set(blanks.concat(saved.own.map(String)))).slice(-500);
    return packed(saved && Array.isArray(saved.entries) ? saved.entries : []);
  }
  // Never rejects: a message must still go out if the details can't be saved. Without room, the
  // oldest details go first (their placeholders then stay as placeholders).
  function saveVault(vault) {
    const before = JSON.stringify(counters);
    let entries = memory = vaultFrom(vault).entries;
    const numbers = JSON.stringify(counters) === before ? Promise.resolve() : writeArea('local', { vaultCounters: counters });
    function put() {
      return writeArea('session', { vault: packed(entries) }).catch(function (err) {
        // Nothing was written, so no other part of this page hears of it. Tell them here.
        if (!isFull(err)) { listeners.forEach(function (fn) { fn({ vault: packed(memory) }); }); return; }
        if (entries.length < 2) return;
        entries = entries.slice(Math.ceil(entries.length / 2));
        return put();
      });
    }
    return Promise.all([numbers.catch(function () {}), put()]).then(function () {});
  }

  // Session storage opened after all: this page's details are added to the saved ones.
  function keepMemory() {
    if (!memory.length) return Promise.resolve();
    return chrome.storage.session.get(['vault']).then(function (d) {
      const mine = new Set(memory.map(function (e) { return e.placeholder; }));
      return saveVault({ entries: vaultFrom(d.vault).entries.filter(function (e) { return !mine.has(e.placeholder); }).concat(memory), counters: counters });
    });
  }

  function get(keys) {
    const wantsVault = keys.indexOf('vault') !== -1;
    const rest = keys.filter(function (k) { return k !== 'vault'; });
    if (!wantsVault) return readArea('local', rest);
    return Promise.all([readArea('local', rest.concat(['vaultCounters'])), readArea('session', ['vault']).catch(function () { return null; })]).then(function (r) {
      counters = countersFrom(counters, r[0].vaultCounters);
      const vault = r[1] ? vaultFrom(r[1].vault) : packed(memory);
      if (r[1]) memory = vault.entries;
      const out = Object.assign({}, r[0], { vault: vault });
      delete out.vaultCounters;
      return out;
    });
  }
  function set(items) {
    const rest = Object.assign({}, items);
    delete rest.vault;
    const jobs = [];
    if ('vault' in items) jobs.push(saveVault(items.vault));
    if (Object.keys(rest).length) jobs.push(writeArea('local', rest));
    return Promise.all(jobs).then(function () {});
  }
  function remove(keys) {
    const jobs = [removeArea('local', keys)];   // an old version kept the vault here
    if (keys.indexOf('vault') !== -1) {
      memory = [];
      blanks = [];
      jobs.push(removeArea('session', ['vault']).catch(function () { /* closed: there's nothing of ours in it */ }));
      // Pages that keep details in their own memory don't hear about session storage. This mark tells them
      // to forget too. It holds no details, and it's gone again at once.
      jobs.push(writeArea('local', { forget: Date.now() }).then(function () { return removeArea('local', ['forget']); }));
    }
    return Promise.all(jobs).then(function () {});
  }

  // The one way to change a setting (0.7.0). It reads what is saved now, changes only the named fields and
  // saves, one change after another. Writing back everything a page read when it opened could undo what
  // another page saved since: a names list was lost that way.
  // change: { field: value }, or a function that gets the saved settings and returns such an object.
  let queue = Promise.resolve();
  function update(change) {
    const job = queue.then(function () { return get(['settings']); }).then(function (d) {
      const now = settingsFrom(d.settings);
      const next = Object.assign(now, typeof change === 'function' ? change(now) : change);
      return set({ settings: next }).then(function () { return next; });
    });
    queue = job.catch(function () { /* the caller hears about it */ });
    return job;
  }
  // The names list after an edit: before is the list the box was filled with, typed is what is in it now,
  // latest is what is saved. Names added to or taken out of the box are added to or taken out of the
  // saved list, so a name another page saved meanwhile stays.
  function mergeTerms(before, typed, latest) {
    const low = function (list) { return new Set(list.map(function (t) { return t.toLowerCase(); })); };
    const was = low(before), now = low(typed), saved = low(latest);
    const extra = latest.filter(function (t) { return !was.has(t.toLowerCase()) && !now.has(t.toLowerCase()); });
    const kept = typed.filter(function (t) { return saved.has(t.toLowerCase()) || !was.has(t.toLowerCase()); });
    return kept.concat(extra).slice(0, MAX_TERMS);
  }

  // Why details are kept in this page only ('' when they aren't), and a call when that changes.
  function whyTrouble() { return isOpen ? '' : trouble; }
  function onTrouble(fn) { troubled.push(fn); }
  // What happened, and what to do about it: [title, text].
  function troubleText(kind) {
    const edge = /\bEdg\//.test(typeof navigator === 'object' ? navigator.userAgent : '');
    const name = edge ? 'Edge' : 'Chrome', page = edge ? 'edge://extensions' : 'chrome://extensions';
    if (kind === 'gone') return ['Shield was updated or reloaded.', 'Reload this page to use the new copy.'];
    const fix = 'Open ' + page + ' and press the reload arrow on R.O.S.E. Shield, then reload this page.';
    if (kind === 'old') return ['Shield was updated, but ' + name + ' is still running part of the old version.', fix];
    return ['Part of Shield isn’t answering.', fix];
  }

  // Called with { key: newValue } when another page or tab changes something.
  function onChange(fn) { listeners.push(fn); }
  function changed(area, out) {
    if ('vaultCounters' in out) {
      counters = countersFrom(counters, out.vaultCounters);
      delete out.vaultCounters;
      // While pages keep their own details, this is all they hear of each other. Without it, two pages would
      // give two people the same number, and a chat opened in the other page would show the wrong one.
      if (hasChrome && !isOpen) listeners.forEach(function (fn) { fn({ vault: packed(memory) }); });
    }
    if (area === 'local' && 'forget' in out) {
      if (out.forget) { memory = []; blanks = []; listeners.forEach(function (fn) { fn({ vault: packed([]) }); }); }
      delete out.forget;
    }
    if (area === 'session' && 'vault' in out) memory = vaultFrom(out.vault).entries;
    if (area === 'session') out = 'vault' in out ? { vault: vaultFrom(out.vault) } : {};
    else delete out.vault;
    if (Object.keys(out).length) listeners.forEach(function (fn) { fn(out); });
  }
  if (hasChrome) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' && area !== 'session') return;
      const out = {};
      Object.keys(changes).forEach(function (k) { out[k] = changes[k].newValue; });
      changed(area, out);
    });
  } else {
    window.addEventListener('storage', function (e) {
      if (!e.key || e.key.indexOf(PREFIX) !== 0) return;
      const out = {};
      try { out[e.key.slice(PREFIX.length)] = e.newValue === null ? undefined : JSON.parse(e.newValue); } catch (err) { return; }
      changed(e.storageArea === sessionStorage ? 'session' : 'local', out);
    });
    localStorage.removeItem(PREFIX + 'vault');
  }

  // Every rule starts on, as on the website when there is no setup.
  function defaultSettings() { return { rules: window.ROSE.activeRules(null), terms: [], paused: false, notNames: [], mode: 'work', alwaysCheck: false, setupDone: false, ask: { amounts: 'ask', names: 'ask', health: 'ask' }, flagsVersion: 5, own: [], extra: {}, leadNote: true, uploads: true }; }
  // Guessed names can't be set to 'send': switching the names rule off does that.
  const ASK = { amounts: ['ask', 'hide', 'send'], names: ['ask', 'hide'], health: ['ask', 'hide', 'send'] };
  function askFrom(saved) {
    const a = saved.ask && typeof saved.ask === 'object' ? saved.ask : { names: saved.autoNames === true ? 'hide' : 'ask' };
    const out = {};
    Object.keys(ASK).forEach(function (k) { out[k] = ASK[k].indexOf(a[k]) !== -1 ? a[k] : 'ask'; });
    return out;
  }
  function settingsFrom(saved) {
    const d = defaultSettings();
    if (!saved) { window.ROSE_FLAGS.setOwn([]); return d; }
    const out = {
      rules: Array.isArray(saved.rules) ? saved.rules : d.rules,
      terms: Array.isArray(saved.terms) ? saved.terms : [],
      paused: !!saved.paused,
      notNames: Array.isArray(saved.notNames) ? saved.notNames : [],
      mode: saved.mode === 'everyday' ? 'everyday' : 'work',
      alwaysCheck: !!saved.alwaysCheck,
      setupDone: !!saved.setupDone,
      ask: askFrom(saved),
      flagsVersion: 5,
      own: Array.isArray(saved.own) ? saved.own : [],
      extra: saved.extra && typeof saved.extra === 'object' ? saved.extra : {},
      leadNote: saved.leadNote !== false,
      uploads: saved.uploads !== false,
    };
    const add = function (ids) { ids.forEach(function (id) { if (rules.indexOf(id) === -1) rules.push(id); }); };
    const rules = out.rules.slice();
    const version = +saved.flagsVersion || 0;
    if (Array.isArray(saved.rules)) {
      // 0.3.0: switch the new flag types on once for people who set up an older version.
      if (version < 3) add(window.ROSE_FLAGS.NEW_IN_03);
      // 0.5.0: passwords and access keys are hidden, and references of every kind are flagged for
      // everyday use too (Everyday used to switch legal citations off).
      if (version < 4) add(out.mode === 'everyday' ? ['secrets', 'citation'] : ['secrets']);
      // 0.6.0: health words are asked about.
      if (version < 5) add(['health']);
    }
    // In the usual order, without rules this version doesn't have.
    out.rules = window.ROSE.RULES.map(function (r) { return r.id; }).filter(function (id) { return rules.indexOf(id) !== -1; });
    window.ROSE_FLAGS.setOwn(out.own);
    return out;
  }

  /* ---------- Learning ---------- */
  const MAX_EXAMPLES = 30;
  function emptyLearned() { return { base: {}, examples: [] }; }
  function learnedFrom(saved) {
    const l = saved && typeof saved === 'object' ? saved : {};
    return { base: l.base && typeof l.base === 'object' ? l.base : {}, examples: Array.isArray(l.examples) ? l.examples.slice(-MAX_EXAMPLES) : [] };
  }
  // Useful / Not useful counts for a type from both Shield's flags and the second opinion's.
  function combined(d, id) {
    const a = (d.feedback || {})[id] || {}, b = (d.aiFeedback || {})[id] || {};
    return { useful: (a.useful || 0) + (b.useful || 0), notuseful: (a.notuseful || 0) + (b.notuseful || 0) };
  }
  // d: { feedback, aiFeedback, learned } -> { type: level offset } for the engine.
  function learnedOffsets(d) {
    const F = window.ROSE_FLAGS;
    const l = learnedFrom(d.learned);
    const out = {};
    F.allIds().forEach(function (id) { const o = F.offsetFrom(combined(d, id), l.base[id]); if (o) out[id] = o; });
    return out;
  }
  // Undo what learning did to one type: today's counts become its new starting point.
  function undoLearning(d, id) {
    const l = learnedFrom(d.learned);
    l.base[id] = combined(d, id);
    return l;
  }
  function resetLearning(d) {
    const F = window.ROSE_FLAGS;
    const l = emptyLearned();
    F.allIds().forEach(function (id) { l.base[id] = combined(d, id); });
    return l;
  }
  // Examples are saved to disk, so details the person chose to send as written are swapped out too.
  function addExample(learned, type, text, terms) {
    const l = learnedFrom(learned);
    const E = window.ROSE_ENGINE;
    if (E) text = E.protect(text, { rules: window.ROSE.RULES.map(function (r) { return r.id; }), terms: terms || [], vault: new E.Vault(), nameChoice: 'hide', healthChoice: 'hide', amountChoice: 'hide' }).safeText;
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (t.length < 3 || l.examples.some(function (e) { return e.type === type && e.text === t; })) return l;
    l.examples.push({ id: 'ex-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type: type, text: t, at: new Date().toISOString().slice(0, 10) });
    l.examples = l.examples.slice(-MAX_EXAMPLES);
    return l;
  }

  /* ---------- Ticks on the checklist (0.4.0) ---------- */
  const MAX_TICKS = 500;
  function setTick(saved, key, on) {
    const t = Object.assign({}, saved && typeof saved === 'object' ? saved : {});
    delete t[key];                                   // so a new tick goes to the end
    if (on) t[key] = new Date().toISOString().slice(0, 10);
    const keys = Object.keys(t);
    keys.slice(0, Math.max(0, keys.length - MAX_TICKS)).forEach(function (k) { delete t[k]; });
    return t;
  }

  // Court cases without a citation: off for "Everyday", on for "For my work". Every other flag suits both.
  const LEGAL_FLAGS = ['casename'];
  function withMode(s, mode) {
    const rules = s.rules.filter(function (id) { return LEGAL_FLAGS.indexOf(id) === -1; });
    if (mode === 'work') LEGAL_FLAGS.forEach(function (id) { rules.push(id); });
    const order = window.ROSE.RULES.map(function (r) { return r.id; });
    return Object.assign({}, s, { mode: mode, rules: order.filter(function (id) { return rules.indexOf(id) !== -1; }) });
  }

  // A list, one per line or separated by commas. Lists pasted from a document or a spreadsheet work
  // too: tabs and semicolons split, and bullets, numbering and quotation marks around a name go.
  const MAX_TERMS = 5000;
  const MAX_TERM = 200;
  function parseTerms(text) {
    const seen = new Set();
    return String(text).split(/[\r\n,;\t]+/).map(function (s) {
      return s.replace(/^\s*(?:[•●▪*–-]|\d{1,4}[.)])\s+/, '').replace(/\s+/g, ' ').trim().replace(/^["“”](.*)["“”]$/, '$1').trim().slice(0, MAX_TERM);
    }).filter(function (s) {
      const k = s.toLowerCase();
      if (s.length < 2 || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, MAX_TERMS);
  }

  // This copy's version, from manifest.json. Shield never looks up the latest version online:
  // "Check for updates" just opens the website's list of versions.
  function version() {
    if (window.chrome && chrome.runtime && chrome.runtime.getManifest) return Promise.resolve(chrome.runtime.getManifest().version);
    return fetch('manifest.json').then(function (r) { return r.json(); }).then(function (m) { return m.version; }).catch(function () { return ''; });
  }
  // When this version came out. Change both together with manifest.json's version.
  const RELEASE = { version: '0.7.0', date: '2026-12-24' };
  const OLD_AFTER = 60;   // days: then the toolbar panel has a quiet reminder, and a chat page has one line
  const REMIND_EVERY = 30;   // days between those lines on a chat page
  // Is it time for the line? last: the date it was last shown ('2027-02-22'), or nothing.
  function remindNow(last, now) {
    return !fromStore() && daysOld(now) >= OLD_AFTER && (!last || (now || Date.now()) - new Date(last + 'T00:00:00').getTime() >= REMIND_EVERY * 86400000);
  }
  function daysOld(now) { return Math.max(0, Math.floor(((now || Date.now()) - new Date(RELEASE.date + 'T00:00:00').getTime()) / 86400000)); }
  function ageText(days) {
    if (days < 1) return 'released today';
    if (days < 60) return 'released ' + days + (days === 1 ? ' day ago' : ' days ago');
    return 'released ' + Math.floor(days / 30) + ' months ago';
  }
  // Installed from a store? Then the browser added update_url to the manifest and updates Shield by itself.
  function fromStore() { return !!(window.chrome && chrome.runtime && chrome.runtime.getManifest && chrome.runtime.getManifest().update_url); }
  function showVersion() {
    const days = daysOld();
    version().then(function (v) {
      document.querySelectorAll('.rose-version').forEach(function (el) { el.textContent = v ? 'Version ' + v + ', ' + ageText(days) : ''; });
    });
    document.querySelectorAll('.rose-old').forEach(function (el) { el.hidden = days < OLD_AFTER; });
  }
  // The person's own words: details behind placeholders, and the names list. A surname by itself
  // ("Chen v. Lakeside") counts too, unless it's an everyday word.
  function privateWords(vault, s) {
    const entries = vault && Array.isArray(vault.entries) ? vault.entries : [];
    const common = window.ROSE_COMMON_WORDS;
    const names = entries.filter(function (e) { return e.kind === 'NAME'; }).map(function (e) { return e.value; }).concat((s && s.terms) || []);
    const parts = [].concat.apply([], names.map(function (n) { return String(n).split(/[\s,]+/); }))
      .filter(function (w) { return w.length > 2 && /^\p{Lu}/u.test(w) && !(common && common.has(w.toLowerCase())); });
    return entries.map(function (e) { return e.value; }).concat((s && s.terms) || [], parts);
  }
  const UPDATES_URL = 'https://worktnoah2006-maker.github.io/rose-shield/whats-new.html';

  return { setTick: setTick, learnedFrom: learnedFrom, learnedOffsets: learnedOffsets, undoLearning: undoLearning, resetLearning: resetLearning, addExample: addExample, combined: combined,
    withMode: withMode, LEGAL_FLAGS: LEGAL_FLAGS, version: version, showVersion: showVersion, fromStore: fromStore, RELEASE: RELEASE, OLD_AFTER: OLD_AFTER, remindNow: remindNow, daysOld: daysOld, ageText: ageText, privateWords: privateWords, ASK: ASK, UPDATES_URL: UPDATES_URL, get: get, set: set, update: update, mergeTerms: mergeTerms, remove: remove, onChange: onChange, trouble: whyTrouble, onTrouble: onTrouble, troubleText: troubleText, defaultSettings: defaultSettings, settingsFrom: settingsFrom, parseTerms: parseTerms, MAX_TERMS: MAX_TERMS, MAX_TERM: MAX_TERM };
})();
