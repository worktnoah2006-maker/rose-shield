const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console,localStorage:{getItem:()=>null,setItem(){}}};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const R=ctx.ROSE;let bad=0;const ok=(c,w)=>{console.log((c?'ok   ':'FAIL ')+w);if(!c)bad++;};
const old=R.readRulesCode('ROSE-RULES-1: names, citation, certain');
ok(old.includes('padding')&&old.includes('vague')&&old.includes('citation')&&!old.includes('number'),'old code: new types on, the rest as chosen: '+old.join(','));
const code=R.rulesCode(['names','citation']);ok(code==='ROSE-RULES-4: names, citation','new code: '+code);
ok(!R.readRulesCode(code).includes('padding')&&!R.readRulesCode(code).includes('secrets')&&!R.readRulesCode(code).includes('health'),'new code keeps rules off when switched off');
const two=R.readRulesCode('ROSE-RULES-2: names, citation');ok(two.join()==='names,secrets,health,citation','version 2 code: secrets and health on, the rest as chosen: '+two);
ok(old.includes('secrets')&&old.includes('health'),'version 1 code: secrets and health on');
const three=R.readRulesCode('rose-rules-3: names, citation');ok(three.join()==='names,health,citation','version 3 code: health on, passwords stay off as chosen: '+three);
ctx.localStorage.getItem=()=>JSON.stringify({rules:['names','citation'],rulesVersion:2});
ok(R.load().rules.includes('repeats')&&R.load().rules.includes('secrets')&&R.load().rules.includes('health')&&R.load().rulesVersion===5,'version 2 save gets new types');
ctx.localStorage.getItem=()=>JSON.stringify({rules:['names','health','citation'],rulesVersion:3});
ok(R.load().rules.join()==='names,secrets,health,citation','version 3 save: secrets and health on, the rest as chosen: '+R.load().rules);
ctx.localStorage.getItem=()=>JSON.stringify({rules:['names'],rulesVersion:4});ok(R.load().rules.join()==='names,health','version 4 save: only health is added');
ctx.localStorage.getItem=()=>JSON.stringify({rules:['names'],rulesVersion:5});ok(R.load().rules.join()==='names','current save: left as it is');
// Answers never switch a hiding rule off.
const HIDE=R.RULES.filter(r=>r.side==='out').map(r=>r.id);
ok(HIDE.join()==='names,ids,accounts,secrets,health,cases,addresses,payments','hiding rules: '+HIDE);
for(const a of [null,{},{business:'therapy',info:['health'],worries:['leak']},{business:'law',info:[],worries:[],checks:'second'}]){const s=R.suggest(a);ok(HIDE.every(id=>s[id]),'every hiding rule suggested for '+JSON.stringify(a));}
ok(/asks before hiding/.test(R.HEALTH_NOTE)&&/misses some/.test(R.HEALTH_NOTE)&&!!R.CHOICES.info.health&&!R.NOT_HIDDEN,'health: an answer, a rule and a plain sentence');
ok(R.ruleById('health').text==='Ask before hiding health information.'&&/health information/.test(R.suggest({info:['health']}).health),'the health rule');
ok(R.readRulesCode('hello')===null,'not a code');
for(const b of Object.keys(R.CHOICES.business)){const s=R.suggest({for:'work',business:b});ok(HIDE.every(id=>s[id])&&/^Common for [a-z]/.test(s.names)&&!/undefined/.test(JSON.stringify(s)),'work: '+b+' ('+s.names+')');}
ok(Object.keys(R.CHOICES.for).join()==='personal,work'&&!/business|Common for/.test(JSON.stringify(R.suggest({for:'personal',checks:'nobody',worries:['leak'],info:['ids']}))),'personal: no reason mentions a business');
ok(HIDE.every(id=>R.suggest({business:'something-new'})[id]),'an unknown kind of work still gets every hiding rule');
console.log(bad?bad+' FAILED':'all passed');
