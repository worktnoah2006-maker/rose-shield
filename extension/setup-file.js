/*
 * R.O.S.E. Shield: sharing a setup between people, with a file (0.5.0). There's no server: one person
 * saves the file in Settings, hands it over however they like, and the others open it in Settings.
 *
 *   build(settings, withNames)     -> the file's text. Without withNames, no name is in it.
 *   read(text, checkOwn)           -> { data } or { error: 'plain words' }. Nothing is changed.
 *   apply(settings, data)          -> new settings. Rules, "What you use AI for" and the choices under
 *                                     "When Shield isn't sure" become the file's. Lists only grow: names, your own flags
 *                                     and added words are added to what's there.
 *   changes(settings, data)        -> what apply() would do, as [{ text, off, names }] (off: it switches
 *                                     something off)
 *
 * The file may come from anyone, so nothing in it is trusted: read() copies only the fields it knows,
 * of the right type and length, into new objects, and refuses the whole file if one doesn't fit.
 * The page shows its text as text, never as HTML.
 *
 * checkOwn(description) -> a reason to refuse one of the file's own flags, or null (AI.ownFlagProblem).
 */
window.ROSE_SETUP_FILE = (function () {
  'use strict';
  const KIND = 'R.O.S.E. Shield setup';
  const VERSION = 1;
  const NAME = 'rose-shield-setup.json';
  const MAX = { file: 2 * 1024 * 1024, own: 200, ownName: 40, ownText: 1000, phrases: 5000, words: 5000, word: 200 };

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObject(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function ruleIds() { return window.ROSE.RULES.map(function (r) { return r.id; }); }
  function extraIds() { const F = window.ROSE_FLAGS; return F.IDS.filter(function (id) { return !F.TYPES[id].ai && id !== 'nosources'; }); }

  function build(s, withNames) {
    const out = {
      kind: KIND, version: VERSION,
      note: withNames ? 'This file holds a list of names. Share it only with people who may see them.' : 'This file holds settings only. It has no names from the names list.',
      // autoNames is for 0.5.0, which can open this file too.
      mode: s.mode, autoNames: s.ask.names === 'hide', ask: Object.assign({}, s.ask), rules: s.rules,
      own: s.own.map(function (o) { return { id: o.id, name: o.name, description: o.description, phrases: o.phrases, level: o.level, off: !!o.off }; }),
      extra: s.extra,
    };
    if (withNames) out.names = s.terms;
    return JSON.stringify(out, null, 2) + '\n';
  }

  function Refused(message) { this.message = message; }
  function refuse(message) { throw new Refused(message); }
  // One line of plain text: no control characters or marks that change the reading direction.
  function line(v, max, what) {
    if (typeof v !== 'string') refuse('Its ' + what + ' can’t be read.');
    const t = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > max) refuse('Its ' + what + ' has an entry that is too long.');
    return t;
  }
  function lines(v, count, max, what) {
    if (!Array.isArray(v)) refuse('Its ' + what + ' can’t be read.');
    if (v.length > count) refuse('Its ' + what + ' is too long.');
    const seen = new Set();
    return v.map(function (x) { return line(x, max, what); }).filter(function (t) {
      const k = t.toLowerCase();
      if (t.length < 2 || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function read(text, checkOwn) {
    if (String(text).length > MAX.file) return { error: 'This file is too big to be a setup file. Nothing was changed.' };
    let d;
    try { d = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { d = null; }
    if (!isObject(d) || !has(d, 'kind') || d.kind !== KIND) return { error: 'This isn’t a R.O.S.E. Shield setup file. Nothing was changed.' };
    if (d.version !== VERSION) return { error: 'This file was made by a different version of R.O.S.E. Shield. Update Shield on both computers, then save the file again. Nothing was changed.' };
    try {
      const F = window.ROSE_FLAGS;
      const known = ruleIds();
      if (!Array.isArray(d.rules) || d.rules.length > 200 || d.rules.some(function (r) { return typeof r !== 'string'; })) refuse('Its rules can’t be read.');
      if (d.mode !== 'work' && d.mode !== 'everyday') refuse('Its “What you use AI for” choice can’t be read.');
      if (typeof d.autoNames !== 'boolean') refuse('Its choice about names can’t be read.');
      // A file from 0.5.0 has the choice about names only: the other two stay as they are here.
      const ASK = window.ROSE_STORE.ASK, ask = has(d, 'ask') ? d.ask : { names: d.autoNames ? 'hide' : 'ask' };
      if (!isObject(ask) || Object.keys(ASK).some(function (k) { return has(ask, k) && ASK[k].indexOf(ask[k]) === -1; })) refuse('Its choices about what to ask can’t be read.');
      const own = has(d, 'own') ? d.own : [];
      if (!Array.isArray(own) || own.length > MAX.own) refuse('Its list of flags can’t be read.');
      const extra = has(d, 'extra') ? d.extra : {};
      if (!isObject(extra)) refuse('Its added words can’t be read.');
      const data = {
        mode: d.mode,
        ask: Object.keys(ASK).reduce(function (o, k) { if (has(ask, k)) o[k] = ask[k]; return o; }, {}),
        rules: known.filter(function (id) { return d.rules.indexOf(id) !== -1; }),
        own: own.map(function (o) {
          if (!isObject(o) || typeof o.id !== 'string' || !/^own-[a-z0-9-]{1,40}$/.test(o.id) || !has(F.LEVELS, o.level)) refuse('One of its flags can’t be read.');
          const flag = { id: o.id, name: line(o.name, MAX.ownName, 'list of flags'), description: line(o.description, MAX.ownText, 'list of flags'),
            phrases: lines(o.phrases, MAX.phrases, MAX.word, 'list of flags'), level: o.level, off: o.off === true };
          const why = !flag.name ? 'it has no name' : checkOwn && checkOwn(flag.description);
          if (why) refuse('One of its flags can’t be used. ' + (flag.name ? '“' + flag.name + '”: ' + why : why));
          return flag;
        }),
        extra: {},
        names: has(d, 'names') ? lines(d.names, window.ROSE_STORE.MAX_TERMS, window.ROSE_STORE.MAX_TERM, 'names list') : [],
      };
      extraIds().forEach(function (id) {
        if (!has(extra, id)) return;
        const words = lines(extra[id], MAX.words, MAX.word, 'added words');
        if (words.length) data.extra[id] = words;
      });
      return { data: data };
    } catch (e) {
      if (e instanceof Refused) return { error: 'This setup file can’t be used. ' + e.message.replace(/([^.])$/, '$1.') + ' Nothing was changed.' };
      throw e;
    }
  }

  function added(have, more) {
    const seen = new Set(have.map(function (t) { return t.toLowerCase(); }));
    return more.filter(function (t) { return !seen.has(t.toLowerCase()); });
  }
  function sameFlag(a, b) { return JSON.stringify([a.name, a.description, a.phrases, a.level, !!a.off]) === JSON.stringify([b.name, b.description, b.phrases, b.level, !!b.off]); }

  function apply(s, d) {
    const extra = Object.assign({}, s.extra);
    Object.keys(d.extra).forEach(function (id) { extra[id] = (extra[id] || []).concat(added(extra[id] || [], d.extra[id])); });
    return Object.assign({}, s, {
      mode: d.mode, ask: Object.assign({}, s.ask, d.ask), rules: d.rules.slice(), extra: extra, setupDone: true,
      own: s.own.map(function (o) { return d.own.find(function (n) { return n.id === o.id; }) || o; })
        .concat(d.own.filter(function (n) { return !s.own.some(function (o) { return o.id === n.id; }); })),
      terms: s.terms.concat(added(s.terms, d.names)).slice(0, window.ROSE_STORE.MAX_TERMS),
    });
  }

  function changes(s, d) {
    const F = window.ROSE_FLAGS;
    const out = [];
    const say = function (id) { const r = window.ROSE.RULES.find(function (x) { return x.id === id; }); return F.TYPES[id] ? 'Flag “' + F.TYPES[id].label + '”' : '“' + r.text.replace(/[.]$/, '') + '”'; };
    ruleIds().forEach(function (id) {
      const was = s.rules.indexOf(id) !== -1, now = d.rules.indexOf(id) !== -1;
      if (was && !now) out.push({ text: 'Switches off: ' + say(id), off: true });
      if (!was && now) out.push({ text: 'Switches on: ' + say(id) });
    });
    if (s.mode !== d.mode) out.push({ text: 'Changes “What you use AI for” to ' + (d.mode === 'everyday' ? 'Everyday' : 'For my work') });
    [['amounts', 'Payment amounts'], ['names', 'Names it spots'], ['health', 'Health details']].forEach(function (p) {
      const now = d.ask[p[0]];
      if (now === undefined || now === s.ask[p[0]]) return;
      out.push({ text: p[1] + ': ' + { ask: 'Shield will ask each time', hide: 'always hidden, without asking', send: 'always sent as written, without asking' }[now], off: now === 'send' || s.ask[p[0]] === 'hide' });
    });
    d.own.forEach(function (n) {
      const o = s.own.find(function (x) { return x.id === n.id; });
      if (!o) out.push({ text: 'Adds your own flag “' + n.name + '”: ' + n.description });
      else if (!sameFlag(o, n)) out.push({ text: 'Changes your own flag “' + o.name + '” to “' + n.name + '”: ' + n.description });
    });
    Object.keys(d.extra).forEach(function (id) {
      const more = added(s.extra[id] || [], d.extra[id]);
      if (more.length) out.push({ text: 'Adds ' + more.length + (more.length === 1 ? ' word' : ' words') + ' to “' + F.TYPES[id].label + '”: ' + more.slice(0, 5).join(', ') + (more.length > 5 ? '…' : '') });
    });
    const names = added(s.terms, d.names).slice(0, Math.max(0, window.ROSE_STORE.MAX_TERMS - s.terms.length));
    if (names.length) out.push({ text: 'Adds ' + names.length + (names.length === 1 ? ' name or term' : ' names or terms') + ' to your list', names: names });
    return out;
  }

  return { build: build, read: read, apply: apply, changes: changes, NAME: NAME, MAX_FILE: MAX.file };
})();
