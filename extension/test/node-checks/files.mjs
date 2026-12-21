import fs from 'node:fs'; import vm from 'node:vm'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
const root=process.argv[2]; const require=createRequire(import.meta.url);
const FILES=require(root+'/extension/files.js');
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE; const vault=new E.Vault();
const rules=ctx.ROSE.activeRules(null);
const hide=t=>{const r=E.protect(t,{rules,terms:['Project Falcon'],notNames:[],vault,nameChoice:'hide',amountChoice:'send'});return r.safeText;};
let bad=0;const ok=(c,w)=>{console.log((c?'ok   ':'FAIL ')+w);if(!c)bad++;};
// build a docx-like zip with deflate, a name split across runs
function zipDeflate(files){const parts=[],cen=[];let off=0;for(const f of files){const name=Buffer.from(f.name);const data=Buffer.from(f.data);const comp=zlib.deflateRawSync(data);
 const crc=zlib.crc32?zlib.crc32(data):0;const h=Buffer.alloc(30+name.length);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt32LE(crc,14);h.writeUInt32LE(comp.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(name.length,26);name.copy(h,30);
 const c=Buffer.alloc(46+name.length);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(comp.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(off,42);name.copy(c,46);
 parts.push(h,comp);cen.push(c);off+=h.length+comp.length;}
 const size=cen.reduce((s,c)=>s+c.length,0);const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(size,12);e.writeUInt32LE(off,16);return new Uint8Array(Buffer.concat([...parts,...cen,e]));}
const doc=`<?xml version="1.0"?><w:document xmlns:w="x"><w:body>
<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Lease for </w:t></w:r><w:r><w:t>Project Falcon</w:t></w:r><w:r><w:t xml:space="preserve"> at 18 Elm Street.</w:t></w:r></w:p>
<w:p><w:r><w:t>Tenant account 4417 22</w:t></w:r><w:r><w:t>31 9087 1123 &amp; more.</w:t></w:r></w:p>
<w:p><w:r><w:t>Nothing private here.</w:t></w:r></w:p></w:body></w:document>`;
const docx=zipDeflate([{name:'[Content_Types].xml',data:'<Types/>'},{name:'word/document.xml',data:doc}]);
const r=await FILES.read(docx,'lease.docx');
ok(r.kind==='docx'&&r.text.includes('Project Falcon')&&r.text.includes('4417 2231 9087 1123'),'docx text read (pieces joined)');
const sc=await FILES.safeCopy(docx,'lease.docx',hide);
const back=await FILES.read(sc.bytes,sc.name);
ok(sc.name==='lease (safe copy).docx','safe copy stays .docx: '+sc.name);
ok(!back.text.includes('Project Falcon')&&!back.text.includes('4417')&&back.text.includes('[NAME_')&&back.text.includes('[ACCOUNT_'),'details hidden in safe copy: '+JSON.stringify(back.text.slice(0,120)));
ok(/merged|lost/.test(sc.note)||sc.note==='' ,'note: '+sc.note);
const files=await FILES.unzip(sc.bytes);ok(files.find(f=>f.name==='word/document.xml')&&new TextDecoder().decode(files[1].data).includes('<w:b/>'),'formatting (bold) kept');
// text file
const t=await FILES.safeCopy(new TextEncoder().encode('Call Project Falcon at 416-555-0199.'),'notes.txt',hide);
ok(new TextDecoder().decode(t.bytes).includes('[PHONE_')||!new TextDecoder().decode(t.bytes).includes('416-555-0199'),'text safe copy: '+new TextDecoder().decode(t.bytes));
// pdf
const pdfjs=()=>import('file:///'+root.replace(/\\/g,'/')+'/claude-addon/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
function makePdf(lines){const content='BT /F1 12 Tf 72 720 Td '+lines.map((l,i)=>(i?'0 -16 Td ':'')+'('+l+') Tj').join(' ')+' ET';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>','<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 let s='%PDF-1.4\n';const offs=[];objs.forEach((o,i)=>{offs.push(s.length);s+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});const x=s.length;s+='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'+offs.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF';return new TextEncoder().encode(s);}
const pdf=makePdf(['Agreement with Project Falcon.','Account 4417 2231 9087 1123 is closed.']);
const pr=await FILES.read(pdf,'deal.pdf',pdfjs);ok(pr.kind==='pdf'&&pr.text.includes('Project Falcon')&&!pr.scanned,'pdf text read: '+JSON.stringify(pr.text));
const ps=await FILES.safeCopy(pdf,'deal.pdf',hide,pdfjs);ok(ps.name==='deal (safe copy).txt'&&!new TextDecoder().decode(ps.bytes).includes('Project Falcon'),'pdf safe copy is .txt with details hidden');
const scan=await FILES.read(makePdf([]),'scan.pdf',pdfjs);ok(scan.scanned,'empty-text pdf marked as scanned');
ok(FILES.kindOf('photo.png')===null,'images cannot be read');
console.log(bad?bad+' FAILED':'all passed');
