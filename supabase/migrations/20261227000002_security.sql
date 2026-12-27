-- Authorization. Decisions use only auth.uid() and tables the client cannot write; user metadata is never trusted.

-- ---------------------------------------------------------------- helpers (not reachable through the API)
-- A mentor who enrolled a second factor must have used it in this session.
create function private.mfa_satisfied() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
create function private.is_role(p_role text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_roles r where r.user_id = auth.uid() and r.role = p_role);
$$;
create function private.is_active_mentor(p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_role('mentor') and private.mfa_satisfied() and exists (
    select 1 from public.mentor_student_relationships r
    where r.mentor_id = auth.uid() and r.student_id = p_student and r.status = 'active');
$$;
-- Evaluated once per query, so reading a long history does not repeat the authorization lookup for every row.
create function private.my_students() returns setof uuid language sql stable security definer set search_path = '' as $$
  select r.student_id from public.mentor_student_relationships r
  where r.mentor_id = auth.uid() and r.status = 'active' and private.is_role('mentor') and private.mfa_satisfied();
$$;
create function private.has_active_mentor(p_mentor uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mentor_student_relationships r
    where r.student_id = auth.uid() and r.mentor_id = p_mentor and r.status = 'active');
$$;
create function private.is_linked(p_other uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mentor_student_relationships r where r.status <> 'revoked'
    and ((r.student_id = auth.uid() and r.mentor_id = p_other)
      or (r.mentor_id = auth.uid() and r.student_id = p_other and private.mfa_satisfied())));
$$;
create function private.attempt_belongs(p_attempt uuid, p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.question_attempts a where a.id = p_attempt and a.student_id = p_student);
$$;
create function private.assignment_belongs(p_assignment uuid, p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments a where a.id = p_assignment and a.student_id = p_student);
$$;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.mfa_satisfied(), private.is_role(text), private.is_active_mentor(uuid), private.my_students(), private.has_active_mentor(uuid),
  private.is_linked(uuid), private.attempt_belongs(uuid, uuid), private.assignment_belongs(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- new accounts are always students
create function private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.account_roles (user_id, role) values (new.id, 'student') on conflict do nothing;
  return new;
end $$;
create trigger math_hq_new_user after insert on auth.users for each row execute function private.handle_new_user();
insert into public.profiles (id) select id from auth.users on conflict do nothing;
insert into public.account_roles (user_id) select id from auth.users on conflict do nothing;

-- Owner-only administration, run from the Supabase SQL editor. Clients have no privilege on these.
create function private.make_mentor(p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then raise exception 'No account with this email. Create it under Authentication > Users first.'; end if;
  if exists (select 1 from public.question_attempts where student_id = v_id) then raise exception 'This account already has learning records and cannot become a mentor.'; end if;
  update public.account_roles set role = 'mentor', granted_at = now() where user_id = v_id;
  update public.profiles set is_minor = false where id = v_id;
  return 'mentor role granted';
end $$;
create function private.set_minor(p_email text, p_is_minor boolean) returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set is_minor = p_is_minor where id = (select id from auth.users where lower(email) = lower(btrim(p_email)));
  if not found then raise exception 'No account with this email.'; end if;
  return 'updated';
end $$;
create function private.reset_guardian_pin(p_email text) returns text language plpgsql security definer set search_path = '' as $$
begin
  delete from public.guardian_controls where student_id = (select id from auth.users where lower(email) = lower(btrim(p_email)));
  return 'guardian PIN cleared';
end $$;
revoke all on function private.handle_new_user(), private.make_mentor(text), private.set_minor(text, boolean), private.reset_guardian_pin(text) from public;

-- ---------------------------------------------------------------- history is immutable
create function private.reject_change() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'historical records are immutable' using errcode = '42501';
end $$;
create trigger attempts_immutable before update on public.question_attempts for each row execute function private.reject_change();
create trigger events_immutable before update on public.activity_events for each row execute function private.reject_change();
create trigger results_immutable before update on public.assessment_results for each row execute function private.reject_change();

-- Server-side aggregates for fast overviews.
create function private.count_attempt() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_assisted boolean := new.hints_used > 0 or new.solution_shown or new.attempt_number > 1;
  v_independent boolean;
begin
  v_independent := new.pool in ('mastery', 'review') and new.context <> 'refresh' and not v_assisted and new.correctness in ('correct', 'incorrect')
    and not exists (select 1 from public.question_attempts a where a.student_id = new.student_id and a.question_id = new.question_id and a.id <> new.id);
  insert into public.skill_progress as s (student_id, lesson_id, attempts, correct, incorrect, assisted, independent_total, independent_correct, active_ms, first_at, last_at)
  values (new.student_id, new.lesson_id, 1, (new.correctness = 'correct')::int, (new.correctness = 'incorrect')::int, v_assisted::int,
    v_independent::int, (v_independent and new.correctness = 'correct')::int, new.active_ms, new.submitted_at, new.submitted_at)
  on conflict (student_id, lesson_id) do update set
    attempts = s.attempts + 1, correct = s.correct + excluded.correct, incorrect = s.incorrect + excluded.incorrect, assisted = s.assisted + excluded.assisted,
    independent_total = s.independent_total + excluded.independent_total, independent_correct = s.independent_correct + excluded.independent_correct,
    active_ms = s.active_ms + excluded.active_ms, first_at = least(s.first_at, excluded.first_at), last_at = greatest(s.last_at, excluded.last_at);
  return null;
end $$;
create trigger attempts_count after insert on public.question_attempts for each row execute function private.count_attempt();

-- A mastery claim must be backed by the learner's own unaided, automatically checked attempts.
create function private.check_evidence() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_total integer; v_correct integer;
begin
  select count(*), count(*) filter (where a.correctness = 'correct') into v_total, v_correct
  from public.question_attempts a
  where a.id = any (new.attempt_ids) and a.student_id = new.student_id and a.lesson_id = new.lesson_id
    and a.hints_used = 0 and not a.solution_shown and a.attempt_number = 1 and a.context <> 'refresh' and a.correctness in ('correct', 'incorrect')
    and a.pool = case new.kind when 'proficient' then 'mastery' else 'review' end;
  if v_total <> cardinality(new.attempt_ids)
    or (new.kind = 'proficient' and (v_total < 6 or v_correct < 0.9 * v_total))
    or (new.kind = 'retained' and (v_total < 3 or v_correct <> v_total)) then
    raise exception 'evidence does not support this claim' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger evidence_checked before insert on public.mastery_evidence for each row execute function private.check_evidence();

-- An assignment keeps its owner, student and creation time for ever.
create function private.guard_assignment() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.student_id <> old.student_id or new.mentor_id is distinct from old.mentor_id and new.mentor_id is not null or new.created_at <> old.created_at or new.id <> old.id then
    raise exception 'assignment ownership cannot change' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger assignments_guard before update on public.assignments for each row execute function private.guard_assignment();

-- ---------------------------------------------------------------- notifications are created only by the server
create function private.notify(p_user uuid, p_student uuid, p_kind text, p_data jsonb) returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, student_id, kind, data) values (p_user, p_student, p_kind, p_data);
$$;
revoke all on function private.notify(uuid, uuid, text, jsonb) from public;
create function private.on_assignment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform private.notify(new.student_id, new.student_id, 'assignment-new', jsonb_build_object('assignmentId', new.id, 'type', new.type));
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then perform private.notify(new.student_id, new.student_id, 'assignment-cancelled', jsonb_build_object('assignmentId', new.id));
  elsif new.feedback <> old.feedback and new.feedback <> '' then perform private.notify(new.student_id, new.student_id, 'assignment-feedback', jsonb_build_object('assignmentId', new.id));
  elsif new.status = 'active' and new.mentor_id is not distinct from old.mentor_id then perform private.notify(new.student_id, new.student_id, 'assignment-changed', jsonb_build_object('assignmentId', new.id));
  end if;
  return null;
end $$;
create trigger assignments_notify after insert or update on public.assignments for each row execute function private.on_assignment();
create function private.on_progress() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_mentor uuid;
begin
  if new.completed_at is not null and (tg_op = 'INSERT' or old.completed_at is null) then
    select mentor_id into v_mentor from public.assignments where id = new.assignment_id;
    if v_mentor is not null then perform private.notify(v_mentor, new.student_id, 'assignment-completed', jsonb_build_object('assignmentId', new.assignment_id)); end if;
  end if;
  return null;
end $$;
create trigger progress_notify after insert or update on public.assignment_progress for each row execute function private.on_progress();
create function private.on_plan() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(new.student_id, new.student_id, 'plan-changed', jsonb_build_object('planId', new.id, 'reason', new.reason));
  return null;
end $$;
create trigger plans_notify after insert on public.learning_plans for each row execute function private.on_plan();
create function private.on_message() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(case when new.sender_id = new.student_id then new.mentor_id else new.student_id end, new.student_id,
    case when new.sender_id = new.student_id and new.kind <> 'text' then 'help-requested' else 'message' end, jsonb_build_object('messageId', new.id, 'kind', new.kind, 'lessonId', new.lesson_id));
  return null;
end $$;
create trigger messages_notify after insert on public.educational_messages for each row execute function private.on_message();
create function private.on_grade() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(new.student_id, new.student_id, 'graded', jsonb_build_object('attemptId', new.attempt_id, 'verdict', new.verdict));
  return null;
end $$;
create trigger grades_notify after insert on public.manual_grades for each row execute function private.on_grade();
create function private.on_relationship() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    perform private.notify(new.mentor_id, new.student_id, 'link-active', '{}'); perform private.notify(new.student_id, new.student_id, 'link-active', '{}');
  elsif tg_op = 'UPDATE' and new.status = 'revoked' and old.status <> 'revoked' then
    perform private.notify(new.mentor_id, null, 'link-revoked', '{}'); perform private.notify(new.student_id, new.student_id, 'link-revoked', '{}');
  end if;
  return null;
end $$;
create trigger relationships_notify after insert or update on public.mentor_student_relationships for each row execute function private.on_relationship();

-- ---------------------------------------------------------------- row level security: deny by default
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in (
    'profiles','account_roles','guardian_controls','invitations','invitation_attempts','mentor_student_relationships','content_versions','student_settings',
    'study_sessions','activity_events','question_attempts','skill_progress','mastery_evidence','review_schedules','learning_plans','assignments',
    'assignment_progress','assessments','assessment_results','manual_grades','misconception_records','educational_messages','notifications','sync_metadata')
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

grant select on public.profiles, public.account_roles, public.mentor_student_relationships, public.content_versions, public.student_settings, public.study_sessions,
  public.activity_events, public.question_attempts, public.skill_progress, public.mastery_evidence, public.review_schedules, public.learning_plans, public.assignments,
  public.assignment_progress, public.assessments, public.assessment_results, public.manual_grades, public.misconception_records, public.educational_messages,
  public.notifications, public.sync_metadata to authenticated;
-- The code hash is never readable, not even by the mentor who created the invitation.
grant select (id, mentor_id, label, created_at, expires_at, used_at, revoked_at) on public.invitations to authenticated;
grant update (display_name, locale, time_zone, retention_days, updated_at) on public.profiles to authenticated;
grant insert on public.activity_events, public.question_attempts, public.mastery_evidence, public.assessments, public.assessment_results, public.educational_messages to authenticated;
grant insert, update on public.student_settings, public.study_sessions, public.review_schedules, public.assignment_progress, public.sync_metadata to authenticated;
grant insert on public.learning_plans, public.assignments, public.manual_grades, public.misconception_records to authenticated;
grant update (type, lesson_ids, question_ids, difficulty, estimated_minutes, due_on, priority, instructions, feedback, require_reasoning, status) on public.assignments to authenticated;
grant update (read_at) on public.educational_messages, public.notifications to authenticated;

create policy "own or linked profile" on public.profiles for select to authenticated using (id = (select auth.uid()) or private.is_linked(id));
create policy "edit own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own role" on public.account_roles for select to authenticated using (user_id = (select auth.uid()));
create policy "own invitations" on public.invitations for select to authenticated using (mentor_id = (select auth.uid()) and private.is_role('mentor') and private.mfa_satisfied());
create policy "own relationships" on public.mentor_student_relationships for select to authenticated
  using (student_id = (select auth.uid()) or (mentor_id = (select auth.uid()) and private.mfa_satisfied()));
create policy "content versions" on public.content_versions for select to authenticated using (true);

-- The same read rule for every learning record: the learner, or a mentor with an active link.
do $$ declare t text; begin
  foreach t in array array['study_sessions','activity_events','question_attempts','skill_progress','mastery_evidence','review_schedules',
    'learning_plans','assignments','assignment_progress','assessments','assessment_results','manual_grades','misconception_records'] loop
    execute format('create policy "learner or active mentor reads" on public.%I for select to authenticated using (student_id = (select auth.uid()) or student_id in (select private.my_students()))', t);
  end loop;
  -- Learners write their own records only; a mentor account has no learning records of its own.
  foreach t in array array['student_settings','study_sessions','activity_events','question_attempts','review_schedules','mastery_evidence'] loop
    execute format('create policy "learner adds own" on public.%I for insert to authenticated with check (student_id = (select auth.uid()) and private.is_role(''student''))', t);
  end loop;
  foreach t in array array['student_settings','study_sessions','review_schedules','assignment_progress'] loop
    execute format('create policy "learner updates own" on public.%I for update to authenticated using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()))', t);
  end loop;
end $$;
-- Personal notebook text stays with the learner; a mentor sees preferences and bookmarks only.
create policy "learner reads all, mentor reads preferences" on public.student_settings for select to authenticated
  using (student_id = (select auth.uid()) or (key not like 'note:%' and student_id in (select private.my_students())));
create policy "learner reports own assignment" on public.assignment_progress for insert to authenticated
  with check (student_id = (select auth.uid()) and private.assignment_belongs(assignment_id, (select auth.uid())));
create policy "learner adds own assessment" on public.assessments for insert to authenticated
  with check (student_id = (select auth.uid()) and private.is_role('student') and (assignment_id is null or private.assignment_belongs(assignment_id, (select auth.uid()))));
create policy "learner adds own result" on public.assessment_results for insert to authenticated
  with check (student_id = (select auth.uid()) and exists (select 1 from public.assessments a where a.id = assessment_id and a.student_id = (select auth.uid())));

create policy "active mentor plans" on public.learning_plans for insert to authenticated with check (author_id = (select auth.uid()) and private.is_active_mentor(student_id));
create policy "active mentor assigns" on public.assignments for insert to authenticated with check (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id));
create policy "active mentor edits own assignment" on public.assignments for update to authenticated
  using (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id)) with check (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id));
