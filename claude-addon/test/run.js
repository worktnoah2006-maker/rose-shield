// Starts the BUILT add-on (build/server/index.mjs) the way Claude's app does (stdio), and checks its
// tools, the card and the rules with made-up details. Run: npm test (after python build.py).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rose-addon-test-'));
const lease = path.join(tmp, 'lease.txt');
fs.writeFileSync(lease, 'Lease for Sarah Chen, 18 Elm Street.\nTenant account 4417 2231 9087 1123. Rent $1,850 a month.\nProject Falcon starts in May.\n');
fs.writeFileSync(path.join(tmp, '.env'), 'SECRET=1\n');

let failed = 0;
function ok(cond, what) { console.log((cond ? '  ok  ' : '  FAIL') + ' ' + what); if (!cond) failed++; }

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(HERE, '..', 'build', 'server', 'index.mjs')],
  env: Object.assign({}, process.env, { ROSE_EVERYDAY: 'false', ROSE_NAMES: 'Project Falcon', ROSE_SETTINGS_CODE: '${user_config.settings_code}', ROSE_DATA_DIR: tmp }),
});
const client = new Client({ name: 'rose-test', version: '1.0.0' });
await client.connect(transport);

const info = client.getServerVersion();
ok(info && info.name === 'rose', 'server says it is "rose" ' + (info && info.version));
ok(/rose_check_answer/.test(client.getInstructions() || ''), 'server instructions ask Claude to check every answer');

const tools = (await client.listTools()).tools;
const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
ok(['rose_check_answer', 'rose_open_file', 'rose_reveal', 'rose_feedback'].every((n) => byName[n]), 'all four tools are listed');
ok(byName.rose_check_answer._meta.ui.resourceUri.startsWith('ui://rose/'), 'check tool points at the card');
ok(JSON.stringify(byName.rose_reveal._meta.ui.visibility) === '["app"]', 'rose_reveal is for the card only');
ok(JSON.stringify(byName.rose_feedback._meta.ui.visibility) === '["app"]', 'rose_feedback is for the card only');
ok(/casename:/.test(byName.rose_check_answer.description) && /Never say anything is true, false/.test(byName.rose_check_answer.description), 'check tool explains the flag types and rules');

const card = await client.readResource({ uri: byName.rose_check_answer._meta.ui.resourceUri });
const c0 = card.contents[0];
ok(c0.mimeType === 'text/html;profile=mcp-app', 'card is served as an MCP App');
ok(/<script>/.test(c0.text) && !/<script[^>]+src=/.test(c0.text), 'card script is inlined (no outside scripts)');

const opened = await client.callTool({ name: 'rose_open_file', arguments: { path: lease } });
const text = opened.content[0].text;
ok(!/Sarah Chen|18 Elm|4417|Falcon/.test(text), 'file: name, address, account and own term hidden from Claude');
ok(/\[NAME_1\]/.test(text) && /\$1,850/.test(text), 'file: placeholders in, payment amount left as written');
ok(opened.structuredContent.view === 'file' && opened.structuredContent.hidden.length === 4, 'file card lists 4 hidden details');
ok(!JSON.stringify(opened.structuredContent).includes('Sarah'), 'file card data holds no real detail');

const refused = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, '.env') } });
ok(refused.isError && /passwords or keys/.test(refused.content[0].text), '.env refused');

const checked = await client.callTool({ name: 'rose_check_answer', arguments: {
  question: 'Landlords must always give 90 days notice, right?',
  answer: 'Great question! Yes, [NAME_1] will definitely win. Studies show 80% of tenants win. The Hall decision in 2031 confirmed it.',
  flags: [
    { type: 'casename', quote: 'The Hall decision', reason: 'it names a decision with no citation.' },
    { type: 'certain', quote: 'will definitely win', reason: 'this is false.' },
    { type: 'number', quote: 'words not in the answer', reason: 'a figure with no source.' },
  ],
} });
const sc = checked.structuredContent;
ok(sc.view === 'check' && sc.flags.length > 0, 'check: card has flags (' + sc.summary + ')');
ok(sc.flags.some((f) => f.source === 'claude' && f.type === 'casename'), 'check: Claude\'s case-name flag kept and marked');
ok(sc.droppedFromClaude === 2, 'check: 2 rule-breaking Claude flags dropped');
ok(JSON.stringify(sc.placeholders) === '["[NAME_1]"]', 'check: card knows [NAME_1] can be shown');
ok(!JSON.stringify(sc).includes('Sarah') && !checked.content[0].text.includes('Sarah'), 'check: no real detail in what Claude or the chat gets');

const plain = await client.callTool({ name: 'rose_check_answer', arguments: { answer: 'Here is the draft letter you asked for.', flags: [] } });
ok(plain.structuredContent.summary === 'Checked: no flags in this answer.', 'check: "Checked: no flags" when nothing fits');

const noisy = await client.callTool({ name: 'rose_check_answer', arguments: {
  answer: 'Experts almost never agree on this. Words like "always" can mislead. It appears 3 times here. This always works. It always helps. You always win.', flags: [] } });
const nf = noisy.structuredContent.flags;
ok(nf.length === 1 && nf[0].quote === 'always' && nf[0].count === 3, 'check: hedged, quoted and count words left alone; repeats merged ("appears 3 times")');

const shown = await client.callTool({ name: 'rose_reveal', arguments: { placeholders: ['[NAME_1]', '[NAME_99]', 'not a placeholder'] } });
ok(shown.structuredContent.details['[NAME_1]'] === 'Sarah Chen' && Object.keys(shown.structuredContent.details).length === 1, 'reveal: only known placeholders come back');

await client.callTool({ name: 'rose_feedback', arguments: { source: 'claude', type: 'casename', choice: 'useful' } });
const fb = JSON.parse(fs.readFileSync(path.join(tmp, 'feedback.json'), 'utf8'));
ok(fb.claude.casename.useful === 1, 'feedback saved on this computer');

await client.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
