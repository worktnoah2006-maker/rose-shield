// TEST ONLY (not in the download zip). Runs R.O.S.E.'s Node checks on the shared files in site/
// and extension/, with made-up details only. Needs Node 18+ and, for the PDF checks,
// "npm install" in claude-addon/ (pdf.js comes from there).
//
//   node extension/test/node-checks/run.mjs
//
//   engine.js             15 flag types, 4 levels, Faint folding, the floor, learning, own flags
//   ai-rules.js           the second opinion's rules for the new flags and own flags
//   noise.js              words that shouldn't be flagged (hedges, quotes, counts)
//   view.js               the answer map, ticks, explanations and the practice run (0.4.0)
//   files.mjs             reading Word, PDF and text files, and safe copies
//   settings-codes.js     old and new settings codes, and old saves on the website
//   sets.js               what Shield's own patterns catch on each test set (counts, for P10)
//   slop-on-old-sets.js   padding or repeat flags on the older test sets (none expected)
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const runs = [
  ['engine.js'], ['ai-rules.js'], ['noise.js'], ['view.js'], ['files.mjs'], ['settings-codes.js'],
  ['sets.js', path.join(ROOT, 'site'), 'ai-test-set.js'],
  ['sets.js', path.join(ROOT, 'site'), 'ai-holdout-set.js'],
  ['sets.js', path.join(ROOT, 'site'), 'ai-quality-set.js'],
  ['slop-on-old-sets.js'],
];
let failed = 0;
for (const [file, ...rest] of runs) {
  const r = spawnSync(process.execPath, [path.join(HERE, file), ROOT, ...rest], { encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '').split('\n').filter((l) => !/^Warning/.test(l)).join('\n');
  const bad = r.status !== 0 || /FAIL/.test(out);
  if (bad) failed++;
  console.log((bad ? 'FAIL ' : 'ok   ') + [file].concat(rest.slice(1)).join(' ') + '\n' + out.trim().split('\n').map((l) => '       ' + l).join('\n'));
}
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
