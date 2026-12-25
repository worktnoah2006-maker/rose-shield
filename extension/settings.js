/* R.O.S.E. Shield extension: settings page. */
(function () {
  const F = window.ROSE_FLAGS;
  const STORE = window.ROSE_STORE;
  const $ = function (id) { return document.getElementById(id); };
  let settings = STORE.defaultSettings();
  let filled = [];   // the names list the box was filled with

  // Saves only what changed, on top of what is saved now (store.js update). change: see there. The page's
  // own copy changes first, so that the message about this save doesn't draw everything again.
  function save(change) {
    settings = Object.assign({}, settings, typeof change === 'function' ? change(settings) : change);
    return STORE.update(change).then(function (s) { settings = s; return s; });
  }
  function fillTerms(terms) { filled = terms; $('terms').value = terms.join('\n'); }

  // Honest wording where the rule can't do everything its name suggests.
  function wording(r) {
    if (r.id === 'payments' && settings.ask.amounts !== 'ask') return settings.ask.amounts === 'hide' ? 'Hide payment amounts.' : 'Spot payment amounts. They’re always sent as written: you chose that below.';
    if (r.id === 'health' && settings.ask.health !== 'ask') return settings.ask.health === 'hide' ? 'Hide health information.' : 'Spot health information. It’s always sent as written: you chose that below.';
    if (r.id !== 'names') return r.text;
    return 'Hide names that follow a title, such as Mr. or Dr., and ' + (settings.ask.names === 'hide' ? 'hide other names it spots' : 'ask about other names it spots') + ', such as "Sarah Chen". It will miss some, so add the names you use to your list below.';
  }

  function checkbox(rule, text) {
    const label = document.createElement('label');
    label.className = 'rule';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = settings.rules.indexOf(rule.id) !== -1;
    box.addEventListener('change', function () {
      if (!box.checked && F.FLOOR.indexOf(rule.id) !== -1 && $('in-done')) {
        $('in-done').textContent = '“' + F.TYPES[rule.id].label + '” is off. Your clicks can’t quiet this kind of flag, so it stays off until you switch it on here.';
      }
      const on = box.checked;
      save(function (now) {
        return { rules: window.ROSE.RULES.map(function (r) { return r.id; }).filter(function (id) { return id === rule.id ? on : now.rules.indexOf(id) !== -1; }) };
      });
    });
    const span = document.createElement('span');
    span.textContent = text;
    label.append(box, span);
    return label;
  }

  function renderRules() {
    $('rules-out').textContent = '';
    $('rules-in').textContent = '';
    window.ROSE.RULES.filter(function (r) { return r.side === 'out'; }).forEach(function (r) {
      $('rules-out').appendChild(checkbox(r, wording(r)));
    });
    $('health-note').textContent = window.ROSE.HEALTH_NOTE;
    Object.keys(F.FAMILIES).forEach(function (fam) {
      const h = document.createElement('h3');
      h.textContent = F.FAMILIES[fam].label;
      const intro = document.createElement('p');
      intro.className = 'muted';
      intro.textContent = F.FAMILIES[fam].intro;
      const box = document.createElement('div');
      box.className = 'rule-list';
      window.ROSE.RULES.filter(function (r) { return r.side === 'in' && r.family === fam; }).forEach(function (r) {
        box.appendChild(checkbox(r, r.text));
      });
      $('rules-in').append(h, intro, box);
    });
  }

  function renderSaved(vaultData) {
    const n = vaultData && Array.isArray(vaultData.entries) ? vaultData.entries.length : 0;
    $('saved-count').textContent = n === 0 ? 'No details in memory.' : n + (n === 1 ? ' detail in memory.' : ' details in memory.');
    $('forget').disabled = n === 0;
  }

  function renderFeedback(counts, id) {
    const box = $(id || 'feedback');
    box.textContent = '';
    const ids = F.allIds().filter(function (id) { return counts && counts[id]; });
    if (!ids.length) { box.appendChild(Object.assign(document.createElement('p'), { textContent: 'No feedback yet.' })); return; }
    const table = document.createElement('table');
    const head = table.insertRow();
    ['Flag', 'Useful', 'Not useful', 'Dismissed'].forEach(function (t) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = t; head.appendChild(th); });
    ids.forEach(function (id) {
      const row = table.insertRow();
      [F.TYPES[id].label, counts[id].useful || 0, counts[id].notuseful || 0, counts[id].dismissed || 0].forEach(function (v) { row.insertCell().textContent = v; });
    });
    box.appendChild(table);
  }

  function renderTicks(ticks) {
    const n = Object.keys(ticks || {}).length;
    $('ticks-count').textContent = n === 0 ? 'No ticks saved.' : n + (n === 1 ? ' tick saved.' : ' ticks saved.');
    $('clear-ticks').disabled = n === 0;
  }

  function renderNotNames() {
    const list = settings.notNames;
    $('notnames-list').textContent = list.length ? list.join(', ') : 'The list is empty.';
    $('clear-notnames').disabled = list.length === 0;
  }

  STORE.showVersion();
  $('how-to-update').textContent = STORE.fromStore()
    ? 'Your browser updates Shield for you. To see it, or to update it yourself, open your browser’s extensions page.'
    : 'To update, download the new zip, replace your rose-shield folder with it, then press the reload arrow on R.O.S.E. Shield’s card on your browser’s extensions page.';
  function renderMode() {
    document.querySelectorAll('input[name="mode"]').forEach(function (r) { r.checked = r.value === settings.mode; });
    $('always-check').checked = settings.alwaysCheck;
    $('lead-note').checked = settings.leadNote;
    $('uploads').checked = settings.uploads;
    Object.keys(STORE.ASK).forEach(function (k) { $('ask-' + k).value = settings.ask[k]; });
  }
  Object.keys(STORE.ASK).forEach(function (k) {
    $('ask-' + k).addEventListener('change', function () {
      const v = $('ask-' + k).value;
      save(function (now) { const ask = Object.assign({}, now.ask); ask[k] = v; return { ask: ask }; }).then(function () {
        renderRules();
        $('ask-done').textContent = 'Saved. ' + { names: 'Names it spots', health: 'Health details', amounts: 'Payment amounts' }[k] + ': ' + { ask: 'Shield asks each time.', hide: 'always hidden.', send: 'always sent as written.' }[v];
      });
    });
  });
  $('uploads').addEventListener('change', function () {
    save({ uploads: $('uploads').checked });
  });
  $('lead-note').addEventListener('change', function () {
    save({ leadNote: $('lead-note').checked });
  });
  document.querySelectorAll('input[name="mode"]').forEach(function (r) {
    r.addEventListener('change', function () {
      if (!r.checked) return;
      save(function (now) { return { mode: r.value, rules: STORE.withMode(now, r.value).rules, setupDone: true }; }).then(function () {
        renderRules();
        $('mode-done').textContent = r.value === 'everyday' ? 'Saved: Everyday. The flag for court cases with no citation is off.' : 'Saved: For my work. The flag for court cases with no citation is on.';
      });
    });
  });
  $('always-check').addEventListener('change', function () {
    save({ alwaysCheck: $('always-check').checked });
  });
  window.ROSE_AI_STATUS.mount($('ai-status'));

  STORE.get(['settings', 'vault', 'feedback', 'aiFeedback', 'learned', 'ticks']).then(function (d) {
    settings = STORE.settingsFrom(d.settings);
    learn = { feedback: d.feedback || {}, aiFeedback: d.aiFeedback || {}, learned: d.learned || null, vault: d.vault || null };
    renderOwn();
    renderExtra();
    renderLearned();
    takePending();
    renderMode();
    renderFeedback(d.aiFeedback, 'ai-feedback');
    renderRules();
    fillTerms(settings.terms);
    renderNotNames();
    renderSaved(d.vault);
    renderTicks(d.ticks);
    renderFeedback(d.feedback);
  });
  STORE.onChange(function (c) {
    // Another page saved something ("Not a name", "Always do this", the welcome page, a second Settings
    // page): show it here. A box being typed in is left alone.
    if ('settings' in c) {
      const now = STORE.settingsFrom(c.settings);
      if (JSON.stringify(now) !== JSON.stringify(settings)) {
        const typing = unsavedNames();
        const typingWords = STORE.parseTerms($('extra-words').value).join('\n') !== (settings.extra[$('extra-type').value] || []).join('\n');
        settings = now;
        renderMode();
        renderRules();
        renderOwn();
        renderNotNames();
        if (!typing) fillTerms(now.terms);
        if (!typingWords) renderExtra();
      }
    }
    if ('vault' in c) renderSaved(c.vault);
    if ('ticks' in c) renderTicks(c.ticks);
    if ('feedback' in c) renderFeedback(c.feedback);
    if ('aiFeedback' in c) renderFeedback(c.aiFeedback, 'ai-feedback');
    let again = false;
    ['feedback', 'aiFeedback', 'learned', 'vault'].forEach(function (k) { if (k in c) { learn[k] = c[k]; again = true; } });
    if (again) renderLearned();
  });

  $('clear-notnames').addEventListener('click', function () {
    save({ notNames: [] }).then(function () {
      renderNotNames();
      $('notnames-done').textContent = 'List cleared.';
    });
  });

  $('save-terms').addEventListener('click', function () {
    const typed = STORE.parseTerms($('terms').value), before = filled;
    save(function (now) { return { terms: STORE.mergeTerms(before, typed, now.terms) }; }).then(function () {
      fillTerms(settings.terms);
      const n = settings.terms.length;
      $('terms-saved').textContent = 'Saved: ' + n + (n === 1 ? ' name or term.' : ' names or terms.') + (n === STORE.MAX_TERMS ? ' That’s the most the list can hold, so any after that were left out.' : '');
    }).catch(function () { $('terms-saved').textContent = 'The list couldn’t be saved. Try a shorter one.'; });
  });

  $('import').addEventListener('click', function () {
    const rules = window.ROSE.readRulesCode($('import-code').value);
    if (!rules) {
      $('import-done').textContent = 'That isn’t a rules code. Copy it again from the website: it starts with ROSE-RULES.';
      return;
    }
    save({ rules: rules }).then(function () {
      renderRules();
      $('import-code').value = '';
      const n = rules.length;
      $('import-done').textContent = 'Imported: ' + n + (n === 1 ? ' rule' : ' rules') + ' switched on.';
    });
  });

  /* ---------- 0.3.0: your own flags ---------- */

  let learn = { feedback: {}, aiFeedback: {}, learned: null, vault: null };
  const AI = window.ROSE_AI;
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function levelBadge(level) { return el('span', 'lvl lvl-' + (level || 'off'), level ? F.LEVELS[level].label : 'Quieted'); }

  F.ORDER.slice().reverse().forEach(function (k) {
    const o = el('option', null, F.LEVELS[k].label);
    o.value = k;
    if (k === 'some') o.selected = true;
    $('own-level').appendChild(o);
  });

  function renderOwn() {
    const box = $('own-list');
    box.textContent = '';
    if (!settings.own.length) { box.appendChild(el('p', 'muted', 'You haven’t added any flags yet.')); return; }
    settings.own.forEach(function (o) {
      const item = el('div', 'own-item');
      const head = el('p');
      head.append(levelBadge(o.level), ' ', el('strong', null, o.name), o.off ? ' (off)' : '');
      item.append(head, el('p', 'muted', 'Flags: ' + o.description + (o.phrases.length ? ' Example words: ' + o.phrases.join(', ') + '.' : '')));
      const row = el('p', 'row');
      const toggle = el('button', 'button button-outline', o.off ? 'Switch on' : 'Switch off');
      toggle.type = 'button';
      toggle.setAttribute('aria-label', (o.off ? 'Switch on “' : 'Switch off “') + o.name + '”');
      toggle.addEventListener('click', function () {
        const off = !o.off;
        save(function (now) { return { own: now.own.map(function (x) { return x.id === o.id ? Object.assign({}, x, { off: off }) : x; }) }; }).then(renderOwn);
      });
      const del = el('button', 'link', 'Delete');
      del.type = 'button';
      del.setAttribute('aria-label', 'Delete “' + o.name + '”');
      del.addEventListener('click', function () {
        save(function (now) { return { own: now.own.filter(function (x) { return x.id !== o.id; }) }; }).then(function () { F.setOwn(settings.own); renderOwn(); renderExtra(); });
      });
      row.append(toggle, del);
      item.appendChild(row);
      box.appendChild(item);
    });
  }

  let draft = null;
  $('own-check').addEventListener('click', function () {
    const name = $('own-name').value.trim();
    const description = $('own-desc').value.replace(/\s+/g, ' ').trim();
    const phrases = STORE.parseTerms($('own-words').value);
    const rb = $('own-readback');
    rb.hidden = true;
    if (!name) { $('own-msg').textContent = 'Give the flag a short name.'; return; }
    const problem = AI.ownFlagProblem(description);
    if (problem) { $('own-msg').textContent = problem; return; }
    const level = $('own-level').value;
    draft = { id: 'own-' + Date.now().toString(36), name: name, description: description, phrases: phrases, level: level };
    $('own-msg').textContent = '';
    rb.textContent = '';
    rb.append(el('p', null, 'R.O.S.E. will flag ' + description.charAt(0).toLowerCase() + description.slice(1).replace(/[.]$/, '') + '.'),
      el('p', 'muted', 'Each flag will read: “' + F.LEVELS[level].label + ' because it matches your flag “' + name + '”.”' +
        (phrases.length ? ' The words ' + phrases.join(', ') + ' are matched on any computer.' : ' With no example words, only the second opinion can find it.')));
    const save = el('button', 'button', 'Add this flag');
    save.type = 'button';
    save.addEventListener('click', function () {
      const added = draft;
      save(function (now) { return { own: now.own.concat([added]) }; }).then(function () {
        F.setOwn(settings.own);
        ['own-name', 'own-desc', 'own-words'].forEach(function (id) { $(id).value = ''; });
        rb.hidden = true;
        $('own-msg').textContent = 'Added “' + draft.name + '”.';
        renderOwn();
        renderExtra();
      });
    });
    rb.appendChild(save);
    rb.hidden = false;
  });
  $('own-us').addEventListener('click', function () {
    $('own-name').value = 'Law from the United States';
    $('own-desc').value = 'mentions of United States laws, courts, agencies or legal terms, which may not apply where I live';
    $('own-words').value = ['U.S.C.', 'C.F.R.', 'Supreme Court of the United States', 'IRS', '401(k)', 'HIPAA', 'FLSA', 'Social Security number', 'First Amendment', 'Fifth Amendment', 'small claims court in your state'].join('\n');
    $('own-level').value = 'clear';
    $('own-name').focus();
  });

  // "Flag things like this" (right-click on selected text): the text waits in session storage.
  function takePending() {
    if (!(window.chrome && chrome.storage && chrome.storage.session)) return;
    chrome.storage.session.get(['flagLike']).then(function (d) {
      if (!d.flagLike || !d.flagLike.text) return;
      chrome.storage.session.remove(['flagLike']);
      const safe = E.Vault.fromJSON(learn.vault).hideKnown(d.flagLike.text).replace(/\s+/g, ' ').trim().slice(0, 200);
      $('own-desc').value = 'text like “' + safe + '”';
      $('own-words').value = safe.split(/\s+/).length <= 6 ? safe : '';
      $('own-msg').textContent = 'From the text you selected. Give it a name, check the description, then press “Check it”.';
      $('own-name').focus();
      $('own-h').scrollIntoView();
    });
  }

  /* ---------- 0.3.0: words added to built-in flags ---------- */
  const E = window.ROSE_ENGINE;
  F.IDS.filter(function (id) { return !F.TYPES[id].ai && id !== 'nosources'; }).forEach(function (id) {
    const o = el('option', null, F.TYPES[id].label);
    o.value = id;
    $('extra-type').appendChild(o);
  });
  function renderExtra() { $('extra-words').value = (settings.extra[$('extra-type').value] || []).join('\n'); }
  $('extra-type').addEventListener('change', function () { renderExtra(); $('extra-done').textContent = ''; });
  $('save-extra').addEventListener('click', function () {
    const id = $('extra-type').value;
    const words = STORE.parseTerms($('extra-words').value);
    save(function (now) {
      const extra = Object.assign({}, now.extra);
      if (words.length) extra[id] = words; else delete extra[id];
      return { extra: extra };
    }).then(function () {
      $('extra-done').textContent = words.length ? 'Saved: ' + words.length + (words.length === 1 ? ' word or phrase' : ' words or phrases') + ' for “' + F.TYPES[id].label + '”.' : 'Removed the words for “' + F.TYPES[id].label + '”.';
    });
  });

  /* ---------- 0.3.0: what R.O.S.E. learned ---------- */
  function renderLearned() {
    const offsets = STORE.learnedOffsets(learn);
    const box = $('learned-levels');
    box.textContent = '';
    const ids = Object.keys(offsets).filter(function (id) { return F.TYPES[id]; });
    if (!ids.length) box.appendChild(el('p', 'muted', 'Nothing has moved yet. Every kind of flag is at its starting level.'));
    else {
      const table = el('table', 'learned');
      const head = table.insertRow();
      ['Flag', 'Started at', 'Now', 'Why', 'Undo'].forEach(function (t) { const th = el('th', null, t); th.scope = 'col'; head.appendChild(th); });
      ids.forEach(function (id) {
        const row = table.insertRow();
        row.insertCell().textContent = F.TYPES[id].label;
        row.insertCell().appendChild(levelBadge(F.TYPES[id].level));
        row.insertCell().appendChild(levelBadge(F.levelOf(id, offsets[id])));
        row.insertCell().textContent = F.learnedNote(id, offsets[id]);
        const undo = el('button', 'link', 'Undo');
        undo.type = 'button';
        undo.setAttribute('aria-label', 'Undo for “' + F.TYPES[id].label + '”');
        undo.addEventListener('click', function () {
          STORE.set({ learned: STORE.undoLearning(learn, id) }).then(function () { $('learned-done').textContent = '“' + F.TYPES[id].label + '” is back at its starting level.'; });
        });
        row.insertCell().appendChild(undo);
      });
      box.appendChild(table);
    }
    const ex = $('learned-examples');
    ex.textContent = '';
    const list = STORE.learnedFrom(learn.learned).examples;
    if (!list.length) ex.appendChild(el('p', 'muted', 'No examples yet. Parts you mark Useful are kept here.'));
    list.slice().reverse().forEach(function (e) {
      const item = el('div', 'example');
      item.append(el('strong', null, (F.TYPES[e.type] ? F.TYPES[e.type].label : e.type) + ': '), '“' + e.text + '” ', el('span', 'muted', e.at + ' '));
      const del = el('button', 'link', 'Delete');
      del.type = 'button';
      del.setAttribute('aria-label', 'Delete the example “' + e.text.slice(0, 60) + '”');
      del.addEventListener('click', function () {
        const l = STORE.learnedFrom(learn.learned);
        l.examples = l.examples.filter(function (x) { return x.id !== e.id; });
        STORE.set({ learned: l });
      });
      item.appendChild(del);
      ex.appendChild(item);
    });
  }
  $('reset-learning').addEventListener('click', function () {
    STORE.set({ learned: STORE.resetLearning(learn) }).then(function () { $('learned-done').textContent = 'Learning reset. Every kind of flag is back at its starting level, and the examples are deleted.'; });
  });

  /* ---------- 0.5.0: sharing a setup as a file (setup-file.js) ---------- */
  const SHARE = window.ROSE_SETUP_FILE;
  let incoming = null;   // read and checked, waiting for "Apply these changes"
  // Names typed in the box but not saved yet would be left out of the file, or lost on applying one.
  function unsavedNames() { return STORE.parseTerms($('terms').value).join('\n') !== filled.join('\n'); }
  const SAVE_FIRST = 'Your names list has changes you haven’t saved. Choose “Save the list” above first.';
  $('share-save').addEventListener('click', function () {
    const withNames = $('share-names').checked;
    if (withNames && unsavedNames()) { $('share-done').textContent = SAVE_FIRST; return; }
    const url = URL.createObjectURL(new Blob([SHARE.build(settings, withNames)], { type: 'application/json' }));
    const a = el('a');
    a.href = url;
    a.download = SHARE.NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    const n = settings.terms.length;
    $('share-done').textContent = 'Saved ' + SHARE.NAME + ' to your Downloads folder' + (withNames ? ', with ' + n + (n === 1 ? ' name or term.' : ' names or terms.') : ', without your names list.');
  });
  $('share-open').addEventListener('click', function () { if (unsavedNames()) { $('share-done').textContent = SAVE_FIRST; return; } $('share-file').value = ''; $('share-file').click(); });
  function closePreview(message) {
    incoming = null;
    $('share-preview').hidden = true;
    $('share-done').textContent = message;
  }
  $('share-file').addEventListener('change', function () {
    const file = $('share-file').files[0];
    if (!file) return;
    if (file.size > SHARE.MAX_FILE) { closePreview('This file is too big to be a setup file. Nothing was changed.'); return; }
    file.text().then(function (text) {
      const r = SHARE.read(text, AI.ownFlagProblem);
      if (r.error) { closePreview(r.error); return; }
      const list = SHARE.changes(settings, r.data);
      if (!list.length) { closePreview('This file matches the setup you have. Nothing to change.'); return; }
      incoming = r.data;
      $('share-done').textContent = '';
      $('share-changes').textContent = '';
      list.forEach(function (c) {
        const li = el('li');
        li.appendChild(c.off ? el('strong', null, c.text + '.') : document.createTextNode(c.text + '.'));
        if (c.names) {
          const all = el('details');
          all.append(el('summary', null, 'Show them'), el('p', null, c.names.join(', ')));
          li.appendChild(all);
        }
        $('share-changes').appendChild(li);
      });
      $('share-preview').hidden = false;
      $('share-preview-h').focus();
    }).catch(function () { closePreview('The file couldn’t be read. Nothing was changed.'); });
  });
  $('share-cancel').addEventListener('click', function () { closePreview('Nothing was changed.'); $('share-open').focus(); });
  $('share-apply').addEventListener('click', function () {
    if (!incoming) return;
    if (unsavedNames()) { closePreview(SAVE_FIRST + ' Then open the file again.'); return; }
    const file = incoming;
    save(function (now) { return SHARE.apply(now, file); }).then(function () {
      F.setOwn(settings.own);
      renderMode();
      renderRules();
      renderOwn();
      renderExtra();
      fillTerms(settings.terms);
      closePreview('Done. Your setup now matches the file.');
      $('share-open').focus();
    }).catch(function () { closePreview('The changes couldn’t be saved. Nothing was changed.'); });
  });

  $('clear-ticks').addEventListener('click', function () {
    STORE.remove(['ticks']).then(function () {
      renderTicks(null);
      $('ticks-done').textContent = 'Ticks cleared.';
    });
  });

  $('forget').addEventListener('click', function () {
    STORE.remove(['vault']).then(function () {
      renderSaved(null);
      $('forget-done').textContent = 'Deleted. Placeholders in older answers stay as they are.';
    });
  });
})();
