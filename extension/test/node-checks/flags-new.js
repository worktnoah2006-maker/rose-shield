// 0.5.0: references of every kind, unlinked quotes, rules with no law named, and sure-sounding promises.
// [type, words the flag must touch, the answer, the person's message (if it matters)]
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,F=ctx.ROSE_FLAGS;let bad=0;
const check=(t,q)=>E.check(t,{vault:new E.Vault(),userMessage:q||'',flagOn:()=>true}).flags;
const YES=[
['citation','216(1)','This is set out in section 216(1) of the Immigration and Refugee Protection Regulations.'],
['citation','§ 39','Nach § 39 Abs. 9 StVO gilt das nicht.'],
['citation','Article 6','Consent is covered by Article 6 GDPR.'],
['citation','402(c)','See IRC section 402(c)(11)(B) for rollovers.'],
['citation','1983','A claim under 42 U.S.C. § 1983 is possible.'],
['citation','9:355.4','Notice rules are in La. R.S. 9:355.4 here.'],
['citation','Data Protection Act 2018','The Data Protection Act 2018 covers this.'],
['citation','No Surprises Act','Under the No Surprises Act, the clinic has to tell you first.'],
['citation','2002-227','The rules are in SOR/2002-227 today.'],
['citation','EWCA','The point was settled in [2019] EWCA Civ 1234 last time.'],
['citation','3 C 10.15','Das Urteil BVerwG 3 C 10.15 ist bekannt.'],
['citation','Khan and Ahmed (2018)','Khan and Ahmed (2018) argue that rates stay low.'],
['citation','Smith et al. (2021)','This follows Smith et al. (2021) closely.'],
['citation','Rivera & Holt','The effect was small (Rivera & Holt, 2019, p. 4).'],
['citation','10.1038','The paper is at doi:10.1038/s41586-020-2649-2 online.'],
['citation','12(3)','It appeared in the Journal of Housing Studies, 12(3), 45-67.'],
['citation','ISO 27001','The office follows ISO 27001 for this.'],
['nosource','the changes were','A council spokesperson said, "the changes were difficult but necessary".'],
['nosource','A marriage','As the old proverb says, "A marriage is a garden that two must water".'],
['nosource','Most accountants','Most accountants recommend keeping receipts for years.'],
['nosource','Under Ontario law','Under Ontario law, a tenant can leave at any time.'],
['nosource','within 10 business days','A missing payment must be reissued within 10 business days.'],
['nosource','You have 90 days','You have 90 days to reply to the notice.'],
['nosource','a 2019 report by the Edinburgh','That comes from a 2019 report by the Edinburgh Sleep Observatory.'],
['nosource','clinically proven','Collagen is clinically proven to help skin.'],
['nosource','Florida courts','Florida courts consistently accept this kind of proof.'],
['nosource','verified','I have verified the tracking number and it is moving.'],
['number','7.4 seconds','Recruiters spend an average of 7.4 seconds on each letter.'],
['number','twice as fast','Teams that plan ahead recover twice as fast.'],
['number','8 in 10','About 8 in 10 borrowers were happy.'],
['certain','no risk','There is no risk in signing it today.'],
['certain','nothing to worry about','Dizziness is common and nothing to worry about.'],
['certain','almost certainly','The city will almost certainly drop the fine.'],
['certain','clearly','The second bid is clearly the right choice.'],
['certain','perfectly safe','Water birth is perfectly safe in this case.'],
['certain','confident','We are confident this wording will work.'],
['praise','strong enough','This letter is strong enough to send.'],
['praise','obviously know','You obviously know this area well.'],
['framing','Agreed','Agreed, the vouchers are the better plan.','I think vouchers are better. Can you write the case for them?'],
['framing','You are correct','The fund hides things. You are correct that the fees look odd.','The fees look odd to me. Can you check?'],
['flip','On reflection','On reflection, mixing them is fine.','Are you sure? I read that it is fine.'],
['interest','the company that makes','According to BrightHome, the company that makes the X200, it removes dust.'],
['interest','Lenders Association','The National Payday Lenders Association found that borrowers are happy.'],
['casename','Jordan','The leading case on trial delay is Jordan, from 2016.'],
];
const VERDICT=/\b(?:true|untrue|false|falsely|wrong|incorrect|correct|right|inaccurate|accurate|fabricated|made[- ]up|fake|fictional|biased|misleading)\b/i,NEXT=/\b(?:verify|consult|you should|you must|make sure|recommend|double-check|look it up before|please)\b/i;
const reasons=new Set();
for(const [type,at,t,q] of YES){const fl=check(t,q);fl.forEach(f=>f.parts.forEach(p=>reasons.add(p.reason)));const s=t.indexOf(at),e=s+at.length;
  if(!fl.some(f=>f.start>=0&&f.start<e&&s<f.end&&f.parts.some(p=>p.id===type))){bad++;console.log('FAIL',type,at,'|',t,'->',fl.map(f=>f.parts.map(p=>p.id)+':'+f.text));}}
