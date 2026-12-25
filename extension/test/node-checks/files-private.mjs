// 0.7.0: what a safe copy must not hold any more, all made up. Word: names of people who commented or made
// changes, form data, document variables, descriptions, field codes, templates. Tables: labels and headings.
// Text files in older encodings, and accents written as codes. File names.
//   node files-private.mjs <root> [folder to save the Word copy in, to open it by hand]
import fs from 'node:fs'; import vm from 'node:vm'; import { createRequire } from 'node:module';
const root=process.argv[2]; const require=createRequire(import.meta.url);
const FILES=require(root+'/extension/files.js');
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,rules=ctx.ROSE.activeRules(null);
let bad=0;const ok=(c,w,x)=>{console.log((c?'ok   ':'FAIL ')+w+(c||x===undefined?'':' '+JSON.stringify(x).slice(0,600)));if(!c)bad++;};
const enc=t=>new TextEncoder().encode(t),dec=b=>new TextDecoder().decode(b);
// The same hide() the extension makes (uploads.js).
function hider(terms){const vault=new E.Vault();const run=t=>E.protect(t,{rules,terms:terms||[],notNames:[],vault,nameChoice:'hide',amountChoice:'send',healthChoice:'hide',file:true});
  const h=t=>run(t).safeText;h.all=t=>run(t).hidden;h.as=(k,v)=>vault.placeholderFor(k,v.trim());h.asHealth=v=>vault.placeholderFor('HEALTH',v.trim());return h;}
const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const HEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OD='http://schemas.openxmlformats.org/officeDocument/2006/relationships',MS='http://schemas.microsoft.com/office/2011/relationships',CT='application/vnd.openxmlformats-officedocument.wordprocessingml.';
const p=(t,b)=>`<w:p><w:r>${b?'<w:rPr><w:b/></w:rPr>':''}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const cell=(t,b)=>`<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p(t,b)}</w:tc>`;
const table=rows=>`<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid>${rows[0].map(()=>'<w:gridCol w:w="4000"/>').join('')}</w:tblGrid>${rows.map(r=>`<w:tr>${r.map((c,i)=>cell(c,i===1)).join('')}</w:tr>`).join('')}</w:tbl>`;
const rel=(list)=>HEAD+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+list.map(([id,t,x,ext])=>`<Relationship Id="${id}" Type="${t}" Target="${x}"${ext?' TargetMode="External"':''}/>`).join('')+'</Relationships>';
function makeDocx(body){return FILES.zip(Object.entries({
 '[Content_Types].xml':HEAD+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${CT}document.main+xml"/><Override PartName="/word/comments.xml" ContentType="${CT}comments+xml"/><Override PartName="/word/people.xml" ContentType="${CT}people+xml"/><Override PartName="/word/settings.xml" ContentType="${CT}settings+xml"/><Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/></Types>`,
 '_rels/.rels':rel([['rId1',OD+'/officeDocument','word/document.xml']]),
 'word/document.xml':HEAD+`<w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`,
 'word/_rels/document.xml.rels':rel([['rId1',OD+'/comments','comments.xml'],['rId2',MS+'/people','people.xml'],['rId3',OD+'/customXml','../customXml/item1.xml'],['rId4',OD+'/settings','settings.xml'],['rId5',OD+'/hyperlink','mailto:maren.tolk@example.com',1]]),
 'word/comments.xml':HEAD+`<w:comments ${W}><w:comment w:id="0" w:author="Wendeline Straker" w:date="2026-12-01T10:00:00Z" w:initials="WS">${p('Is this the right figure?')}</w:comment></w:comments>`,
 'word/people.xml':HEAD+'<w15:people xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"><w15:person w15:author="Wendeline Straker"><w15:presenceInfo w15:providerId="AD" w15:userId="wendeline.straker@example.com"/></w15:person></w15:people>',
 'word/settings.xml':HEAD+`<w:settings ${W}><w:attachedTemplate r:id="rId1"/><w:docVars><w:docVar w:name="Client" w:val="Maren Tolk"/></w:docVars></w:settings>`,
 'word/_rels/settings.xml.rels':rel([['rId1',OD+'/attachedTemplate','file:///C:/Users/wstraker/Templates/Straker.dotx',1]]),
 'customXml/item1.xml':'<client xmlns="urn:x"><name>Maren Tolk</name><sin>046 454 286</sin></client>',
 'customXml/itemProps1.xml':'<ds:datastoreItem ds:itemID="{11111111-2222-3333-4444-555555555555}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"/>',
 'customXml/_rels/item1.xml.rels':rel([['rId1',OD+'/customXmlProps','itemProps1.xml']]),
 }).map(([name,data])=>({name,data:enc(data)})));}
