-- Links between a mentor and a student are made by the project owner, in the database. There are no invitation codes and no
-- guardian PIN: the functions behind them can no longer be called by anyone who signs in. Their tables stay, unused.
revoke all on function public.create_invitation(text, integer), public.list_invitations(), public.revoke_invitation(uuid), public.preview_invitation(text),
  public.redeem_invitation(text, boolean), public.guardian_status(), public.set_guardian_pin(text, text, text), public.approve_relationship(uuid, text) from public, anon, authenticated;

-- A link made by the owner records no consent date, because the student did not press anything.
alter table public.mentor_student_relationships alter column student_consented_at drop not null;

create function private.link_mentor(p_mentor_email text, p_student_email text) returns text language plpgsql security definer set search_path = '' as $$
declare v_mentor uuid; v_student uuid;
begin
  select u.id into v_mentor from auth.users u join public.account_roles r on r.user_id = u.id and r.role = 'mentor' where lower(u.email) = lower(btrim(p_mentor_email));
  if v_mentor is null then raise exception 'No mentor account with this email. Run private.make_mentor first.'; end if;
  select u.id into v_student from auth.users u join public.account_roles r on r.user_id = u.id and r.role = 'student' where lower(u.email) = lower(btrim(p_student_email));
  if v_student is null then raise exception 'No student account with this email.'; end if;
  update public.mentor_student_relationships set status = 'active' where mentor_id = v_mentor and student_id = v_student and status = 'pending_guardian';
  if found then return 'linked'; end if;
  if exists (select 1 from public.mentor_student_relationships where mentor_id = v_mentor and student_id = v_student and status = 'active') then return 'already linked'; end if;
  insert into public.mentor_student_relationships (mentor_id, student_id, status, student_consented_at) values (v_mentor, v_student, 'active', null);
  return 'linked';
end $$;
revoke all on function private.link_mentor(text, text) from public, anon, authenticated;

-- The page the student has open, so that a linked mentor can see the app as the student sees it. One row that is overwritten, no history.
-- The existing policies apply: the student writes it, and only the student and linked mentors read it.
alter table public.student_settings drop constraint student_settings_key_check;
alter table public.student_settings add constraint student_settings_key_check check (key ~ '^(settings|place|note:[a-z0-9-]{1,40}|bookmark:[a-z0-9-]{1,40})$');
alter publication supabase_realtime add table public.student_settings;