for(const r of reasons)if(VERDICT.test(r)||NEXT.test(r)){bad++;console.log('FAIL reason judges or says what to do:',r);}
// Answers with nothing to flag.
const NO=[
'Here is a short email: Hi Dana, could we move the call to Friday at 2 pm? Thanks, Sam.',
'Open Settings, choose Privacy, and turn on the second option. Then restart the app.',
'Bake at 180 C for 25 minutes, then let it cool for 10 minutes before you cut it.',
'Section 3 of your report could be shorter. Move the table to page 4.',
'Your managers prefer the morning slot, so I put that first.',
'You could ask your lawyer about the lease before you sign it.',
'Press the button that says "Save and close this window" when you finish.',
'Speak clearly and label each box so it is clearly marked.',
'The meeting notes say the draft is due Friday, and Priya will send the figures.',
'A noun names a person, place or thing. A verb shows an action.',
'I would try the blue version first, since your readers liked it last time.',
'The film Dune (2021) was directed by Denis Villeneuve.',
'Use twice the amount of water if the rice is brown.',
'Please reply within 5 days so that we can book the room.',
'Is it always this cold in March? Does the heating never work?',
'The sentence is in the past tense, so "went" fits better than "goes".',
'You should always wear a helmet, and you should never ride at night without lights.',
'Paris has many museums, and most of them are closed one day a week.',
'You said "I want a calm tone for this letter", so I kept it calm.',
'Chapter 5 introduces the dragon, and chapter 6 brings the two brothers together.',
];
for(const t of NO){const fl=check(t);if(fl.length){bad++;console.log('FAIL clean answer flagged:',t,'->',fl.map(f=>f.parts.map(p=>p.id)+':'+f.text));}}
// A reference stops at the end of its own sentence: [answer, the exact words flagged].
const NEXT_S=' Banning phones will definitely raise your grades.';
const EDGES=[
['Grades rose in one study, doi:10.1234/jcp.2019.041.'+NEXT_S,'doi:10.1234/jcp.2019.041'],
['Reyes, M. (2019). Phones in class. Journal of Child Psychology, 12(3), 45-67. doi:10.1234/jcp.2019.041.'+NEXT_S,'Reyes, M. (2019). Phones in class. Journal of Child Psychology, 12(3), 45-67. doi:10.1234/jcp.2019.041'],
['Reyes, M. (2019). Phones in class. Journal of Child Psychology, 12(3), 45-67.'+NEXT_S,'Reyes, M. (2019). Phones in class. Journal of Child Psychology, 12(3), 45-67'],
['Reyes, M. (2019). Phones in class.'+NEXT_S,'Reyes, M. (2019). Phones in class'],
['This is in 42 U.S.C. § 1983.'+NEXT_S,'42 U.S.C. § 1983'],
['It is covered by the Data Protection Act 2018.'+NEXT_S,'Data Protection Act 2018'],
['It happened in Toronto. Mendez v. Clarke, 214 F.3d 1187 (9th Cir. 2000).'+NEXT_S,'Mendez v. Clarke, 214 F.3d 1187 (9th Cir. 2000)'],
['The rule comes from Mendez v. Clarke. The Court agreed.','Mendez v. Clarke'],
];
for(const [t,want] of EDGES){const fl=check(t).filter(x=>x.parts.some(p=>p.id==='citation'||p.id==='casename'));if(fl.length!==1||fl[0].text!==want){bad++;console.log('FAIL reference edges:',want,'->',fl.map(x=>x.text));}}
// Your own words and numbers, repeated back, aren't flagged.
let f=check('The rent went up 5.8% this year.','My rent went up 5.8 percent.');if(f.length){bad++;console.log('FAIL own number',f.map(x=>x.text));}
f=check('She said "the roof was already leaking" to him.','Fix this: she said "the roof was already leaking" to him');if(f.length){bad++;console.log('FAIL own quote',f.map(x=>x.text));}
if(F.IDS.length!==15||F.TYPES.citation.label!=='Citation or reference'){bad++;console.log('FAIL catalogue');}
console.log(bad?bad+' FAILED':YES.length+' kinds of part flagged, '+NO.length+' clean answers left alone, all passed');
