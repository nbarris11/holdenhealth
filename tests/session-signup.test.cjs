const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const source=fs.readFileSync('site.js','utf8');
const grab=name=>{const start=source.indexOf(`  function ${name}(`);assert.ok(start>=0,name);const end=source.indexOf('\n  }\n',start);return source.slice(start,end+4);};

function load(buttons){
 const document={querySelectorAll:selector=>(assert.equal(selector,'[data-session-signup]'),buttons)};
 return new Function('document',`${grab('sessionMonths')}\n${grab('applySessionSignup')}\nreturn {sessionMonths,applySessionSignup};`)(document);
}
const fakeButton=()=>{const label={textContent:'Sign up for the January/February session'};return {href:'old',label,querySelector:selector=>(assert.equal(selector,'span:not(.arr)'),label)};};

test('session months read like Kelsey wrote them',()=>{
 const {sessionMonths}=load([]);
 assert.equal(sessionMonths('2027-01-02','2027-02-27'),'January/February');
 assert.equal(sessionMonths('2027-03-02','2027-03-21'),'March');
 assert.equal(sessionMonths('2027-09-28','2027-11-21'),'September–November');
 assert.equal(sessionMonths('2027-12-01','2028-01-20'),'December/January');
 assert.equal(sessionMonths('bad','2027-01-01'),'next');
});

test('the homepage button follows the next enrolling session, with no dates or prices',()=>{
 const button=fakeButton();
 load([button]).applySessionSignup({id:'abc 1',starts_on:'2027-03-06',ends_on:'2027-04-24',first_price_cents:27900});
 assert.equal(button.href,'https://portal.holden.health/register?session=abc%201');
 assert.equal(button.label.textContent,'Sign up for the March/April session');
});

test('with no session enrolling the button points to Group Fitness',()=>{
 const button=fakeButton();
 load([button]).applySessionSignup(null);
 assert.equal(button.href,'/coaching.html');
 assert.equal(button.label.textContent,'Find out about the next session');
});

test('the homepage button is marked and kept out of text editing',()=>{
 const html=fs.readFileSync('index.html','utf8');
 assert.equal((html.match(/data-session-signup/g)||[]).length,1);
 // Built-in text is neutral so it never goes stale; site.js fills in the current session.
 assert.ok(html.includes('<a class="btn btn-primary" data-session-signup href="/coaching.html"><span>Find out about the next session</span>'));
 assert.ok(source.includes("[data-featured-program],[data-session-signup],.nav,.mobile-menu"));
 assert.ok(source.includes("applySessionSignup(content.featured_program)"));
});
