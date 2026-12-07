const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const pages=fs.readdirSync('.').filter(f=>f.endsWith('.html')&&!/ 2\./.test(f));
const read=f=>fs.readFileSync(f,'utf8');
const SENTENCE='3–8 week sessions offered throughout the year. Reach out today to find out which session is currently running!';

test('the homepage has no App section or automatic session promotions',()=>{
 const html=read('index.html');
 assert.equal(html.includes('id="the-app"'),false);
 assert.equal(html.includes('data-featured-program'),false);
});

test('Group Fitness keeps session pricing private and links to drop-in booking',()=>{
 const html=read('coaching.html');
 assert.ok(html.includes(SENTENCE));
 for(const gone of ['data-featured-program','id="next-session"','register?session=','portal.holden.health/register','data-legacy-program-end'])assert.equal(html.includes(gone),false,gone);
 assert.ok(html.includes('href="https://portal.holden.health/drop-in"'));
 assert.equal(html.match(/\$\d+/g)?.every(price=>price==='$10'),true,'unexpected session price');
});

test('pages avoid removed links and only the homepage links directly to session signup',()=>{
 for(const file of pages){
  const html=read(file);
  for(const gone of ['nutrition-coaching','#the-app',...(file==='index.html'?[]:['portal.holden.health/register']),'portal.holden.health/start','portal.holden.health/challenge'])
   assert.equal(html.includes(gone),false,`${file} still links to ${gone}`);
 }
});

test('removed pages redirect instead of 404ing, and Resources is back (SEO Phase 2.3)',()=>{
 assert.equal(fs.existsSync('resources.html'),true);
 assert.equal(fs.existsSync('nutrition-coaching.html'),false);
 const redirects=JSON.parse(read('vercel.json')).redirects;
 const to=src=>redirects.find(r=>r.source===src);
 assert.equal(to('/resources.html'),undefined,'resources.html must not redirect');
 for(const [src,dest] of [['/resources','/resources.html'],['/nutrition-coaching.html','/coaching.html'],['/nutrition-coaching','/coaching.html']]){
  assert.equal(to(src)?.destination,dest,src);
  assert.equal(to(src)?.permanent,true,src);
 }
});

test('sitemap drops removed pages and keeps articles and Resources',()=>{
 const xml=read('sitemap.xml');
 assert.ok(xml.includes('<loc>https://www.holden.health/resources.html</loc>'));
 assert.equal(xml.includes('nutrition-coaching'),false);
 for(const article of ['blog-all-or-nothing.html','beginners-guide-to-lifting.html','protein-habit.html','eating-out-with-your-goals.html'])assert.ok(xml.includes(article),article);
});

test('every internal link points at a page that exists',()=>{
 for(const file of pages){
  for(const [,href] of read(file).matchAll(/href="\/?([a-z0-9-]+\.html)(?:[#?][^"]*)?"/g))assert.ok(fs.existsSync(href),`${file} → ${href}`);
 }
});
