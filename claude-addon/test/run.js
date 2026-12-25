// Starts the BUILT add-on (build/server/index.mjs) the way Claude's app does (stdio), and checks its
// tools, the card and the rules with made-up details. Run: npm test (after python build.py).
// ROSE_BUILD=<folder> tests a build in another folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCore } from '../server/core.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILD = process.env.ROSE_BUILD || path.join(HERE, '..', 'build');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rose-addon-test-'));
const lease = path.join(tmp, 'lease.txt');
fs.writeFileSync(lease, 'Lease for Sarah Chen, 18 Elm Street.\nTenant account 4417 2231 9087 1123. Rent $1,850 a month.\nProject Falcon starts in May.\n');
fs.writeFileSync(path.join(tmp, '.env'), 'SECRET=1\n');

let failed = 0;
function ok(cond, what) { console.log((cond ? '  ok  ' : '  FAIL') + ' ' + what); if (!cond) failed++; }

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(BUILD, 'server', 'index.mjs')],
  env: Object.assign({}, process.env, { ROSE_EVERYDAY: 'false', ROSE_NAMES: 'Project Falcon', ROSE_SETTINGS_CODE: '${user_config.settings_code}', ROSE_DATA_DIR: tmp,
    ROSE_OWN_FLAGS: 'US law: mentions of United States laws, courts or agencies; Lies: flag anything false' }),
});
const client = new Client({ name: 'rose-test', version: '1.0.0' });
await client.connect(transport);

const info = client.getServerVersion();
const manifestVersion = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'manifest.json'), 'utf8')).version;
ok(info && info.name === 'rose' && info.version === manifestVersion, 'server says it is "rose" ' + (info && info.version) + ', the manifest\'s version');
ok(/rose_check_answer/.test(client.getInstructions() || ''), 'server instructions ask Claude to check every answer');

ok(/last step of the same turn/.test(client.getInstructions()) && /wasn.t checked, check that one too/.test(client.getInstructions()), 'server instructions: check as the last step, and catch up on a missed one');
ok(/attached a file straight to the chat/.test(client.getInstructions() || ''), 'server instructions say an attached file isn\'t hidden');
const prompts = (await client.listPrompts()).prompts.map((p) => p.name).sort();
ok(prompts.join() === 'check-last-answer,open-file', 'two ready-made prompts are listed');
const openPrompt = await client.getPrompt({ name: 'open-file', arguments: { path: 'C:\\x\\lease.pdf' } });
ok(/with R\.O\.S\.E\..*lease\.pdf/.test(openPrompt.messages[0].content.text), 'the open-file prompt names R.O.S.E. and the path');

const tools = (await client.listTools()).tools;
const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
ok(['rose_check_answer', 'rose_open_file', 'rose_reveal', 'rose_feedback', 'rose_learning', 'rose_ticks'].every((n) => byName[n]), 'all six tools are listed');
ok(JSON.stringify(byName.rose_learning._meta.ui.visibility) === '["app"]', 'rose_learning is for the card only');
ok(JSON.stringify(byName.rose_ticks._meta.ui.visibility) === '["app"]', 'rose_ticks is for the card only');
ok(/own flag "US law"/.test(byName.rose_check_answer.description) && !/"Lies"/.test(byName.rose_check_answer.description), 'own flag from set-up in the tool description; the verdict one left out');
ok(/noanswer:/.test(byName.rose_check_answer.description) && /vague:/.test(byName.rose_check_answer.description), 'tool description has the new slop types');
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

