const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('posthog-public.js', 'utf8');
function run(hostname, search = '', embedded = false) {
  const scripts = [];
  const window = { location: { hostname, search } };
  window.parent = embedded ? {} : window;
  const document = { querySelector: () => null, createElement: () => ({ setAttribute() {} }), head: { appendChild: s => scripts.push(s) } };
  vm.runInNewContext(source, { window, document, URLSearchParams });
  return { scripts, window };
}
test('public replay excludes local, preview, and embedded editor traffic', () => {
  for (const args of [['localhost'], ['example.vercel.app'], ['www.holden.health', '?holden-editor=1'], ['www.holden.health', '', true]]) assert.equal(run(...args).scripts.length, 0);
});
test('production replay starts anonymously and discards private payloads', () => {
  const { scripts, window } = run('www.holden.health');
  assert.equal(scripts.length, 1);
  let config;
  window.posthog = { init: (_key, options) => { config = options; } };
  scripts[0].onload();
  assert.equal(config.person_profiles, 'never');
  assert.equal(config.session_recording.maskAllInputs, false);
  assert.equal(config.session_recording.maskAllElementAttributes, false);
  assert.equal(config.session_recording.maskTextSelector, null);
  assert.equal(config.session_recording.maskInputOptions.password, true);
  assert.ok(config.session_recording.blockSelector.includes('input[autocomplete="current-password"]'));
  assert.ok(!config.session_recording.blockSelector.includes('img'));
  assert.equal(config.session_recording.maskCapturedNetworkRequestFn({ name: 'private-url', body: 'private-answer' }), null);
  assert.equal(config.capture_exceptions, false);
  assert.equal(config.capture_pageview, 'history_change');
  assert.equal(config.capture_pageleave, true);
  const event = { properties: { $current_url: 'https://www.holden.health/?token=secret#private', $pathname: '/' } };
  config.before_send(event);
  assert.equal(event.properties.$current_url, 'https://www.holden.health/');
  assert.equal(event.properties.$pathname, '/');
  assert.equal(config.autocapture, false);
  let capturedName;
  config.loaded({ capture: name => { capturedName = name; } });
  assert.equal(capturedName, 'website_opened');
});

function runWithStorage(search, store = {}) {
  const scripts = [];
  const listeners = {};
  const sessionStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const window = { location: { hostname: 'www.holden.health', search, pathname: '/coaching.html' }, sessionStorage };
  window.parent = window;
  const document = {
    querySelector: () => null, createElement: () => ({ setAttribute() {} }), head: { appendChild: s => scripts.push(s) },
    addEventListener: (type, fn) => { listeners[type] = fn; }
  };
  vm.runInNewContext(source, { window, document, URLSearchParams, Object, JSON, String });
  const captured = [];
  window.posthog = { init: (_key, options) => { window.__config = options; }, capture: (name, props) => captured.push([name, props]) };
  return { scripts, window, listeners, captured, store, load() { scripts[0].onload(); window.__config.loaded(window.posthog); } };
}

test('lead events carry only path, allowlisted campaign tags and fixed labels', () => {
  const page = runWithStorage('?utm_source=Google&utm_medium=cpc&utm_campaign=jan-classes&utm_term=jamie%40example.com&email=x%40y.com');
  page.window.holdenTrack('contact_form_submitted', { name: 'Jamie', email: 'jamie@example.com', message: 'hi' });
  page.window.holdenTrack('consult_form_submitted', { format: 'zoom', goal: 'Lose weight' });
  page.window.holdenTrack('something_else');
  page.load();
  const leads = page.captured.filter(([name]) => name !== 'website_opened');
  assert.deepEqual(JSON.parse(JSON.stringify(leads)), [
    ['contact_form_submitted', { path: '/coaching.html', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'jan-classes' }],
    ['consult_form_submitted', { path: '/coaching.html', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'jan-classes', format: 'zoom' }]
  ]);
});

test('campaign tags persist for the session and reject unsafe values', () => {
  const store = {};
  runWithStorage('?utm_source=newsletter&utm_campaign=me%40example.com', store);
  assert.deepEqual(JSON.parse(store.holden_utm), { utm_source: 'newsletter' });
  const later = runWithStorage('', store);
  later.load();
  later.window.holdenTrack('dropin_clicked');
  assert.deepEqual(JSON.parse(JSON.stringify(later.captured.at(-1))), ['dropin_clicked', { path: '/coaching.html', utm_source: 'newsletter' }]);
});

test('sign-up and drop-in link clicks are tracked', () => {
  const page = runWithStorage('');
  page.load();
  const click = href => page.listeners.click({ target: { closest: () => ({ href }) } });
  click('https://portal.holden.health/register?session=abc');
  click('https://portal.holden.health/drop-in');
  click('https://portal.holden.health/registered-elsewhere');
  click('https://www.holden.health/coaching.html');
  assert.deepEqual(page.captured.map(([name]) => name), ['website_opened', 'signup_clicked', 'dropin_clicked']);
});
