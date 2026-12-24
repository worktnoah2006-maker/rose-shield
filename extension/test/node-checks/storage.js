// TEST ONLY. Where saved details are kept (0.5.0), old settings, and setup files. Uses a made-up
// chrome.storage: session storage refuses the page until background.js has opened it, as Chrome does.
const fs = require('fs'), vm = require('vm');
const root = process.argv[2];
let bad = 0;
const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) bad++; };
const read = (f) => fs.readFileSync(root + '/' + f, 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function browser(start, quota) {
  const b = { local: Object.assign({}, start), session: {}, open: false, windows: 1, listeners: [], onMessage: null, onClosed: null, title: '' };
  const fire = (area, ch) => b.listeners.forEach((f) => f(ch, area));
  const area = (name, page) => {
    const can = () => { if (name === 'session' && page && !b.open) throw new Error('Access to storage is not allowed from this context.'); };
    return {
      get: async (keys) => { can(); const o = {}; [].concat(keys).forEach((k) => { if (k in b[name]) o[k] = JSON.parse(JSON.stringify(b[name][k])); }); return o; },
      set: async (items) => { can(); if (name === 'session' && quota && JSON.stringify(items).length > quota) throw new Error('Session storage quota bytes exceeded. Values were not stored.');
        const ch = {}; Object.keys(items).forEach((k) => { b[name][k] = JSON.parse(JSON.stringify(items[k])); ch[k] = { newValue: b[name][k] }; }); fire(name, ch); },
      remove: async (keys) => { can(); const ch = {}; [].concat(keys).forEach((k) => { if (k in b[name]) { delete b[name][k]; ch[k] = {}; } }); if (Object.keys(ch).length) fire(name, ch); },
      setAccessLevel: async () => { b.open = true; },
    };
  };
  b.chrome = (page) => ({
    storage: { local: area('local', page), session: area('session', page), onChanged: { addListener: (f) => b.listeners.push(f) } },
    runtime: { id: 'x', getManifest: () => ({ version: '0' }), onMessage: { addListener: (f) => { b.onMessage = f; } }, onInstalled: { addListener() {} },
      sendMessage: (m) => new Promise((r, j) => { if (!b.onMessage || !b.onMessage(m, {}, r)) j(new Error('Receiving end does not exist')); }) },
    windows: { onRemoved: { addListener: (f) => { b.onClosed = f; } }, getAll: async () => Array(b.windows).fill({}) },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {}, setTitle: (o) => { b.title = o.title; } },
    contextMenus: { create() {}, onClicked: { addListener() {} } }, tabs: { create() {} }, sidePanel: {},
  });
  b.background = () => vm.runInNewContext(read('extension/background.js'), { chrome: b.chrome(false), URL, Promise });
  b.page = (inExtension) => {
    const w = { chrome: b.chrome(!inExtension), console, setTimeout, Promise, addEventListener() {}, document: { querySelectorAll: () => [] } };
    w.window = w; vm.createContext(w);
    ['site/first-names.js', 'site/flags.js', 'site/rose-setup.js', 'site/engine.js', 'extension/store.js', 'extension/setup-file.js'].forEach((f) => vm.runInContext(read(f), w));
    return w;
  };
  return b;
}
const vault = (n) => ({ entries: Array.from({ length: n }, (x, i) => ({ placeholder: '[NAME_' + (i + 1) + ']', kind: 'NAME', value: 'Person number ' + i })), counters: { NAME: n } });

