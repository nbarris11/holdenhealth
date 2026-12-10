import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const migrationDir = new URL('../../supabase/migrations/', import.meta.url);
const latest = fs.readdirSync(migrationDir).filter(name => name.includes('messages_invited_members')).sort().at(-1);
const sql = latest ? fs.readFileSync(new URL(latest, migrationDir), 'utf8') : '';
const fn = name => {
  const start = sql.indexOf(`function private.${name}(`);
  return start < 0 ? '' : sql.slice(start, sql.indexOf('$$;', start));
};

test('a migration redefines Messages access for members awaiting intake review', () => {
  assert.ok(latest, 'messages_invited_members migration exists');
  for (const name of ['chat_paid_member', 'chat_can_read', 'chat_can_write']) assert.ok(fn(name), `${name} is redefined`);
});

test('class members count once enrolled (invited, active or completed) with a paid, waived or credited payment', () => {
  for (const name of ['chat_paid_member', 'chat_can_read']) {
    const body = fn(name);
    assert.match(body, /e\.status::text in \('invited','active','completed'\)/, name);
    assert.match(body, /p\.status::text in \('paid','waived','credited'\)/, name);
    assert.doesNotMatch(body, /amount_cents/, `${name} no longer requires a non-zero amount`);
  }
});

test('posting in a current program room needs an invited or active enrollment in that program', () => {
  const body = fn('chat_can_write');
  assert.match(body, /e\.status::text in \('invited','active'\)/);
  assert.doesNotMatch(body, /e\.status::text='active'/);
});

test('message notifications reach the same program members who can read the room', () => {
  const push = read('../src/lib/chat-push.ts');
  assert.match(push, /\.in\("status", \["invited", "active", "completed"\]\)/);
  assert.match(push, /\.in\("payment_records\.status", \["paid", "waived", "credited"\]\)/);
  assert.doesNotMatch(push, /\.gt\("payment_records\.amount_cents", 0\)/);
});
