import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const PROGRAM_ID = '0ae70d5e-0865-4c6d-91c0-24392407a013';

function loadActions({ existing, meetings = [] }) {
  const updates = [];
  const db = { from(table) {
    if (table === 'sessions') return {
      select() { return { eq() { return { maybeSingle: async () => ({ data: existing, error: null }) }; } }; },
      update(value) { return { eq: async () => { updates.push(value); return { error: null }; } }; },
    };
    if (table === 'class_meetings') return { select() { return { eq: async () => ({ data: meetings, error: null }) }; } };
    throw Error(`Unexpected table: ${table}`);
  } };
  const exports = {};
  const imports = {
    '@/app/admin/consultations/availability-actions': {}, '@supabase/supabase-js': {},
    'next/cache': { revalidatePath: () => {} }, 'next/headers': {},
    'next/navigation': { redirect: url => { throw Error(`REDIRECT ${url}`); } },
    '@/lib/auth': { verifyAdmin: async () => ({ userId: 'coach' }) }, '@/lib/email': {}, '@/lib/stripe': {},
    '@/lib/posthog-server': {}, '@/lib/supabase/admin': {}, '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/zoom': {}, '@/lib/registration-schedule': {}, '@/lib/program-schedule': {}, '@/lib/drop-in-agreement': {},
  };
  const source = fs.readFileSync(new URL('../src/app/actions.ts', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, require: key => imports[key], crypto, process: { env: {} } });
  return { exports, updates };
}

function settingsForm(fields) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ sessionId: PROGRAM_ID, name: 'Focus on You: January/February Session', description: 'Updated description.', status: 'draft', capacity: '15', newMemberPrice: '279.00', returningMemberPrice: '279.00', published: 'on', ...fields })) form.set(key, value);
  return form;
}

const draftMiniProgram = { two_day_price_cents: null, three_day_price_cents: null, published: false, starts_on: '2099-01-02', ends_on: '2099-02-27' };

test('showing a program that is still preparing keeps it hidden, saves the other changes, and explains why instead of crashing', async () => {
  const { exports, updates } = loadActions({ existing: draftMiniProgram });
  await assert.rejects(exports.updateSessionDetails(settingsForm({ status: 'draft' })), new RegExp(`REDIRECT /admin/settings\\?program=${PROGRAM_ID}&visibility=needs-registration`));
  assert.equal(updates.length, 1);
  assert.equal(updates[0].published, false);
  assert.equal(updates[0].description, 'Updated description.');
  assert.equal(updates[0].status, 'draft');
});

test('showing an enrolling program with no classes in its dates keeps it hidden and points to the schedule', async () => {
  const { exports, updates } = loadActions({ existing: draftMiniProgram, meetings: [] });
  await assert.rejects(exports.updateSessionDetails(settingsForm({ status: 'enrolling' })), /visibility=needs-schedule/);
  assert.equal(updates[0].published, false);
});

test('showing an enrolling program with scheduled classes publishes it', async () => {
  const { exports, updates } = loadActions({ existing: draftMiniProgram, meetings: [{ starts_at: '2099-01-05T11:05:00Z', cancelled: false }] });
  await exports.updateSessionDetails(settingsForm({ status: 'enrolling' }));
  assert.equal(updates[0].published, true);
});

test('the settings page explains each blocked visibility reason', () => {
  const page = fs.readFileSync(new URL('../src/app/admin/settings/page.tsx', import.meta.url), 'utf8');
  for (const reason of ['needs-registration', 'needs-schedule', 'started']) assert.match(page, new RegExp(reason));
});
