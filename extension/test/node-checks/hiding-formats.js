// 0.6.0: formats and wordings added after the second round of test customers. Everything is made up.
// First list: the {details} must be hidden or asked about. Second list: must stay exactly as written.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,rules=ctx.ROSE.activeRules(null);let bad=0;
const run=(t)=>{const v=new E.Vault();return Object.assign(E.protect(t,{rules,terms:[],notNames:[],vault:v,nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'}),{v});};
// Norway: two check digits.
const no=(d)=>{const w=(s,k)=>(11-k.reduce((n,x,i)=>n+x*+s[i],0)%11)%11;for(let i=100;i<999;i++){const a=w(d+i,[3,7,6,1,8,9,4,5,2]);if(a>9)continue;const b=w(d+i+a,[5,4,3,2,7,6,5,4,3,2]);if(b<10)return d+' '+i+a+b;}};
const YES=`
NRIC {S1234567D} is on the form
her FIN is {G1234567X}, renew it
staff {T1234567J} and {M1234567K} joined
NRIC {S8612345D}, Operations Executive
Vessel MV Nordlys, IMO {9384756}, arrived late
The tanker {9074729} left the berth
They live at {10432 82 Ave NW} Edmonton
meet at {1187 5th Ave}
{320 W 42nd St} is the office
pastor jim haugen, {1420 7th ave s} fargo
min mamma er født, {${no('010190')}} er nummeret
CPR {120343-1187}
his number is {241271-1230}
personnummer {811218-9876}
{19811218-9876} is on the card
henkilötunnus {131052-308T}
CNIC {35202-1234567-1}
su NIE es {X1234567L}
el DNI {12345678Z} caducó
RUT {12.345.678-5}
RFC {GODE561231GR8}
the numéro {1 85 05 78 006 084 36}
Rijksregister {85.07.30-033.28}
joint account ({1503.44.27719}) at the bank
mieszkam na {ul. Długiej 7 m. 4, 00-590 Warszawa}
adres: {os. Piastów 12/34, Kraków}
I live at {Vindegade 41, 5000 Odense C}
{Nørrebrogade 112, 2200 København N}
vi bor på {Storgata 14B, 0184 Oslo}
We live at {Satakunnankatu 14 B 6}.
{Mannerheimintie 5 A 12, 00100 Helsinki}
address {Karl-Liebknecht-Straße 54, 04275 Leipzig}
my house, {B-42 Malviya Nagar Jaipur}, sunday
{Flat 302, Shanti Apartments, MG Road, Mumbai 400053}
the tower on {plot 317 Business Bay}
{Blk 123 Ang Mo Kio Ave 3 #05-12 Singapore 560123}
my land is {NE 14-19-21 W2}
Tenant at {apt 304, 4521 rue Saint-Denis}, Montréal
payroll no. {30417}
PSIRA {2847193} at the gate
carrier MC {884213}
load {48213} for Dale
load #{FB-55821} is late
Cause No. {2026DCV4471}
accession {1987.044.2}, insured
B/L MAEU {225698410}
Sample rows: {C-100482}, blue
Parcelle cadastrale {AB 217}
2019 VW Polo {ND 583-214}
white Toyota Hilux reg {HJ 47 KL GP}
my wifi password is {Sunflower}
the password's {Rosebud1}
wifi is {FluffyCat99}
log in with {sam.k} and {Winter2024!}
login: {jsmith}, pw {hunter2}
user {jsmith} pass {Tr0ub4dor}
the code for the front door is {4471}
my pin is {0926}
use admin/{admin123}
password: {correct horse battery staple}
Authorization: Basic {dXNlcjpwYXNzd29yZA==}
recovery phrase: {apple river stone cloud lamp torch}
my email login is sam.k with password {Bluebird}
my insta is {sam_k88}
path is C:\\Users\\{emrea}\\Mods
booking code {JX9PQR}
our reservation {QXKZPM} at the hotel
invoice from {Weber Logistik GmbH} and {Nordvin AB}
{Cloudpeak Pty Ltd} sent it
Client is {Farmovia Sp. z o.o.}, job 4
we deal with {Tan Seri Sdn Bhd} now
{Maglificio Bertoni S.A.} wants more
{Korhonen Oy} pays late
vendor is {Cloudpeak Systems}, call them
{Project Falak} is secret
her manuscript '{The Salt Orchard}' was turned down
driver was {kev pritchard}, he said so
my little brother {mason} has a bike
a nanny for the {Wimmer} family
Treasurer {D. Pryce} reports it
Sign it {Murray Feldman}, Trustee
skipper {Terje Myklebust} says so
{Ilinca Ceban}, 16, english
lyrics by {Shanique 'Niki' Brown}
mother: Fatiha née {Hamidouche}
Auntie {Sue} and Grandad {Bill}
My cost is {R48} a bottle
our margin target is {68%} here
parts {14,200}, labor extra
He offered 310,000 dollars. I want {345,000}.
UniSalute costa 1.480 euro e Generali a {1.920}.
`.trim().split('\n');
const NO=`
The code X12 and the size M12 fit.
From 10 20 St to 30 40 St is a long walk.
We ran 100 5 minute tests.
In my opinion IMO 5 is enough.
See RFC 2616, RFC 793 and ISO 27001.
Order 48000 bricks and load 12000 rows.
Load 5000 records into the table.
The score was 120343 to 1187 points.
I drove a VW Golf 2019 and a Honda Civic 2020.
A BMW X5 2020 and a Ford F-150 are for sale.
My car is a Mazda CX-5 AWD 187 HP.
Dates 12.03.2024-15.03.2024 are booked.
Versions 12.345.678 and 1.2.3 differ.
Use step no. 1200 of the guide.
Page number 1187 is missing.
Model no. 4500 is discontinued.
The password is expired.
My password is not working.
The password is case-sensitive.
Password: must contain a number.
password is changing daily
Pass the salt, then pass 3 tests.
The wifi is down again.
Log in with Google and Facebook.
Instagram is down and Twitter is slow.
The admin/index page loads.
npm run test:e2e and docker run -p 8080:80 app
Add the @media rule and the @Override note.
The code for this function is 120 lines.
Block 5 Team A and Unit 3 Lesson Plan are ready.
Plot 23 is three months overdue.
The Operating Systems course covers File Systems.
Codes: ON, BC, AB and QC.
We cover the AS and AB levels.
Vitamin D. Sunlight helps.
Plan B. Tomorrow we try again.
The U.S. Congress and the U.K. Parliament met.
The Company, the Buyer and the Seller agree.
My boss is toxic sometimes, really.
The driver was extremely rude, he left.
My friend mark my words.
Project Management and Project Runway are fine.
Operation of the pump is simple.
The Royal family and the Holy family.
Margins of 2 cm on the page.
The town grew from 12,400 to 18,950 people and spent $5.
`.trim().split('\n').slice();
let n=0;
for(const line of YES){
  const want=[...line.matchAll(/\{([^}]*)\}/g)].map(m=>m[1]),t=line.replace(/[{}]/g,''),r=run(t);
  for(const w of want){n++;let at=0,ok=true;const spans=[];let sp=0,op=0;for(const h of r.hidden){const i=r.safeText.indexOf(h.placeholder,sp),s=op+i-sp;spans.push([s,s+h.value.length]);op=s+h.value.length;sp=i+h.placeholder.length;}
    at=t.indexOf(w);for(let k=0;k<w.length;k++)if(/[\p{L}\p{N}]/u.test(w[k])&&!spans.some(s=>at+k>=s[0]&&at+k<s[1]))ok=false;
    if(!ok&&!/^Project/.test(w)||(/^Project/.test(w)&&!r.hidden.length)){bad++;console.log('FAIL missed',w,'in',r.safeText);}}
  if(r.v.restore(r.safeText).text!==t){bad++;console.log('FAIL exact words back',t);}
}
for(const t of NO){const r=run(t),h=r.hidden.filter(x=>x.value!=='$5');if(h.length){bad++;console.log('FAIL',t,'->',h.map(x=>x.kind+':'+x.value).join(' | '));}}
// The full stop after an address stays as text, and one inside it is hidden with it.
for(const [t,want] of [['I live at 22 Harbour Road.','I live at [ADDRESS_1].'],['Send it to 17 Alder Road. Thanks for that.','Send it to [ADDRESS_1]. Thanks for that.'],['It is 12 Main St., Apt 4, on the left.','It is [ADDRESS_1], on the left.'],['Meet at 1187 5th Ave. Then call.','Meet at [ADDRESS_1]. Then call.'],['We met at 10432 82 Ave NW.','We met at [ADDRESS_1].'],['Post to 12 Main St. Halifax NS B3H 2Y7.','Post to [ADDRESS_1].'],['Adresse: Venloer Str. 214.','Adresse: [ADDRESS_1].'],['She is at PO Box 118, Truro.','She is at [ADDRESS_1].']]){
  const r=run(t);if(r.safeText!==want||r.v.restore(r.safeText).text!==t){bad++;console.log('FAIL full stop',r.safeText);}
}
console.log(bad?bad+' FAILED':n+' details in new formats, '+NO.length+' ordinary texts left alone, all passed');
