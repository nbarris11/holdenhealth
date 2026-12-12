export type WorkoutComment = {
  id: string;
  log_id: string;
  author_id: string;
  body: string;
  member_read_at: string | null;
  created_at: string;
};

export function commentsByLog(comments: WorkoutComment[]) {
  const threads = new Map<string, WorkoutComment[]>();
  for (const c of [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at)))
    threads.set(c.log_id, [...(threads.get(c.log_id) ?? []), c]);
  return threads;
}

export function unreadWorkoutLogs(comments: WorkoutComment[], memberId: string) {
  return [...new Set(comments.filter((c) => c.author_id !== memberId && !c.member_read_at).map((c) => c.log_id))];
}

// Comments are an extra on the workout pages, so a failed load is reported instead of thrown.
// A missing table (migration not applied yet) reads as no comments.
export function workoutCommentRows(result: { data: unknown; error: { code?: string } | null }) {
  if (!result.error) return { comments: (result.data ?? []) as WorkoutComment[], failed: false };
  return { comments: [] as WorkoutComment[], failed: !["42P01", "PGRST205"].includes(result.error.code ?? "") };
}

// Empty when the workout timer was not used, rather than showing "0 minutes".
export function minutesLabel(seconds: number | null) {
  const minutes = Math.round((seconds ?? 0) / 60);
  return minutes > 0 ? ` · ${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "";
}
