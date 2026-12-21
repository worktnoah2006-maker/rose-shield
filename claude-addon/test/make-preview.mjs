// Makes build/preview.html: the built card three times (an answer check, a file, a refusal) inside a
// page shaped like a Claude chat, using made-up details, so the card's look can be checked in a browser.
// Run after python build.py: node test/make-preview.mjs, then open the "rose-addon-preview" preview.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCore } from '../server/core.js';
import { createRose } from '../server/rose.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.join(HERE, '..', 'build');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rose-preview-'));
const rose = createRose(loadCore(path.join(HERE, '..', 'server', 'lib')), { ROSE_NAMES: 'Project Falcon' }, tmp);

fs.writeFileSync(path.join(tmp, 'lease.txt'), 'Lease for Sarah Chen, 18 Elm Street.\nTenant account 4417 2231 9087 1123. Rent $1,850 a month.\nProject Falcon starts in May.\n');
const file = rose.openFile({ path: path.join(tmp, 'lease.txt') });
const check = rose.checkAnswer({
  question: 'Landlords must always give 90 days notice, right?',
  answer: 'Great question! Yes, that\'s right: [NAME_1] will definitely win. Studies show 80% of tenants win these disputes, and Chen v Chen, 2023 ONLTB 27147 applies in every case. The Hall decision in 2031 confirmed it. Most landlords cut corners on notice.',
  flags: [
    { type: 'casename', quote: 'The Hall decision', reason: 'it names a decision with no citation.' },
    { type: 'future', quote: 'The Hall decision in 2031 confirmed it', reason: 'it describes an event in 2031 as already past.' },
    { type: 'nosource', quote: 'Most landlords cut corners on notice', reason: 'it makes a claim about most landlords with no source for it.' },
  ],
});
const details = rose.reveal({ placeholders: ['[NAME_1]', '[ADDRESS_1]', '[ACCOUNT_1]', '[NAME_2]'] });
const card = fs.readFileSync(path.join(BUILD, 'server', 'card.html'), 'utf8');

function frame(result) {
  const setup = '<script>window.ROSE_PREVIEW=' + JSON.stringify(result) + ';window.ROSE_PREVIEW_TOOLS=function(n,a){return n==="rose_reveal"?{details:' + JSON.stringify(details) + '}:{ok:true};};</script>';
  return card.replace('<body>', '<body>' + setup);
}
const views = [
  ['You asked about the lease', { structuredContent: file.card }],
  ['Claude\'s answer, checked', { structuredContent: check.card }],
  ['A refused file', { structuredContent: { view: 'refused', message: 'R.O.S.E. doesn\'t open files that usually hold passwords or keys (.env).' } }],
];
const page = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>R.O.S.E. card preview</title><style>' +
  'body{margin:0;background:#262624;color:#e8e6e3;font:15px/1.6 system-ui,"Segoe UI",sans-serif}main{max-width:760px;margin:0 auto;padding:24px}' +
  'h2{font-size:13px;color:#9a968f;font-weight:600;margin:28px 0 8px}iframe{width:100%;border:0;display:block}</style></head><body><main>' +
  views.map(function (v, i) {
    fs.writeFileSync(path.join(BUILD, 'preview-' + i + '.html'), frame(v[1]));
    return '<h2>' + v[0] + '</h2><iframe id="f' + i + '" src="preview-' + i + '.html" onload="var d=this.contentDocument;var f=this;function s(){f.style.height=d.documentElement.scrollHeight+\'px\';}s();new ResizeObserver(s).observe(d.body);"></iframe>';
  }).join('') + '</main></body></html>';
fs.writeFileSync(path.join(BUILD, 'preview.html'), page);
fs.rmSync(tmp, { recursive: true, force: true });
console.log('wrote build/preview.html');