const BODY=p('Letter for Maren Tolk about the lease.',true)+
 `<w:p><w:ins w:id="1" w:author="Wendeline Straker" w:date="2026-12-01T10:00:00Z"><w:r><w:t>Added later.</w:t></w:r></w:ins><w:del w:id="2" w:author="Ottoline Praed" w:date="2026-12-01T10:00:00Z"><w:r><w:delText>Old words.</w:delText></w:r></w:del></w:p>`+
 `<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK "mailto:maren.tolk@example.com" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>email</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`+
 `<w:sdt><w:sdtPr><w:alias w:val="Client"/><w:dataBinding w:xpath="/client/name" w:storeItemID="{11111111-2222-3333-4444-555555555555}"/><w:text/></w:sdtPr><w:sdtContent>${p('Plain words.')}</w:sdtContent></w:sdt>`+
 `<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>The figure is fine.</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p>`;
const docx=makeDocx(BODY);
const c=await FILES.safeCopy(docx,'letter.docx',hider());
const parts=c.name.endsWith('.docx')?await FILES.unzip(c.bytes):[{name:'text',data:c.bytes}];
const all=parts.map(f=>f.name+'\n'+dec(f.data)).join('\n');
ok(c.name==='letter (safe copy).docx','the copy is still a Word file: '+c.name);
ok(!/Straker|Praed|Tolk|example\.com|046 454 286|wstraker/i.test(all),'no part holds a name, an email, an ID number or a template path',(all.match(/.{40}(?:Straker|Praed|Tolk|example\.com|046 454).{20}/gi)||[]).slice(0,5));
ok(/w:author="Author 1"/.test(all)&&/w:author="Author 2"/.test(all)&&/Added later/.test(all)&&/Old words/.test(all),'changes and comments stay, by Author 1 and Author 2');
ok(!parts.some(f=>/^customXml/.test(f.name))&&!/customXml/.test(all),'form data is gone, and nothing points to it');
ok(/people who commented/.test(c.note),'the note says names were taken out: '+c.note);
if(process.argv[3])fs.writeFileSync(process.argv[3]+'/copy.docx',c.bytes);
// A detail nobody expected, in a part Shield doesn't know: the copy becomes text.
const odd=await FILES.unzip(docx);odd.push({name:'word/strange1.xml',data:enc('<x>Maren Tolk</x>')});
const oc=await FILES.safeCopy(FILES.zip(odd),'odd.docx',hider());
ok(oc.name==='odd (safe copy).txt'&&!/Tolk/.test(dec(oc.bytes)),'a detail left in an unknown part: the text version instead: '+oc.name);
// Text after a text box in the same paragraph was never read, so it stayed in the copy.
const bx=await FILES.safeCopy(makeDocx(`<w:p><w:r><w:t>Before </w:t></w:r><w:r><w:pict><w:txbxContent>${p('Call 416-555-0133')}</w:txbxContent></w:pict></w:r><w:r><w:t>after, SIN 046 454 286</w:t></w:r></w:p>`),'box.docx',hider());
const bt=dec((await FILES.unzip(bx.bytes)).find(f=>f.name==='word/document.xml').data);
ok(bx.name.endsWith('.docx')&&!/0133|046 454/.test(bt)&&/>Before </.test(bt)&&/>after, SIN \[ID_NUMBER_1\]</.test(bt),'a text box, and the words after it',bt);
// Tables
const t1=makeDocx(table([['Account number','55183342'],['Tenant','Oluchi Fernsby'],['Date of birth','9 July 1977'],['Notes','Prefers email']])+p('Oluchi Fernsby pays on the first.'));
const tc=await FILES.safeCopy(t1,'form.docx',hider());
const tx=(await FILES.read(tc.bytes,tc.name)).text;
ok(tc.name==='form (safe copy).docx'&&!/55183342|Oluchi|Fernsby|1977/.test(tx)&&/Account number/.test(tx)&&/Tenant/.test(tx)&&/Prefers email/.test(tx),'a form in a Word table: values hidden, labels kept, still a Word file: '+tc.name,tx);
ok(tc.name.endsWith('.docx')&&/<w:b\/>/.test(dec((await FILES.unzip(tc.bytes)).find(f=>f.name==='word/document.xml').data)),'bold text in the table kept');
if(process.argv[3])fs.writeFileSync(process.argv[3]+'/table.docx',tc.bytes);
const t2=makeDocx(table([['Pupil','Allergies','Class'],['Tamsyn Ekwueme','latex','4B'],['Bertil Quance','none','4B']]));
const c2=await FILES.safeCopy(t2,'class.docx',hider()),x2=(await FILES.read(c2.bytes,c2.name)).text;
ok(c2.name.endsWith('.docx')&&!/Tamsyn|Ekwueme|Quance|latex/.test(x2)&&/none/.test(x2)&&/4B/.test(x2),'a class list: columns read by their headings',x2);
const t3=makeDocx(table([['Tenant','Oluchi Fernsby','Unit','12'],['Landlord','Bertil Quance','Rent','monthly']]));
const c3=await FILES.safeCopy(t3,'four.docx',hider()),x3=(await FILES.read(c3.bytes,c3.name)).text;
ok(!/Fernsby|Quance/.test(x3)&&/Unit/.test(x3)&&/monthly/.test(x3),'a row with two labels',x3);
// A label in one paragraph and its value in the next, and a tab inside a line.
const t4=makeDocx(p('Passport number:')+p('HK482913')+`<w:p><w:r><w:t>Tel:</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>416-555-</w:t></w:r><w:r><w:t>0133</w:t></w:r></w:p>`);
const c4=await FILES.safeCopy(t4,'lines.docx',hider()),x4=(await FILES.read(c4.bytes,c4.name)).text;
ok(c4.name.endsWith('.docx')&&!/HK482913|0133/.test(x4)&&/Tel:\t\[PHONE_1\]/.test(x4),'label and value on two lines; a tab stays: '+c4.name,x4);
// One sentence, in every encoding.
const S='Call Joséphine Quillfeather and Zoë Tännforst on 416-555-0133 today.',names=['Joséphine Quillfeather','Zoë Tännforst'];
const w1252=t=>Uint8Array.from(t,ch=>ch.charCodeAt(0)),utf16=t=>{const b=new Uint8Array(2+t.length*2);b[0]=255;b[1]=254;[...t].forEach((ch,i)=>{b[2+i*2]=ch.charCodeAt(0)&255;b[3+i*2]=ch.charCodeAt(0)>>8;});return b;};
const ent=t=>t.replace(/[^\x00-\x7f]/g,ch=>({'é':'&eacute;','ë':'&#235;','ä':'&#xE4;'}[ch])),qp=t=>[...enc(t)].map(b=>b>126||b===61?'='+b.toString(16).toUpperCase():String.fromCharCode(b)).join('');
const FORMS={'utf8.txt':enc(S),'older.txt':w1252(S),'unicode.txt':utf16(S),'nomark.txt':utf16(S).slice(2),'page.html':enc('<html><head><meta charset="windows-1252"></head><body><p>'+ent(S)+'</p></body></html>'),
 'note.rtf':enc('{\\rtf1\\ansi\\ansicpg1252\\deff0 {\\fonttbl{\\f0 Arial;}}\\pard '+S.replace(/é/g,"\\'e9").replace('ë','\\u235?').replace('ä',"\\'e4")+'\\par}'),
 'mail.eml':enc('From: =?utf-8?Q?Zo=C3=AB_T=C3=A4nnforst?= <zoe@example.com>\r\nSubject: Call\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n'+qp(S).replace('today','to=\r\nday')),
 'both.eml':enc('From: a@example.com\r\nContent-Type: multipart/mixed; boundary="XX"\r\n\r\n--XX\r\nContent-Type: multipart/alternative; boundary=YY\r\n\r\n--YY\r\nContent-Type: text/html; charset=iso-8859-1\r\nContent-Transfer-Encoding: base64\r\n\r\n'+Buffer.from('<p>'+S+'</p>','latin1').toString('base64')+'\r\n--YY--\r\n--XX\r\nContent-Type: application/pdf; name=x.pdf\r\nContent-Disposition: attachment\r\n\r\nJVBER\r\n--XX--')};
