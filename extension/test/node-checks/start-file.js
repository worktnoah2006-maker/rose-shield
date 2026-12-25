// The background script starts from a file named after the version, so Chrome never keeps an old one (0.7.0).
const fs = require('fs'), path = require('path');
const X = path.join(process.argv[2], 'extension'); let bad = 0;
const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) bad++; };
const m = JSON.parse(fs.readFileSync(path.join(X, 'manifest.json'), 'utf8')); const f = 'start-' + m.version + '.js';
ok(m.background.service_worker === f, 'the manifest starts ' + f);
ok(fs.readdirSync(X).filter((n) => /^start-.*\.js$/.test(n)).join() === f, 'only one start file, for this version');
const src = fs.existsSync(path.join(X, f)) ? fs.readFileSync(path.join(X, f), 'utf8') : '';
ok(/^importScripts\('background\.js'\);$/m.test(src), 'it loads background.js');
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
