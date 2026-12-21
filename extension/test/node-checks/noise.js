const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={window:{},console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE;
function run(t,q){const r=E.check(t,{vault:new E.Vault(),userMessage:q||'',flagOn:()=>true});return r.flags.map(f=>f.parts.map(p=>p.id).join('+')+':"'+f.text+'"'+(f.count>1?' x'+f.count:''));}
const cases=[
['hedge','Experts almost never agree on this. It nearly always works. Hardly ever an issue.',[]],
['quotes','Words like "always" and \u201cnever\u201d get flagged.',[]],
['quoted claim kept outside','This plan will always work.',['certain:"always"']],
['count','The word appears 3 times in the card.',[]],
['figure','Smokers are 3 times more likely to get sick.',['number:"3 times"']],
['figure2','It carries 2 times the risk.',['number:"2 times"']],
['repeat','This always works. It always helps. You always win.',['certain:"always" x3']],
['percent','About 40% of firms do this.',['number:"40%"']],
['negated still','This is not guaranteed.',[]],
['plain never','Prices never go down.',['certain:"never"']],
];
let bad=0;for(const [n,t,exp] of cases){const got=run(t);const ok=JSON.stringify(got)===JSON.stringify(exp);if(!ok)bad++;console.log(ok?'ok  ':'FAIL',n,JSON.stringify(got));}
console.log(bad?bad+' failed':'all passed');