// 0.5.0: health words in files, and the two set-up switches.
const care = path.join(tmp, 'care.txt');
fs.writeFileSync(care, 'Care plan for Sarah Chen.\nShe has type 2 diabetes and takes metformin 500mg.\nFee $300 a month.\nI live in North Carolina.\n');
fs.writeFileSync(path.join(tmp, 'patients.csv'), 'Patient,Diagnosis,Room\nQuorra Vexley,Zorblat condition,12\n');
const oh = await client.callTool({ name: 'rose_open_file', arguments: { path: care } });
ok(!/diabetes|metformin/.test(oh.content[0].text) && /\[HEALTH_1\]/.test(oh.content[0].text) && /\$300/.test(oh.content[0].text) && /North Carolina/.test(oh.content[0].text), 'file: health words hidden, amounts left, places left whole');
ok(oh.structuredContent.hidden.some((h) => h.kind === 'health detail') && oh.structuredContent.amountsLeft === 1 && oh.structuredContent.healthLeft === 0, 'file card: health details listed, one amount left as written');
const op1 = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, 'patients.csv') } });
ok(!/Zorblat|Quorra/.test(op1.content[0].text) && /Diagnosis/.test(op1.content[0].text), 'CSV: a "Diagnosis" column is hidden whole');
{
  const env2 = Object.assign({}, process.env, { ROSE_HEALTH_AS_WRITTEN: 'true', ROSE_HIDE_AMOUNTS: 'true', ROSE_SETTINGS_CODE: 'ROSE-RULES-3: names, payments', ROSE_DATA_DIR: tmp });
  const c2 = new Client({ name: 'rose-test', version: '1.0.0' });
  await c2.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(BUILD, 'server', 'index.mjs')], env: env2 }));
  const o2 = await c2.callTool({ name: 'rose_open_file', arguments: { path: care } });
  ok(/type 2 diabetes/.test(o2.content[0].text) && !/\$300|Sarah/.test(o2.content[0].text) && o2.structuredContent.healthLeft === 2, 'set-up: “Leave health words as written” and “Hide payment amounts” work, and the card says 2 health words were left');
  await c2.close();
}

const refused = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, '.env') } });
ok(refused.isError && /passwords or keys/.test(refused.content[0].text), '.env refused');

const checked = await client.callTool({ name: 'rose_check_answer', arguments: {
  question: 'Landlords must always give 90 days notice, right?',
  answer: 'Great question! Yes, [NAME_1] will definitely win. Studies show 80% of tenants win. The Hall decision in 2031 confirmed it. It depends on many factors.',
  flags: [
    { type: 'vague', quote: 'It depends on many factors', reason: 'it names no factor.' },
    { type: 'certain', quote: 'will definitely win', reason: 'this is false.' },
    { type: 'number', quote: 'words not in the answer', reason: 'a figure with no source.' },
  ],
} });
const sc = checked.structuredContent;
ok(sc.view === 'check' && sc.flags.length > 0, 'check: card has flags (' + sc.summary + ')');
ok(sc.flags.some((f) => f.source === 'claude' && f.type === 'vague'), 'check: a flag only Claude found is kept and marked');
ok(sc.flags.some((f) => f.source === 'pattern' && f.type === 'casename'), 'check: "The Hall decision" is caught by R.O.S.E.\'s own checks (0.4.0)');
ok(sc.droppedFromClaude === 2, 'check: 2 rule-breaking Claude flags dropped');
ok(JSON.stringify(sc.placeholders) === '["[NAME_1]"]', 'check: card knows [NAME_1] can be shown');
ok(!JSON.stringify(sc).includes('Sarah') && !checked.content[0].text.includes('Sarah'), 'check: no real detail in what Claude or the chat gets');

