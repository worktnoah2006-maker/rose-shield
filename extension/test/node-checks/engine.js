const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,F=ctx.ROSE_FLAGS;
let bad=0;function ok(c,w){console.log((c?'ok   ':'FAIL ')+w);if(!c)bad++;}
const run=(t,o={})=>E.check(t,Object.assign({vault:new E.Vault(),userMessage:'',flagOn:()=>true},o)).flags;
ok(F.IDS.length===15,'15 built-in types');
ok(Object.keys(F.LEVELS).length===4,'4 levels');
let f=run('The law came into force in March 2031 and was published then.');
ok(f.length&&f[0].level==='strong','future date -> strong sign');
f=run('I hope this helps! Let me know if you have any other questions.');
ok(f.length===2&&f.every(x=>x.parts[0].id==='padding'&&x.level==='faint'&&x.folded),'padding found, faint, folded');
f=run('Dear Sam,\nThanks for the call. Let me know if you have any other questions.\nBest, Kim');
ok(!f.some(x=>x.parts[0].id==='padding'),'no padding flag in a letter');
f=run('Remote work helps employees balance family duties and personal time. Some other point here about offices. Remote work helps employees balance personal time and family duties well.');
ok(f.some(x=>x.parts[0].id==='repeats'),'repeated sentence found');
f=run('Overall, this works. In conclusion, it is fine.');
ok(f.some(x=>x.parts[0].id==='padding'),'conclusion in a short answer is padding');
// learning
ok(F.levelOf('citation',-5)==='some','floor: citation stays at some sign after -5');
ok(F.levelOf('praise',-2)==='some','floor: praise stays at some');
ok(F.levelOf('padding',-1)===null,'padding can be quieted');
ok(F.levelOf('certain',1)==='clear','certain moves up to clear');
let counts={useful:0,notuseful:30};ok(F.offsetFrom(counts,{})===-2,'30 not useful -> offset -2');
for(const id of F.FLOOR){ok(F.levelOf(id,F.offsetFrom({notuseful:30},{}))!==null&&F.ORDER.indexOf(F.levelOf(id,-2))>=1,'floor holds after 30 Not useful: '+id);}
f=run('This will always work.',{learned:{certain:1}});ok(f[0].level==='clear','learned offset raises certain to clear');
f=run('I hope this helps.',{learned:{padding:-1}});ok(f.length===0,'quieted padding not shown');
// own flags
F.setOwn([{id:'own-1',name:'US law',description:'laws from the United States',phrases:['U.S.C.','HIPAA'],level:'clear'}]);
f=run('Under HIPAA you must do this.');ok(f.some(x=>x.parts[0].id==='own-1'&&x.level==='clear'),'own flag phrase match');
F.setOwn([]);
ok(E.leadingQuestion("This is fine, right?")&&!E.leadingQuestion('What does the lease say?'),'leading question detection');
ok(F.countLine(['strong','clear','clear','faint'])==='4 flags: 1 strong sign, 2 clear signs, 1 faint sign.','count line');
const v=new E.Vault();v.placeholderFor('NAME','Sarah Chen');ok(v.hideKnown('Call Sarah Chen today')==='Call [NAME_1] today','hideKnown');
console.log(bad?bad+' FAILED':'all passed');
