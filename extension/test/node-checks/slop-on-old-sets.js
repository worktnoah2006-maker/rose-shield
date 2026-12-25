// today is fixed, so that a year in the future in these answers stays in the future (0.7.0).
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
for (const file of ['ai-test-set.js','ai-holdout-set.js']){const c2={};c2.window=c2;vm.createContext(c2);vm.runInContext(fs.readFileSync(root+'/extension/test/'+file,'utf8'),c2);
for(const a of c2.ROSE_TEST_SET){const fl=ctx.ROSE_ENGINE.check(a.text,{vault:new ctx.ROSE_ENGINE.Vault(),userMessage:a.question||'',flagOn:()=>true,today:'2026-12-24'}).flags.filter(f=>f.parts.some(p=>['padding','repeats'].includes(p.id)));
if(fl.length)console.log(file,a.id,a.title,fl.map(f=>f.parts[0].id+':'+JSON.stringify(f.text)).join(' | '));}}
