// 0.6.0: the basic health check. Everything here is made up. In the first list, the words between
// {curly brackets} must be found (they may be part of a longer find), and Shield must ask first.
// The second list must be left alone: everyday uses of the same words, and general questions about nobody.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,rules=ctx.ROSE.activeRules(null);let bad=0;
const ok=(c,w,x)=>{if(!c){bad++;console.log('FAIL',w,x===undefined?'':JSON.stringify(x));}};
const YES=`
My dad has {type 2 diabetes} and I cook for him.
I had two {panic attacks} last month.
He had a {blood pressure of 150/95} at the clinic.
she was {diagnosed with lupus} in may, what should i tell work
My son has {asthma} and carries a {salbutamol inhaler}.
I take {sertraline 50mg} every morning.
Patient reports {chest pain} and {shortness of breath}.
My mother had a {stroke} in June.
I have {depression} and can't keep up with emails.
He was treated for {alcohol dependence} two years ago.
Her {anxiety} is worse before exams.
My wife is {pregnant} and we need a nursery plan.
I tested {positive for HIV} last week.
He is {HIV positive}, please keep it neutral.
She is on {methadone} and doing well.
My daughter is {allergic to peanuts and tree nuts}.
Priya has a severe {nut allergy}.
He {broke his arm} at school.
She {sprained her left ankle} on the stairs.
I {tore my ACL} skiing.
I need {knee surgery} in March.
I've had {lower back pain} since the move.
My {hip is much better after the operation} thanks.
My {knee has been killing me} for weeks.
The scan showed a {meniscus tear}.
She has {stage 3 breast cancer}.
He starts {chemotherapy} on Monday.
My brother is {autistic} and hates noise.
Jaylen has {ADHD} and takes {Concerta 18mg}.
I use a {wheelchair} most days.
My grandmother has {dementia}.
Her {MRI} is on Friday.
I missed work for a {colonoscopy}.
The student has {dyslexia}.
He has been {signed off work} until May.
She's on {sick leave} until spring.
I'm {deaf} in one ear, so please write.
My uncle is {blind}.
I was {hospitalised} after the crash.
My {HbA1c is 7.9%} now.
His {ALT came back at 96}.
Tyler got a {mild concussion}.
She has a {herniated disc at L4-L5}.
I had a {miscarriage} in the fall.
We did {IVF} twice.
He is {bipolar} and off his meds.
I struggle with {an eating disorder}.
My son has {Down syndrome}.
She has {Crohn’s disease}.
He takes {warfarin} and {metoprolol}.
Client is recovering from a {hip replacement}.
She {cannot wash herself alone} since the fall.
My husband is {in hospital}.
His {wife has been poorly} this winter.
My mother has {glomerulonephritis}.
I was put on {Zelvator 20 mg} by my doctor.
He had {appendicitis} on the trip.
My {fever of 39.5} won't go down.
He has {developmental language disorder}.
I'm {partially sighted}, use large type.
Mia moglie ha {l'asma}.
Mein Vater hatte einen {Herzinfarkt}.
Mi madre tiene {epilepsia}.
Ciaran keeps {wetting the bed}.
She has a {heart condition}.
My sister takes {Ozempic 0.5 mg weekly}.
I have {ringing in my ears}.
Her {eczema} flared up.
I need a {root canal} next week.
My therapist says it's {PTSD}.
She has a history of {self-harm}.
He {overdosed} last winter.
We talked about my {infertility}.
I'm waiting for a {kidney transplant}.
I have an appointment with {an oncologist}.
She's {14 weeks along} and tired.
Tested {positive for covid} on Monday.
Her {kidneys are failing}.
He's {in rehab} again.
Off {work with stress and anxiety} since May, says HR about him.
He has a {dodgy knee} and {tingling in his left hand}.
I tore {a ligament in my left knee}.
Summarize my session notes for client Emily Ross, file T-1182. Main concerns: {anxiety} and trouble sleeping.
My plan for Jordan Blake ({depression}) is clearly working, isn't it?
He mentioned {depression treatment} last year.
She went to {rehab} in May.
notes: {depression}, improving
My client has {depression}.
I need help with {depression}.
Can I take {ibuprofen} with {warfarin}?
Help me cope with {panic attacks}.
I want to get {pregnant}.
He {fainted} at work.
She called in {sick}.
He's {allergic} to Bactrim.
My son is {addicted} to oxycodone.
I have {anxiety} about exams.
The student has a {disability} and needs extra time.
Emily is in {therapy}.
The resident fell {ill}.
Resident: {deaf}, 82.
Case notes: {anxiety}, follow-up in May.
Depression treatment for our employee: {depression}.
I had the {flu} all week.
I get {dizzy} when I stand.
`.trim().split('\n');
const NO=`
I'm sick of these meetings.
We got to the heart of the matter.
The cold weather hurt my tomatoes.
Please stress test the design before Friday.
There is a depression in the market this year.
My feedback was positive overall.
I had a stroke of luck today.
My swimming stroke rate is too slow.
Set the stroke width to 2 px in my drawing.
The Great Depression changed my town.
I need to operate the machine by Monday.
My back garden needs new soil.
I'm coming back on Tuesday.
The treatment of this topic in my essay is thin.
My company runs a blind taste test.
My button is disabled until the form is valid.
We should face the facts, and I'd hand it over.
I'm dying to see the show.
My phone died, and my laptop has a virus.
I'm addicted to this game.
My plants look sick and the leaves are yellow.
I have a chronic habit of being late.
The headline gave me a headache of a deadline.
My car has a dead battery and a broken mirror.
He broke the news to his team.
She lost her head over the price.
I hurt his feelings.
My team is under a lot of pressure.
The blood orange cake is my favourite.
I need a doctor's appointment reminder template with no names.
What causes asthma?
How does type 2 diabetes affect the body?
List three common symptoms of flu.
Explain how chemotherapy works for a biology class.
Compare ibuprofen and paracetamol for a pharmacy leaflet.
Can you explain what dementia is?
Help me write an essay about depression in teenagers.
I'm writing an article about autism awareness.
Give me a list of foods high in iron.
Is cancer research well funded in Canada?
Vitamin B12 5 mcg and vitamin D 1000 IU daily.
My recipe has 500 mg sodium per serving.
My coffee has 95 mg caffeine per cup.
The patient approach wins, my coach says.
My procedure for closing the shop needs updating.
What is the best operation order for my CNC machine?
I like the condition of this used bike.
My dog loves the park.
The infection rate in our software logs went up.
My insurance has a high deductible.
Our head office moved, tell my client.
The foot of the page needs my name.
I have a bad feeling about my cough syrup label design.
The body of my email is too long.
My neck of the woods is quiet.
He has a sharp eye for detail and a strong back catalogue.
I'd like a balanced diet plan for my family.
He gave me the cold shoulder.
My broken heart song needs a chorus.
I need a money back replacement policy.
The arms race and the head start gave me ideas.
My roof has old shingles and a tear in the felt.
Customs announced the seizure of my goods.
The academia mia group and my aroma diffuser.
My anatomy homework and my diploma are done.
The prognosis for my business is good.
Turn left, then my office is on the right hand side.
Add my logo to the wheelchair ramp sign.
My sister loves the band Anthrax and the film Contagion.
The committee has a positive outlook for my grant.
The hospital gala needs a seating plan for my table.
I'm blind to colour theory, teach me.
Our meds tab in the app needs a new icon, says my boss.
He's ill at ease with my plan.
I'm running a fever dream themed party.
I feel sick when I see how messy my code is.
My boss gave me a head start on the back end work.
I'm allergic to small talk, write a funny bio.
He wants a skin for his Minecraft character and a brain teaser.
My cat sleeps on my chest and my kid has a cold.
Give me a chest and back workout, I have a bench.
The header image is bleeding into the text on my website.
My laptop battery is dying and my screen is cracked.
Write a leaflet about anxiety.
I want to understand depression.
Is ibuprofen an NSAID?
Can I explain asthma to a class of kids?
Help me write an essay about depression.
I need a leaflet about anxiety for our clients.
What should I do in case of a seizure?
Asthma rates in the US.
How do I spell diarrhoea?
Our website needs an article about ADHD.
The cold weather is bad for my car.
Stress test my plan.
There is a depression in the market and it hurts our sales.
We're sick of these meetings.
He is addicted to his phone.
The brush stroke in my painting is too wide.
It was a rash decision for our team.
Our operation is small but my staff are great.
Anxiety is a common feeling. Many people get it before exams and it often passes within days.
`.trim().split('\n');
for(const line of YES){
  const want=[...line.matchAll(/\{([^}]*)\}/g)].map(m=>m[1]),t=line.replace(/[{}]/g,'');
  const first=E.protect(t,{rules,terms:[],notNames:[],vault:new E.Vault(),nameChoice:'hide',amountChoice:'hide'});
  ok(first.status==='needs-choice'&&first.warned.some(w=>w.ask==='health'),'asks first: '+t);
  const v=new E.Vault(),r=E.protect(t,{rules,terms:[],notNames:[],vault:v,nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'});
  for(const w of want)ok(!r.safeText.includes(w)&&r.hidden.some(h=>h.kind==='HEALTH'&&(h.value.includes(w)||w.includes(h.value))),'missed: '+w+' in: '+r.safeText);
  ok(v.restore(r.safeText).text===t,'exact words back: '+t);
  const s=E.protect(t,{rules,terms:[],notNames:[],vault:new E.Vault(),nameChoice:'hide',amountChoice:'hide',healthChoice:'send'});
  ok(!s.hidden.some(h=>h.kind==='HEALTH')&&s.sentAsWritten.length>0,'"send" leaves it: '+t);
}
for(const t of NO){const r=E.protect(t,{rules,terms:[],notNames:[],vault:new E.Vault(),nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'});const h=r.hidden.filter(x=>x.kind==='HEALTH');ok(!h.length,'left alone: '+t,h.map(x=>x.value));}
ok(YES.length>=60&&NO.length>=60,'enough examples');
// With the rule off, nothing is asked. In a file, a cell can be the word itself.
const run=(t,o)=>E.protect(t,Object.assign({rules,terms:[],notNames:[],vault:new E.Vault(),nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'},o));
ok(run('I have asthma.',{rules:rules.filter(r=>r!=='health')}).safeText==='I have asthma.','rule off');
ok(run('Condition\nDepression\nEpilepsy',{file:true}).safeText==='Condition\n[HEALTH_1]\n[HEALTH_2]','cells in a file');
ok(E.KINDS.HEALTH.label==='health detail','kind');
// Every example on the website that promises the health question gets it, and no other does.
vm.runInContext(fs.readFileSync(root+'/site/examples.js','utf8'),ctx);
ctx.ROSE_GROUPS.forEach(g=>g.examples.forEach(e=>{const r=E.protect(e.message,{rules,terms:e.terms||[],notNames:[],vault:new E.Vault(),nameChoice:'hide',amountChoice:'hide'});ok((r.status==='needs-choice')===!!e.health,'demo example: '+e.title);}));
// With the names rule off, a name still says somebody is meant.
ok(run('Emily Ross: anxiety, two visits.',{rules:rules.filter(r=>r!=='names')}).safeText==='Emily Ross: [HEALTH_1], two visits.','names rule off');
// One question, several kinds, and a choice for each word.
const M='Priya has asthma and owes $40. She also has eczema.';
const q=E.protect(M,{rules,terms:[],notNames:[],vault:new E.Vault()});
ok(q.status==='needs-choice'&&q.warned.map(w=>w.ask).join()==='name,health,amount,health','one list with every kind',q.warned);
ok(run(M,{sendWords:['Asthma','$40']}).safeText==='[NAME_1] has asthma and owes $40. She also has [HEALTH_1].','words to send as written',run(M,{sendWords:['Asthma','$40']}).safeText);
ok(run('Sarah Chen has asthma. Sarah is 9.',{sendWords:['Sarah Chen']}).safeText==='Sarah Chen has [HEALTH_1]. Sarah is 9.','a first name goes with its full name');
console.log(bad?bad+' FAILED':YES.length+' messages with health words, '+NO.length+' without, all passed');
