/*
 * Saved settings for the extension, kept on this device only (chrome.storage.local).
 *
 *   settings  { rules: [rule ids switched on], terms: [names and terms to always hide], paused: bool,
 *               notNames: [guessed names the visitor said aren't names, as written; matched ignoring case],
 *               mode: 'work' | 'everyday' (chosen at setup; Everyday switches the legal flags off),
 *               alwaysCheck: bool (second opinion on every finished answer while the side panel is open; starts off),
 *               setupDone: bool (the welcome page's choice was made) }
 *   vault     the hidden details and their placeholders, so answers can be restored later
 *   feedback    counts per flag type, e.g. { citation: { useful: 2, notuseful: 0, dismissed: 1 } }
 *   aiFeedback  the same counts for flags from the AI second opinion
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
  function defaultSettings() { return { rules: window.ROSE.activeRules(null), terms: [], paused: false, notNames: [], mode: 'work', alwaysCheck: false, setupDone: false }; }
  function settingsFrom(saved) {
    const d = defaultSettings();
    if (!saved) return d;
    return {
      rules: Array.isArray(saved.rules) ? saved.rules : d.rules,
      terms: Array.isArray(saved.terms) ? saved.terms : [],
      paused: !!saved.paused,
      notNames: Array.isArray(saved.notNames) ? saved.notNames : [],
      mode: saved.mode === 'everyday' ? 'everyday' : 'work',
      alwaysCheck: !!saved.alwaysCheck,
      setupDone: !!saved.setupDone,
    };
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

  return { withMode: withMode, LEGAL_FLAGS: LEGAL_FLAGS, version: version, showVersion: showVersion, UPDATES_URL: UPDATES_URL, get: get, set: set, remove: remove, onChange: onChange, defaultSettings: defaultSettings, settingsFrom: settingsFrom, parseTerms: parseTerms };
})();
