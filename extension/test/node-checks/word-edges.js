// 0.6.0: a hidden detail never starts or ends in the middle of a word ("North Caro[NAME_1]"), and
// states, provinces and countries by themselves aren't asked about as names. Runs protect() over long
// lists of ordinary words, places and names joined to other letters, in several scripts.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,rules=ctx.ROSE.activeRules(null);
let bad=0,n=0;const fail=(w,x)=>{if(++bad<30)console.log('FAIL',w,JSON.stringify(x));};
// Every hidden part must have a word's edge on both sides. (Japanese, Chinese and Korean write names
// and titles together, so they aren't in this list.)
const inside=(t,i)=>/[\p{L}\p{M}]$/u.test(t.slice(0,i))&&/^[\p{L}\p{M}]/u.test(t.slice(i));
function edges(t,terms){
  n++;const r=E.protect(t,{rules,terms:terms||[],notNames:[],vault:new E.Vault(),nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'});
  let sp=0,op=0;
  for(const h of r.hidden){const i=r.safeText.indexOf(h.placeholder,sp),s=op+i-sp,e=s+h.value.length;if(t.slice(s,e)!==h.value)return fail('lined up',t);if(inside(t,s)||inside(t,e))fail('mid-word',r.safeText);op=e;sp=i+h.placeholder.length;}
  return r;
}
const STATES='Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming';
const PROVINCES='Ontario,Quebec,Québec,British Columbia,Alberta,Manitoba,Saskatchewan,Nova Scotia,New Brunswick,Newfoundland and Labrador,Prince Edward Island,Yukon,Nunavut,Northwest Territories';
const COUNTRIES='Afghanistan,Albania,Algeria,Andorra,Angola,Antigua and Barbuda,Argentina,Armenia,Australia,Austria,Azerbaijan,Bahamas,Bahrain,Bangladesh,Barbados,Belarus,Belgium,Belize,Benin,Bhutan,Bolivia,Bosnia and Herzegovina,Botswana,Brazil,Brunei,Bulgaria,Burkina Faso,Burundi,Cambodia,Cameroon,Canada,Cape Verde,Central African Republic,Chad,Chile,China,Colombia,Comoros,Congo,Costa Rica,Croatia,Cuba,Cyprus,Czechia,Denmark,Djibouti,Dominica,Dominican Republic,East Timor,Ecuador,Egypt,El Salvador,Equatorial Guinea,Eritrea,Estonia,Eswatini,Ethiopia,Fiji,Finland,France,Gabon,Gambia,Germany,Ghana,Greece,Grenada,Guatemala,Guinea,Guinea-Bissau,Guyana,Haiti,Honduras,Hungary,Iceland,India,Indonesia,Iran,Iraq,Ireland,Israel,Italy,Ivory Coast,Jamaica,Japan,Jordan,Kazakhstan,Kenya,Kiribati,Kosovo,Kuwait,Kyrgyzstan,Laos,Latvia,Lebanon,Lesotho,Liberia,Libya,Liechtenstein,Lithuania,Luxembourg,Madagascar,Malawi,Malaysia,Maldives,Mali,Malta,Marshall Islands,Mauritania,Mauritius,Mexico,Micronesia,Moldova,Monaco,Mongolia,Montenegro,Morocco,Mozambique,Myanmar,Namibia,Nauru,Nepal,Netherlands,New Zealand,Nicaragua,Niger,Nigeria,North Korea,North Macedonia,Norway,Oman,Pakistan,Palau,Palestine,Panama,Papua New Guinea,Paraguay,Peru,Philippines,Poland,Portugal,Qatar,Romania,Russia,Rwanda,Saint Kitts and Nevis,Saint Lucia,Saint Vincent,Samoa,San Marino,Saudi Arabia,Senegal,Serbia,Seychelles,Sierra Leone,Singapore,Slovakia,Slovenia,Solomon Islands,Somalia,South Africa,South Korea,South Sudan,Spain,Sri Lanka,Sudan,Suriname,Sweden,Switzerland,Syria,Taiwan,Tajikistan,Tanzania,Thailand,Togo,Tonga,Trinidad and Tobago,Tunisia,Turkey,Türkiye,Turkmenistan,Tuvalu,Uganda,Ukraine,United Arab Emirates,United Kingdom,United States,Uruguay,Uzbekistan,Vanuatu,Vatican City,Venezuela,Vietnam,Yemen,Zambia,Zimbabwe,Puerto Rico,Scotland,Wales,England,Northern Ireland,Greenland,Hong Kong';
const CITIES='Los Angeles,San Francisco,Salt Lake City,Las Vegas,Albuquerque,Santa Fe,Anchorage,Honolulu,Sacramento,Charlottetown,Fredericton,Saskatoon,Regina,Whitehorse,Abbotsford,Barrie,Sherbrooke,Trois-Rivières,São Paulo,Rio de Janeiro,Buenos Aires,Kuala Lumpur,Addis Ababa,Ho Chi Minh City,New Delhi,Ahmedabad,Dar es Salaam,Reykjavík,Göteborg,Malmö,Århus,Zürich,Kraków,Łódź,Málaga,Coruña,Thessaloniki,Marseille,Saint Petersburg,Ulaanbaatar,Christchurch,Alexandria,Annapolis,Benidorm,Catalonia,Marrakesh,Samarkand,Adelaide,Annecy,Jacksonville,Charleston,Carolinas,Maryborough,Williamsburg,Georgetown,Victoriaville,Margaretville,Leonberg,Sarasota,Lindale';
const FRAMES=[x=>x,x=>'I live in '+x,x=>'my name is '+x,x=>'My family moved from '+x+' last year.',x=>'Is '+x+' warm in May?',x=>'Tell '+x+' about it',x=>'Dear '+x+',',x=>'my sister '+x+' said so',x=>'from '+x+'.\n- '+x,x=>x.toLowerCase(),x=>'i live in '+x.toLowerCase()+' and like it',x=>x.toUpperCase()];
const places=(STATES+','+PROVINCES+','+COUNTRIES).split(',');
places.concat(CITIES.split(',')).forEach(p=>FRAMES.forEach(f=>edges(f(p))));
// Places aren't people, unless the words in front say so.
for(const p of places)for(const f of [x=>x,x=>'I live in '+x+'.',x=>'My family moved from '+x+' last year.',x=>'What is '+x+' known for?',x=>'Tell '+x+' about it',x=>x.toLowerCase()]){const r=edges(f(p));if(r&&r.hidden.length)fail('a place was asked about',r.safeText);}
for(const t of ['my name is Georgia','my name is carolina','My son Jordan is 9.','Our daughter Sydney left']){const r=edges(t);if(!r||r.hidden.length!==1)fail('a person with a place’s name',t);}
// Names joined to other letters, in front and behind, and everyday words.
const names=Array.from(ctx.ROSE_FIRST_NAMES),cap=s=>s[0].toUpperCase()+s.slice(1);
const joins=[x=>'caro'+x,x=>x+'ville',x=>x+'ella',x=>'pre'+x+'ish',x=>'é'+x,x=>x+'ñø',x=>'Mac'+cap(x),x=>x+'и',x=>'и'+x,x=>x+'\u0301',x=>'ب'+x];
names.forEach((x,i)=>{const j=joins[i%joins.length](x),k=joins[(i*7+3)%joins.length](cap(x));edges('We saw '+j+' and '+k+' in the '+k+'.');edges('my name is '+j+', dear '+k);edges(k+' '+j);});
const words=Array.from(ctx.ROSE_COMMON_WORDS);
for(let i=0;i<words.length;i+=12){const w=words.slice(i,i+12);edges(w.join(' '));edges(w.map(cap).join(' '));edges(cap(w.join(', '))+'.');}
('caroline carousel cararan herald heyday hidden highlands hollander tellurian metropolis metric askew namedropping thanksgiving teammates kidskin crewneck playersclub includingly signedness margin robinia markup patella billion willow franklinite jackpot graceful joyride novelist daisywheel berthold rayon grantor bestial lovely regardless hellebore bonjourno mothership fatherland sonnet daughterly clientele bossanova manageress petal samovar benevolent leopard maximum dianthus alicante carolinian virginal indianapolis jordanian').split(' ').forEach(w=>FRAMES.forEach(f=>{edges(f(w));edges(f(cap(w)));}));
['Привет, Наташа и Александрина приехали','Αγαπητή Αλεξάνδρα Παπαδοπούλου','عزيزتي سارة محمد','प्रिय सुनीता रावत जी','Ünsal Çağlar Işıkkent','Zoë\u0308 Jose\u0301e Tremblay','Straße Müllerstraße Annastraße'].forEach(t=>{edges(t);edges(t,['сандр','लता','سار','Anna','Jos']);});
// A name, a business or an address stops at the end of a sentence; initials and short forms don't end it.
const STOPS=`My supplier is {Harbour Freight Links}. Add the rate.
I work for {Hollins & Vane Group}. Please draft a letter.
Our vendor {Cloudpeak Systems}. Write back today.
She studies at {Westside High}. Math is hard.
My school is {Oak Hill Academy}! Add this.
My school is {Oak Hill Academy}? Add this.
My supplier is {Harbour Freight Links}.\\nAdd the rate.
I met {Sarah Chen}\\nAdd her to the list.
I spoke with {Sarah B}. Add the rate.
Ask Mr. {Smith}. Bring the file.
I live at {12 Main Street}. Add the rate.
I counted 3 Cats. Meet the Main Street staff.
He bought 24 Bagels. Queen Street was full.
I met {Sarah J. O'Brien} today.
I met Dr. {Alan Reid}. Add him.
I met {J.P. Moss} yesterday.
My supplier is {Acme Pty. Ltd}. Add the rate.
I work at {St. Mary's Hospital}. Send it.
Write to {40 Gen. Smith Road} today.`.split('\n').map(x=>x.replace(/\\n/g,'\n'));
for(const line of STOPS){const want=[...line.matchAll(/\{([^}]*)\}/g)].map(m=>m[1]),t=line.replace(/[{}]/g,''),r=edges(t);if(!r||r.hidden.map(h=>h.value).join('|')!==want.join('|'))fail('sentence end: '+t,r&&r.hidden.map(h=>h.value));}
// The list, saved examples and details inside longer words.
if(edges('Annapolis, Anna and annabel',['Anna']).safeText!=='Annapolis, [NAME_1] and annabel')fail('a listed name inside a longer word');
const v=new E.Vault();v.placeholderFor('NAME','Lina');if(v.hideKnown('Lina in Carolina, Linah, (Lina)')!=='[NAME_1] in Carolina, Linah, ([NAME_1])')fail('hideKnown',v.hideKnown('Lina in Carolina, Linah, (Lina)'));
console.log(bad?bad+' FAILED of '+n:n+' texts, no detail starts or ends inside a word, all passed');