create policy "active mentor grades" on public.manual_grades for insert to authenticated
  with check (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id) and private.attempt_belongs(attempt_id, student_id));
create policy "active mentor classifies" on public.misconception_records for insert to authenticated
  with check (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id) and private.attempt_belongs(attempt_id, student_id));

create policy "thread members read" on public.educational_messages for select to authenticated
  using (student_id = (select auth.uid()) or (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id)));
create policy "thread members write" on public.educational_messages for insert to authenticated with check (
  sender_id = (select auth.uid()) and read_at is null
  and ((student_id = (select auth.uid()) and private.has_active_mentor(mentor_id)) or (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id)))
  and (attempt_id is null or private.attempt_belongs(attempt_id, student_id)) and (assignment_id is null or private.assignment_belongs(assignment_id, student_id)));
create policy "recipient marks read" on public.educational_messages for update to authenticated
  using (sender_id <> (select auth.uid()) and (student_id = (select auth.uid()) or (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id))));
create policy "own notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "mark own notifications" on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "sync state readers" on public.sync_metadata for select to authenticated using (user_id = (select auth.uid()) or private.is_active_mentor(user_id));
create policy "sync state own insert" on public.sync_metadata for insert to authenticated with check (user_id = (select auth.uid()));
create policy "sync state own update" on public.sync_metadata for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
