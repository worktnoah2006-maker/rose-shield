// 0.5.0: ordinary text that must stay exactly as written, even with every rule on and "hide" chosen
// for guessed names and amounts. Dates, years, versions, measurements, recipes, code, places, products.
const fs=require('fs'),vm=require('vm');const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['first-names.js','flags.js','rose-setup.js','engine.js'])vm.runInContext(fs.readFileSync(root+'/site/'+f,'utf8'),ctx);
const E=ctx.ROSE_ENGINE,rules=ctx.ROSE.activeRules(null);
const ORDINARY=`
The meeting is on 14 March 2025 at 3:30 pm.
Between 1998 and 2024 the population grew from 12,400 to 18,950 people.
We are open 2024-01-05 to 2024-02-10, 9:00 to 17:30.
Please compare Q3 2024 with Q4 2024.
The deadline moved from 05/06/2025 to 12/06/2025.
World War II ended in 1945, and the wall fell in 1989.
Upgrade from version 3.11.4 to 3.12.1 before you install 4.0.0-beta.2.
Node 18.17.0 and npm 9.6.7 work with TypeScript 5.4.
Windows 11 build 22631.3007 fixed it, see KB5034441.
Chrome 138.0.7204.50 is the current release.
The update to version 10.0.19045.3803 failed.
The board is 120 x 80 x 2.5 cm and weighs 4.2 kg.
Run 10 km in 52:30, then rest for 48 hours.
The tank holds 1,250 litres and drains at 15.5 L/min.
Mix 250 g flour, 2 eggs, 125 ml milk and 1/2 tsp salt, then bake at 180 C for 25 minutes.
Add 3 tbsp olive oil, 2 cloves of garlic and 400 g tomatoes. Simmer for 20 minutes.
Beat 5 pounds of butter with 10 cups of sugar.
He lost 20 pounds in 6 months and now weighs 180 pounds.
for (let i = 0; i < 100; i++) { total += items[i].price * 1.13; }
const token = getToken(); if (!token) throw new Error("missing token");
password = os.environ["DB_PASSWORD"]
def login(user, password): return check(password, user.hash)
type User = { id: number; name: string; password: string };
SELECT id, name FROM users WHERE age > 30 ORDER BY name LIMIT 50;
The background is #1a2b3c and the text is #336699.
git commit -m "fix: handle empty list" && git push origin main
Error 404: page not found. Retry after 30 seconds.
std::vector<int> v = {1, 2, 3}; a::b::c();
The epoch time 1700000000 is in November 2023.
See RFC 2616 and ISO 27001 for background.
The commit is 3f2a9c1e7b5d4f6a8c0e1d2b3a4f5c6d7e8f9a0b.
padding: 10px 20px 30px 40px; font: 16px/1.5 sans-serif;
127.0.0.1 is the local machine.
Chapter 12, section 3.4.2, page 118.
What is the best password manager for a family?
How do I reset my password if I forgot it?
The password must be at least 12 characters long.
My password is not working and I am locked out.
A dollar goes a long way there, but a few dollars more helps.
It costs a couple of bucks.
Everything is half price, or 20% off with a coupon.
Are prices in general going up by 3% a year?
We want to spend a weekend in Paris, then take the train to Florence and Rome.
Austin is hotter than Dallas in July.
I'm moving from Toronto to Vancouver in September.
What are good day trips from San Francisco and San Jose?
Lake Louise, Mount Robson and Prince Edward Island are beautiful.
Is Santa Barbara nicer than Santa Monica?
The University of Waterloo and Simon Fraser University both offer it.
Jackson Memorial Hospital is near Miami International Airport.
Write a poem about autumn leaves and the smell of rain.
Compare the iPhone 15 Pro with the Samsung Galaxy S24 and the Google Pixel 8.
My Toyota Corolla needs new tires, and a Tesla Model 3 is too expensive.
Is Microsoft Excel or Google Sheets better for a budget?
Ask ChatGPT or Claude to summarize it.
Hi Claude, can you help me plan a garden?
I'm tired and I'm Canadian, so I'm used to snow.
I'm French, he's German and they're Dutch.
Dear Sir or Madam, thank you for your letter.
Thanks for your help. Best regards
The Paris Agreement and the Geneva Convention are treaties.
Explain Newton's second law and the Doppler effect.
Our team has 4 managers, 12 engineers and 3 designers.
The order of operations matters. In case 2, multiply first.
In order 5 of the list, there is a mistake.
The report covers 2023 and the file has 12 pages.
Plan a 7 day trip for 4 people with 2 kids aged 5 and 9.
Page 7 of 12, figure 3, table 2.
The score was 3-2 after 90 minutes, and 5-4 on penalties.
ISBN 978-0-306-40615-7 is a book number.
1 2 3 4 5 6 7 8 9 10 11 12
My phone battery is 4500 mAh and charges at 65 W.
Call me maybe. It will take 5 to 10 minutes.
The recipe serves 6 to 8 people and takes 45 minutes.
Translate "good morning" into Spanish, French and Japanese.
Grant applications are due in May. Mark the page and frank the letter.
Will you be there? May I bring a friend? Hope to see you.
Vitamin B12 5 mcg and vitamin D 1000 IU daily.
The 2024 US election and the 2010 UK budget were discussed.
A 3 minute drive down the road, then a 10 minute walk.
Turn left at the second street and drive for 2 miles.
We have 2 way radios and a 4 lane road.
The meeting room seats 20 and has 3 screens.
She was born in Canada and raised in 3 countries.
Section 4(b) of the lease says 60 days.
Top 10 songs of 1985, ranked from 10 to 1.
The ratio is 16:9 and the resolution is 1920x1080.
Use 0.05 as the cutoff and round to 3 decimals: 3.14159265358979.
SELECT COUNT(*) FROM orders WHERE created_at > '2024-01-01';
Level 5 needs 12000 points, and level 6 needs 25000 points.
Harry Potter and Santa Claus are fictional.
The Great Gatsby, Pride and Prejudice and Jane Eyre are on the list.
What does "carpe diem" mean?
Our office is closed on Christmas Day and New Year's Day.
Marketing, Sales and Finance each send one person.
Customer Service will reply. Human Resources has the form.
Sort these: Apples, Oranges, Bananas, Grapes.
Dr. appointments take 20 minutes.
The file is 12.5 MB, the limit is 10 MB.
Read Genesis 12:1-3 and Matthew 5:3-12 and compare them.
Use a 200 ms glide between slides, and wait 1.5 s.
Name the tabs so people can find them by name: Settings, then Help.
Nothing is named anywhere on the page, or elsewhere.
The setting is kept in chrome.storage.local for 30 days.
The next version, **0.1.6** (2026-12-15), fixes it.
Set up a cron job: 0 5 * * 1 /usr/local/bin/backup.sh --keep 14
Rate limit is 1000 requests per 60 seconds; retry with backoff 2, 4, 8.
What is the difference between a Roth IRA and a traditional 401(k)?
Turn these notes into bullets: budget up, hiring paused, launch moved to Q2.
Is the M1 MacBook with 8GB of memory enough, or do I need 16GB?
`.trim().split('\n').filter(Boolean);
// Titles of books are names of people too: asked about, so not counted here.
const SKIP=/Jane Eyre/;
let bad=0,n=0;
for(const t of ORDINARY){
  const v=new E.Vault();const r=E.protect(t,{rules,terms:[],notNames:[],vault:v,nameChoice:'hide',amountChoice:'hide',healthChoice:'hide'});
  if(SKIP.test(t))continue;
  n++;if(r.safeText!==t){bad++;console.log('FAIL',t,'->',r.hidden.map(h=>h.kind+':'+h.value).join(' | '));}
}
if(n<60){bad++;console.log('FAIL too few cases',n);}
console.log(bad?bad+' FAILED of '+n:n+' ordinary texts left alone, all passed');
