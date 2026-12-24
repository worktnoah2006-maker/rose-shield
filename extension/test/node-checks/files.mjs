import fs from 'node:fs'; import vm from 'node:vm'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
const root=process.argv[2]; const require=createRequire(import.meta.url);
const FILES=require(root+'/extension/files.js');
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE; const vault=new E.Vault();
const rules=ctx.ROSE.activeRules(null);
const hide=t=>{const r=E.protect(t,{rules,terms:['Project Falcon'],notNames:[],vault,nameChoice:'hide',amountChoice:'send',healthChoice:'hide',file:true});return r.safeText;};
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
ok(/\.xlsx/.test(FILES.whyNot('old.xls').text)&&/\.docx/.test(FILES.whyNot('old.doc').text)&&FILES.whyNot('a.JPG').type==='picture'&&FILES.whyNot('a.csv')===null,'old and unreadable files: the reason names the kind of file');

// ---- .csv, .tsv and Excel (0.5.0) ----
const D=b=>new TextDecoder().decode(b), B=t=>new TextEncoder().encode(t);
const cellHide=t=>hide(t);cellHide.as=(k,v)=>vault.placeholderFor(k,v);
const csv=async(t,n='a.csv')=>D((await FILES.safeCopy(typeof t==='string'?B(t):t,n,cellHide)).bytes);
let o=await csv('Customer,Account no.,Date,Total\r\n"Vex, Quorra",44172231,2024-01-05,"1,200"\r\nZed Quill,44172232,2024-01-06,3\r\nTotal,,,1203\r\n');
ok(/^Customer,Account no\.,Date,Total\r\n"\[NAME_\d+\]",\[ACCOUNT_\d+\],2024-01-05,"1,200"\r\n\[NAME_\d+\],\[ACCOUNT_\d+\],2024-01-06,3\r\nTotal,,,1203\r\n$/.test(o),'csv: columns hidden by their headings, the rest untouched: '+JSON.stringify(o));
o=await csv('Note;Value\nx;"say ""hi"" to 416-555-0199"\n416.5550199;12,50\n');
ok(/"say ""hi"" to \[PHONE_\d+\]"\n416\.5550199;12,50\n$/.test(o),'csv: quotes and ; kept, a decimal is not a phone number: '+JSON.stringify(o));
o=await csv('Name\tQuorra Vex\nAccount number\t12345678\nCity\tOttawa\n','k.tsv');
ok(/^Name\t\[NAME_\d+\]\nAccount number\t\[ACCOUNT_\d+\]\nCity\tOttawa\n$/.test(o),'tsv: a two-column list uses the words on the left: '+JSON.stringify(o));
const latin=Uint8Array.from([...'Name,City\nJos'].map(c=>c.charCodeAt(0)).concat(0xe9,[...' Ruiz,Laval\n'].map(c=>c.charCodeAt(0))));
ok((await FILES.read(latin,'l.csv')).text.includes('José Ruiz')&&!(await csv(latin)).includes('Ruiz'),'csv: an older encoding is read with its accents');
ok(D((await FILES.safeCopy(new Uint8Array([0xef,0xbb,0xbf,...B('a,b\n1,2\n')]),'b.csv',cellHide)).bytes.subarray(3))==='a,b\n1,2\n','csv: the mark Excel needs for accents is kept');