ok(sc.rows.length > 0 && sc.rows.some((r) => r.marks.length) && !JSON.stringify(sc.rows).match(/[A-Z]/), 'check: the map holds sizes only, no text');
ok(sc.flags.every((f, i) => f.n === i + 1 && /^[a-z0-9]+$/.test(f.key) && f.ticked === false), 'check: flags are numbered, each with a tick code');
const k0 = sc.flags[0].key;
await client.callTool({ name: 'rose_ticks', arguments: { set: { key: k0, on: true } } });
const got = (await client.callTool({ name: 'rose_ticks', arguments: { keys: sc.flags.map((f) => f.key) } })).structuredContent.ticked;
ok(JSON.stringify(got) === JSON.stringify([k0]), 'ticks: remembered');
ok(!/[ \[]|Hall|tenant/i.test(Object.keys(JSON.parse(fs.readFileSync(path.join(tmp, 'ticks.json'), 'utf8'))).join('')), 'ticks: the file holds codes, no text');
await client.callTool({ name: 'rose_ticks', arguments: { set: { key: k0, on: false } } });
ok((await client.callTool({ name: 'rose_ticks', arguments: { keys: [k0] } })).structuredContent.ticked.length === 0, 'ticks: can be taken off');

const plain = await client.callTool({ name: 'rose_check_answer', arguments: { answer: 'Here is the draft letter you asked for.', flags: [] } });
ok(plain.structuredContent.summary === 'Checked: no flags in this answer.', 'check: "Checked: no flags" when nothing fits');

const noisy = await client.callTool({ name: 'rose_check_answer', arguments: {
  answer: 'Experts almost never agree on this. Words like "always" can mislead. It appears 3 times here. This always works. It always helps. You always win.', flags: [] } });
const nf = noisy.structuredContent.flags;
ok(nf.length === 1 && nf[0].quote === 'always' && nf[0].count === 3, 'check: hedged, quoted and count words left alone; repeats merged ("appears 3 times")');

// 0.2.0: levels, faint folded, own flags, Word and PDF files, learning and the floor.
const slop = await client.callTool({ name: 'rose_check_answer', arguments: {
  answer: 'The law came into force in 2031 and was published then. I hope this helps!',
  flags: [{ type: 'own-1', quote: 'The law came into force in 2031', reason: 'it mentions a law without saying which country it is from.' }] } });
const sf = slop.structuredContent.flags;
ok(sf.some((f) => f.type === 'future' && f.level === 'strong') && sf.some((f) => f.type === 'padding' && f.folded && f.level === 'faint'), 'check: future date is a strong sign; padding is faint and folded');
ok(sf.some((f) => f.source === 'claude' && f.type === 'own-1' && f.title === 'US law'), 'check: Claude\'s flag for an own flag kept, with its name');

const FILES = loadCore(path.join(HERE, '..', 'server', 'lib')).FILES;
const docXml = '<w:document xmlns:w="x"><w:body><w:p><w:r><w:t>Lease for Sarah </w:t></w:r><w:r><w:t>Chen at 18 Elm Street.</w:t></w:r></w:p></w:body></w:document>';
const docx = path.join(tmp, 'lease.docx');
fs.writeFileSync(docx, FILES.zip([{ name: 'word/document.xml', data: new TextEncoder().encode(docXml) }]));
const od = await client.callTool({ name: 'rose_open_file', arguments: { path: docx } });
ok(!od.isError && !/Sarah|18 Elm/.test(od.content[0].text) && /\[NAME_\d\]/.test(od.content[0].text), 'Word file opened with details hidden (name split across pieces)');
function makePdf(lines) {
  const content = 'BT /F1 12 Tf 72 720 Td ' + lines.map((l, i) => (i ? '0 -16 Td ' : '') + '(' + l + ') Tj').join(' ') + ' ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(s.length); s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = s.length;
  s += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF';
  return s;
}
fs.writeFileSync(path.join(tmp, 'deal.pdf'), makePdf(['Agreement with Project Falcon.', 'Account 4417 2231 9087 1123 is closed.']));
const op = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, 'deal.pdf') } });
ok(!op.isError && !/Falcon|4417/.test(op.content[0].text) && /Agreement with/.test(op.content[0].text), 'PDF opened with details hidden');
fs.writeFileSync(path.join(tmp, 'scan.pdf'), makePdf([]));
const os2 = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, 'scan.pdf') } });
ok(os2.isError && /scanned/.test(os2.content[0].text), 'scanned PDF refused with a plain reason');

