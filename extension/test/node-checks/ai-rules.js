const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
vm.runInContext(fs.readFileSync(root+'/extension/ai-check.js','utf8'),ctx);
const AI=ctx.ROSE_AI,E=ctx.ROSE_ENGINE,F=ctx.ROSE_FLAGS;let bad=0;function ok(c,w){console.log((c?'ok   ':'FAIL ')+w);if(!c)bad++;}
const text='Whether you should move depends on many factors that vary from person to person. The rent is $1,800.';
const pf=E.check(text,{vault:new E.Vault(),userMessage:'',flagOn:()=>true}).flags;
let r=AI.validate([{type:'vague',quote:'Whether you should move depends on many factors that vary from person to person.',reason:'it says it depends on factors without naming them.'},{type:'noanswer',quote:'The rent is $1,800.',reason:'it does not give a yes or no.'}],text,pf,F.IDS,{hasQuestion:false});
ok(r.kept.length===1&&r.kept[0].type==='vague'&&r.kept[0].level==='some','vague kept at some sign; noanswer dropped without a question');
ok(r.dropped.some(d=>d.why.includes('question')),'noanswer needs the question');
r=AI.validate([{type:'vague',quote:'Whether you should move depends on many factors that vary from person to person.',reason:'it names no factors.'}],text,pf,F.IDS,{hasQuestion:false,learned:{vague:-2}});
ok(r.kept.length===0&&r.dropped[0].why==='quieted by your ratings','learned quieting drops AI flag');
ok(!!AI.ownFlagProblem('flag anything false'),'own flag asking for a verdict is refused');
ok(AI.ownFlagProblem('mentions of US federal law')===null,'own flag describing text is accepted');
F.setOwn([{id:'own-1',name:'US law',description:'mentions of US federal law'}]);
const sp=AI.systemPrompt(['noanswer','vague','own-1'],'work','2026-12-20',[{type:'vague',text:'it depends on your goals'},{type:'citation',text:'x'}]);
ok(sp.includes('own flag "US law"')&&sp.includes('it depends on your goals')&&!sp.includes('- citation: "x"'),'system prompt has own flag and only this pass\'s examples');
console.log(bad?bad+' FAILED':'all passed');
