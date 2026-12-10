import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/app/portal/intake/actions.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const enrollmentId = '11111111-1111-4111-8111-111111111111';
const memberId = '22222222-2222-4222-8222-222222222222';

function setup({ owner = memberId, prior = true, flagged = true, approves = false } = {}) {
  const inserts = [], emails = [], approvals = [];
  const db = {
    auth: { getClaims: async () => ({ data: { claims: { sub: memberId } }, error: null }) },
    from(table) {
      const query = {
        select() { return this; }, eq() { return this; }, in() { return this; }, not() { return this; },
        neq() { return this; }, order() { return this; }, limit() { return this; },
        async maybeSingle() {
          if (table === 'enrollments') return { data: owner === memberId ? { id: enrollmentId, member_id: owner, returning_member: flagged, status: 'invited' } : null, error: null };
          if (table === 'member_intakes') return { data: prior ? { enrollment_id: '33333333-3333-4333-8333-333333333333', responses: { healthSafety: { injury: false } }, health_review_required: false, submitted_at: '2026-10-11' } : null, error: null };
          throw Error(`Unexpected read: ${table}`);
        },
        async insert(row) { inserts.push(row); return { error: null }; },
      };
      return query;
    },
  };
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      return {
        'next/cache': { revalidatePath: () => {} },
        'next/navigation': { redirect: url => { throw Error(`redirect:${url}`); } },
        '@/lib/intake-validation': { intakeConditionalError: () => null },
        '@/lib/email': { sendTransactionalEmail: async (...args) => { emails.push(args); return true; } },
        '@/lib/posthog-server': { captureServerEvent: async () => {}, captureServerException: async () => {} },
        '@/lib/supabase/server': { createClient: async () => db },
        '@/lib/returning-approval': { autoApproveReturningMember: async id => { approvals.push(id); return approves; } },
      }[name] ?? (() => { throw Error(`Unexpected import: ${name}`); })();
    },
    FormData,
  });
  return { action: exports.submitReturningIntake, inserts, emails, approvals };
}

test('returning check-in records fresh confirmation and flags reported changes for coach review', async () => {
  const { action, inserts, emails } = setup();
  const form = new FormData();
  form.set('enrollmentId', enrollmentId);
  form.set('healthChanges', 'changed');
  form.set('changeDetails', 'My knee injury has changed since October.');
  form.set('signedName', 'Returning Member');
  form.set('acknowledgmentAccepted', 'on');
  await assert.rejects(action(form), /redirect:.*portal\/intake\?enrollment=/);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].member_id, memberId);
  assert.equal(inserts[0].health_review_required, true);
  assert.equal(inserts[0].responses.healthSafety.injury, false);
  assert.match(inserts[0].responses.renewal.changeDetails, /knee injury/);
  assert.match(inserts[0].acknowledgment_version, /returning/);
  assert.doesNotMatch(JSON.stringify(emails), /knee injury/);
});

test('unowned enrollment and missing prior reviewed intake cannot use the short form', async () => {
  for (const options of [{ owner: '44444444-4444-4444-8444-444444444444' }, { prior: false }]) {
    const { action, inserts } = setup(options);
    const form = new FormData();
    form.set('enrollmentId', enrollmentId);
    form.set('healthChanges', 'unchanged');
    form.set('signedName', 'Returning Member');
    form.set('acknowledgmentAccepted', 'on');
    await assert.rejects(action(form), /redirect:.*error=enrollment/);
    assert.equal(inserts.length, 0);
  }
});

test('member with a reviewed intake on file gets the short check-in even without ticking the returning box', async () => {
  const { action, inserts } = setup({ flagged: false });
  const form = new FormData();
  form.set('enrollmentId', enrollmentId);
  form.set('healthChanges', 'unchanged');
  form.set('signedName', 'Returning Member');
  form.set('acknowledgmentAccepted', 'on');
  await assert.rejects(action(form), /redirect:.*portal\/intake\?enrollment=[^&]*$/);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].responses.renewal.healthDetailsChanged, false);
});

function checkIn(changes) {
  const form = new FormData();
  form.set('enrollmentId', enrollmentId);
  form.set('healthChanges', changes);
  if (changes === 'changed') form.set('changeDetails', 'My knee injury has changed since October.');
  form.set('signedName', 'Returning Member');
  form.set('acknowledgmentAccepted', 'on');
  return form;
}

test('a "nothing changed" check-in tries automatic approval and tells Kelsey the outcome', async () => {
  const approved = setup({ approves: true });
  await assert.rejects(approved.action(checkIn('unchanged')), /redirect:/);
  assert.deepEqual(approved.approvals, [enrollmentId]);
  assert.match(JSON.stringify(approved.emails[0]), /approved automatically\. Nothing else to do/);

  const waiting = setup({ approves: false });
  await assert.rejects(waiting.action(checkIn('unchanged')), /redirect:/);
  assert.match(JSON.stringify(waiting.emails[0]), /as soon as you mark their payment as received/);
});

test('a reported change is never approved automatically; Kelsey reviews it', async () => {
  const { action, approvals, emails } = setup({ approves: true });
  await assert.rejects(action(checkIn('changed')), /redirect:/);
  assert.deepEqual(approvals, []);
  assert.match(JSON.stringify(emails[0]), /needs your review/);
});