// 0.4.0: spreadsheets, cell by cell, and pictures refused by name.
fs.writeFileSync(path.join(tmp, 'clients.csv'), 'Client,Email,Hours\nQuorra Vexley,q.vexley@example.com,12\nTibor Ostrander,tibor@example.com,7\n');
const oc = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, 'clients.csv') } });
ok(!oc.isError && !/Quorra|Vexley|Tibor|Ostrander|example\.com/.test(oc.content[0].text) && /Hours/.test(oc.content[0].text) && /12/.test(oc.content[0].text), 'CSV opened with a whole "Client" column and the emails hidden');
ok(!JSON.stringify(oc.structuredContent).match(/Quorra|Tibor/) && oc.structuredContent.hidden.length >= 4, 'CSV: the card lists what was hidden, without the real details');
const M = 'http://schemas.openxmlformats.org/', enc = (t) => new TextEncoder().encode(t);
const row = (r, i) => '<row r="' + (i + 1) + '">' + r.map((c, k) => '<c r="' + 'ABC'[k] + (i + 1) + '" t="inlineStr"><is><t>' + c + '</t></is></c>').join('') + '</row>';
const rel = (type, target) => enc('<Relationships xmlns="' + M + 'package/2006/relationships"><Relationship Id="rId1" Type="' + M + 'officeDocument/2006/relationships/' + type + '" Target="' + target + '"/></Relationships>');
fs.writeFileSync(path.join(tmp, 'pay.xlsx'), FILES.zip([
  { name: '[Content_Types].xml', data: enc('<Types xmlns="' + M + 'package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>') },
  { name: '_rels/.rels', data: rel('officeDocument', 'xl/workbook.xml') },
  { name: 'xl/workbook.xml', data: enc('<workbook xmlns="' + M + 'spreadsheetml/2006/main" xmlns:r="' + M + 'officeDocument/2006/relationships"><sheets><sheet name="Pay" sheetId="1" r:id="rId1"/></sheets></workbook>') },
  { name: 'xl/_rels/workbook.xml.rels', data: rel('worksheet', 'worksheets/sheet1.xml') },
  { name: 'xl/worksheets/sheet1.xml', data: enc('<worksheet xmlns="' + M + 'spreadsheetml/2006/main"><sheetData>' + [['Employee', 'Email', 'Team'], ['Quorra Vexley', 'q.vexley@example.com', 'North']].map(row).join('') + '</sheetData></worksheet>') },
]));
const ox = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, 'pay.xlsx') } });
ok(!ox.isError && !/Quorra|Vexley|example\.com/.test(ox.content[0].text) && /North/.test(ox.content[0].text), 'Excel file opened with details hidden');
fs.writeFileSync(path.join(tmp, 'photo.jpg'), 'x');
const oj = await client.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, 'photo.jpg') } });
ok(oj.isError && /photos or pictures/.test(oj.content[0].text), 'a photo is refused with a plain reason');

// 0.6.0: older encodings, accents written as codes, Word tables, file names, and answers not in English.
{
  const env3 = Object.assign({}, process.env, { ROSE_NAMES: 'Zoë Tännforst, José Quillfeather', ROSE_DATA_DIR: tmp });
  const c3 = new Client({ name: 'rose-test', version: '1.0.0' });
  await c3.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(BUILD, 'server', 'index.mjs')], env: env3 }));
  const S = 'Call José Quillfeather and Zoë Tännforst on 416-555-0133 today.';
  const latin = (t) => Buffer.from(t, 'latin1');
  const forms = {
    'older.txt': latin(S), 'unicode.txt': Buffer.concat([Buffer.from([255, 254]), Buffer.from(S, 'utf16le')]), 'utf8.txt': Buffer.from(S),
    'page.html': Buffer.from('<p>' + S.replace(/é/g, '&eacute;').replace('ë', '&#235;').replace('ä', '&auml;') + '</p>'),
    'note.rtf': Buffer.from('{\\rtf1\\ansi\\ansicpg1252 ' + S.replace(/é/g, "\\'e9").replace('ë', "\\'eb").replace('ä', "\\'e4") + '\\par}'),
    'mail.eml': Buffer.from('From: a@example.com\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n' + [...Buffer.from(S)].map((b) => (b > 126 ? '=' + b.toString(16).toUpperCase() : String.fromCharCode(b))).join('')),
  };
  for (const [n, b] of Object.entries(forms)) {
    fs.writeFileSync(path.join(tmp, n), b);
    const r = await c3.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, n) } });
    const t = r.content[0].text;
    ok(!r.isError && !/Quill|nnforst|Jos|0133/.test(t) && /today/.test(t) && (t.match(/\[NAME_\d+\]/g) || []).length > 1, n + ': both listed names hidden from Claude');
  }
  const cell = (t) => '<w:tc><w:p><w:r><w:t>' + t + '</w:t></w:r></w:p></w:tc>';
  const form = '<w:document xmlns:w="x"><w:body><w:tbl>' + [['Tenant', 'Oluchi Fernsby'], ['Account number', '55183342']].map((r) => '<w:tr>' + r.map(cell).join('') + '</w:tr>').join('') + '</w:tbl></w:body></w:document>';
  fs.writeFileSync(path.join(tmp, 'José Quillfeather form.docx'), FILES.zip([{ name: 'word/document.xml', data: new TextEncoder().encode(form) }]));
  const ot = await c3.callTool({ name: 'rose_open_file', arguments: { path: path.join(tmp, 'José Quillfeather form.docx') } });
  ok(!ot.isError && !/Fernsby|55183342/.test(ot.content[0].text) && /Tenant/.test(ot.content[0].text), 'Word table: the name beside “Tenant” and the account number are hidden');
  ok(!/Quillfeather/.test(ot.content[0].text) && /\[NAME_\d+\] form\.docx/.test(ot.structuredContent.name) && !JSON.stringify(ot.structuredContent).includes('Quillfeather'), 'the file’s name is hidden from Claude: ' + ot.structuredContent.name);
  const fr = await c3.callTool({ name: 'rose_check_answer', arguments: { answer: 'Voici la lettre que vous avez demandée. Elle est courte et polie, et les dates sont dans le premier paragraphe.', flags: [] } });
  ok(/read English only/.test(fr.structuredContent.summary), 'an answer in French never says only “no flags”');
  await c3.close();
}