for(const [name,b] of Object.entries(FORMS)){
  const r=await FILES.read(b,name);ok(r.text.includes('Joséphine Quillfeather')&&r.text.includes('Zoë Tännforst')&&/today/.test(r.text),'read '+name,r.text);
  const s=await FILES.safeCopy(b,name,hider(names)),t=dec(s.bytes);
  ok(!/Quillfeather|nnforst|0133|Jos/.test(t)&&/\[NAME_1\]/.test(t),'hidden in '+name+' -> '+s.name,t);
}
ok((await FILES.read(FORMS['both.eml'],'both.eml')).unchecked.join()==='attachments inside it','an email says its attachments weren’t read');
{const s=await FILES.safeCopy(enc("{\\rtf1\\ansi\\ansicpg1252 Caf\\'e9 with 5 tables\\par}"),'cafe.rtf',hider());ok(dec(s.bytes).includes("Caf\\'e9 with"),'other accents in an .rtf still work',dec(s.bytes));}
// Letters of other alphabets come back exactly as the file wrote them, with only the detail swapped.
for(const [what,head,words] of [['a Cyrillic font',"\\ansicpg1252{\\fonttbl{\\f1\\fcharset204 Arial;}}","\\f1 \\'cf\\'f0\\'e8\\'e2\\'e5\\'f2 "],['Japanese',"\\ansicpg932","\\'93\\'fa\\'96\\'7b "],['two older letters after one new',"\\ansicpg932","{\\uc2\\u-28937\\'93\\'fa} "],['a folder name',"\\ansicpg1252","C:\\\\u233 "]]){
 const s=dec((await FILES.safeCopy(enc('{\\rtf1\\ansi'+head+' '+words+'SIN 046 454 286\\par}'),'x.rtf',hider())).bytes);
 const want=what==='two older letters after one new'?'{\\uc2{\\uc1\\u-28937?}} ':words;
 ok(s==='{\\rtf1\\ansi'+head+' '+want+'SIN [ID_NUMBER_1]\\par}','.rtf, '+what+': only the detail changes',s);}
