const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = f => fs.readFileSync(f, 'utf8');
const text = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const h1s = html => [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map(m => text(m[1]));
const title = html => text(html.match(/<title>([\s\S]*?)<\/title>/)[1]).replace(/&amp;/g, '&');

test('money pages have one local H1 and the planned titles', () => {
  const pages = {
    'index.html': ['Personal Training & Group Fitness in Plymouth, MI | Holden Health', 'Group fitness and personal training in Plymouth, MI'],
    'coaching.html': ['Group Fitness Classes in Plymouth, MI | Holden Health', 'Group fitness classes in Plymouth, MI'],
    'personal-training.html': ['Personal Trainer in Plymouth, MI | $100 Sessions | Holden Health', 'Your personal trainer in Plymouth, MI'],
    'book.html': ['Book a Free Fitness Consultation | Holden Health', null]
  };
  for (const [file, [expectedTitle, expectedH1]] of Object.entries(pages)) {
    const html = read(file);
    assert.equal(title(html), expectedTitle, file);
    assert.equal(h1s(html).length, 1, `${file} H1 count`);
    if (expectedH1) assert.equal(h1s(html)[0], expectedH1, file);
  }
});

test('the editable homepage line is kept as the tagline, not the H1', () => {
  const html = read('index.html');
  assert.match(html, /<p class="hero-h1" data-site-content="hero_heading">/);
  assert.doesNotMatch(html, /<h1[^>]*data-site-content/);
});

test('no stale session dates or links to the December session remain', () => {
  const pages = fs.readdirSync('.').filter(f => f.endsWith('.html') && !/ \d\./.test(f));
  for (const file of pages) {
    const html = read(file);
    for (const stale of ['Oct 13', 'October 13', 'Nov 21', 'November 21', 'December session', 'September 21–October 4', 'November 7 classes', '08a7d2af-b019-44a4-bf76-ffb357dce789'])
      assert.equal(html.includes(stale), false, `${file} still has "${stale}"`);
  }
});

test('llms.txt matches the current offers', () => {
  const txt = read('llms.txt');
  for (const gone of ['$299', 'coming soon', 'all online', 'Coaching & Packages', '30–60']) assert.equal(txt.includes(gone), false, gone);
  for (const kept of ['Plymouth', '$100', 'facebook.com/holdenhealthllc/']) assert.ok(txt.includes(kept), kept);
});

test('contact offers personal training and schema uses the Facebook profile URL', () => {
  assert.match(read('contact.html'), /<option>Personal training<\/option>/);
  assert.match(read('contact.html'), /Based in Plymouth, MI/);
  for (const file of ['index.html', 'about.html']) {
    const schema = read(file).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    JSON.parse(schema);
    assert.equal(schema.includes('facebook.com/share/'), false, file);
    assert.ok(schema.includes('https://www.facebook.com/holdenhealthllc/'), file);
  }
});

test('form pages report lead events only after a successful response', () => {
  for (const [file, name] of [['contact.html', 'contact_form_submitted'], ['book.html', 'consult_form_submitted']]) {
    const html = read(file);
    const ok = html.indexOf("if (!response.ok) throw new Error('Submission failed');");
    const tracked = html.indexOf(`holdenTrack('${name}'`);
    assert.ok(ok > 0 && tracked > ok && tracked - ok < 200, file);
  }
});

test('group class facts match Kelsey: 60-minute classes, 3–8 week sessions', () => {
  for (const file of ['index.html', 'coaching.html', 'llms.txt']) {
    const html = read(file);
    assert.equal(/4–6 week|4-6 week|4–6 coached/.test(html), false, `${file} still says 4–6 weeks`);
    assert.ok(html.includes('3–8 week'), `${file} should say 3–8 weeks`);
  }
  assert.match(read('coaching.html'), /<b>60 minutes<\/b>/);
  for (const file of ['index.html', 'coaching.html', 'quiz.html', 'llms.txt']) assert.equal(/45.minute/.test(read(file)), false, file);
});

test('free call is 20 minutes, the habit challenge is gone, and the gym is named consistently', () => {
  const pages = fs.readdirSync('.').filter(f => f.endsWith('.html') && !/ \d\./.test(f));
  for (const file of pages) {
    // Kelsey's saved editor text replaces this hero-box sentence with her class times;
    // rewording it would break that saved edit, so it is left as is.
    const html = read(file).replace('One-hour, total-body classes at Burroughs in Plymouth', '');
    assert.equal(/30–60 minute/.test(html), false, `${file} still gives a 30–60 minute call`);
    assert.equal(/habit challenge/i.test(html), false, `${file} still offers the habit challenge`);
    assert.equal(/at Burroughs[ ,]/.test(html), false, `${file} uses the old location name`);
  }
  for (const file of ['coaching.html', 'personal-training.html']) assert.ok(read(file).includes('Moore Performance Health at the Burroughs building'), file);
});
