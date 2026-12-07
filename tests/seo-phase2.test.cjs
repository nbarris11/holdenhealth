const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=f=>fs.readFileSync(f,'utf8');
const ld=f=>[...read(f).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
const graph=f=>ld(f).flatMap(d=>d['@graph']||[d]);

const ARTICLES=['blog-all-or-nothing','protein-habit','20-minute-strength-workout','get-back-on-track','beginners-guide-to-lifting','eating-out-with-your-goals','first-personal-training-session','online-personal-trainer-vs-workout-app','backup-plan','recipes'];
const SERVICES=['coaching.html','personal-training.html','fitness-coaching.html'];

test('home schema is a LocalBusiness in Plymouth with no street address',()=>{
 const biz=graph('index.html').find(n=>n['@id']==='https://www.holden.health/#business');
 assert.equal(biz['@type'],'LocalBusiness');
 assert.equal(biz.address.addressLocality,'Plymouth');
 assert.equal(biz.address.postalCode,'48170');
 assert.equal(biz.address.streetAddress,undefined);
 assert.equal(biz.telephone,undefined);
 assert.ok(biz.makesOffer.some(o=>o.url.endsWith('personal-training.html')&&o.price==='100'));
});

test('personal training schema names the training location',()=>{
 const svc=graph('personal-training.html').find(n=>n['@type']==='Service');
 assert.match(svc.availableChannel.serviceLocation.name,/Moore Performance Health/);
 assert.equal(svc.availableChannel.serviceLocation.address.addressLocality,'Plymouth');
});

test('resources hub links every article in four groups and is indexable',()=>{
 const html=read('resources.html');
 for(const id of ['start-here','workouts','food','back-on-track'])assert.ok(html.includes(`id="${id}"`),id);
 for(const a of [...ARTICLES,'wednesday-reset','wednesday-note'])assert.ok(html.includes(`href="${a}.html"`),a);
 assert.equal((html.match(/<h1/g)||[]).length,1);
 assert.ok(html.includes('<link rel="canonical" href="https://www.holden.health/resources.html" />'));
 assert.equal(/noindex/.test(html),false);
 graph('resources.html');
});

test('every article links one service page and two related articles',()=>{
 for(const a of ARTICLES){
  const m=read(`${a}.html`).match(/<aside class="keep-reading"[\s\S]*?<\/aside>/);
  assert.ok(m,a);
  const links=[...m[0].matchAll(/href="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(links.filter(l=>SERVICES.includes(l)).length,1,a);
  const related=links.filter(l=>ARTICLES.includes(l.replace('.html','')));
  assert.equal(related.length,2,a);
  assert.ok(!related.includes(`${a}.html`),a);
  assert.ok(links.includes('resources.html'),a);
 }
});

test('footers link to Resources',()=>{
 for(const f of ['index.html','coaching.html','personal-training.html','fitness-coaching.html','about.html','contact.html'])assert.ok(/href="\/?resources\.html"/.test(read(f)),f);
});

test('pages use WebP photos at their real size and keep JPGs for social previews',()=>{
 for(const f of fs.readdirSync('.').filter(f=>f.endsWith('.html'))){
  const html=read(f);
  assert.equal(/<img[^>]*assets\/photos\/[a-z-]+\.jpg/.test(html),false,f);
  for(const [,name] of html.matchAll(/<img[^>]*assets\/photos\/([a-z-]+)\.webp/g))assert.ok(fs.existsSync(`assets/photos/${name}.webp`),name);
 }
 assert.ok(read('index.html').includes('<link rel="preload" as="image" href="assets/photos/kelsey-holden-portrait.webp'));
 for(const name of ['kelsey-strength-training','kelsey-fitness-time-community'])assert.ok(fs.statSync(`assets/photos/${name}.webp`).size<400*1024,name);
});

test('internal links go to / instead of index.html',()=>{
 for(const f of fs.readdirSync('.').filter(f=>f.endsWith('.html')))assert.equal(/href="\/?index\.html/.test(read(f)),false,f);
});

const NEW_PAGES=['beginner-fitness-classes.html','group-vs-personal-training.html'];

test('2.4 pages: one H1, 600+ words, real photo, FAQ, one main button, keep reading',()=>{
 for(const f of NEW_PAGES){
  const html=read(f);
  assert.equal((html.match(/<h1/g)||[]).length,1,f);
  const words=html.match(/<div class="prose">([\s\S]*?)<div class="page-cta">/)[1].replace(/<[^>]+>/g,' ').split(/\s+/).filter(Boolean).length;
  assert.ok(words>=600,`${f} has ${words} words`);
  const img=html.match(/<img class="article-hero" src="assets\/photos\/([a-z-]+)\.webp/);
  assert.ok(img&&fs.existsSync(`assets/photos/${img[1]}.webp`)&&fs.existsSync(`assets/photos/${img[1]}.jpg`),f);
  assert.ok(graph(f).some(n=>n['@type']==='FAQPage'),f);
  assert.equal((html.match(/class="btn btn-primary"/g)||[]).length,1,f);
  assert.ok(html.includes('<aside class="keep-reading"'),f);
  assert.ok(read('sitemap.xml').includes(`https://www.holden.health/${f}</loc>`),f);
  assert.ok(read('resources.html').includes(`href="${f}"`),f);
  assert.equal(/up to 25|45[- ]minute/.test(html),false,f);
 }
});

test('both local service pages link to the 2.4 pages',()=>{
 for(const svc of ['coaching.html','personal-training.html'])
  for(const f of NEW_PAGES)assert.ok(read(svc).includes(`href="${f}"`),`${svc} → ${f}`);
});

test('new photos carry no location metadata',()=>{
 for(const name of ['group-class-wall-sit','group-class-team']){
  const jpg=fs.readFileSync(`assets/photos/${name}.jpg`);
  assert.equal(jpg.includes(Buffer.from('Exif')),false,name);
 }
});
