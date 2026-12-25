// 0.5.0: private details that must be hidden. Everything here is made up. Each line is a message with
// the details between {curly brackets}; the brackets are taken out before the check. The kind the
// first detail should get comes first. After hiding, restore() must give back the exact message.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,rules=ctx.ROSE.activeRules(null);
const CASES=`
ID_NUMBER|My SIN is {046 454 286} and I need a letter.
ID_NUMBER|her social insurance number was {193 456 787}, please check
ID_NUMBER|SSN: {123-45-6789}
ID_NUMBER|my ssn is {123456789} ok
ID_NUMBER|NI number is {QQ 12 34 56 C}, pension office
ID_NUMBER|NHS number: {943 476 5919}
ID_NUMBER|NHS no {943-476-5919} for the referral
ID_NUMBER|My passport number is {GA1234567}, expiring soon.
ID_NUMBER|Passports: Ana Ruiz {PAB482913}, Luis Vega {XDD209387}
ID_NUMBER|numéro de passeport {21CV48392} et visa
ID_NUMBER|Reisepass Nr. {C4F7K92L1}, bitte
ID_NUMBER|My PPS number is {1234567TW}
ID_NUMBER|BSN: {123456782}
ID_NUMBER|PAN {ABCPK4821M} and GSTIN {27ABCPK4821M1Z6}
ID_NUMBER|aadhaar no. {2345 6789 0123}
ID_NUMBER|AHV {756.9217.0769.85}
ID_NUMBER|DNI {12345678Z}, gracias
ID_NUMBER|codice fiscale {RSSMRA85T10A562S}
ID_NUMBER|o meu CPF é {123.456.789-09}
ID_NUMBER|driver's licence number {D1234-56789-01234}
ID_NUMBER|driving licence {MORGA657054SM9IJ} was lost
ID_NUMBER|his Medicare number is {1EG4-TE5-MK72}
ID_NUMBER|Medicare {2953 41872 1}, thanks
ID_NUMBER|health card {4532-876-219 AB} is expired
ID_NUMBER|member ID {VYA882410573}
ID_NUMBER|employee #{FL-0392} was late
ID_NUMBER|student number {22104567}, second year
ID_NUMBER|MRN {0047-8821}
ID_NUMBER|licence plate {ABCD 123}
ID_NUMBER|plate {KLM-J42} parked outside
ID_NUMBER|mein Kennzeichen ist {K-PD 4471}
ID_NUMBER|VIN {1HGCM82633A004352}
ID_NUMBER|My UCI is {1104-5829}.
ID_NUMBER|A. Officer badge {H482} came by
BIRTH_DATE|DOB {14/05/2001}
BIRTH_DATE|DOB {1987-02-14}
BIRTH_DATE|I was born {3 May 1948} in Leeds
BIRTH_DATE|born on the {14th of march 1966}
BIRTH_DATE|date of birth: {March 3rd, 1990}
BIRTH_DATE|née le {4 mars 1971}
BIRTH_DATE|geboren am {02.06.1979}
BIRTH_DATE|fecha de nacimiento {4 de abril de 1980}
CASE_NUMBER|policy number {HO-4471-882039}
CASE_NUMBER|claim #{25-3391-77820} was denied
CASE_NUMBER|booking ref {QX7K2M}
CASE_NUMBER|booking reference {QXKZPM}, two people
CASE_NUMBER|Our ref {DSAR-2026-044}
CASE_NUMBER|application no. {S305821764}
CASE_NUMBER|Aktenzeichen {505.21.448817.3}
CASE_NUMBER|dossier {NB-2026-0457}
CASE_NUMBER|número de expediente {2026/00417}
CASE_NUMBER|tracking {7023210039414601}
CASE_NUMBER|invoice INV-0892? No, invoice {INV-0893}
CASE_NUMBER|the file is {HF-2026-0219} on our side
CASE_NUMBER|contract number {MP-2026-0417}
ACCOUNT|sort code {20-45-77} account {63044121}
ACCOUNT|IBAN {NL91 ABNA 0417 1643 00}
ACCOUNT|pay to {GB29 NWBK 6016 1331 9268 19} today
ACCOUNT|IBAN is {DE89370400440532013000}
ACCOUNT|a/c {50100293847561} at the branch
ACCOUNT|routing number {021000021}, acct {4417223190}
ACCOUNT|my card ending in {4417} was charged
ACCOUNT|BIC {DEUTDEFF500}
CARD|card 1: {4111 1111 1111 1111}
AMOUNT|He still owes £{1,470} for it
AMOUNT|Prix {389 500 $}
AMOUNT|the deposit was {€2.350}
AMOUNT|Miete {1.840 €} im Monat
AMOUNT|it cost {¥1,250} each
AMOUNT|burn is {₹52L} a month and we have {₹7.3Cr}
AMOUNT|cash of {Rs 18,40,000} in the bank
AMOUNT|a gift of {GHS 5,000}
AMOUNT|payments of {250,000 MAD} in cash
AMOUNT|refund {84.50 GEL} please
AMOUNT|quoted {R1 284 500} ex VAT
AMOUNT|they want {USD 46,800} by Friday
AMOUNT|I earn {650€} a month
AMOUNT|parents pay me {25 eur} per lesson
AMOUNT|damage of {45,000 pesos}
AMOUNT|about {55 euros} on the fine
AMOUNT|salary of {12,500 kr} a month
AMOUNT|I owe him {300 pounds}
AMOUNT|my salary is {85,000} a year
AMOUNT|I'm making {62k} and want more
AMOUNT|a loan of {twenty thousand dollars}
AMOUNT|cut from {K8.6 billion} next year
AMOUNT|pay is {BDS$3,900} a month
PHONE|My phone is {(902) 555-0174}.
PHONE|reach me on {07700 900482}
PHONE|ring {020 7946 0958} after six
PHONE|numéro {06 12 45 78 90}
PHONE|his number is {0412 558 903} if needed
PHONE|{+47 913 44 208} is my mobile
PHONE|WhatsApp {+971 50 123 4567}
PHONE|His mobile {98220 41573}
PHONE|móvil {654 218 907}
PHONE|She can phone me on {06-24681357}.
PHONE|Tel. {030 12345678}
PHONE|my number {+962 7 9812 4471}. regards
PHONE|call {416.555.0199 ext. 204}
ADDRESS|I live at {58 Larch Street, Halifax NS B3H 2Y7}.
ADDRESS|{14 Harrogate Road Leeds LS17 6BY} is the address
ADDRESS|send it to {2210 Guadalupe St Apt 4B, Austin TX 78705}
ADDRESS|the house at {1847 Lake Drive SE} sold
ADDRESS|my address {212 Selkirk Ave apt 3}
ADDRESS|at {4471 SW 8th Terrace Miami FL 33134}
ADDRESS|{Venloer Straße 214, 50823 Köln}
ADDRESS|{Seefeldstrasse 112, 8008 Zürich}
ADDRESS|{Oudegracht 212, 3511 NR Utrecht}
ADDRESS|immeuble au {1482, rue Saint-Jean}
ADDRESS|vivo en {Calle de Alcalá 45, 28014 Madrid}
ADDRESS|abito in {Via Garibaldi 12, 80142 Napoli}
ADDRESS|{ul. Długa 7} in the old town
ADDRESS|{Str. Lalelelor 18, ap. 5}
ADDRESS|Mail it to {P.O. Box 1123}, thanks
ADDRESS|{12 Main St., Apt 4} is mine
ADDRESS|she lives at {17 Cotham Brow}, near the park
ADDRESS|i live at {27 alderley rd} now
ADDRESS|{大阪市中央区本町3-4-10}
POSTAL_CODE|our postcode is {SE15 4QR}
POSTAL_CODE|ship to {Boise, ID 83705}
POSTAL_CODE|We're in {M5V 2T6}
IP_ADDRESS|logged in from {102.89.34.117} twice
IP_ADDRESS|server {10.0.4.12:5432} refused
IP_ADDRESS|host {2001:0db8:85a3:0000:0000:8a2e:0370:7334}
IP_ADDRESS|Jenkins on {build01.example.internal} is open
SECRET|password is {Summer2024!} for now
SECRET|my wifi password: {correcthorse9}
SECRET|pw {hunter22x} please rotate
SECRET|Temporary password was {Welcome@2026!} which she changed
SECRET|DB_PASSWORD={v1nter-2026}
SECRET|key={sk_live_51Hx9QeTzR4mWk8aPq2Vd}
SECRET|aws {AKIAIOSFODNN7EXAMPLE} is leaked
SECRET|token: {ghp_16C7e42F292c6912E7710c838347Ae178B4a}
SECRET|api key is {9f8a7b6c5d4e3f2a1b0c9d8e}
SECRET|the gate code is {4471#}
SECRET|postgres://{admin:s3cretpw}@db.example.com/x
NAME|Dr. {Anand Mehta} will see me
NAME|Herr {Lukas Brunner} fragt
NAME|Mevrouw {de Vries} belt
NAME|la señora {Ingrid Haas} viene
NAME|Mme {Chloé Gagnon} est là
NAME|Sgt. {O'Malley} filed it
NAME|dr. {Wiśniewska} teaches it
NAME|My name is {Marjorie Tran} and I need help.
NAME|my name is {olga petrenko}, hello
NAME|i'm {arjun bhatt} from waterloo
NAME|I'm {Inês}, 26
NAME|my niece {Wanjiru}'s wedding is on Saturday
NAME|my driver {rodel bautista} was hit
NAME|her daughter {Kim} answered
NAME|Client is {Oren Mizrahi}.
NAME|{María del Carmen Ortega} called
NAME|Write to {Omar al-Rashid} and {Jan van der Berg}
NAME|{Siobhán Ó Briain} signed
NAME|Then {Priya} left early
NAME|Staff: {Javier Montoya}, {Destiny}, {Luis Archuleta}
NAME|the florist is {Mehmet}
NAME|Aunt {Ruthie} is coming
NAME|Please thank her.\\n{Bridget}
NAME|Keep it short. - {rohan}
NAME|email sandra: {sandra whitfield}
NAME|田中 is a name: {山田}様
NAME|My aunt {June Carter} was born there
`.trim().split('\n');
let bad=0,n=0;const run=(t,o)=>{const v=new E.Vault();const r=E.protect(t,Object.assign({rules,terms:[],notNames:[],vault:v,nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'},o));return{r,v};};
function spans(t,r){let sp=0,op=0;return r.hidden.map(h=>{const i=r.safeText.indexOf(h.placeholder,sp),s=op+i-sp;op=s+h.value.length;sp=i+h.placeholder.length;return{s,e:op,k:h.kind};});}
for(const line of CASES){
  const cut=line.indexOf('|'),kind=line.slice(0,cut),raw=line.slice(cut+1).replace(/\\n/g,'\n');
  const t=raw.replace(/[{}]/g,''),want=[];let off=0;raw.replace(/\{([^{}]*)\}/g,(m,d,i)=>{want.push([i-off,i-off+d.length]);off+=2;return m;});
  const {r,v}=run(t),sp=spans(t,r);n++;
  const left=want.filter(([a,b])=>{for(let i=a;i<b;i++)if(/[\p{L}\p{N}]/u.test(t[i])&&!sp.some(x=>i>=x.s&&i<x.e))return true;return false;});
  const k=(sp.find(x=>x.s<want[0][1]&&want[0][0]<x.e)||{}).k;
  const back=v.restore(r.safeText).text===t;
  if(left.length||k!==kind||!back){bad++;console.log('FAIL',line.replace(/\n/g,'/'),'->',r.safeText.replace(/\n/g,'/'),k,back?'':'NOT RESTORED');}
}
if(n<60){bad++;console.log('FAIL too few cases',n);}
const ok=(c,w,x)=>{if(!c)bad++;console.log((c?'ok   ':'FAIL ')+w,c?'':JSON.stringify(x));};
let a=run('Sarah Chen called. Sarah wants Mr. Chen to pay, and SARAH CHEN agrees.');
ok(/\[NAME_1\] called\. \[FIRST_NAME_1\] wants Mr\. \[LAST_NAME_1\] to pay/.test(a.r.safeText),'same person: first name and surname keep the number',a.r.safeText);
ok(a.v.restore(a.r.safeText).text==='Sarah Chen called. Sarah wants Mr. Chen to pay, and SARAH CHEN agrees.','the exact words come back',a.r.safeText);
let b=E.protect('Tell Sarah it is fine.',{rules,terms:[],notNames:[],vault:a.v});
ok(b.status==='ok'&&b.safeText==='Tell [FIRST_NAME_1] it is fine.','a later message: Sarah is hidden without asking again',b);
a=run('Write to priya.natarajan@example.com now.',{terms:['Priya'],rules:[]});ok(a.r.safeText==='Write to [EMAIL_1] now.','listed name in an email address: whole address hidden',a.r.safeText);
a=run('Meet at 12 Larch Street, Halifax.',{terms:['Larch']});ok(/^Meet at \[ADDRESS_1\]/.test(a.r.safeText),'listed word in an address: whole address hidden',a.r.safeText);
a=run('Sarah Chen is here.',{terms:['Chen'],nameChoice:'send'});ok(a.r.safeText==='[NAME_1] is here.','listed surname: the full name is hidden without asking',a.r.safeText);
a=run('Project Falcon is late. The project needs Project managers.',{terms:['Project Falcon']});ok(a.r.safeText==='[NAME_1] is late. The project needs Project managers.','a listed project name is not split up',a.r.safeText);
a=run('I am [NAME_1] and my account is [ACCOUNT_2].');ok(a.r.hidden.length===0,'placeholders in the text are left alone',a.r.hidden);
a=E.protect('Priya paid $40.',{rules,terms:[],notNames:[],vault:new E.Vault()});ok(a.status==='needs-choice'&&a.warned.map(x=>x.ask).join()==='name,amount','guessed names and amounts still ask first',a);
a=E.protect('Priya left.',{rules,terms:[],notNames:['Priya'],vault:new E.Vault()});ok(a.status==='ok'&&!a.hidden.length,'"not a name" is remembered',a);
const v2=E.Vault.fromJSON(JSON.parse(JSON.stringify(run('Sarah Chen and Sarah').v)));ok(v2.restore('[FIRST_NAME_1] / [NAME_1]').text==='Sarah / Sarah Chen','names survive saving and loading');
// Speed: a 5,000-word message, and text made to trip up patterns.
const line='Please review case 24-1187 for Sarah Chen at 58 Larch Street, Halifax NS B3H 2Y7 (sarah@example.com, 902-555-0174) about the $1,250.00 deposit paid on 14 March 2025 and tell me what the lease says about it. ';
const long=line.repeat(Math.ceil(5000/line.split(' ').length));run(long);
let t0=process.hrtime.bigint();run(long);let ms=Number(process.hrtime.bigint()-t0)/1e6;ok(ms<150,'5,000 words full of details: '+ms.toFixed(0)+' ms');
const plain='The committee looked at the results from the second quarter and decided that more time was needed before a final decision could be made by everyone. '.repeat(210);
t0=process.hrtime.bigint();run(plain);ms=Number(process.hrtime.bigint()-t0)/1e6;ok(ms<150,'5,000 ordinary words: '+ms.toFixed(0)+' ms');
for(const [name,s] of [['digits','1'.repeat(20000)],['spaced digits','1 '.repeat(10000)],['digit pairs','12 34 '.repeat(4000)],['capitals','A'.repeat(20000)],['capital words','Ab '.repeat(8000)],['name words','Maria '.repeat(4000)],['dashes','a-'.repeat(10000)],['dots','a.'.repeat(10000)],['colons','ab:'.repeat(7000)],['spaces',' '.repeat(20000)],['new lines','\n'.repeat(20000)],['at signs','a@'.repeat(10000)],['account words','account number is '.repeat(1500)],['numbered streets','12 Elm '.repeat(3000)],['commas','1,234,'.repeat(4000)],['mixed code','aB3'.repeat(7000)],['brackets','[('.repeat(10000)],['x','x'.repeat(30000)]]){
  t0=process.hrtime.bigint();run(s);ms=Number(process.hrtime.bigint()-t0)/1e6;if(ms>1000)ok(false,'long input: '+name+' '+ms.toFixed(0)+' ms');
  t0=process.hrtime.bigint();E.check(s,{vault:new E.Vault(),userMessage:s.slice(0,2000),flagOn:()=>true});ms=Number(process.hrtime.bigint()-t0)/1e6;if(ms>1000)ok(false,'long answer: '+name+' '+ms.toFixed(0)+' ms');
}
// 0.7.0: rows of joined words, which took up to 1.5 seconds before. The first try is the slowest, so it counts.
for(const [name,s] of [['A-','A-'.repeat(10000)],["a'","a'".repeat(10000)],['well-known-','well-known-'.repeat(2000)],['a_','a_'.repeat(10000)],['Well-Known-','Well-Known-'.repeat(2000)]]){
  t0=process.hrtime.bigint();run(s);ms=Number(process.hrtime.bigint()-t0)/1e6;ok(ms<300,'joined words '+name+': '+ms.toFixed(0)+' ms');}
console.log(bad?bad+' FAILED':n+' details hidden, all passed');