ok(dec((await FILES.safeCopy(FORMS['page.html'],'page.html',hider(names))).bytes).includes('charset="utf-8"'),'a web page says it is UTF-8 now');
ok(dec((await FILES.safeCopy(enc('<p>5 &lt; 6 &amp; &quot;x&quot;</p>'),'a.html',hider())).bytes)==='<p>5 &lt; 6 &amp; &quot;x&quot;</p>','codes that are part of a page stay');
// File names
const name=async(n,terms)=>(await FILES.safeCopy(enc('Nothing here.'),n,hider(terms))).name;
ok(await name('Odessa Marchbank lease.txt',['Odessa Marchbank'])==='NAME_1 lease (safe copy).txt','a name in a file name');
ok(await name('Odessa_Marchbank_lease.txt',['Odessa Marchbank'])==='NAME_1 lease (safe copy).txt'&&await name('odessa-marchbank-lease.txt',['Odessa Marchbank'])==='NAME_1 lease (safe copy).txt','with underscores or dashes');
ok(await name('March report_final.txt')==='March report_final (safe copy).txt'&&await name('budget-2026.txt')==='budget-2026 (safe copy).txt','ordinary names stay as they are',[await name('March report_final.txt'),await name('budget-2026.txt')]);
console.log(bad?bad+' FAILED':'all passed');process.exit(bad?1:0);
