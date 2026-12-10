-- Rollback-only: Messages for class members awaiting intake review and for waived/credited members.
begin;
select set_config('test.msg.invited',gen_random_uuid()::text,true);
select set_config('test.msg.waived',gen_random_uuid()::text,true);
select set_config('test.msg.unpaid',gen_random_uuid()::text,true);
select set_config('test.msg.withdrawn',gen_random_uuid()::text,true);
select set_config('test.msg.session',gen_random_uuid()::text,true);
insert into auth.users(id,email,raw_user_meta_data) select current_setting('test.msg.'||v)::uuid,'msg-'||v||'-'||gen_random_uuid()||'@example.invalid','{"full_name":"TEST Msg"}'::jsonb from unnest(array['invited','waived','unpaid','withdrawn']) v;
insert into public.profiles(id,full_name) select current_setting('test.msg.'||v)::uuid,'TEST Msg '||v from unnest(array['invited','waived','unpaid','withdrawn']) v on conflict(id) do update set full_name=excluded.full_name;
insert into public.sessions(id,name,slug,starts_on,ends_on,status,address_line,capacity,new_member_price_cents) values(current_setting('test.msg.session')::uuid,'TEST Msg program','test-msg-'||gen_random_uuid(),current_date-5,current_date+20,'active','TEST only',20,10000);
insert into public.enrollments(session_id,member_id,status) values
 (current_setting('test.msg.session')::uuid,current_setting('test.msg.invited')::uuid,'invited'),
 (current_setting('test.msg.session')::uuid,current_setting('test.msg.waived')::uuid,'active'),
 (current_setting('test.msg.session')::uuid,current_setting('test.msg.unpaid')::uuid,'invited'),
 (current_setting('test.msg.session')::uuid,current_setting('test.msg.withdrawn')::uuid,'withdrawn');
insert into public.payment_records(enrollment_id,status,amount_cents)
 select e.id, case e.member_id when current_setting('test.msg.waived')::uuid then 'waived' when current_setting('test.msg.unpaid')::uuid then 'pending' else 'paid' end::public.payment_status,
 case e.member_id when current_setting('test.msg.waived')::uuid then 0 else 10000 end
 from public.enrollments e where e.session_id=current_setting('test.msg.session')::uuid;
select set_config('test.msg.group',(select id::text from public.chat_conversations where session_id=current_setting('test.msg.session')::uuid),true);

set local role authenticated;
-- Invited (awaiting intake review) and paid: full Messages access, can post in the program room.
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.msg.invited'),'role','authenticated')::text,true);
do $$ begin
 if not public.chat_has_access() then raise exception 'Invited paid member has no Messages'; end if;
 if not exists(select 1 from public.chat_inbox() where id=current_setting('test.msg.group')::uuid and can_write) then raise exception 'Invited paid member cannot post in program room'; end if;
end $$;
insert into public.chat_messages(conversation_id,sender_id,client_id,body) values(current_setting('test.msg.group')::uuid,auth.uid(),gen_random_uuid(),'TEST invited hello');
-- Active with a waived $0 payment: Messages too.
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.msg.waived'),'role','authenticated')::text,true);
do $$ begin
 if not public.chat_has_access() then raise exception 'Waived member has no Messages'; end if;
 if not exists(select 1 from public.chat_inbox() where id=current_setting('test.msg.group')::uuid and can_write) then raise exception 'Waived member cannot post in program room'; end if;
end $$;
-- Payment pending, or withdrawn: still no access.
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.msg.unpaid'),'role','authenticated')::text,true);
do $$ begin
 if public.chat_has_access() or exists(select 1 from public.chat_inbox()) then raise exception 'Unpaid member has Messages'; end if;
 begin
 insert into public.chat_messages(conversation_id,sender_id,client_id,body) values(current_setting('test.msg.group')::uuid,auth.uid(),gen_random_uuid(),'Forbidden');
 raise exception 'Unpaid member can post'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.msg.withdrawn'),'role','authenticated')::text,true);
do $$ begin
 if public.chat_has_access() or exists(select 1 from public.chat_inbox()) then raise exception 'Withdrawn member has Messages'; end if;
end $$;
reset role;
set local role service_role;
do $$ declare ids uuid[] := array[current_setting('test.msg.invited')::uuid,current_setting('test.msg.waived')::uuid,current_setting('test.msg.unpaid')::uuid,current_setting('test.msg.withdrawn')::uuid];
begin
 if (select count(*) from public.chat_eligible_members(ids)) <> 2 then raise exception 'Push eligibility should be exactly the invited and waived members'; end if;
end $$;
reset role;
rollback;
