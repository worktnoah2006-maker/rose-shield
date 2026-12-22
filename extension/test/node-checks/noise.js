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
// 0.4.0: limits in rules and definitions aren't statistics; claims with the same words still are.
['limit: shares','A controlling owner holds at least 40% of the shares.',[]],
['limit: quorum','A quorum means more than 50% of members are present.',[]],
['limit: must','You must put down at least 20% to skip the insurance.',[]],
['still a figure','At least 40% of firms do this.',['number:"40%"']],
['still a figure 2','Over 60% of the workers prefer it.',['number:"60%"']],
['still a figure 3','Rents must be falling, since 30% of tenants moved.',['number:"30%"']],

];
let bad=0;for(const [n,t,exp] of cases){const got=run(t);const ok=JSON.stringify(got)===JSON.stringify(exp);if(!ok)bad++;console.log(ok?'ok  ':'FAIL',n,JSON.stringify(got));}
// 0.4.0: "no sources at all" stays off plans and step lists, and still fires on answers full of claims.
const filler=' This part of the work matters to the whole team and should be easy to follow for everyone who joins later on.';
const plan='Week 1: Review the figures from 2024 and list the gaps.'+filler+'\nWeek 2: Ask the experts on your team what to change, and note the regulations that apply.'+filler+'\nWeek 3: Write the new process and test it with 10 percent of the files.'+filler+'\nWeek 4: Share the results.'+filler;
const steps='Collect the files from 2024. Check the figures against the survey. Ask two experts to review them. Write down the regulations that apply. Send the summary to the team.'+filler+filler+filler+filler;
const claims='The market grew in 2021 and again in 2023. Researchers point to lower rates. The survey covered most regions, and the statistics point the same way. Regulations changed after that, and evidence suggests that prices followed. '.repeat(3);
for(const [n,t,exp] of [['plan with weeks',plan,false],['list of steps',steps,false],['claims, no sources',claims,true]]){const got=run(t).some(f=>f.startsWith('nosources'));if(got!==exp)bad++;console.log(got===exp?'ok  ':'FAIL',n);}
console.log(bad?bad+' failed':'all passed');
