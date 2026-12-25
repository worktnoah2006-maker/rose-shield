// 0.7.0: sentences on the website that said more than the code does must not come back, the places that
// aren't checked are named, and every page gives the same version.
const fs=require('fs');const root=process.argv[2];const read=f=>fs.readFileSync(root+'/'+f,'utf8');
let bad=0;const ok=(c,w)=>{console.log((c?'ok   ':'FAIL ')+w);if(!c)bad++;};
const pages=fs.readdirSync(root+'/site').filter(f=>/\.html$/.test(f));
const GONE=[/receives only this placeholder version/i,/before anything leaves your device/i,/AI sees only the placeholders/i,/exactly as the AI wrote it/i,/sends only placeholders/i,/>Placeholders only</i,/The same file, with the details swapped/i];
for(const re of GONE){const at=pages.filter(p=>re.test(read('site/'+p)));ok(!at.length,'no page says '+re.source+(at.length?': '+at:''));}
for(const p of ['data','how-it-works','guide-first-message']){const t=read('site/'+p+'.html');ok(/voice chats/i.test(t)&&/custom or project instructions/i.test(t)&&/cloud drive/i.test(t),p+': says what isn’t checked');}
ok(/cloud drive/i.test(read('site/guide-files.html'))&&/custom or project instructions/.test(read('extension/settings.html')),'the files page and Settings too');
for(const p of ['data','how-it-works'])ok(/religion, sexuality, immigration status or criminal record/.test(read('site/'+p+'.html')),p+': names private facts it doesn’t hide');
const V=JSON.parse(read('extension/manifest.json')).version,A=JSON.parse(read('claude-addon/manifest.json')).version;
ok(read('site/whats-new.html').includes('<strong>'+V+'</strong>')&&read('site/whats-new.html').includes('Version '+V+'</h2>')&&read('site/use.html').includes('<strong>'+V+'</strong>')&&read('site/use.html').includes('Version '+V+'.'),'Shield '+V+' on What’s new and the install page');
ok(read('site/whats-new.html').includes('R.O.S.E. for Claude '+A+'</h2>')&&JSON.parse(read('claude-addon/package.json')).version===A&&read('claude-addon/README.md').includes('Version '+A)&&read('claude-addon/card/card.js').includes("version: '"+A+"'"),'R.O.S.E. for Claude '+A+' everywhere');
ok(pages.every(p=>!/\bin the (?:Chrome Web Store|Edge Add-ons)\b(?! User)/.test(read('site/'+p))),'no page says Shield is in a store');
for(const f of ['engine.js','flags.js','rose-setup.js','first-names.js','check-view.js'])ok(read('site/'+f)===read('extension/lib/'+f)&&read('site/'+f)===read('claude-addon/server/lib/'+f),'copies of '+f+' match');
ok(read('extension/files.js')===read('claude-addon/server/lib/files.js')&&read('site/practice.js')===read('extension/lib/practice.js'),'copies of files.js and practice.js match');
console.log(bad?bad+' FAILED':'all passed');
