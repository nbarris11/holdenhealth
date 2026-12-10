import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { canAutoApproveReturning, returningCheckInClear, paymentConfirmed } from '../src/lib/class-onboarding.ts';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const clearCheckIn = { reviewed_at: null, responses: { goals: {}, renewal: { previousEnrollmentId: 'x', healthDetailsChanged: false } } };
const ready = { status: 'invited', intake: clearCheckIn, paymentStatus: 'paid', agreementRequired: true, agreementOnFile: true };

test('a returning check-in with no changes is clear; a reported change or a full new intake is not', () => {
  assert.equal(returningCheckInClear(clearCheckIn.responses), true);
  assert.equal(returningCheckInClear({ renewal: { healthDetailsChanged: true } }), false);
  assert.equal(returningCheckInClear({ goals: {}, healthSafety: {} }), false);
  assert.equal(returningCheckInClear(null), false);
});

test('Kelsey approving the payment (paid, waived or credited) confirms it; pending or refunded does not', () => {
  for (const status of ['paid', 'waived', 'credited']) assert.equal(paymentConfirmed(status), true);
  for (const status of ['pending', 'refunded', '', null, undefined]) assert.equal(paymentConfirmed(status), false);
});

test('a returning member is approved automatically once check-in is clear, payment is approved and an agreement is on file', () => {
  assert.equal(canAutoApproveReturning(ready), true);
  assert.equal(canAutoApproveReturning({ ...ready, agreementRequired: false, agreementOnFile: false }), true);
});

test('anything missing or needing Kelsey keeps the member waiting', () => {
  assert.equal(canAutoApproveReturning({ ...ready, paymentStatus: 'pending' }), false, 'payment not approved yet');
  assert.equal(canAutoApproveReturning({ ...ready, intake: null }), false, 'no check-in yet');
  assert.equal(canAutoApproveReturning({ ...ready, intake: { ...clearCheckIn, responses: { renewal: { healthDetailsChanged: true } } } }), false, 'reported a change');
  assert.equal(canAutoApproveReturning({ ...ready, intake: { reviewed_at: null, responses: { healthSafety: {} } } }), false, 'new member full intake');
  assert.equal(canAutoApproveReturning({ ...ready, agreementOnFile: false }), false, 'never signed an agreement');
  assert.equal(canAutoApproveReturning({ ...ready, intake: { ...clearCheckIn, reviewed_at: '2026-12-01' } }), false, 'already reviewed');
  for (const status of ['active', 'withdrawn', 'completed']) assert.equal(canAutoApproveReturning({ ...ready, status }), false, status);
});

test('one signed class agreement covers later sessions everywhere the portal checks it', () => {
  const lookup = read('../src/lib/class-agreement.ts');
  assert.match(lookup, /\.eq\("member_id", memberId\)/);
  assert.match(lookup, /\.eq\("context", "group_class"\)/);
  assert.doesNotMatch(lookup, /enrollment_id", enrollment/);
  for (const file of ['../src/app/portal/intake/page.tsx', '../src/app/portal/session/page.tsx', '../src/components/group-next-step.tsx', '../src/app/admin/members/[enrollmentId]/page.tsx']) {
    const source = read(file);
    assert.match(source, /classAgreementOnFile\(/, file);
    assert.doesNotMatch(source, /from\("risk_agreements"\)[^\n]*\.eq\("enrollment_id", enrollment\.id\)/, file);
  }
  const actions = read('../src/app/actions.ts');
  const review = actions.slice(actions.indexOf('export async function reviewMemberIntake'), actions.indexOf('export async function reviewMemberIntake') + 1500);
  assert.match(review, /classAgreementOnFile\(/);
});

test('automatic approval runs when Kelsey saves a payment and when a returning member checks in', () => {
  const actions = read('../src/app/actions.ts');
  const save = actions.slice(actions.indexOf('export async function updateEnrollmentAndPayment'), actions.indexOf('export async function updateEnrollmentAndPayment') + 4000);
  assert.match(save, /autoApproveReturningMember\(enrollmentId\)/);
  const intake = read('../src/app/portal/intake/actions.ts');
  const checkIn = intake.slice(intake.indexOf('export async function submitReturningIntake'));
  assert.match(checkIn, /autoApproveReturningMember\(enrollmentId\)/);
  const approval = read('../src/lib/returning-approval.ts');
  assert.match(approval, /canAutoApproveReturning\(/);
  assert.match(approval, /\.eq\("status", "invited"\)/, 'only flips a still-invited enrollment');
  assert.match(approval, /intake-approved-member-\$\{enrollmentId\}/, 'same email key as manual approval, so no duplicate email');
});

test('the Workouts card asks returning members for the quick check-in, not the full intake', () => {
  const card = read('../src/components/group-next-step.tsx');
  assert.match(card, /Start my quick check-in/);
  assert.match(card, /priorIntake/);
});

test('returning members are not asked to sign the agreement again', () => {
  const page = read('../src/app/portal/intake/page.tsx');
  assert.doesNotMatch(page, /After this, you’ll sign the current class agreement/);
  const email = read('../src/app/actions.ts');
  assert.doesNotMatch(email, /sign this session’s class agreement/);
});

test('Kelsey can countersign a class agreement carried over from an earlier session', () => {
  const source = read('../src/app/risk-agreement-actions.ts');
  const fn = source.slice(source.indexOf('export async function countersignRiskAgreement'));
  assert.match(fn, /subjectEnrollment\?\.member_id !== agreement\.member_id/);
  assert.doesNotMatch(fn, /agreement\.enrollment_id !== subjectId/);
});
