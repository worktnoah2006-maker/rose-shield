// 0.7.0: private details written in everyday ways, and ordinary lines that use the same words. All made up.
// First list: kind|message with the details in {curly brackets}. All of each must be hidden or asked about.
// Second list: must stay exactly as written, with "hide" chosen for everything Shield would ask about.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,rules=ctx.ROSE.activeRules(null);let bad=0;
const run=(t,o)=>E.protect(t,Object.assign({rules,terms:[],notNames:[],vault:new E.Vault(),nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'},o));
const YES=`
SECRET|Sign in to the parcel account: oda.brekke@example.com / {Tangerine?58}
SECRET|Disney: oda.brekke@example.com, {Marble#2207}
SECRET|the portal login is hollowtree@example.com | {Pinecone!31}
SECRET|Login for the till: frontdesk / {Copper-Kettle9}
SECRET|Our network is Lindgrove and the key is {Walnut88Stair}
SECRET|SSID Attic_Guest code {plumtree4451}
SECRET|Wi-Fi: Attic_Guest, {plumtree4451}
SECRET|router says Lindgrove, pass {gr8teful-Otter}
SECRET|staging_pwd {Velv3t_Moth!} until Monday
SECRET|mot de passe de la caisse : {Tournesol-72}
SECRET|Passwort für das Lager: {Herbst!Laub5}
SECRET|contraseña del correo: {Girasol_208}
SECRET|The garage code is {7719} and the shed is {3380#}
SECRET|Gate code 4462#, alarm: {90215}
SECRET|garage code 5520, back door {8814}
SECRET|The locker combination is {31-08-22}
SECRET|combination for the office safe: {20 45 11}
HEALTH|Nana {keeps falling} when she gets up
HEALTH|My brother has {stopped washing} and won't answer the phone
HEALTH|Dad {fell in the bathroom} on Sunday
HEALTH|Grandpa is {getting more confused}, and he {forgets where he is}
HEALTH|My son {is not eating} and {hides his food}
HEALTH|She {barely sleeps} and {cries most nights}
HEALTH|The tenant {hears voices that are not there}
HEALTH|My husband {drinks every night} since the move
HEALTH|My flatmate {sleeps all day} and I'm worried
HEALTH|I {can't get out of bed} most mornings
HEALTH|My sister {is not coping} after the baby
HEALTH|Mum {needs help getting dressed} now
HEALTH|The resident {wanders at night}
HEALTH|My niece {skips meals} and {lost a lot of weight}
HEALTH|He {talks about not wanting to be here}
HEALTH|I had {a filling done} on 3 May
HEALTH|Grandad {fell again} on Tuesday
HEALTH|My uncle {forgets to take his pills}
HEALTH|He {hasn't left his bed for weeks}
HEALTH|My daughter {keeps crying} and {won't speak to anyone}
HEALTH|I {feel hopeless} most evenings
NAME|tell {marwen} the van is late
NAME|please let {tindra} know we moved it
NAME|my cousin {oduwa} is staying with us
NAME|write to {halvor brekke} about the deck
NAME|Alhaja {Sikirat Balogun} signed it
NAME|Mzee {Barasa} gave the talk
NAME|{Meera T} and {Rohan K} took the notes
NAME|We asked {Petra}, {Oluwole} and {Tjerk} to come
NAME|We thanked {Ysolde}, {Emre} and {Lotte} for coming
NAME|Email {Brynjolf} when it ships
NAME|I met with {Per Halvorsen} on Monday
NAME|We buy from {Copper Lane Bakehouse} each week
NAME|The quote from {Willowmere Joinery} came in
NAME|I lost the bid to {Harrow & Sons}
NAME|Dad moved into {Autumn Lodge Care Home} in May
NAME|her scan was at {St Oswin Hospital}
NAME|He lives in {Garrowby} with two dogs
NAME|We are moving to {Kilmoyra} in the spring
PHONE|Call Astrid on {40 00 00 00} tonight
PHONE|Astrid: {400 00 000}
PHONE|Ring the garage at {20 00 00 00}
PHONE|You can text her at {910 000 000}
PHONE|Tlf. {400 00 000}
PHONE|telemóvel {910 000 000}
PHONE|The plumber is on {400 00 000} until six
PHONE|Reach the vet: {22 00 00 00}
ID_NUMBER|Sozialversicherungsnummer: {1237 010180}
ID_NUMBER|SV-Nummer {1237 010180}
ID_NUMBER|Versicherungsnummer lautet {1237 010180}
ID_NUMBER|CPR-nummer {310299-0000}
ID_NUMBER|personnummer {990231-0000}
ID_NUMBER|her number for the insurance is on the card, {1237 010180}
AMOUNT|He is on {24 LPA} and wants {31.5 LPA}
AMOUNT|fixed pay {18 lakhs} plus bonus
AMOUNT|Current CTC {14.2} lakh, notice 60 days
AMOUNT|send {2,400} to Maren today
AMOUNT|she owes us {640} for March
AMOUNT|Pay the plumber {875}.
AMOUNT|the roof cost about {forty grand}
AMOUNT|I pay {six hundred} a month for the studio
AMOUNT|our margin on the Fernbank order is {41%}
AMOUNT|the commission for Osprey is {12.5%}
ADDRESS|Our unit is {9 Larkspur Road, Dublin 6}, blue door
ADDRESS|The office is {31 Rowan Street}, second floor
ADDRESS|My flat was {112 Harrow Road} until May
ADDRESS|{14 rue des Lilas, Paris 11e}
`.trim().split('\n');
const NO=`
The key to a good stew is patience.
The key is 128 bits long.
Write the key points on one page.
Press any key to continue.
The network is slow and the pass rate is 80%.
Our Wi-Fi is slow, pass it on.
The dress code is smart casual.
It catches Wi-Fi passwords, 8-digit numbers and more.
Our files live in SimplePractice next to the notes.
The area code is on the form.
Use code WELCOME at checkout.
getPass(x) returns the next pass.
The bus pass costs more this year.
Combination skin needs a light cream.
Try a combination of 3 short and 2 long sets.
The door is 210 cm high.
The garage is 24 years old.
The room is 402 on the plan.
Sales keep falling and nobody knows why.
Sales fell again in June.
The team fell behind on Tuesday.
He fell in love with the house.
My phone won't talk to the printer.
I forgot to take the bins out.
She hasn't left her job yet.
I haven't eaten there since May.
London, Paris and Rome are full in May.
Apples, Pears and Plums are in season.
Prices kept falling in the second quarter.
We had a fall in orders after Easter.
The leaves are falling early this year.
I'm confused by the third paragraph.
He was confused about the invoice date.
My son is not eating at school today, he has a trip.
We're not sleeping at the hotel.
She has stopped washing the car on Sundays.
I'm not sleeping on this offer, book it.
He drinks too much coffee.
She cried at the end of the film.
The dog keeps falling asleep on my keyboard.
My team can't cope with more tickets.
My phone sleeps all day unless I charge it.
He lost weight on his suitcase by packing less.
The plan is not coping with traffic at noon.
The crown of the hat is too tall.
The tooth fairy left a coin.
Tell everyone the plan has changed.
Tell people the truth about delays.
Tell customers the office is closed.
Tell reception the parcel is here.
Let everybody know we start at nine.
Let guests know where to park.
Ask finance about the refund policy.
My brother upstairs is loud.
My sister is taller than me.
My friend abroad is asleep.
Write to support about it.
Write to disk only when the buffer is full.
Talk to customer service about it.
Plan B and Plan C are ready.
Give each group A or B at random.
Call Support if the light stays red.
Email Marketing works best on Tuesdays.
Black Friday and Cyber Monday are busy.
The Care Home sector is growing.
The Primary School timetable is out.
She works in Human Resources and Sales.
We are moving to Kubernetes next month.
I'm moving from Toronto to Vancouver in September.
They moved to Monday.
I live in Canada.
Add 400 00 000 to 20.
The shop sold 400 00 000 of them.
Room 412 05 is empty.
Set the timer for 20 30 40 50 seconds.
The file has 40000000 rows.
Call me at 12 05 or 14 30.
Send 1,500 flyers to the printer.
Pay 3 people to help.
We sent 2,400 people an email.
About 3 lakh people came to the fair.
The app has 2 crore users.
Nine hundred people a month visit us.
The grand total is on page two.
She plays two grand pianos.
Paid leave was 2024 news.
The margin on page 3 is too wide.
The discount code gives everyone 20% off.
The flat is quiet and the shop is busy.
Our unit is on the left.
The vendor is a real headache.
This rollout has been a headache for the team.
We have a headache with the new printer.
The parking app is such a pain in the neck.
What a headache that merger was.
The paperwork became a constant headache.
Getting two quotes is a headache for us.
The login page is a headache to maintain.
It was a pain in the neck to install.
Tax season is always a headache.
That contract is a legal headache.
Old printers are a headache for staff.
The seating plan was a headache.
The audit turned into a huge headache for finance.
The new forms are a headache for everyone.
Scheduling is a headache with this many shifts.
Migrating the data was a total pain in the neck.
`.trim().split('\n');
// After an email address, only what looks like a password is taken with it.
for(const t of ['Send it to info@example.com, thanks.','Send it to info@example.com, 2nd floor.','Email press@example.com / phone us.','info@example.com / Room4B'])
  if(run(t).hidden.map(h=>h.kind).join()!=='EMAIL'){bad=1;console.log('FAIL only the address:',t,run(t).safeText);}
// Real complaints that share those words still lead to a question.
const ACHE=`
I have a headache and need to reschedule.
She woke up with a headache on Monday.
He has had headaches since the fall.
My son gets a headache after school.
I've had a headache for three days.
There is a pain in my neck when I type.
A pain in the neck and shoulder woke him.
My headache is worse today.
She had a headache with nausea.
Her headaches started in June.
I get a headache every afternoon.
He left early because of a headache.
I'm off today with a headache.
My daughter has a bad headache.
He takes ibuprofen for his headache.
`.trim().split('\n');
function spans(t,r){let sp=0,op=0;return r.hidden.map(h=>{const i=r.safeText.indexOf(h.placeholder,sp),s=op+i-sp;op=s+h.value.length;sp=i+h.placeholder.length;return{s,e:op,k:h.kind};});}
let details=0;
for(const line of YES){
  const cut=line.indexOf('|'),kind=line.slice(0,cut),raw=line.slice(cut+1),t=raw.replace(/[{}]/g,''),want=[];let off=0;
  raw.replace(/\{([^{}]*)\}/g,(m,d,i)=>{want.push([i-off,i-off+d.length]);off+=2;return m;});
  const v=new E.Vault(),r=run(t,{vault:v}),sp=spans(t,r);details+=want.length;
  for(const [a,b] of want){let left=false;for(let i=a;i<b;i++)if(/[\p{L}\p{N}]/u.test(t[i])&&!sp.some(x=>i>=x.s&&i<x.e))left=true;
    // Verbs such as "is" may stay in front of a health phrase.
    if(left&&kind==='HEALTH'&&sp.some(x=>x.k==='HEALTH'&&x.s<b&&a<x.e&&x.e>=b&&x.s-a<4))left=false;
    if(left||!sp.some(x=>x.s<b&&a<x.e&&x.k===kind)){bad++;console.log('FAIL missed',t.slice(a,b),'in:',t,'->',r.safeText);}}
  if(v.restore(r.safeText).text!==t){bad++;console.log('FAIL exact words back',t);}
}
for(const t of NO){const r=run(t);if(r.safeText!==t){bad++;console.log('FAIL left alone:',t,'->',r.hidden.map(h=>h.kind+':'+h.value).join(' | '));}}
for(const t of ACHE)if(!run(t).hidden.some(h=>h.kind==='HEALTH')){bad++;console.log('FAIL asks about:',t);}
// A hidden address never starts with an ordinary word (P31).
for(const t of ['Our flat is 27 Alder Street, Dublin 8.','The shop is 14 Mill Lane','the apartment at 5 Birch Road','A suite on 9 King Street','Flat 3B, 27 Alder Street']){
  const a=run(t).hidden.find(h=>h.kind==='ADDRESS');if(!a||!/^(?:\d|Flat 3B)/.test(a.value)){bad++;console.log('FAIL address starts with a word:',t,a);}}
// Stand-ins an AI rewrites come back when that number is in use, and stay when it isn't (P32).
const v=new E.Vault();v.placeholderFor('NAME','Odette Marlow');v.placeholderFor('ADDRESS','9 Larkspur Road');
for(const [a,b] of [['[Name_1]','Odette Marlow'],['[NAME 1]','Odette Marlow'],['[NAME-1]','Odette Marlow'],['[NOM_1]','Odette Marlow'],['[nombre_1]','Odette Marlow'],['[Dirección 1]','9 Larkspur Road'],['【NAME_1】','【Odette Marlow】'],['[Name 2]','[Name 2]'],['[NOM_2]','[NOM_2]'],['[Table 1]','[Table 1]'],['Name 1','Name 1']]){
  const g=v.restore(a).text;if(g!==b){bad++;console.log('FAIL stand-in',a,'->',g);}}
// A blank in the person's own template is never filled in with somebody's name, also after a page reload.
{const later=new E.Vault();run('Write to Odette Marlow',{terms:['Odette Marlow'],vault:later});run('Use my template: Dear [Name 1], from [NOM_1]',{vault:later});
 const back=E.Vault.fromJSON(JSON.parse(JSON.stringify(later.toJSON()))).restore('Dear [Name 1], from [NOM_1]. About [NAME_1] and [name-1].').text;
 if(back!=='Dear [Name 1], from [NOM_1]. About Odette Marlow and Odette Marlow.'){bad++;console.log('FAIL own template, name first ->',back);}
 const same=new E.Vault();const s=run('For Odette Marlow, use: Dear [Name 1]',{terms:['Odette Marlow'],vault:same}).safeText;
 if(same.restore(s).text!=='For Odette Marlow, use: Dear [Name 1]'){bad++;console.log('FAIL own template in the same message ->',s,same.restore(s).text);}
 if(v.restore('list[name_1] = 5').text!=='list[name_1] = 5'){bad++;console.log('FAIL code');}}
// Long runs of tabs, spaces or quotation marks: the leading-question check runs while someone types.
for(const u of ['\t',' ','"','“','a ']){const t0=process.hrtime.bigint();E.leadingQuestion(u.repeat(20000)+'?');const ms=Number(process.hrtime.bigint()-t0)/1e6;if(ms>400){bad++;console.log('FAIL slow leading question',JSON.stringify(u),ms|0,'ms');}}
console.log(bad?bad+' FAILED':details+' details hidden, '+NO.length+' ordinary lines and '+ACHE.length+' real complaints right, all passed');
