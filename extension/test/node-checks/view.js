// 0.4.0: the answer map, the ticks, the "What does this mean?" texts and the practice run.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={window:{},console,localStorage:{getItem(){return null},setItem(){},removeItem(){}},addEventListener(){}};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['site/first-names.js','site/flags.js','site/check-view.js','site/rose-setup.js','site/engine.js','extension/store.js','site/practice.js'])vm.runInContext(fs.readFileSync(root+'/'+f,'utf8'),ctx);
const V=ctx.ROSE_VIEW,F=ctx.ROSE_FLAGS,S=ctx.ROSE_STORE,E=ctx.ROSE_ENGINE,P=ctx.ROSE_PRACTICE;
let bad=0;function ok(name,yes,extra){if(!yes)bad++;console.log(yes?'ok  ':'FAIL',name,yes?'':JSON.stringify(extra));}

// Map
let rows=V.layout('First line.\n\nSecond line here.',[{n:1,start:13,end:19}]);
ok('map: a row per paragraph, blank lines skipped',rows.length===2,rows);
ok('map: mark on the right row and at its start',rows[1].marks.length===1&&rows[1].marks[0].n===1&&rows[1].marks[0].l===0&&rows[1].marks[0].first,rows);
rows=V.layout('x'.repeat(9000),[{n:1,start:8000,end:8010}]);
ok('map: long answers fit in 12 rows',rows.length<=12&&rows.some(r=>r.marks.length),rows.length);
const list=Array.from({length:60},(_,i)=>'Item '+i).join('\n');
rows=V.layout(list,[{n:1,start:list.length-3,end:list.length}]);
ok('map: long lists keep the rows with marks',rows.length===12&&rows.some(r=>r.marks.length),rows.length);
ok('map: whole-answer flags have no mark',V.layout('Some text.',[{n:1,start:-1,end:-1}])[0].marks.length===0);
ok('map: an empty answer has no rows',V.layout('',[]).length===0);
ok('map: marks stay inside the row',V.layout('a'.repeat(200),[{n:1,start:30,end:170}]).every(r=>r.marks.every(m=>m.l>=0&&m.l+m.w<=1.0001)));

// Ticks
const k=V.key('My answer','citation','s. 12');
ok('tick code: same answer, same code',k===V.key('My  answer\n','citation','s. 12'));
ok('tick code: changes with the answer, kind and words',new Set([k,V.key('Other','citation','s. 12'),V.key('My answer','number','s. 12'),V.key('My answer','citation','s. 13')]).size===4);
ok('tick code: short, no text',/^[a-z0-9]{1,12}$/.test(k),k);
let t={};for(let i=0;i<505;i++)t=S.setTick(t,'k'+i,true);
ok('ticks: newest 500 kept',Object.keys(t).length===500&&!t.k0&&t.k504);
ok('ticks: can be taken off',!S.setTick(t,'k504',false).k504);

// Words
F.IDS.forEach(id=>{const x=F.explain(id);if(!(x&&x.means&&x.fine))ok('explains '+id,false,x);
 if(/\b(is|are) (wrong|false|true|right)\b/i.test(x.means))ok('no verdict in '+id,false,x.means);});
ok('all '+F.IDS.length+' kinds are explained',F.IDS.length===15);
F.setOwn([{id:'own-a',name:'US law',description:'mentions of US law',phrases:[],level:'some'}]);
ok('your own flags are explained too',!!F.explain('own-a').means,F.explain('own-a'));
F.setOwn([]);

// Practice run
const vault=new E.Vault();
const safe=E.protect(P.MESSAGE,{rules:ctx.ROSE.activeRules(null),terms:P.TERMS,notNames:[],vault,nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'});
ok('practice: 3 details hidden',safe.hidden.length===3,safe.hidden);
const raw=P.answerFor(v=>safe.hidden.find(h=>h.value===v).placeholder);
ok('practice: the answer has no details in it',!/Priya|example\.com|0142/.test(raw),raw);
const r=E.check(raw,{vault,userMessage:P.MESSAGE,flagOn:()=>true});
ok('practice: details put back',/Priya Natarajan/.test(r.text)&&/priya@example\.com/.test(r.text)&&!/_\d\]/.test(r.text),r.text);
const ids=r.flags.flatMap(f=>f.parts.map(p=>p.id));
ok('practice: '+r.flags.length+' flags, more than one kind',r.flags.length>=3&&new Set(ids).size>=3,ids);
const ex=E.check(P.EXAMPLE.text,{vault:new E.Vault(),userMessage:P.EXAMPLE.question,flagOn:()=>true}).flags;
ok('example: '+ex.length+' flags, 3 levels or more',ex.length>=5&&new Set(ex.map(f=>f.level)).size>=3,ex.map(f=>f.level+':'+f.parts.map(p=>p.id).join('+')+':'+f.text));
// 0.6.0: "Search for it" only for references and case names, and never with a private detail in it.
{const V=ctx.ROSE_VIEW;ok(V.searchUrl('citation','2019 ONSC 1234',[])==='https://www.google.com/search?q=2019%20ONSC%201234'&&V.searchUrl('casename','the Hall decision',['Ann Lee']).includes('Hall'),'search: references and case names');
ok(!V.searchUrl('number','73% of claims',[])&&!V.searchUrl('citation','Smith (2020) on [NAME_1]',[])&&!V.searchUrl('citation','ann  LEE v. Hall, 2020',['Ann Lee'])&&!V.searchUrl('citation','see CASE_NUMBER_2 (2020)',[]),'search: no link for other flags, placeholders or your own details');}
console.log(bad?bad+' failed':'all passed');
