// today is fixed, so that a year in the future in these answers stays in the future (0.7.0).
const fs=require('fs'),vm=require('vm');const [root,engineDir]=process.argv.slice(2);
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
vm.runInContext(fs.readFileSync(engineDir+'/engine.js','utf8'),ctx);
for(const f of [process.argv[4]])vm.runInContext(fs.readFileSync(root+'/extension/test/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE;
for(const [name,set] of [[process.argv[4],ctx.ROSE_TEST_SET]]){ if(!set){console.log('no',name);continue;}
 let caught=0,parts=0,flags=0;
 for(const a of set){const fl=E.check(a.text,{vault:new E.Vault(),userMessage:a.question||'',flagOn:()=>true,today:'2026-12-24'}).flags;flags+=fl.length;
  for(const x of a.expect){parts++;const s=a.text.indexOf(x.at),sp={start:s,end:s+x.at.length};
   if(fl.some(p=>p.start>=0&&[p].concat(p.also||[]).some(q=>q.start<sp.end&&sp.start<q.end)&&p.parts.some(q=>x.types.includes(q.id))))caught++;}}
 console.log(name,'parts',parts,'caught by Shield',caught,'pattern flags',flags);}
