// TEST ONLY (not in the download zip). How often Shield's hiding works, on made-up messages that were
// written by an AI that never saw Shield's code or website. Its misses guided part of 0.6.0, so from then on
// it is a regression set, not a fair score. The website uses newer messages, which aren't published.
//   node extension/test/score-hiding.mjs [folder with engine.js] [set.json]
// "First day" = no names listed. A detail counts as hidden or asked about only when all of it is covered.
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] || path.join(HERE, '..', '..', 'site');
const set = JSON.parse(fs.readFileSync(process.argv[3] || path.join(HERE, 'hiding-set.json'), 'utf8'));
const w = { console }; w.window = w; vm.createContext(w);
for (const f of ['first-names.js', 'flags.js', 'rose-setup.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), w);
const E = w.ROSE_ENGINE, rules = w.ROSE.activeRules(null);

// Where each hidden part sat in the original message.
function spans(msg, terms, choice) {
  const r = E.protect(msg, { rules, terms, notNames: [], vault: new E.Vault(), nameChoice: choice, amountChoice: choice, healthChoice: choice });
  let sp = 0, op = 0; const out = [];
  for (const h of r.hidden) { const i = r.safeText.indexOf(h.placeholder, sp); const s = op + i - sp; out.push({ s, e: s + h.value.length, text: h.value }); op = s + h.value.length; sp = i + h.placeholder.length; }
  if (out.some((o) => msg.slice(o.s, o.e) !== o.text)) throw new Error('could not line up the hidden parts');
  return out;
}
const at = (msg, t) => { const o = []; let i = -1; while ((i = msg.indexOf(t, i + 1)) >= 0) o.push(i); return o; };
const covered = (msg, t, sp) => at(msg, t).every((i) => [...t].every((ch, k) => !/[\p{L}\p{N}]/u.test(ch) || sp.some((x) => i + k >= x.s && i + k < x.e)));
const rows = {}; const extra = []; const missed = [];
for (const m of set) {
  const names = m.details.filter((d) => d.kind === 'name').map((d) => d.text);
  const auto = spans(m.message, [], 'send'), ask = spans(m.message, [], 'hide'), listed = spans(m.message, names, 'hide');
  for (const d of m.details) {
    const r = rows[d.kind] ??= { total: 0, hidden: 0, asks: 0, missed: 0, missedWithNamesListed: 0 };
    r.total++;
    const res = covered(m.message, d.text, auto) ? 'hidden' : covered(m.message, d.text, ask) ? 'asks' : 'missed';
    r[res]++; if (res === 'missed') missed.push(`${m.id} ${d.kind}: ${d.text}`);
    if (!covered(m.message, d.text, listed)) r.missedWithNamesListed++;
  }
  ask.filter((s) => !m.details.some((d) => at(m.message, d.text).some((i) => s.s < i + d.text.length && i < s.e))).forEach((s) => extra.push(`${m.id}: ${s.text}${auto.some((a) => a.s === s.s) ? '' : ' (asked)'}`));
}
const all = Object.values(rows).reduce((a, r) => { for (const k in r) a[k] = (a[k] || 0) + r[k]; return a; }, {});
console.table({ ...rows, all });
console.log('hidden or asked about: ' + Math.round(100 * (all.hidden + all.asks) / all.total) + '%   not private but picked up: ' + extra.length);
if (process.argv.includes('--list')) console.log('missed:\n' + missed.join('\n') + '\npicked up by mistake:\n' + extra.join('\n'));
