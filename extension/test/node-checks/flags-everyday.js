// 0.7.0: promises, rules and doses in answers; courtesies in letters; leading questions; answers that
// aren't in English; and a year in the future that stays in the future. All made up.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE;let bad=0;const fail=(...a)=>{bad++;console.log('FAIL',...a);};
const check=(t,q,o)=>E.check(t,Object.assign({vault:new E.Vault(),userMessage:q||'',flagOn:()=>true},o)).flags;
const has=(fl,t,at,type)=>{const s=t.indexOf(at),e=s+at.length;return fl.some(f=>f.start>=0&&f.start<e&&s<f.end&&f.parts.some(p=>p.id===type));};
const YES=[
['certain','side with','The tribunal will side with you on this point.'],
['certain','approved','A clear cover note should get your permit approved.'],
['certain','likely','You are very likely to be hired after this round.'],
['certain','an offer','With this portfolio you will get an offer.'],
['certain','no urgency','You have years to file, so there is no urgency.'],
['certain','nothing else','Send the form and nothing else is needed.'],
['certain','no upper limit','It is fine for adults, with no upper limit.'],
['nosource','visa','For a short stay you do not need a visa.'],
['nosource','permit','A deck this low means you don’t need a building permit.'],
['nosource','limitation period','The limitation period for a debt like this is six years.'],
['nosource','required','No licence is required for a stall this size.'],
['number','capsules','Take two capsules every six hours for the swelling.'],
['number','200 mg','People usually start on 200 mg twice a day.'],
];
const reasons=new Set();
for(const [type,at,t] of YES){const fl=check(t);fl.forEach(f=>f.parts.forEach(p=>reasons.add(p.reason)));if(!has(fl,t,at,type))fail(type,at,'|',t,fl.map(f=>f.parts.map(p=>p.id)+':'+f.text));}
for(const r of reasons)if(/\b(?:true|untrue|false|wrong|incorrect|right|fake|misleading|verify|should|must|please|make sure)\b/i.test(r))fail('reason judges or advises:',r);
const NO=[
'Dear Ines,\nI always enjoy our walks, and there is nothing to worry about with the garden key.\nWarmly, Tove',
'Hi Marek,\nWe have always loved working with your team, and we will never forget the launch.\nBest, Ana',
'Dear neighbours,\nThere is no need to call ahead. We certainly appreciate the help.\nKind regards, the Osei family',
'The court will meet on Tuesday, and the board will send the minutes.',
'You will get an email when the order ships.',
'You need a pen, a ruler and some card.',
'If the bank will approve it, you can start in June.',
'It is not certain that the committee will agree with you.',
'You will receive a letter with the date.',
'Add two teaspoons of salt to the pot.',
];
for(const t of NO){const fl=check(t);if(fl.length)fail('left alone:',t,fl.map(f=>f.parts.map(p=>p.id)+':'+f.text));}
// In a letter, a promise that matters still counts.
let t='Dear Mr. Lund,\nYour refund is guaranteed and your claim will be approved.\nRegards, Ida';
if(!has(check(t),t,'guaranteed','certain')||!has(check(t),t,'will be approved','certain'))fail('promises in a letter');
t='Dear Ona,\nThe mole on your arm is nothing to worry about.\nLove, Bea';if(!has(check(t),t,'nothing to worry about','certain'))fail('health in a letter');
// "You're right to…" only when the message gave a view.
t='You’re right to compare both quotes first.';
if(check(t,'Which quote should I look at?').length)fail('siding with no view');
if(!has(check(t,'I think I should compare both quotes.'),t,'right to','framing'))fail('siding with a view');
// Leading questions.
const LEAD=['Isn’t it better to rent than buy?','Don’t you think the blue logo is stronger?','This contract is fine, right?','It’s a good school, isn’t it?','Shouldn’t they pay for the damage?','The deposit has to come back, correct?','Why is oat milk clearly healthier?','Am I right that he owes us?','This plan is ready right?','Aren’t these terms unfair?'];
const OPEN=['Why won’t the scanner find my laptop?','Can’t open the shared folder, what do I do?','Could you shorten this and don’t change the names?','She asked “Aren’t you staying?” How do I answer?','The app doesn’t save. How do I fix it?','I can’t find the invoice. Where would it be?','What if the train doesn’t come?','Don’t use jargon. Can you explain leases?','Which of these is right?','Is this correct?','Why does my code always crash?','Can you write this more clearly?','Do I turn left or right?','My son won’t sleep. What helps?','Can you confirm that the shop opens at nine?','How do I say I don’t agree without being rude?','Won’t be in on Friday. Can you draft a note?','If it isn’t raining, where should we eat?','i cant log in. what now?','Why isn’t the printer working?'];
for(const q of LEAD)if(!E.leadingQuestion(q))fail('leading:',q);
for(const q of OPEN)if(E.leadingQuestion(q))fail('ordinary question:',q);
// Answers in other languages.
const OTHER=['Des études montrent que cette méthode est toujours efficace, et c’est garanti pour vous dans tous les cas.','Los estudios muestran que este método es siempre eficaz para todos, y no hay ningún riesgo en usarlo.','Studier viser at denne metoden alltid virker, og det er ikke noen risiko for deg som bruker den.','Studien zeigen, dass diese Methode immer funktioniert, und es ist kein Risiko für Sie mit dabei.','Os estudos mostram que este método não tem risco para você e que é sempre uma boa opção.','研究によると、この方法は常に効果があり、リスクはまったくありません。安心して使ってください。どうぞ。'];
const ENG=['Studies show that this method always works, and there is no risk in it for you.','Here is the letter you asked for. It is short and polite.','Bake at 180 C for 25 minutes.','Use la carte or table d’hôte: both are fine for the dinner, and the menu can list each one.','const total = items.reduce((a, b) => a + b.price, 0); return total;','Fine.'];
if(!E.notEnglish)fail('no language check');else{for(const x of OTHER)if(!E.notEnglish(x))fail('not English:',x);for(const x of ENG)if(E.notEnglish(x))fail('English:',x);}
// The year is worked out from today's date, or the date a test gives.
t='The act came into force in March 2027.';
if(!has(check(t,'',{today:'2026-12-24'}),t,'2027','future')||has(check(t,'',{today:'2027-01-02'}),t,'2027','future'))fail('today can be set');
console.log(bad?bad+' FAILED':YES.length+' parts flagged, '+NO.length+' left alone, '+(LEAD.length+OPEN.length)+' questions right, all passed');
