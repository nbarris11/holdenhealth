-- Members stay "invited" until Kelsey reviews their intake, but they RSVP for classes from day one.
-- Booking previously required an "active" enrollment, so new and returning members awaiting review
-- saw the class calendar with no way to save a spot. Habit checkmarks already allow invited members.
-- Private Zoom links stay limited to active (reviewed) members.
drop policy if exists "attendance_member_insert" on public.attendance_selections;
create policy "attendance_member_insert" on public.attendance_selections for insert to authenticated
with check ((select private.is_admin()) or exists (
  select 1 from public.enrollments e join public.class_meetings m on m.session_id = e.session_id
  where e.id = attendance_selections.enrollment_id
    and m.id = attendance_selections.meeting_id
    and e.member_id = (select auth.uid()) and e.status in ('invited', 'active')
));

drop policy if exists "attendance_member_delete" on public.attendance_selections;
create policy "attendance_member_delete" on public.attendance_selections for delete to authenticated
using ((select private.is_admin()) or exists (
  select 1 from public.enrollments e where e.id = attendance_selections.enrollment_id
  and e.member_id = (select auth.uid()) and e.status in ('invited', 'active')
));
