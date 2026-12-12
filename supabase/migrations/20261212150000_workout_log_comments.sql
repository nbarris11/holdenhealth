-- Coach comments on one personal-training workout check-in, with member replies.
-- Additive only: no existing table data or policies change.
create table public.workout_log_comments (
 id uuid primary key default gen_random_uuid(),
 log_id uuid not null references public.challenge_workout_logs(id) on delete cascade,
 author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 body text not null check(length(btrim(body)) between 1 and 1000),
 member_read_at timestamptz,
 created_at timestamptz not null default now());
create index workout_log_comments_log_idx on public.workout_log_comments(log_id,created_at);
create index workout_log_comments_author_idx on public.workout_log_comments(author_id);

-- Null for class and challenge check-ins: comments are personal training only.
create function private.workout_log_member(p_log_id uuid) returns uuid language sql stable security definer set search_path='' as $$
 select r.member_id from public.challenge_workout_logs l join public.coaching_relationships r on r.id=l.relationship_id where l.id=p_log_id;
$$;
revoke all on function private.workout_log_member(uuid) from public,anon;
grant execute on function private.workout_log_member(uuid) to authenticated;

create function private.validate_workout_comment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if private.workout_log_member(new.log_id) is null then raise exception 'Invalid workout comment'; end if;
 new.author_id:=auth.uid();
 new.body:=btrim(new.body);
 new.member_read_at:=null;
 return new;
end $$;
revoke all on function private.validate_workout_comment() from public,anon,authenticated;
create trigger validate_workout_comment_before_insert before insert on public.workout_log_comments for each row execute function private.validate_workout_comment();

alter table public.workout_log_comments enable row level security;
revoke all on public.workout_log_comments from anon,authenticated;
grant select,insert on public.workout_log_comments to authenticated;
grant all on public.workout_log_comments to service_role;
create policy workout_log_comments_read on public.workout_log_comments for select to authenticated using (
 (select private.is_admin()) or private.workout_log_member(log_id)=(select auth.uid()));
create policy workout_log_comments_coach_insert on public.workout_log_comments for insert to authenticated with check (
 (select private.is_admin()) and author_id=(select auth.uid()));
-- Members reply only where Kelsey commented first.
-- Definer helper avoids the policy reading its own table (RLS recursion).
create function private.workout_thread_started(p_log_id uuid,p_member uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.workout_log_comments c where c.log_id=p_log_id and c.author_id<>p_member);
$$;
revoke all on function private.workout_thread_started(uuid,uuid) from public,anon;
grant execute on function private.workout_thread_started(uuid,uuid) to authenticated;
create policy workout_log_comments_member_reply on public.workout_log_comments for insert to authenticated with check (
 author_id=(select auth.uid()) and private.workout_log_member(log_id)=(select auth.uid())
 and private.workout_thread_started(log_id,(select auth.uid())));

create function public.mark_workout_comments_read(p_log_ids uuid[]) returns void language sql security definer set search_path='' as $$
 update public.workout_log_comments set member_read_at=now()
 where log_id=any(p_log_ids) and member_read_at is null and author_id<>auth.uid()
  and private.workout_log_member(log_id)=auth.uid();
$$;
revoke all on function public.mark_workout_comments_read(uuid[]) from public,anon;
grant execute on function public.mark_workout_comments_read(uuid[]) to authenticated;

-- Member replies appear in the coach activity feed. No email deliveries are created.
alter table public.coach_activity drop constraint coach_activity_kind_check;
alter table public.coach_activity add constraint coach_activity_kind_check check(kind in ('habits_chosen','habits_edited','workout_completed','habit_comment_reply','workout_comment_reply'));
create function private.record_workout_comment_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare relationship uuid; member uuid;
begin
 select r.id,r.member_id into relationship,member from public.challenge_workout_logs l
  join public.coaching_relationships r on r.id=l.relationship_id where l.id=new.log_id;
 if member is null or new.author_id<>member then return new; end if;
 insert into public.coach_activity(member_id,kind,source_key,href)
 values(member,'workout_comment_reply','workout-comment:'||new.id,'/admin/training/workouts/'||relationship||'#check-ins') on conflict(source_key) do nothing;
 return new;
end $$;
revoke all on function private.record_workout_comment_activity() from public,anon,authenticated;
create trigger record_workout_comment_activity after insert on public.workout_log_comments for each row execute function private.record_workout_comment_activity();
