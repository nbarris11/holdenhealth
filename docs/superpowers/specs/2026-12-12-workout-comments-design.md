# Comments on personal-training workout check-ins (2026-12-12)

**Why:** Kelsey wants to respond to the notes personal-training clients leave on their workouts.

**Built:** Kelsey can comment on any check-in on a client's At-home workouts page. The client sees it under
"Notes from Kelsey on your workouts", can reply, and gets a phone notification plus an email (shared
12-hour limit with habit notes). Replies appear in the Activity tab. "0 minutes" is hidden when the timer
was not used. Class programs are out of scope.

**Approaches considered:** (a) comments on the check-in, like habit notes (chosen); (b) sending replies
through Messages, which separates the conversation from the workout.

**Release order:** 1) apply `supabase/migrations/20261212150000_workout_log_comments.sql` to the live
database and record it in `supabase_migrations.schema_migrations`; 2) push to `main` (deploys the portal).
The old code is unaffected by the migration.
