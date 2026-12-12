import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commentsByLog, unreadWorkoutLogs, workoutCommentRows, minutesLabel } from '../src/lib/workout-comments.ts';

const comment = (over) => ({ id: 'c', log_id: 'l1', author_id: 'coach', body: 'Nice', member_read_at: null, created_at: '2026-12-12T12:00:00Z', ...over });

test('comments group under their check-in, oldest first', () => {
  const grouped = commentsByLog([
    comment({ id: 'reply', author_id: 'member', created_at: '2026-12-12T13:00:00Z' }),
    comment({ id: 'other', log_id: 'l2' }),
    comment({ id: 'first' }),
  ]);
  assert.deepEqual(grouped.get('l1').map((c) => c.id), ['first', 'reply']);
  assert.deepEqual(grouped.get('l2').map((c) => c.id), ['other']);
});

test('only check-ins with an unread note from someone else need marking read', () => {
  const rows = [
    comment({ id: 'a' }),
    comment({ id: 'b' }),
    comment({ id: 'read', log_id: 'l2', member_read_at: '2026-12-12T14:00:00Z' }),
    comment({ id: 'mine', log_id: 'l3', author_id: 'member' }),
  ];
  assert.deepEqual(unreadWorkoutLogs(rows, 'member'), ['l1']);
});

test('a failed comment load never takes the workout page down', () => {
  assert.deepEqual(workoutCommentRows({ data: null, error: { code: '42P01' } }), { comments: [], failed: false });
  assert.deepEqual(workoutCommentRows({ data: null, error: { code: 'PGRST205' } }), { comments: [], failed: false });
  assert.deepEqual(workoutCommentRows({ data: null, error: { code: '57014' } }), { comments: [], failed: true });
  assert.equal(workoutCommentRows({ data: [comment({})], error: null }).comments.length, 1);
});

test('minutes are left out when the timer was not used', () => {
  assert.equal(minutesLabel(0), '');
  assert.equal(minutesLabel(20), '');
  assert.equal(minutesLabel(null), '');
  assert.equal(minutesLabel(60), ' · 1 minute');
  assert.equal(minutesLabel(1500), ' · 25 minutes');
});
