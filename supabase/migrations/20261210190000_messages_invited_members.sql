-- Messages for every enrolled class member, not only those Kelsey has already activated.
-- Members stay "invited" until Kelsey reviews their intake, so they could not see or post in their
-- current program's group chat. Members whose payment was waived or credited ($0) never had Messages.
-- A class member now counts once enrolled (invited, active or completed) with a paid, waived or credited
-- payment. Pending or refunded payments, withdrawn enrollments and free challenges still give no access.
create or replace function private.chat_paid_member(uid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select uid is not null and (
 exists(select 1 from public.enrollments e join public.payment_records p on p.enrollment_id=e.id where e.member_id=uid and e.status::text in ('invited','active','completed') and p.status::text in ('paid','waived','credited'))
 or exists(select 1 from public.coaching_relationships r where r.member_id=uid and r.status='active')
 );
$$;
create or replace function private.chat_can_read(cid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
 select 1 from public.chat_conversations c where c.id=cid and c.challenge_id is null and (
 private.is_admin()
 or (c.member_id=auth.uid() and private.chat_paid_member(auth.uid()))
 or exists(select 1 from public.enrollments e join public.payment_records p on p.enrollment_id=e.id where e.session_id=c.session_id and e.member_id=auth.uid() and e.status::text in ('invited','active','completed') and p.status::text in ('paid','waived','credited'))
 ));
$$;
create or replace function private.chat_can_write(cid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.chat_can_read(cid) and exists (
 select 1 from public.chat_conversations c where c.id=cid and not c.closed and c.challenge_id is null and (
 (c.member_id is not null and private.chat_paid_member(c.member_id))
 or exists(select 1 from public.sessions s where s.id=c.session_id and s.ends_on >= (now() at time zone 'America/Detroit')::date and s.status::text in ('enrolling','full','active') and (private.is_admin() or exists(select 1 from public.enrollments e where e.session_id=s.id and e.member_id=auth.uid() and e.status::text in ('invited','active'))))
 ));
$$;
