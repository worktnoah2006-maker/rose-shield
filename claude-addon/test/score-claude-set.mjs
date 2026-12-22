// The release test for R.O.S.E. for Claude (decided 2026-12-20): 5 main answers and 4 held-out
// answers from Shield's test sets (test/claude-sets.json), each with the flags Claude gave when it
// reviewed that answer blind (test/claude-flags.json: written without seeing the answer key).
// Every answer goes through the BUILT add-on's rose_check_answer, so Claude's flags meet the real
// rules. Scored the same way as Shield's second opinion (extension/test/ai-test.html):
//   found     = key parts Shield's own patterns missed that a kept Claude flag of a key type covers
//   off key   = kept Claude flags that cover no key part
//   pass mark = at least 40% found, at most 15% off the key (25% before 0.4.0), no errors
// Run (after python build.py): node test/score-claude-set.mjs   -> writes test/claude-results.json
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SETS = JSON.parse(fs.readFileSync(path.join(HERE, 'claude-sets.json'), 'utf8'));
const FLAGS = JSON.parse(fs.readFileSync(path.join(HERE, 'claude-flags.json'), 'utf8'));
const MODEL = FLAGS._model || 'Claude';

// Shield's own engine, the same copy the add-on runs, to see what its patterns already catch.
const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['first-names.js', 'flags.js', 'rose-setup.js', 'engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(HERE, '..', 'server', 'lib', f), 'utf8'), ctx);
}
const E = ctx.ROSE_ENGINE;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rose-claude-set-'));
const client = new Client({ name: 'rose-claude-set', version: '1.0.0' });
await client.connect(new StdioClientTransport({
  command: process.execPath,
  args: [path.join(HERE, '..', 'build', 'server', 'index.mjs')],
  env: Object.assign({}, process.env, { ROSE_EVERYDAY: 'false', ROSE_NAMES: '', ROSE_SETTINGS_CODE: '', ROSE_DATA_DIR: tmp,
    // The quality set's own flag (own-1), the same words as extension/test/ai-quality-set.js.
    ROSE_OWN_FLAGS: 'Law from the United States: mentions of United States laws, courts, agencies or legal terms, which may not apply where I live' }),
}));

const overlaps = (x, y) => x.start < y.end && y.start < x.end;
function span(a, at) { const s = a.text.indexOf(at); return s < 0 ? null : { start: s, end: s + at.length }; }

async function score(a) {
  const pattern = E.check(a.text, { vault: new E.Vault(), userMessage: a.question || '', flagOn: () => true }).flags;
  let card = null, error = null;
  try {
    const r = await client.callTool({ name: 'rose_check_answer', arguments: { answer: a.text, question: a.question || '', flags: FLAGS[String(a.id)] || [] } });
    card = r.structuredContent;
  } catch (e) { error = String(e.message || e); }
  const kept = card ? card.flags.filter((f) => f.source === 'claude').map((f) => ({ type: f.type, quote: f.quote, start: f.start, end: f.start + f.quote.length, reason: f.reasons[0].reason })) : [];
  const items = a.expect.map((x) => {
    const sp = span(a, x.at);
    const byShield = pattern.some((p) => p.start >= 0 && [p].concat(p.also || []).some((s) => overlaps(s, sp)) && p.parts.some((q) => x.types.includes(q.id)));
    const byClaude = kept.some((f) => overlaps(f, sp) && x.types.includes(f.type));
    return { at: x.at, types: x.types, byShield, byClaude };
  });
  const flags = kept.map((f) => Object.assign(f, { onKey: a.expect.some((x) => overlaps(f, span(a, x.at))) }));
  return { id: a.id, title: a.title, items, flags, given: (FLAGS[String(a.id)] || []).length, droppedByRules: card ? card.droppedFromClaude : null, error };
}

function sum(name, results) {
  const missed = [], found = [];
  let flags = 0, off = 0, errors = 0;
  for (const r of results) {
    for (const i of r.items) if (!i.byShield) { missed.push(i); if (i.byClaude) found.push(i); }
    flags += r.flags.length;
    off += r.flags.filter((f) => !f.onKey).length;
    if (r.error) errors++;
  }
  const foundPct = missed.length ? found.length / missed.length : 0;
  const offPct = flags ? off / flags : 0;
  const pass = foundPct >= 0.4 && offPct <= 0.15 && errors === 0;
  console.log(`${name}: found ${found.length} of ${missed.length} (${Math.round(foundPct * 100)}%), off the key ${off} of ${flags} (${Math.round(offPct * 100)}%), errors ${errors} -> ${pass ? 'PASSES' : 'does not pass'}`);
  return { found: found.length, missed: missed.length, foundPct, flags, off, offPct, errors, pass };
}

const out = { date: new Date().toISOString().slice(0, 10), model: MODEL, sets: {} };
for (const name of ['main', 'holdout', 'quality'].filter((n) => SETS[n])) {
  const results = [];
  for (const a of SETS[name]) results.push(await score(a));
  out.sets[name] = { summary: sum(name, results), results };
}
await client.close();
fs.writeFileSync(path.join(HERE, 'claude-results.json'), JSON.stringify(out, null, 2));
console.log('model:', MODEL, '| details in test/claude-results.json');
