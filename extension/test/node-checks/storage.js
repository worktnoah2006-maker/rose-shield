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
  const b = { local: Object.assign({}, start), session: {}, open: false, windows: 1, listeners: [], onMessage: null, onClosed: null, onInstalled: null, title: '', badge: '', version: '0', tabs: [], tabBadge: undefined };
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
    runtime: { id: 'x', getManifest: () => ({ version: b.version }), onMessage: { addListener: (f) => { b.onMessage = f; } }, onInstalled: { addListener: (f) => { b.onInstalled = f; } },
      sendMessage: (m) => new Promise((r, j) => { if (!b.onMessage || !b.onMessage(m, {}, r)) j(new Error('Receiving end does not exist')); }) },
    windows: { onRemoved: { addListener: (f) => { b.onClosed = f; } }, getAll: async () => Array(b.windows).fill({}) },
    action: { setBadgeText: (o) => { if (o.tabId) b.tabBadge = o.text; else b.badge = o.text; }, setBadgeBackgroundColor() {}, setTitle: (o) => { b.title = o.title; } },
    contextMenus: { create() {}, onClicked: { addListener() {} } }, tabs: { create: (o) => { b.tabs.push(o.url); } }, sidePanel: {},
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

  // 0.7.0: the background is an older version, which doesn't know the question, or never answers.
  // Details stay in the page's memory: put back, numbered the same, and never on disk.
  const deaf = (reply) => { const x = browser({}); x.onMessage = null; const w = x.page(); const ask = reply === 'never' ? () => new Promise(() => {}) : () => Promise.resolve(reply); w.chrome.runtime.sendMessage = ask; return [x, w]; };
  for (const [what, reply, kind] of [['answers without {ok: true}', undefined, 'old'], ['answers {ok: false}', { ok: false }, 'silent'], ['never answers', 'never', 'silent']]) {
    const [x, w] = deaf(reply), T = w.ROSE_STORE; let told = '', said = null;
    if (!T.trouble) { ok(false, 'a background that ' + what + ': not handled'); continue; }
    T.onTrouble((k) => { told = k; }); T.onChange((c) => { if (c.vault) said = c.vault; });
    let t1 = Date.now(); await T.get(['settings', 'vault']); const first = Date.now() - t1;
    t1 = Date.now();
    const v1 = w.ROSE_ENGINE.Vault.fromJSON((await T.get(['vault'])).vault); const a1 = v1.placeholderFor('NAME', 'Odette Marlow');
    await T.set({ vault: v1.toJSON() });
    const v3 = w.ROSE_ENGINE.Vault.fromJSON((await T.get(['vault'])).vault); const a3 = v3.placeholderFor('NAME', 'Odette Marlow');
    ok(first < 1300 && Date.now() - t1 < 1300, 'a background that ' + what + ': nobody waits longer than about a second (' + first + ' ms, then ' + (Date.now() - t1) + ' ms)');
    ok(a1 === '[NAME_1]' && a3 === a1 && v3.restore('Dear [NAME_1]').text === 'Dear Odette Marlow' && said && said.entries.length === 1, 'the details stay in the page, with the same number, and its other parts hear of them');
    ok(!JSON.stringify(x.local).includes('Odette') && !x.session.vault && x.local.vaultCounters.NAME === 1, 'on disk: only the last number');
    for (let i = 0; i < 80 && !told; i++) await wait(100);
    ok(told === kind && T.trouble() === kind && (kind === 'old') === /old version/.test(T.troubleText(kind)[0]) && /chrome:\/\/extensions/.test(T.troubleText(kind)[1]), 'and Shield says why: ' + T.troubleText(told || 'silent').join(' '));
    t1 = Date.now(); await T.get(['vault']); await T.set({ vault: v3.toJSON() }); ok(Date.now() - t1 < 100, 'after that, no wait at all');
    // “Forget saved details” in Settings reaches a page that keeps its own.
    await x.page(true).ROSE_STORE.remove(['vault']); await wait(5);
    ok((await T.get(['vault'])).vault.entries.length === 0 && !('forget' in x.local), '“Forget” reaches this page too, and leaves nothing behind');
  }
  // A background that is only slow to start isn't taken for a broken one.
  { const x = browser({}), w = x.page(), T = w.ROSE_STORE; let told = '';
    if (T.onTrouble) T.onTrouble((k) => { told = k; });
    const t1 = Date.now(), v1 = w.ROSE_ENGINE.Vault.fromJSON((await T.get(['vault'])).vault); v1.placeholderFor('NAME', 'Tibor Vance');
    await T.set({ vault: v1.toJSON() }); const ms = Date.now() - t1;
    await wait(1500); x.background(); await wait(3500);
    ok(ms < 1500 && !told && T.trouble && !T.trouble() && x.session.vault && x.session.vault.entries.length === 1 && !JSON.stringify(x.local).includes('Tibor'), 'a background that starts after 2 seconds: no wait, no warning, and the details move to the browser’s memory');
  }

  // Two chat pages that keep their own details: two people never get the same number.
  { const x = browser({}), tab = () => { const w = x.page(), t = { w, S: w.ROSE_STORE, V: w.ROSE_ENGINE.Vault, v: null }; w.chrome.runtime.sendMessage = () => new Promise(() => {}); t.S.onChange((c) => { if ('vault' in c) t.v = t.V.fromJSON(c.vault); }); return t; };
    const one1 = tab(), two1 = tab(); for (const t of [one1, two1]) t.v = t.V.fromJSON((await t.S.get(['vault'])).vault);
    const n1 = one1.v.placeholderFor('NAME', 'Odette Marlow'); await one1.S.set({ vault: one1.v.toJSON() }); await wait(5);
    const n2 = two1.v.placeholderFor('NAME', 'Tibor Vance'); await two1.S.set({ vault: two1.v.toJSON() }); await wait(5);
    ok(n1 !== n2 && one1.v.restore(n1 + n2).text === 'Odette Marlow' + n2 && two1.v.restore(n1 + n2).text === n1 + 'Tibor Vance' && !/Odette|Tibor/.test(JSON.stringify(x.local)), 'two pages that keep their own details never give two people one number: ' + n1 + ', ' + n2);
  }
  // A blank in the person's own template, [Name 1], stays a blank after the details are saved and read again.
  { const x = browser({}); x.background(); await wait(5); const w = x.page(), T = w.ROSE_STORE, E = w.ROSE_ENGINE; let v = E.Vault.fromJSON((await T.get(['vault'])).vault), other = null; x.page().ROSE_STORE.onChange((c) => { if (c.vault) other = c.vault; });
    const hide = (t) => E.protect(t, { rules: w.ROSE.activeRules(null), terms: ['Odette Marlow'], notNames: [], vault: v, nameChoice: 'hide', amountChoice: 'hide', healthChoice: 'hide' });
    hide('Write to Odette Marlow'); hide('My template: Dear [Name 1], hello.'); await T.set({ vault: v.toJSON() }); await wait(5);
    const back = async (d) => E.Vault.fromJSON(d).restore('Dear [Name 1], about [NAME_1]').text, right = 'Dear [Name 1], about Odette Marlow';
    ok((await back((await x.page().ROSE_STORE.get(['vault'])).vault)) === right && (await back(other)) === right, 'a blank in the person’s own template isn’t filled in with somebody’s name, in this page or another');
    await T.remove(['vault']); ok(!(await T.get(['vault'])).vault.own, '“Forget” forgets the blanks too');
  }
  // Shield was reloaded under an open page: Chrome makes every call throw at once.
  { const x = browser({}); x.background(); await wait(5); const w = x.page(), T = w.ROSE_STORE; await T.get(['settings', 'vault']);
    const stop = () => { throw new Error('Extension context invalidated.'); }; let threw = false, refused = false;
    for (const a of ['local', 'session']) for (const k of ['get', 'set', 'remove']) w.chrome.storage[a][k] = stop; w.chrome.runtime.sendMessage = stop;
    try { await T.set({ vault: vault(2) }); } catch (e) { threw = true; }
    let now = null; try { now = T.get(['vault']); } catch (e) { threw = true; } await Promise.resolve(now).catch(() => { refused = true; });
    ok(!threw && refused && T.trouble() === 'gone', 'after Shield is reloaded under a page, a failed save doesn’t stop the check, and the page says to reload it');
  }

  // Background never answers: the page still starts.
  b = browser({}); p = b.page();
  const t = Date.now();
  d = await p.ROSE_STORE.get(['settings', 'vault']);
  await p.ROSE_STORE.set({ vault: vault(1) });
  ok(d.vault.entries.length === 0 && Date.now() - t < 12000, 'without the background script, the page still starts and a send isn’t held up');

  // Old settings.
  const S = p.ROSE_STORE, rules = p.ROSE.RULES.map((x) => x.id);
  let s = S.settingsFrom({ rules: ['names', 'health', 'casename'], flagsVersion: 3, mode: 'work' });
  ok(s.rules.includes('health') && s.rules.includes('secrets') && !s.rules.includes('citation') && s.flagsVersion === 5 && same(s.ask, { amounts: 'ask', names: 'ask', health: 'ask' }), 'version 3 settings: health and secrets added, choices kept: ' + s.rules.join(','));
  s = S.settingsFrom({ rules: ['names'], flagsVersion: 3, mode: 'everyday' });
  ok(s.rules.includes('citation') && !s.rules.includes('casename'), 'version 3 Everyday: references on, court cases still off');
  s = S.settingsFrom({ rules: ['names'], flagsVersion: 4, mode: 'everyday', autoNames: true });
  ok(same(s.rules, ['names', 'health']) && same(s.ask, { amounts: 'ask', names: 'hide', health: 'ask' }) && !('autoNames' in s), 'version 4 settings: only health is added, and “hide every name” becomes “always hide” for names');
  s = S.settingsFrom({ rules: ['names'], flagsVersion: 5, mode: 'everyday', autoNames: true, ask: { amounts: 'send', names: 'send', health: 'hide' } });
  ok(same(s.rules, ['names']) && same(s.ask, { amounts: 'send', names: 'ask', health: 'hide' }), 'version 5 settings are left alone; names can’t be set to “always send”');
  ok(same(S.settingsFrom({ rules: [], flagsVersion: 5, ask: { amounts: 'x', health: 1 } }).ask, { amounts: 'ask', names: 'ask', health: 'ask' }) && same(S.settingsFrom({ rules: [], ask: 'hide' }).ask, { amounts: 'ask', names: 'ask', health: 'ask' }), 'a damaged choice goes back to asking');
  const V0 = JSON.parse(read('extension/manifest.json')).version;
  ok(S.RELEASE.version === V0 && /^\d{4}-\d\d-\d\d$/.test(S.RELEASE.date), 'store.js has the release date of the version in manifest.json (' + V0 + ')');
  const M = JSON.parse(read('extension/manifest.json'));
  ok(M.description.length <= 132 && !M.update_url, 'the description fits the stores’ 132 characters: ' + M.description.length);
  ok(S.fromStore() === false, 'loaded from a folder: Settings shows the zip steps');
  p.chrome.runtime.getManifest = () => ({ version: '0', update_url: 'https://example.com/crx' });
  ok(S.fromStore() === true, 'from a store: it doesn’t');
  const day = (n) => new Date(S.RELEASE.date + 'T12:00:00').getTime() + n * 864e5;
  ok(S.daysOld(day(0)) === 0 && S.daysOld(day(-3)) === 0 && S.daysOld(day(61)) === 61 && S.ageText(0) === 'released today' && S.ageText(1) === 'released 1 day ago' && S.ageText(61) === 'released 2 months ago', 'the age of this version, in words');
  ok(same(S.withMode(S.settingsFrom({ flagsVersion: 5, rules: rules }), 'everyday').rules, rules.filter((x) => x !== 'casename')), 'Everyday switches off only casename');
  ok(same(S.parseTerms('1. Ann Lee\r\n• Bo Diaz, ann lee\n"Cy Ng"\tDee Fox; E\n3M\n2nd Street'), ['Ann Lee', 'Bo Diaz', 'Cy Ng', 'Dee Fox', '3M', '2nd Street']), 'a pasted list: bullets, numbers, quotes and repeats go');
  ok(S.parseTerms(Array.from({ length: 6000 }, (x, i) => 'Name ' + i).join('\n')).length === 5000, 'a very long list is cut at 5,000');

  // Setup files.
  const X = p.ROSE_SETUP_FILE, mine = Object.assign(S.defaultSettings(), { terms: ['Ann Lee'], ask: { amounts: 'send', names: 'hide', health: 'ask' }, mode: 'everyday',
    rules: ['names', 'citation'], own: [{ id: 'own-a1', name: 'US law', description: 'mentions of US law', phrases: ['HIPAA'], level: 'clear' }], extra: { nosource: ['insiders say'] } });
  ok(!X.build(mine, false).includes('Ann Lee') && X.build(mine, true).includes('Ann Lee'), 'the names list is in the file only when asked for');
  let f = X.read(X.build(mine, true));
  const theirs = Object.assign(S.defaultSettings(), { terms: ['ann lee', 'Bo Diaz'] });
  let list = X.changes(theirs, f.data);
  ok(list.some((c) => c.off && /account/i.test(c.text)) && list.some((c) => /Adds your own flag/.test(c.text)) && !list.some((c) => c.names), 'opening says what will change: ' + list.length + ' lines, names already there are not repeated');
  let next = X.apply(theirs, f.data);
  ok(same(next.terms, ['ann lee', 'Bo Diaz']) && same(next.rules, ['names', 'citation']) && next.own.length === 1 && same(next.ask, mine.ask) && theirs.own.length === 0, 'applying merges names and leaves the old settings object alone');
  ok(X.changes(next, f.data).length === 0, 'opening the same file twice changes nothing');
  const good = JSON.parse(X.build(mine, true));
  const refused = (change, why) => { const o = JSON.parse(JSON.stringify(good)); change(o); const r2 = X.read(JSON.stringify(o)); ok(!!r2.error && !r2.data, 'refused: ' + why + ' (' + r2.error + ')'); };
  ok(!!X.read('hello').error && !!X.read('[]').error && !!X.read('null').error && !!X.read('{"rules":[]}').error, 'refused: not a setup file');
  ok(!!X.read('x'.repeat(3e6)).error, 'refused: too big');
  ok(list.some((c) => c.off && c.text === 'Payment amounts: always sent as written, without asking') && list.some((c) => c.text === 'Names it spots: always hidden, without asking'), 'opening says what won’t be asked about any more');
  const older = JSON.parse(JSON.stringify(good)); delete older.ask;
  ok(good.autoNames === true && same(X.apply(Object.assign(S.defaultSettings(), { ask: { amounts: 'hide', names: 'ask', health: 'send' } }), X.read(JSON.stringify(older)).data).ask, { amounts: 'hide', names: 'hide', health: 'send' }), 'a file from 0.5.0 changes only the choice about names');
  refused((o) => { o.ask.names = 'send'; }, 'a choice to always send names');
  refused((o) => { o.ask = ['hide']; }, 'choices of the wrong type');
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

  // 0.7.0: several pages open at once. Every save keeps what another page saved.
  b = browser({}); b.background();
  const one = b.page(true).ROSE_STORE, two = b.page(true).ROSE_STORE;
  await one.get(['settings']); await two.get(['settings']);
  await one.update({ terms: ['Odette Marlow', 'Tibor Vance'] });
  await two.update((now) => ({ mode: 'everyday', rules: two.withMode(now, 'everyday').rules, setupDone: true }));
  await Promise.all([one.update({ leadNote: false }), one.update({ uploads: false }), one.update((now) => ({ notNames: now.notNames.concat(['Larch']) }))]);
  let after = one.settingsFrom(b.local.settings);
  ok(same(after.terms, ['Odette Marlow', 'Tibor Vance']) && after.mode === 'everyday' && !after.leadNote && !after.uploads && same(after.notNames, ['Larch']), 'one page’s save never undoes another’s, and quick saves all count');
  ok(same(one.mergeTerms([], ['Ann Lee'], ['Odette Marlow']), ['Ann Lee', 'Odette Marlow']) && same(one.mergeTerms(['A1', 'B1'], ['B1', 'C1'], ['A1', 'B1', 'D1']), ['B1', 'C1', 'D1']) && same(one.mergeTerms(['A1'], [], ['A1', 'B1']), ['B1']) && same(one.mergeTerms(['a1', 'B1'], ['A1', 'B1'], ['A1']), ['A1']), 'the names list: what was added or taken out in a box is added to or taken out of the saved list');
  ok(!['welcome', 'settings', 'popup', 'content', 'uploads', 'sidepanel'].some((x) => /STORE\.set\(\{ ?settings/.test(read('extension/' + x + '.js'))), 'no page writes back all the settings it read');

  // Paused shows on the button, everywhere, also after a restart.
  await one.update({ paused: true }); await wait(5);
  ok(b.badge === 'off' && /paused/.test(b.title), 'paused: the button says “off”, and its name says it in words: ' + b.title);
  b.onMessage({ type: 'rose-health', ok: true, paused: true }, { tab: { id: 7 } });
  ok(b.tabBadge === null && /paused/.test(b.title), 'a chat tab shows the same “off”');
  b.badge = ''; b.background(); await wait(5);
  ok(b.badge === 'off', 'after a restart it still says so');
  await one.update({ paused: false }); await wait(5);
  ok(b.badge === '' && b.title === 'R.O.S.E. Shield', 'turned back on: the button is plain again');
  b.onMessage({ type: 'rose-health', ok: false }, { tab: { id: 7 } });
  ok(b.tabBadge === '!' && /not protecting/.test(b.title), 'the red “!” is still its own sign');

  // What changed: once for 0.6 to 0.7, not for 0.7.0 to 0.7.1.
  b.version = '0.7.0'; b.tabs = [];
  b.onInstalled({ reason: 'update', previousVersion: '0.2.1' });
  ok(same(b.tabs, ['changed.html']) && fs.existsSync(root + '/extension/changed.html'), 'an update from 0.2.1 opens “What changed” once');
  b.version = '0.6.1'; b.tabs = []; b.onInstalled({ reason: 'update', previousVersion: '0.6.0' }); b.onInstalled({ reason: 'chrome_update' });
  ok(!b.tabs.length, 'an update from 0.6.0 to 0.6.1, or of the browser, opens nothing');
  b.tabs = []; b.onInstalled({ reason: 'install' });
  ok(same(b.tabs, ['welcome.html']), 'a new install opens the welcome page');

  // The line about a newer version.
  ok(!one.remindNow(null, day(59)) && one.remindNow(null, day(61)) && !one.remindNow(new Date(day(61)).toISOString().slice(0, 10), day(80)) && one.remindNow(new Date(day(61)).toISOString().slice(0, 10), day(92)), 'the line about a newer version: after 60 days, at most once in 30');

  // Nothing real in saved examples, and no "Search for it" with a hidden person's surname.
  const c2 = { console, setTimeout }; c2.window = c2; c2.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; c2.sessionStorage = c2.localStorage; c2.addEventListener = () => {}; vm.createContext(c2);
  ['site/first-names.js', 'site/flags.js', 'site/check-view.js', 'site/rose-setup.js', 'site/engine.js', 'extension/store.js'].forEach((f) => vm.runInContext(read(f), c2));
  const kept = c2.ROSE_STORE.addExample(null, 'vague', 'Emily Ross pays $400 for asthma at Bluefin', ['Bluefin']).examples[0].text;
  ok(!/Emily|Ross|400|asthma|Bluefin/i.test(kept), 'details sent as written are swapped out of saved examples');
  const priv = c2.ROSE_STORE.privateWords({ entries: [{ kind: 'NAME', value: 'Maria Chen' }] }, { terms: ['Oakfield Joinery'] });
  const link = (q) => c2.ROSE_VIEW.searchUrl('casename', q, priv);
  ok(!link('Chen v. Lakeside Freight') && !link('Oakfield v. Lakeside') && !!link('Marsh v. Oduya'), 'no search link for a hidden person’s surname');
  // A placeholder typed by the person keeps its number.
  const v2 = new c2.ROSE_ENGINE.Vault(), typed = 'As [NAME_1] said, call Sarah Chen.';
  const r2 = c2.ROSE_ENGINE.protect(typed, { rules: c2.ROSE.activeRules(null), terms: ['Sarah Chen'], vault: v2 });
  ok(/\[NAME_2\]/.test(r2.safeText) && v2.restore(r2.safeText).text === typed, 'a typed [NAME_1] never turns into somebody else');

  console.log(bad ? bad + ' FAILED' : 'all passed');
  process.exit(bad ? 1 : 0);
})();