(async () => {
  // The page asks before the background is up.
  let b = browser({ vault: vault(3) });
  let p = b.page();
  const early = p.ROSE_STORE.get(['settings', 'vault']);
  await wait(150);
  b.background();
  let d = await early;
  ok(d.vault.entries.length === 3 && !('vault' in b.local) && b.session.vault.entries.length === 3, 'update: old details move from disk to memory, and a page that asks early still gets them');
  ok(same(b.local.vaultCounters, { NAME: 3 }), 'only the numbers stay on disk: ' + JSON.stringify(b.local));

  // Two tabs.
  const q = b.page();
  let heard = null;
  q.ROSE_STORE.onChange((c) => { heard = c; });
  await p.ROSE_STORE.set({ vault: vault(4) });
  ok(heard && heard.vault && heard.vault.entries.length === 4 && !('vault' in b.local), 'another tab hears about new details');

  // Closing the browser.
  b.windows = 1; b.onClosed(); await wait(5);
  ok(b.session.vault.entries.length === 4, 'closing one of two windows keeps the details');
  b.windows = 0; b.onClosed(); await wait(5);
  ok(!b.session.vault, 'closing the last window deletes them, even if the browser keeps running');
  b.session = {};
  d = await b.page().ROSE_STORE.get(['vault']);
  const v = p.ROSE_ENGINE.Vault.fromJSON(d.vault);
  ok(d.vault.entries.length === 0 && v.placeholderFor('NAME', 'Someone New') === '[NAME_5]', 'after that, a new name gets a new number, never an old chat’s: [NAME_5]');
  const r = v.restore('Dear [NAME_1],');
  ok(r.text === 'Dear [NAME_1],' && r.unknown.length === 1, 'an old placeholder stays as it is');

  // Forget.
  await p.ROSE_STORE.set({ vault: vault(6) });
  await p.ROSE_STORE.remove(['vault']);
  d = await p.ROSE_STORE.get(['vault']);
  ok(!b.session.vault && d.vault.entries.length === 0 && d.vault.counters.NAME === 6, '“Forget saved details” deletes at once and keeps the numbers');

  // No room.
  b = browser({}, 3000); b.background(); p = b.page();
  await p.ROSE_STORE.set({ vault: vault(100) });
  ok(b.session.vault.entries.length > 5 && b.session.vault.entries.slice(-1)[0].placeholder === '[NAME_100]' && b.session.vault.counters.NAME === 100, 'no room: the oldest go, the newest ' + b.session.vault.entries.length + ' stay, and nothing fails');

  // Background never answers: the page still starts.
  b = browser({}); p = b.page();
  const t = Date.now();
  d = await p.ROSE_STORE.get(['settings', 'vault']);
  await p.ROSE_STORE.set({ vault: vault(1) });
  ok(d.vault.entries.length === 0 && Date.now() - t < 12000, 'without the background script, the page still starts and a send isn’t held up');

  // Old settings.
  const S = p.ROSE_STORE, rules = p.ROSE.RULES.map((x) => x.id).filter((x) => x !== 'health'), hasSecrets = rules.includes('secrets');
  let s = S.settingsFrom({ rules: ['names', 'health', 'casename'], flagsVersion: 3, mode: 'work' });
  ok(!s.rules.includes('health') && (!hasSecrets || s.rules.includes('secrets')) && !s.rules.includes('citation') && s.flagsVersion === 4 && s.autoNames === false, 'version 3 settings: health gone, secrets added, choices kept: ' + s.rules.join(','));
  s = S.settingsFrom({ rules: ['names'], flagsVersion: 3, mode: 'everyday' });
  ok(s.rules.includes('citation') && !s.rules.includes('casename'), 'version 3 Everyday: references on, court cases still off');
  s = S.settingsFrom({ rules: ['names'], flagsVersion: 4, mode: 'everyday', autoNames: true });
  ok(same(s.rules, ['names']) && s.autoNames, 'version 4 settings are left alone');
  ok(same(S.withMode(S.settingsFrom({ flagsVersion: 4, rules: rules }), 'everyday').rules, rules.filter((x) => x !== 'casename')), 'Everyday switches off only casename');
  ok(same(S.parseTerms('1. Ann Lee\r\n• Bo Diaz, ann lee\n"Cy Ng"\tDee Fox; E\n3M\n2nd Street'), ['Ann Lee', 'Bo Diaz', 'Cy Ng', 'Dee Fox', '3M', '2nd Street']), 'a pasted list: bullets, numbers, quotes and repeats go');
  ok(S.parseTerms(Array.from({ length: 6000 }, (x, i) => 'Name ' + i).join('\n')).length === 5000, 'a very long list is cut at 5,000');

  // Setup files.
  const X = p.ROSE_SETUP_FILE, mine = Object.assign(S.defaultSettings(), { terms: ['Ann Lee'], autoNames: true, mode: 'everyday',
    rules: ['names', 'citation'], own: [{ id: 'own-a1', name: 'US law', description: 'mentions of US law', phrases: ['HIPAA'], level: 'clear' }], extra: { nosource: ['insiders say'] } });
  ok(!X.build(mine, false).includes('Ann Lee') && X.build(mine, true).includes('Ann Lee'), 'the names list is in the file only when asked for');
  let f = X.read(X.build(mine, true));
  const theirs = Object.assign(S.defaultSettings(), { terms: ['ann lee', 'Bo Diaz'] });
  let list = X.changes(theirs, f.data);
  ok(list.some((c) => c.off && /account/i.test(c.text)) && list.some((c) => /Adds your own flag/.test(c.text)) && !list.some((c) => c.names), 'opening says what will change: ' + list.length + ' lines, names already there are not repeated');
  let next = X.apply(theirs, f.data);
  ok(same(next.terms, ['ann lee', 'Bo Diaz']) && same(next.rules, ['names', 'citation']) && next.own.length === 1 && next.autoNames && theirs.own.length === 0, 'applying merges names and leaves the old settings object alone');
  ok(X.changes(next, f.data).length === 0, 'opening the same file twice changes nothing');
  const good = JSON.parse(X.build(mine, true));
  const refused = (change, why) => { const o = JSON.parse(JSON.stringify(good)); change(o); const r2 = X.read(JSON.stringify(o)); ok(!!r2.error && !r2.data, 'refused: ' + why + ' (' + r2.error + ')'); };
  ok(!!X.read('hello').error && !!X.read('[]').error && !!X.read('null').error && !!X.read('{"rules":[]}').error, 'refused: not a setup file');
  ok(!!X.read('x'.repeat(3e6)).error, 'refused: too big');
  refused((o) => { o.version = 2; }, 'another version');
  refused((o) => { o.rules = 'names'; }, 'rules of the wrong type');
  refused((o) => { o.names = ['a'.repeat(300)]; }, 'a name that is too long');
  refused((o) => { o.names = [{}]; }, 'a name that isn’t text');
  refused((o) => { o.names = Array(6000).fill('Name'); }, 'too many names');
  refused((o) => { o.own[0].id = 'citation'; }, 'an own flag that pretends to be a built-in one');
  refused((o) => { o.own[0].level = '__proto__'; }, 'a level that doesn’t exist');
  const odd = X.read(JSON.stringify(good).replace('"extra":{', '"paused":true,"uploads":false,"extra":{"__proto__":["x1"],"names":["y1"],').replace('"names","citation"', '"names","citation","madeup"'));
  next = X.apply(S.defaultSettings(), odd.data);
  ok(next.paused === false && next.uploads === true && same(Object.keys(next.extra), ['nosource']) && !next.rules.includes('madeup'), 'fields it doesn’t know are ignored (it can’t pause Shield or stop file checks)');
  ok(X.read(JSON.stringify(Object.assign({}, good, { names: ['Bo\u202eDiaz\n<b>'] }))).data.names[0] === 'Bo Diaz <b>', 'control characters are taken out of names');
  ok(!!X.read(JSON.stringify(good), () => 'no').error, 'own flags go through the same check as ones typed in Settings');

  console.log(bad ? bad + ' FAILED' : 'all passed');
  process.exit(bad ? 1 : 0);
})();