const M='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relsXml=l=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+l.map(([id,t,x])=>`<Relationship Id="${id}" Type="${R}/${t}" Target="${x}"/>`).join('')+'</Relationships>';
const SS=['Client','SIN','Date of birth','Amount','Quorra Vex','First','Total','Note'];
const st=n=>`t="s"><v>${SS.indexOf(n)}</v></c>`;
const sheet1=`<worksheet ${M}><sheetData>
<row r="1"><c r="A1" ${st('Client')}<c r="B1" ${st('SIN')}<c r="C1" ${st('Date of birth')}<c r="D1" ${st('Amount')}<c r="E1" ${st('First')}</row>
<row r="2"><c r="A2" ${st('Quorra Vex')}<c r="B2"><v>46454286</v></c><c r="C2" s="1"><v>29252</v></c><c r="D2"><v>1200.5</v></c><c r="E2" t="str"><f>LEFT(A2,6)</f><v>Quorra</v></c><c r="F2"><f t="shared" ref="F2:F3" si="0">D2*2</f><v>2401</v></c><c r="G2"><f>B2*2</f><v>92908572</v></c></row>
<row r="3"><c r="A3" ${st('Total')}<c r="D3"><f>SUM(D2:D2)</f><v>1200.5</v></c><c r="F3"><f t="shared" si="0"/><v>2402</v></c><c r="G3"><f>G2+1</f><v>92908573</v></c><c r="H3"><f>COUNTA(A:A)</f><v>777123</v></c></row>
</sheetData><hyperlinks><hyperlink ref="A2" display="Quorra Vex"/></hyperlinks><headerFooter><oddHeader>Quorra Vex</oddHeader></headerFooter></worksheet>`;
const sheet2=`<worksheet ${M}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><r><t>Ask Quorra </t></r><r><t>Vex</t></r></is></c><c r="B1"><f>IF('Quorra Vex'!A2="Quorra Vex",'Quorra Vex'!D2,0)</f><v>1200.5</v></c></row></sheetData></worksheet>`;
const book={'[Content_Types].xml':'<Types/>','_rels/.rels':relsXml([['r1','officeDocument','xl/workbook.xml']]),
 'xl/workbook.xml':`<workbook ${M} xmlns:r="${R}"><sheets><sheet name="Quorra Vex" sheetId="1" r:id="r1"/><sheet name="Notes" sheetId="2" r:id="r2"/></sheets></workbook>`,
 'xl/_rels/workbook.xml.rels':relsXml([['r1','worksheet','worksheets/sheet1.xml'],['r2','worksheet','worksheets/sheet2.xml'],['r3','sharedStrings','sharedStrings.xml'],['r4','styles','styles.xml']]),
 'xl/worksheets/sheet1.xml':sheet1,'xl/worksheets/sheet2.xml':sheet2,'xl/worksheets/_rels/sheet1.xml.rels':relsXml([['c','comments','../comments1.xml']]),
 'xl/comments1.xml':`<comments ${M}><authors><author>Quorra Vex</author></authors><commentList><comment ref="A2" authorId="0"><text><r><t>Quorra Vex: call 416-555-0199</t></r></text></comment></commentList></comments>`,
 'xl/sharedStrings.xml':`<sst ${M}>`+SS.map(s=>`<si><t>${s}</t></si>`).join('')+'</sst>',
 'xl/styles.xml':`<styleSheet ${M}><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
 'xl/media/image1.png':'Quorra Vex','xl/charts/chart1.xml':'<c:v>Quorra Vex</c:v>','xl/vbaProject.bin':'Quorra Vex','docProps/core.xml':'<dc:creator>Quorra Vex</dc:creator>'};
const mk=b=>zipDeflate(Object.entries(b).map(([name,data])=>({name,data})));
const xr=await FILES.read(mk(book),'pay.xlsx');
ok(xr.kind==='xlsx'&&xr.text.includes('SIN: 46454286')&&xr.text.includes('02/01/1980')&&xr.text.includes('Ask Quorra Vex')&&xr.text.includes('Comment on A2'),'xlsx read: numbers with their heading, dates, inline text, comments');
ok(['pictures','charts','macros'].every(x=>xr.unchecked.includes(x)),'xlsx: says what is not checked: '+xr.unchecked.join(', '));
const xs=await FILES.safeCopy(mk(book),'pay.xlsm',cellHide);
const parts=await FILES.unzip(xs.bytes);const all=parts.map(f=>f.name+'\n'+D(f.data)).join('\n');
ok(xs.name==='pay (safe copy).xlsx','xlsx safe copy keeps its kind (a macro file becomes .xlsx): '+xs.name);
ok(!/Quorra|Vex|46454286|29252|416-555/.test(all),'xlsx: no hidden detail left in any part (cells, sheet names, comments, formulas, headers, author)');
ok(!/92908572|92908573|777123/.test(all),'xlsx: no formula result that depends on a hidden cell, however many steps away');
ok(/<v>1200\.5<\/v>/.test(all)&&/<v>2401<\/v>/.test(all)&&/SUM\(D2:D2\)/.test(all),'xlsx: other results and formulas kept');
ok(/IF\('NAME_\d+'!A2="\[NAME_\d+\]",'NAME_\d+'!D2,0\)/.test(all),'xlsx: a formula follows the new sheet name and placeholder');
ok(!parts.some(f=>/media|chart|vba|docProps/.test(f.name))&&/pictures, charts and macros/.test(xs.note),'xlsx: unchecked parts left out, and said so: '+xs.note);
ok((await FILES.read(xs.bytes,xs.name)).text.split('Sheet: ').length===4,'xlsx: safe copy reads back, with comments on their own sheet');
const fails=async(p,re,w)=>{try{await p;ok(false,w);}catch(e){ok(re.test(e.plain||e.message),w+': '+(e.plain||e.message));}};
await fails(FILES.read(new Uint8Array([0xd0,0xcf,0x11,0xe0,...new Uint8Array(600)]),'locked.xlsx'),/password/,'a file with a password says so');
await fails(FILES.unzip(zipDeflate([1,2,3].map(i=>({name:'b'+i,data:Buffer.alloc(80*1024*1024)})))),/too big/,'a zip bomb is stopped');
// 0.6.0: a "Diagnosis" column is a health detail, on Shield's list of words or not.
{const h=(x)=>hide(x);h.as=(k,x)=>vault.placeholderFor(k,x.trim());h.asHealth=(x)=>vault.placeholderFor('HEALTH',x.trim());
const c=await FILES.safeCopy(new TextEncoder().encode('Patient,Diagnosis,Allergies,Town\nQuorra Vexley,Zorblat condition B,none,Leeds\nTibor Ostrander,Asthma,peanuts,York\n'),'p.csv',h);const x=new TextDecoder().decode(c.bytes);
ok(!/Zorblat|Asthma|peanuts|Quorra/.test(x)&&/Diagnosis,Allergies,Town/.test(x)&&/none,Leeds/.test(x),'health columns hidden cell by cell: '+x.replace(/\n/g,' / '));}
console.log(bad?bad+' FAILED':'all passed');
