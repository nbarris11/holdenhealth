import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { canBookClasses } from '../src/lib/member-session.ts';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('invited and active members can save class spots; finished or withdrawn cannot', () => {
  // Members stay "invited" until Kelsey reviews their intake, but they still RSVP for the classes they can make.
  assert.equal(canBookClasses('invited'), true);
  assert.equal(canBookClasses('active'), true);
  for (const status of ['completed', 'withdrawn', 'prospect', '', null, undefined]) assert.equal(canBookClasses(status), false);
});

test('the class calendar shows the booking button through the shared rule, not an active-only check', () => {
  const page = read('../src/app/portal/session/page.tsx');
  assert.match(page, /canBookClasses\(enrollment\.status\)/);
  assert.doesNotMatch(page, /enrollment\.status === "active" \? <form className="member-calendar-booking"/);
});

test('saving a class spot accepts invited and active enrollments', () => {
  const actions = read('../src/app/actions.ts');
  const fn = actions.slice(actions.indexOf('export async function setAttendanceSelection'), actions.indexOf('export async function inviteMember'));
  assert.match(fn, /\.in\("status", \["invited", "active"\]\)/);
  assert.doesNotMatch(fn, /\.eq\("status", "active"\)/);
});

test('the database lets invited and active members add and remove their own class spots', () => {
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  const latest = fs.readdirSync(dir).filter(name => name.includes('class_booking_invited')).sort().at(-1);
  assert.ok(latest, 'migration for invited class booking exists');
  const sql = fs.readFileSync(new URL(latest, dir), 'utf8');
  for (const policy of ['attendance_member_insert', 'attendance_member_delete']) {
    assert.match(sql, new RegExp(`drop policy if exists "?${policy}"? on public\\.attendance_selections`));
    assert.match(sql, new RegExp(`create policy "?${policy}"?[\\s\\S]*?e\\.status in \\('invited', 'active'\\)`));
  }
});

test('invited members who pick a Zoom class are told the link comes after intake approval', () => {
  const page = read('../src/app/portal/session/page.tsx');
  assert.match(page, /once Kelsey approves your intake/);
});
