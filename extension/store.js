/*
 * Saved settings for the extension, kept on this device only (chrome.storage.local).
 *
 *   settings  { rules: [rule ids switched on], terms: [names and terms to always hide], paused: bool,
 *               notNames: [guessed names the visitor said aren't names, as written; matched ignoring case],
 *               mode: 'work' | 'everyday' (chosen at setup; Everyday switches the legal flags off),
 *               alwaysCheck: bool (second opinion on every finished answer while the side panel is open; starts off),
 *               setupDone: bool (the welcome page's choice was made),
 *               flagsVersion: 3 (0.3.0 added 4 flag types; older saves get them switched on once),
 *               own: [{ id: 'own-…', name, description, phrases: [..], level }] (your own flags),
 *               extra: { type: [words] } (words you added to a built-in flag type),
 *               leadNote: bool (the before-send note on leading questions; starts on),
 *               uploads: bool (check files you attach before they upload; starts on) }
 *   vault     the hidden details and their placeholders, so answers can be restored later
 *   feedback    counts per flag type, e.g. { citation: { useful: 2, notuseful: 0, dismissed: 1 } }
 *   aiFeedback  the same counts for flags from the AI second opinion
 *   learned     { base: { type: { useful, notuseful } } (counts at the last undo or reset),
 *                 examples: [{ id, type, text, at }] (answer parts you rated useful or chose
 *                 "Flag things like this" on, with details swapped back to placeholders; at most 30) }
 *   ticks       { code: date } flags you ticked as checked. The code is worked out from the answer and
 *                 the flag (lib/check-view.js key): no chat text is saved. The newest 500 are kept.
 *
 * Outside the extension (the test page), it falls back to this page's localStorage.
 */
window.ROSE_STORE = (function () {
  const hasChrome = !!(window.chrome && chrome.storage && chrome.storage.local);
  const PREFIX = 'rose-ext-';
  const listeners = [];

  function get(keys) {
    if (hasChrome) return chrome.storage.local.get(keys);
    const out = {};
    keys.forEach(function (k) {
      try { const v = localStorage.getItem(PREFIX + k); if (v !== null) out[k] = JSON.parse(v); } catch (e) { /* ignore */ }
    });
    return Promise.resolve(out);
  }
  function set(items) {
    if (hasChrome) return chrome.storage.local.set(items);
    Object.keys(items).forEach(function (k) { localStorage.setItem(PREFIX + k, JSON.stringify(items[k])); });
    return Promise.resolve();
  }
  function remove(keys) {
    if (hasChrome) return chrome.storage.local.remove(keys);
    keys.forEach(function (k) { localStorage.removeItem(PREFIX + k); });
    return Promise.resolve();
  }
  // Called with { key: newValue } when another page or tab changes something.
  function onChange(fn) { listeners.push(fn); }
  if (hasChrome) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      const out = {};
      Object.keys(changes).forEach(function (k) { out[k] = changes[k].newValue; });
      listeners.forEach(function (fn) { fn(out); });
    });
  } else {
    window.addEventListener('storage', function (e) {
      if (!e.key || e.key.indexOf(PREFIX) !== 0) return;
      const out = {};
      try { out[e.key.slice(PREFIX.length)] = e.newValue === null ? undefined : JSON.parse(e.newValue); } catch (err) { return; }
      listeners.forEach(function (fn) { fn(out); });
    });
  }

  // Every rule starts on, as on the website when there is no setup.
  function defaultSettings() { return { rules: window.ROSE.activeRules(null), terms: [], paused: false, notNames: [], mode: 'work', alwaysCheck: false, setupDone: false, flagsVersion: 3, own: [], extra: {}, leadNote: true, uploads: true }; }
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
      flagsVersion: 3,
      own: Array.isArray(saved.own) ? saved.own : [],
      extra: saved.extra && typeof saved.extra === 'object' ? saved.extra : {},
      leadNote: saved.leadNote !== false,
      uploads: saved.uploads !== false,
    };
    // 0.3.0: switch the new flag types on once for people who set up an older version.
    if (saved.flagsVersion !== 3 && Array.isArray(saved.rules)) {
      const F = window.ROSE_FLAGS;
      const order = window.ROSE.RULES.map(function (r) { return r.id; });
      const rules = out.rules.concat(F.NEW_IN_03.filter(function (id) { return out.rules.indexOf(id) === -1; }));
      out.rules = order.filter(function (id) { return rules.indexOf(id) !== -1; });
    }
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
  function addExample(learned, type, text) {
    const l = learnedFrom(learned);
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

  // The legal flags, switched off for "Everyday" and on for "For my work".
  const LEGAL_FLAGS = ['citation', 'casename'];
  function withMode(s, mode) {
    const rules = s.rules.filter(function (id) { return LEGAL_FLAGS.indexOf(id) === -1; });
    if (mode === 'work') LEGAL_FLAGS.forEach(function (id) { rules.push(id); });
    const order = window.ROSE.RULES.map(function (r) { return r.id; });
    return Object.assign({}, s, { mode: mode, rules: order.filter(function (id) { return rules.indexOf(id) !== -1; }) });
  }

  // One name or term per line (commas also split).
  function parseTerms(text) {
    const seen = {};
    return String(text).split(/\r?\n|,/).map(function (s) { return s.trim(); }).filter(function (s) {
      const k = s.toLowerCase();
      if (s.length < 2 || seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  // This copy's version, from manifest.json. Shield never looks up the latest version online:
  // "Check for updates" just opens the website's list of versions.
  function version() {
    if (window.chrome && chrome.runtime && chrome.runtime.getManifest) return Promise.resolve(chrome.runtime.getManifest().version);
    return fetch('manifest.json').then(function (r) { return r.json(); }).then(function (m) { return m.version; }).catch(function () { return ''; });
  }
  function showVersion() {
    version().then(function (v) {
      document.querySelectorAll('.rose-version').forEach(function (el) { el.textContent = v ? 'Version ' + v : ''; });
    });
  }
  const UPDATES_URL = 'https://worktnoah2006-maker.github.io/rose-shield/use.html#whats-new';

  return { setTick: setTick, learnedFrom: learnedFrom, learnedOffsets: learnedOffsets, undoLearning: undoLearning, resetLearning: resetLearning, addExample: addExample, combined: combined,
    withMode: withMode, LEGAL_FLAGS: LEGAL_FLAGS, version: version, showVersion: showVersion, UPDATES_URL: UPDATES_URL, get: get, set: set, remove: remove, onChange: onChange, defaultSettings: defaultSettings, settingsFrom: settingsFrom, parseTerms: parseTerms };
})();
