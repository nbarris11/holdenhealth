-- Synthetic fixtures only. Run as postgres; everything is rolled back.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('74100000-0000-4000-8000-000000000001','qa-workout-comment-a@example.invalid','{"full_name":"TEST Workout A"}'),
 ('74100000-0000-4000-8000-000000000002','qa-workout-comment-b@example.invalid','{"full_name":"TEST Workout B"}'),
 ('74100000-0000-4000-8000-000000000003','qa-workout-comment-coach@example.invalid','{"full_name":"TEST Workout Coach"}');
insert into public.staff_roles(user_id,role) values('74100000-0000-4000-8000-000000000003','admin');
insert into public.coaching_relationships(id,member_id,coach_id,service_mode,status,starts_on) values
 ('74200000-0000-4000-8000-000000000001','74100000-0000-4000-8000-000000000001','74100000-0000-4000-8000-000000000003','online','active',(now() at time zone 'America/Detroit')::date),
 ('74200000-0000-4000-8000-000000000002','74100000-0000-4000-8000-000000000002','74100000-0000-4000-8000-000000000003','online','active',(now() at time zone 'America/Detroit')::date);
insert into public.challenge_workouts(id,relationship_id,title,minutes,plan,publish_on,published) values
 ('74300000-0000-4000-8000-000000000001','74200000-0000-4000-8000-000000000001','Total Body',20,'Test plan',(now() at time zone 'America/Detroit')::date,true),
 ('74300000-0000-4000-8000-000000000002','74200000-0000-4000-8000-000000000002','Total Body',20,'Test plan',(now() at time zone 'America/Detroit')::date,true);

set local role authenticated;
select set_config('request.jwt.claim.sub','74100000-0000-4000-8000-000000000001',true);
insert into public.challenge_workout_logs(id,relationship_id,workout_id,status,note) values('74400000-0000-4000-8000-000000000001','74200000-0000-4000-8000-000000000001','74300000-0000-4000-8000-000000000001','completed','Lunges were hard');
-- A member cannot start a conversation on their own check-in.
do $$ begin
 begin insert into public.workout_log_comments(log_id,body) values('74400000-0000-4000-8000-000000000001','Starting it myself'); raise exception 'Member started a thread'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','74100000-0000-4000-8000-000000000002',true);
insert into public.challenge_workout_logs(id,relationship_id,workout_id,status) values('74400000-0000-4000-8000-000000000002','74200000-0000-4000-8000-000000000002','74300000-0000-4000-8000-000000000002','completed');

-- Coach comments on both; author is set by the server and the body is trimmed.
select set_config('request.jwt.claim.sub','74100000-0000-4000-8000-000000000003',true);
insert into public.workout_log_comments(id,log_id,author_id,body) values
 ('74500000-0000-4000-8000-000000000001','74400000-0000-4000-8000-000000000001','74100000-0000-4000-8000-000000000001','  Great work!  '),
 ('74500000-0000-4000-8000-000000000002','74400000-0000-4000-8000-000000000002',default,'Nice job.');
do $$ begin
 if (select author_id from public.workout_log_comments where id='74500000-0000-4000-8000-000000000001')<>'74100000-0000-4000-8000-000000000003' then raise exception 'author not set to caller'; end if;
 if (select body from public.workout_log_comments where id='74500000-0000-4000-8000-000000000001')<>'Great work!' then raise exception 'body not trimmed'; end if;
 begin insert into public.workout_log_comments(log_id,body) values('74400000-0000-4000-8000-000000000001','   '); raise exception 'Blank body accepted'; exception when check_violation then null; end;
 begin insert into public.workout_log_comments(log_id,body) values('74400000-0000-4000-8000-000000000001',repeat('x',1001)); raise exception 'Long body accepted'; exception when check_violation then null; end;
 begin insert into public.workout_log_comments(log_id,body) values('74400000-0000-4000-8000-00000000ffff','Nothing there'); raise exception 'Unknown check-in accepted'; exception when raise_exception then if sqlerrm='Unknown check-in accepted' then raise; end if; end;
end $$;

-- Owner reads only their thread, replies, and marks the coach comment read.
select set_config('request.jwt.claim.sub','74100000-0000-4000-8000-000000000001',true);
insert into public.workout_log_comments(id,log_id,body) values('74500000-0000-4000-8000-000000000003','74400000-0000-4000-8000-000000000001','Thanks Kelsey!');
select public.mark_workout_comments_read(array['74400000-0000-4000-8000-000000000001','74400000-0000-4000-8000-000000000002']::uuid[]);
do $$ declare n integer; begin
 if (select count(*) from public.workout_log_comments)<>2 then raise exception 'Owner should see exactly own thread'; end if;
 if (select member_read_at from public.workout_log_comments where id='74500000-0000-4000-8000-000000000001') is null then raise exception 'Coach comment not marked read'; end if;
 if (select member_read_at from public.workout_log_comments where id='74500000-0000-4000-8000-000000000003') is not null then raise exception 'Own reply marked read'; end if;
 begin update public.workout_log_comments set body='edited'; raise exception 'Member edited comments'; exception when insufficient_privilege then null; end;
 begin delete from public.workout_log_comments; raise exception 'Member deleted comments'; exception when insufficient_privilege then null; end;
end $$;

-- Another member sees only their own thread and cannot reply on someone else's.
select set_config('request.jwt.claim.sub','74100000-0000-4000-8000-000000000002',true);
do $$ begin
 if (select count(*) from public.workout_log_comments)<>1 then raise exception 'Other member sees wrong comments'; end if;
 begin insert into public.workout_log_comments(log_id,body) values('74400000-0000-4000-8000-000000000001','Intruder'); raise exception 'Other member replied'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select member_read_at from public.workout_log_comments where id='74500000-0000-4000-8000-000000000002') is not null then raise exception 'Non-owner marked comments read'; end if;
 if (select count(*) from public.coach_activity where kind='workout_comment_reply' and member_id='74100000-0000-4000-8000-000000000001' and href='/admin/training/workouts/74200000-0000-4000-8000-000000000001#check-ins')<>1 then raise exception 'Reply activity missing'; end if;
 if (select count(*) from public.coach_activity where kind='workout_comment_reply')<>1 then raise exception 'Coach comment created activity'; end if;
 if exists(select 1 from public.coach_activity_deliveries d join public.coach_activity a on a.id=d.activity_id where a.kind='workout_comment_reply') then raise exception 'Reply created an email delivery'; end if;
end $$;

set local role anon;
do $$ begin
 begin perform 1 from public.workout_log_comments; raise exception 'Anonymous access'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: workout comments ownership, replies, read state, activity and anonymous denial' as verification;