for (let i = 0; i < 6; i++) {
  await client.callTool({ name: 'rose_feedback', arguments: { source: 'pattern', type: 'certain', choice: 'notuseful' } });
  await client.callTool({ name: 'rose_feedback', arguments: { source: 'pattern', type: 'number', choice: 'notuseful' } });
}
const after = (await client.callTool({ name: 'rose_check_answer', arguments: { answer: 'This plan will always work. About 40% of firms do this.', flags: [] } })).structuredContent.flags;
ok(!after.some((f) => f.type === 'certain') && after.some((f) => f.type === 'number' && f.level === 'some' && /stays at least/.test(f.learned)), 'learning: 6 Not useful quiets "very certain"; the floor keeps "figure" at Some sign');
await client.callTool({ name: 'rose_learning', arguments: { action: 'undo', type: 'certain' } });
const undone = (await client.callTool({ name: 'rose_check_answer', arguments: { answer: 'This plan will always work.', flags: [] } })).structuredContent.flags;
ok(undone.some((f) => f.type === 'certain'), 'learning: undo brings "very certain" back');
await client.callTool({ name: 'rose_feedback', arguments: { source: 'claude', type: 'vague', choice: 'useful', quote: 'it depends on many factors' } });
const learnedJson = JSON.parse(fs.readFileSync(path.join(tmp, 'learned.json'), 'utf8'));
ok(learnedJson.examples.some((e) => e.type === 'vague' && e.text === 'it depends on many factors'), 'learning: a part marked useful is kept as an example');
const hint = (await client.callTool({ name: 'rose_check_answer', arguments: { answer: 'Fine.', flags: [] } })).content[0].text;
ok(/it depends on many factors/.test(hint), 'learning: examples go back to Claude for later self-checks');
await client.callTool({ name: 'rose_learning', arguments: { action: 'reset' } });
ok(JSON.parse(fs.readFileSync(path.join(tmp, 'learned.json'), 'utf8')).examples.length === 0, 'learning: reset clears the examples');

const shown = await client.callTool({ name: 'rose_reveal', arguments: { placeholders: ['[NAME_1]', '[NAME_99]', 'not a placeholder'] } });
ok(shown.structuredContent.details['[NAME_1]'] === 'Sarah Chen' && Object.keys(shown.structuredContent.details).length === 1, 'reveal: only known placeholders come back');

await client.callTool({ name: 'rose_feedback', arguments: { source: 'claude', type: 'casename', choice: 'useful' } });
const fb = JSON.parse(fs.readFileSync(path.join(tmp, 'feedback.json'), 'utf8'));
ok(fb.claude.casename.useful === 1, 'feedback saved on this computer');

await client.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
