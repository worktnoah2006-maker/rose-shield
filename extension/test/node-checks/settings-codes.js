const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console,localStorage:{getItem:()=>null,setItem(){}}};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const R=ctx.ROSE;let bad=0;const ok=(c,w)=>{console.log((c?'ok   ':'FAIL ')+w);if(!c)bad++;};
const old=R.readRulesCode('ROSE-RULES-1: names, citation, certain');
ok(old.includes('padding')&&old.includes('vague')&&old.includes('citation')&&!old.includes('number'),'old code: new types on, the rest as chosen: '+old.join(','));
const code=R.rulesCode(['names','citation']);ok(code==='ROSE-RULES-3: names, citation','new code: '+code);
ok(!R.readRulesCode(code).includes('padding')&&!R.readRulesCode(code).includes('secrets'),'new code keeps rules off when switched off');
const two=R.readRulesCode('ROSE-RULES-2: names, health, citation');ok(two.join()==='names,secrets,citation','version 2 code: health gone, secrets on, the rest as chosen: '+two);
ok(old.includes('secrets')&&!old.includes('health'),'version 1 code: secrets on');
ctx.localStorage.getItem=()=>JSON.stringify({rules:['names','citation'],rulesVersion:2});
ok(R.load().rules.includes('repeats')&&R.load().rules.includes('secrets')&&R.load().rulesVersion===4,'version 2 save gets new types');
ctx.localStorage.getItem=()=>JSON.stringify({rules:['names','health','citation'],rulesVersion:3});
ok(R.load().rules.join()==='names,secrets,citation','version 3 save: health gone, secrets on, the rest as chosen: '+R.load().rules);
ctx.localStorage.getItem=()=>JSON.stringify({rules:['names'],rulesVersion:4});ok(R.load().rules.join()==='names','current save: left as it is');
// Answers never switch a hiding rule off, and health is an answer with a sentence, not a rule.
const HIDE=R.RULES.filter(r=>r.side==='out').map(r=>r.id);
ok(HIDE.join()==='names,ids,accounts,secrets,cases,addresses,payments','hiding rules: '+HIDE);
for(const a of [null,{},{business:'therapy',info:['health'],worries:['leak']},{business:'law',info:[],worries:[],checks:'second'}]){const s=R.suggest(a);ok(HIDE.every(id=>s[id])&&!s.health,'every hiding rule suggested for '+JSON.stringify(a));}
ok(/doesn.t hide health/.test(R.NOT_HIDDEN.health)&&!!R.CHOICES.info.health,'health: an answer, with a plain sentence');
ok(R.readRulesCode('hello')===null,'not a code');
for(const b of Object.keys(R.CHOICES.business)){const s=R.suggest({for:'work',business:b});ok(HIDE.every(id=>s[id])&&/^Common for [a-z]/.test(s.names)&&!/undefined/.test(JSON.stringify(s)),'work: '+b+' ('+s.names+')');}
ok(Object.keys(R.CHOICES.for).join()==='personal,work'&&!/business|Common for/.test(JSON.stringify(R.suggest({for:'personal',checks:'nobody',worries:['leak'],info:['ids']}))),'personal: no reason mentions a business');
ok(HIDE.every(id=>R.suggest({business:'something-new'})[id]),'an unknown kind of work still gets every hiding rule');
console.log(bad?bad+' FAILED':'all passed');
