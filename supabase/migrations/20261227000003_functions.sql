-- The app talks to the database only through these functions. "security invoker" functions run under the caller's row level security;
-- "security definer" functions are the few privileged operations, each of which checks auth.uid() itself.

create function public.me() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'userId', p.id, 'displayName', p.display_name, 'locale', p.locale, 'timeZone', p.time_zone, 'isMinor', p.is_minor, 'retentionDays', p.retention_days,
    'role', (select r.role from public.account_roles r where r.user_id = p.id),
    'mfaOk', private.mfa_satisfied(),
    'relationships', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'mentorId', r.mentor_id, 'studentId', r.student_id, 'status', r.status,
        'name', coalesce((select o.display_name from public.profiles o where o.id = case when r.mentor_id = p.id then r.student_id else r.mentor_id end), ''),
        'consentedAt', r.student_consented_at, 'guardianName', r.guardian_name, 'guardianApprovedAt', r.guardian_approved_at, 'revokedAt', r.revoked_at) order by r.created_at desc)
      from public.mentor_student_relationships r), '[]'),
    'notifications', coalesce((select jsonb_agg(n.x) from (select jsonb_build_object('id', id, 'kind', kind, 'studentId', student_id, 'data', data, 'createdAt', created_at, 'readAt', read_at) x
      from public.notifications order by created_at desc limit 60) n), '[]'))
  from public.profiles p where p.id = auth.uid();
$$;

create function public.update_profile(p_display_name text, p_locale text, p_time_zone text) returns void language sql security invoker set search_path = '' as $$
  update public.profiles set display_name = btrim(p_display_name), locale = p_locale, time_zone = p_time_zone, updated_at = now() where id = auth.uid();
$$;

-- ---------------------------------------------------------------- linking
create function public.create_invitation(p_label text, p_hours integer default 72) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(12);
  v_code text := ''; v_row public.invitations;
begin
  if not (private.is_role('mentor') and private.mfa_satisfied()) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_hours not between 1 and 168 then raise exception 'invalid_expiry' using errcode = '22023'; end if;
  if (select count(*) from public.invitations where mentor_id = auth.uid() and used_at is null and revoked_at is null and expires_at > now()) >= 10 then
    raise exception 'too_many_open_invitations' using errcode = '54000'; end if;
  for i in 0..11 loop v_code := v_code || substr(v_alphabet, get_byte(v_bytes, i) % 32 + 1, 1); end loop;
  insert into public.invitations (mentor_id, label, code_hash, expires_at)
  values (auth.uid(), btrim(coalesce(p_label, '')), encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), now() + make_interval(hours => p_hours)) returning * into v_row;
  -- The plain code exists only in this response.
  return jsonb_build_object('id', v_row.id, 'code', substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4), 'expiresAt', v_row.expires_at);
end $$;
create function public.list_invitations() returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'createdAt', created_at, 'expiresAt', expires_at, 'usedAt', used_at, 'revokedAt', revoked_at) order by created_at desc), '[]')
  from public.invitations;
$$;
create function public.revoke_invitation(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.mfa_satisfied() then raise exception 'not_authorized' using errcode = '42501'; end if;
  update public.invitations set revoked_at = now() where id = p_id and mentor_id = auth.uid() and used_at is null and revoked_at is null;
end $$;

-- Wrong codes are counted, so failures return a reason instead of raising (an exception would undo the count).
create function private.find_invitation(p_code text, out o_reason text, out o_invitation public.invitations) language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_role('student') then o_reason := 'not_student'; return; end if;
  delete from public.invitation_attempts where at < now() - interval '1 day';
  if (select count(*) from public.invitation_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then o_reason := 'too_many_attempts'; return; end if;
  select * into o_invitation from public.invitations
    where code_hash = encode(sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex') for update;
  if o_invitation.id is null then insert into public.invitation_attempts (user_id) values (auth.uid()); o_reason := 'invalid_code';
  elsif o_invitation.used_at is not null or o_invitation.revoked_at is not null then o_reason := 'already_used';
  elsif o_invitation.expires_at <= now() then o_reason := 'expired';
  end if;
end $$;
revoke all on function private.find_invitation(text) from public;
create function public.preview_invitation(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare f record;
begin
  select * into f from private.find_invitation(p_code);
  if f.o_reason is not null then return jsonb_build_object('ok', false, 'reason', f.o_reason); end if;
  return jsonb_build_object('ok', true, 'mentorName', (select display_name from public.profiles where id = (f.o_invitation).mentor_id), 'expiresAt', (f.o_invitation).expires_at);
end $$;
create function public.redeem_invitation(p_code text, p_consent boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare f record; v_minor boolean; v_status text;
begin
  if p_consent is not true then return jsonb_build_object('ok', false, 'reason', 'consent_required'); end if;
  select * into f from private.find_invitation(p_code);
  if f.o_reason is not null then return jsonb_build_object('ok', false, 'reason', f.o_reason); end if;
  if exists (select 1 from public.mentor_student_relationships where mentor_id = (f.o_invitation).mentor_id and student_id = auth.uid() and status <> 'revoked') then
    return jsonb_build_object('ok', false, 'reason', 'already_linked'); end if;
  select is_minor into v_minor from public.profiles where id = auth.uid();
  v_status := case when v_minor then 'pending_guardian' else 'active' end;
  update public.invitations set used_at = now(), used_by = auth.uid() where id = (f.o_invitation).id;
  insert into public.mentor_student_relationships (mentor_id, student_id, invitation_id, status) values ((f.o_invitation).mentor_id, auth.uid(), (f.o_invitation).id, v_status);
  return jsonb_build_object('ok', true, 'status', v_status);
end $$;

create function private.verify_guardian(p_pin text) returns text language plpgsql security definer set search_path = '' as $$
declare g public.guardian_controls;
begin
  select * into g from public.guardian_controls where student_id = auth.uid() for update;
  if g.student_id is null then return 'pin_not_set'; end if;
  if g.locked_until > now() then return 'locked'; end if;
  if g.pin_hash = extensions.crypt(coalesce(p_pin, ''), g.pin_hash) then
    update public.guardian_controls set failed_attempts = 0, locked_until = null where student_id = auth.uid(); return null; end if;
  update public.guardian_controls set failed_attempts = case when failed_attempts >= 4 then 0 else failed_attempts + 1 end,
    locked_until = case when failed_attempts >= 4 then now() + interval '30 minutes' end where student_id = auth.uid();
  return 'wrong_pin';
end $$;
revoke all on function private.verify_guardian(text) from public;
create function public.guardian_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pinSet', exists (select 1 from public.guardian_controls where student_id = auth.uid()),
    'guardianName', (select guardian_name from public.guardian_controls where student_id = auth.uid()));
$$;
create function public.set_guardian_pin(p_guardian_name text, p_pin text, p_current_pin text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_reason text;
begin
  if not private.is_role('student') then return jsonb_build_object('ok', false, 'reason', 'not_student'); end if;
  if p_pin !~ '^[0-9]{6,12}$' then return jsonb_build_object('ok', false, 'reason', 'weak_pin'); end if;
  if char_length(btrim(coalesce(p_guardian_name, ''))) not between 2 and 80 then return jsonb_build_object('ok', false, 'reason', 'name_required'); end if;
  if exists (select 1 from public.guardian_controls where student_id = auth.uid()) then
    v_reason := private.verify_guardian(p_current_pin);
    if v_reason is not null then return jsonb_build_object('ok', false, 'reason', v_reason); end if;
  end if;
  insert into public.guardian_controls (student_id, guardian_name, pin_hash) values (auth.uid(), btrim(p_guardian_name), extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
  on conflict (student_id) do update set guardian_name = excluded.guardian_name, pin_hash = excluded.pin_hash, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
create function public.approve_relationship(p_id uuid, p_pin text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_reason text := private.verify_guardian(p_pin);
begin
  if v_reason is not null then return jsonb_build_object('ok', false, 'reason', v_reason); end if;
  update public.mentor_student_relationships set status = 'active', guardian_approved_at = now(),
    guardian_name = (select guardian_name from public.guardian_controls where student_id = auth.uid())
  where id = p_id and student_id = auth.uid() and status = 'pending_guardian';
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;
create function public.revoke_relationship(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.mentor_student_relationships set status = 'revoked', revoked_at = now(), revoked_by = auth.uid()
  where id = p_id and status <> 'revoked' and auth.uid() in (student_id, mentor_id);
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------- synchronization
-- Each item carries a stable client-generated id. A repeated item is acknowledged as a duplicate and changes nothing.
create function public.sync_push(p_device text, p_items jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); i jsonb; d jsonb; n integer; v_out jsonb := '[]'; v_status text; v_error text; v_ok integer := 0; v_dup integer := 0; v_bad integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then raise exception 'invalid_batch' using errcode = '22023'; end if;
  for i in select value from jsonb_array_elements(p_items) loop
    d := i -> 'data'; v_error := null;
    begin
      case i ->> 'kind'
        when 'attempt' then
          insert into public.question_attempts (id, student_id, session_id, lesson_id, question_id, pool, context, context_id, answer, expected, correctness, detail, self_verdict,
            reasoning, attempt_number, hints_used, solution_shown, active_ms, question_version, snapshot, params, tags, day, submitted_at)
          values ((d ->> 'id')::uuid, v_uid, (d ->> 'sessionId')::uuid, d ->> 'lessonId', d ->> 'questionId', d ->> 'pool', d ->> 'context', d ->> 'contextId', d ->> 'answer',
            d ->> 'expected', d ->> 'correctness', d ->> 'detail', d ->> 'selfVerdict', d ->> 'reasoning', (d ->> 'attemptNumber')::int, (d ->> 'hintsUsed')::int,
            (d ->> 'solutionShown')::boolean, (d ->> 'activeMs')::bigint, d ->> 'questionVersion', d -> 'snapshot', nullif(d -> 'params', 'null'),
            coalesce((select array_agg(x) from jsonb_array_elements_text(d -> 'tags') x), '{}'), (d ->> 'day')::date, (d ->> 'at')::timestamptz)
          on conflict (id) do nothing;
        when 'event' then
          insert into public.activity_events (id, student_id, session_id, type, lesson_id, question_id, data, day, occurred_at)
          values ((d ->> 'id')::uuid, v_uid, (d ->> 'sessionId')::uuid, d ->> 'type', d ->> 'lessonId', d ->> 'questionId', coalesce(d -> 'data', '{}'), (d ->> 'day')::date, (d ->> 'at')::timestamptz)
          on conflict (id) do nothing;
        when 'session' then
          insert into public.study_sessions as s (id, student_id, started_at, last_active_at, ended_at, day, active_ms, state, lesson_id)
          values ((d ->> 'id')::uuid, v_uid, (d ->> 'startedAt')::timestamptz, (d ->> 'lastActiveAt')::timestamptz, (d ->> 'endedAt')::timestamptz, (d ->> 'day')::date,
            (d ->> 'activeMs')::bigint, d ->> 'state', d ->> 'lessonId')
          on conflict (id) do update set last_active_at = excluded.last_active_at, ended_at = excluded.ended_at, active_ms = greatest(s.active_ms, excluded.active_ms),
            state = excluded.state, lesson_id = excluded.lesson_id, updated_at = now()
          where excluded.last_active_at >= s.last_active_at;
        when 'setting' then
          insert into public.student_settings as s (student_id, key, value, client_updated_at) values (v_uid, d ->> 'key', d -> 'value', (d ->> 'updatedAt')::timestamptz)
          on conflict (student_id, key) do update set value = excluded.value, client_updated_at = excluded.client_updated_at, updated_at = now()
          where excluded.client_updated_at > s.client_updated_at;
        when 'schedule' then
          insert into public.review_schedules as s (student_id, lesson_id, stage, kind, due_on, client_updated_at)
          values (v_uid, d ->> 'lessonId', (d ->> 'stage')::int, d ->> 'kind', (d ->> 'dueOn')::date, (d ->> 'updatedAt')::timestamptz)
          on conflict (student_id, lesson_id) do update set stage = excluded.stage, kind = excluded.kind, due_on = excluded.due_on, client_updated_at = excluded.client_updated_at
          where excluded.client_updated_at > s.client_updated_at;
        when 'evidence' then
          insert into public.mastery_evidence (id, student_id, lesson_id, kind, attempt_ids, day)
          values ((d ->> 'id')::uuid, v_uid, d ->> 'lessonId', d ->> 'kind', (select array_agg(x::uuid) from jsonb_array_elements_text(d -> 'attemptIds') x), (d ->> 'day')::date)
          on conflict do nothing;
        when 'progress' then
          insert into public.assignment_progress as s (assignment_id, student_id, completed, total, started_at, completed_at, updated_at)
          values ((d ->> 'assignmentId')::uuid, v_uid, (d ->> 'completed')::int, (d ->> 'total')::int, (d ->> 'startedAt')::timestamptz, (d ->> 'completedAt')::timestamptz, (d ->> 'updatedAt')::timestamptz)
          on conflict (assignment_id) do update set completed = least(excluded.total, greatest(s.completed, excluded.completed)), total = excluded.total, started_at = least(s.started_at, excluded.started_at),
            completed_at = coalesce(s.completed_at, excluded.completed_at), updated_at = greatest(s.updated_at, excluded.updated_at);
        when 'result' then
          insert into public.assessments (id, student_id, assignment_id, kind, lesson_ids, created_at)
          values (d ->> 'contextId', v_uid, case when d ->> 'kind' = 'assignment' then (d ->> 'contextId')::uuid end, d ->> 'kind',
            (select array_agg(x) from jsonb_array_elements_text(d -> 'lessonIds') x), (d ->> 'at')::timestamptz) on conflict (id) do nothing;
          insert into public.assessment_results (id, assessment_id, student_id, attempt_ids, correct, incorrect, pending, day, submitted_at)
          values ((d ->> 'id')::uuid, d ->> 'contextId', v_uid, coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(d -> 'attemptIds') x), '{}'),
            (d ->> 'correct')::int, (d ->> 'incorrect')::int, (d ->> 'pending')::int, (d ->> 'day')::date, (d ->> 'at')::timestamptz)
          on conflict (id) do nothing;
        when 'message' then
          insert into public.educational_messages (id, student_id, mentor_id, sender_id, kind, body, lesson_id, question_id, attempt_id, assignment_id, created_at)
          values ((d ->> 'id')::uuid, (d ->> 'studentId')::uuid, (d ->> 'mentorId')::uuid, v_uid, d ->> 'kind', d ->> 'body', d ->> 'lessonId', d ->> 'questionId',
            (d ->> 'attemptId')::uuid, (d ->> 'assignmentId')::uuid, least(now(), (d ->> 'createdAt')::timestamptz))
          on conflict (id) do nothing;
        else raise exception 'unknown_kind' using errcode = '22023';
      end case;
      get diagnostics n = row_count;
      v_status := case when n > 0 then 'accepted' else 'duplicate' end;
    exception when others then
      v_status := 'rejected'; v_error := sqlstate;
    end;
    if v_status = 'accepted' then v_ok := v_ok + 1; elsif v_status = 'duplicate' then v_dup := v_dup + 1; else v_bad := v_bad + 1; end if;
    v_out := v_out || jsonb_build_object('id', i ->> 'id', 'status', v_status, 'error', v_error);
  end loop;
  insert into public.sync_metadata as s (user_id, device_id, accepted, duplicates, rejected) values (v_uid, p_device, v_ok, v_dup, v_bad)
  on conflict (user_id, device_id) do update set last_push_at = now(), accepted = s.accepted + v_ok, duplicates = s.duplicates + v_dup, rejected = s.rejected + v_bad;
  return jsonb_build_object('results', v_out, 'serverTime', now());
end $$;

-- Incremental read used by the learner's devices and, under the same policies, by an authorized mentor.
create function public.sync_pull(p_student uuid, p_attempt_seq bigint default 0, p_event_seq bigint default 0, p_limit integer default 1000) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_limit integer := least(greatest(p_limit, 1), 1000); v_attempts jsonb; v_events jsonb; v_na integer; v_ne integer; v_sa bigint; v_se bigint;
begin
  if auth.uid() is null or not (p_student = auth.uid() or private.is_active_mentor(p_student)) then raise exception 'not_authorized' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x), '[]'), count(*), max(seq) into v_attempts, v_na, v_sa from (
    select a.seq, jsonb_build_object('id', a.id, 'sessionId', a.session_id, 'lessonId', a.lesson_id, 'questionId', a.question_id, 'pool', a.pool, 'context', a.context, 'contextId', a.context_id,
      'answer', a.answer, 'expected', a.expected, 'correctness', a.correctness, 'detail', a.detail, 'selfVerdict', a.self_verdict, 'reasoning', a.reasoning, 'attemptNumber', a.attempt_number,
      'hintsUsed', a.hints_used, 'solutionShown', a.solution_shown, 'activeMs', a.active_ms, 'at', to_char(a.submitted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'day', a.day,
      'questionVersion', a.question_version, 'snapshot', a.snapshot, 'params', a.params, 'tags', to_jsonb(a.tags)) x
    from public.question_attempts a where a.student_id = p_student and a.seq > p_attempt_seq order by a.seq limit v_limit) q;
  select coalesce(jsonb_agg(x), '[]'), count(*), max(seq) into v_events, v_ne, v_se from (
    select e.seq, jsonb_build_object('id', e.id, 'sessionId', e.session_id, 'type', e.type, 'lessonId', e.lesson_id, 'questionId', e.question_id, 'data', e.data,
      'at', to_char(e.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'day', e.day) x
    from public.activity_events e where e.student_id = p_student and e.seq > p_event_seq order by e.seq limit v_limit) q;
  return jsonb_build_object(
    'attempts', v_attempts, 'events', v_events, 'attemptSeq', coalesce(v_sa, p_attempt_seq), 'eventSeq', coalesce(v_se, p_event_seq), 'more', v_na = v_limit or v_ne = v_limit,
    'serverTime', now(), 'contentVersion', (select version from public.content_versions order by released_at desc limit 1),
    'lastSyncAt', (select max(last_push_at) from public.sync_metadata where user_id = p_student),
    'profile', (select jsonb_build_object('displayName', display_name, 'timeZone', time_zone, 'retentionDays', retention_days) from public.profiles where id = p_student),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'startedAt', started_at, 'lastActiveAt', to_char(last_active_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'endedAt', ended_at,
      'day', day, 'activeMs', active_ms, 'state', state, 'lessonId', lesson_id) order by started_at) from public.study_sessions where student_id = p_student), '[]'),
    'settings', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'value', value, 'updatedAt', to_char(client_updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) from public.student_settings where student_id = p_student), '[]'),
    'plan', (select preferences || jsonb_build_object('id', id, 'createdAt', to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'authorId', author_id, 'reason', reason)
      from public.learning_plans where student_id = p_student order by created_at desc limit 1),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'studentId', student_id, 'mentorId', mentor_id, 'type', type, 'lessonIds', to_jsonb(lesson_ids), 'questionIds', to_jsonb(question_ids),
      'difficulty', difficulty, 'estimatedMinutes', estimated_minutes, 'dueOn', due_on, 'priority', priority, 'instructions', instructions, 'feedback', feedback, 'requireReasoning', require_reasoning,
      'status', status, 'createdAt', created_at, 'updatedAt', updated_at) order by created_at desc) from public.assignments where student_id = p_student), '[]'),
    'assignmentProgress', coalesce((select jsonb_agg(jsonb_build_object('assignmentId', assignment_id, 'completed', completed, 'total', total, 'startedAt', started_at,
      'completedAt', to_char(completed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'updatedAt', updated_at)) from public.assignment_progress where student_id = p_student), '[]'),
    'results', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', a.kind, 'contextId', a.id, 'at', r.submitted_at, 'day', r.day, 'attemptIds', to_jsonb(r.attempt_ids),
      'correct', r.correct, 'incorrect', r.incorrect, 'pending', r.pending, 'lessonIds', to_jsonb(a.lesson_ids)) order by r.submitted_at)
      from public.assessment_results r join public.assessments a on a.id = r.assessment_id where r.student_id = p_student), '[]'),
    'grades', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'attemptId', attempt_id, 'mentorId', mentor_id, 'verdict', verdict, 'comment', comment, 'createdAt', created_at) order by created_at)
      from public.manual_grades where student_id = p_student), '[]'),
    'misconceptionReviews', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'attemptId', attempt_id, 'lessonId', lesson_id, 'category', category, 'verdict', verdict, 'note', note, 'createdAt', created_at) order by created_at)
      from public.misconception_records where student_id = p_student), '[]'),
    'messages', coalesce((select jsonb_agg(m.x order by m.created_at) from (select created_at, jsonb_build_object('id', id, 'studentId', student_id, 'mentorId', mentor_id, 'senderId', sender_id, 'kind', kind, 'body', body,
      'lessonId', lesson_id, 'questionId', question_id, 'attemptId', attempt_id, 'assignmentId', assignment_id, 'createdAt', created_at, 'readAt', read_at) x
      from public.educational_messages where student_id = p_student order by created_at desc limit 500) m), '[]'));
end $$;

create function public.mark_read(p_messages uuid[], p_notifications uuid[]) returns void language sql security invoker set search_path = '' as $$
  update public.educational_messages set read_at = now() where id = any (p_messages) and read_at is null and sender_id <> auth.uid();
  update public.notifications set read_at = now() where id = any (p_notifications) and read_at is null;
$$;

-- ---------------------------------------------------------------- mentor actions (row level security decides)
create function public.save_assignment(p jsonb) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := (p ->> 'id')::uuid;
begin
  update public.assignments set type = p ->> 'type', lesson_ids = array(select jsonb_array_elements_text(p -> 'lessonIds')), question_ids = array(select jsonb_array_elements_text(p -> 'questionIds')),
    difficulty = p ->> 'difficulty', estimated_minutes = (p ->> 'estimatedMinutes')::int, due_on = (p ->> 'dueOn')::date, priority = p ->> 'priority', instructions = p ->> 'instructions',
    feedback = p ->> 'feedback', require_reasoning = (p ->> 'requireReasoning')::boolean, status = p ->> 'status' where id = v_id;
  if not found then
    insert into public.assignments (id, student_id, mentor_id, type, lesson_ids, question_ids, difficulty, estimated_minutes, due_on, priority, instructions, feedback, require_reasoning, status)
    values (v_id, (p ->> 'studentId')::uuid, auth.uid(), p ->> 'type', array(select jsonb_array_elements_text(p -> 'lessonIds')), array(select jsonb_array_elements_text(p -> 'questionIds')),
      p ->> 'difficulty', (p ->> 'estimatedMinutes')::int, (p ->> 'dueOn')::date, p ->> 'priority', p ->> 'instructions', p ->> 'feedback', (p ->> 'requireReasoning')::boolean, p ->> 'status');
  end if;
  return v_id;
end $$;
create function public.save_plan(p_student uuid, p_preferences jsonb, p_reason text) returns void language sql security invoker set search_path = '' as $$
  insert into public.learning_plans (student_id, author_id, preferences, reason) values (p_student, auth.uid(), p_preferences, btrim(p_reason));
$$;
create function public.grade_attempt(p_student uuid, p_attempt uuid, p_verdict text, p_comment text) returns void language sql security invoker set search_path = '' as $$
  insert into public.manual_grades (attempt_id, student_id, mentor_id, verdict, comment) values (p_attempt, p_student, auth.uid(), p_verdict, p_comment);
$$;
create function public.review_misconception(p_student uuid, p_attempt uuid, p_lesson text, p_category text, p_verdict text, p_note text) returns void language sql security invoker set search_path = '' as $$
  insert into public.misconception_records (attempt_id, student_id, mentor_id, lesson_id, category, verdict, note) values (p_attempt, p_student, auth.uid(), p_lesson, p_category, p_verdict, p_note);
$$;
-- One aggregate row per linked learner, so the mentor's home screen never downloads whole histories.
create function public.mentor_students() returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('studentId', r.student_id, 'relationshipId', r.id, 'status', r.status, 'displayName', coalesce(p.display_name, ''),
    'lastSyncAt', (select max(m.last_push_at) from public.sync_metadata m where m.user_id = r.student_id),
    'lastActiveAt', (select max(s.last_active_at) from public.study_sessions s where s.student_id = r.student_id),
    'attempts', (select coalesce(sum(k.attempts), 0) from public.skill_progress k where k.student_id = r.student_id),
    'independentTotal', (select coalesce(sum(k.independent_total), 0) from public.skill_progress k where k.student_id = r.student_id),
    'independentCorrect', (select coalesce(sum(k.independent_correct), 0) from public.skill_progress k where k.student_id = r.student_id),
    'weekActiveMs', (select coalesce(sum(s.active_ms), 0) from public.study_sessions s where s.student_id = r.student_id and s.started_at > now() - interval '7 days')) order by r.created_at), '[]')
  from public.mentor_student_relationships r left join public.profiles p on p.id = r.student_id
  where r.mentor_id = auth.uid() and r.status <> 'revoked';
$$;

-- ---------------------------------------------------------------- privacy: export, retention, deletion
create function public.export_my_data() returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare v jsonb := jsonb_build_object('exportedAt', now(), 'account', public.me()); t text; r jsonb;
begin
  foreach t in array array['student_settings','study_sessions','activity_events','question_attempts','skill_progress','mastery_evidence','review_schedules','learning_plans','assignments',
    'assignment_progress','assessments','assessment_results','manual_grades','misconception_records','educational_messages'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x where x.student_id = $1', t) into r using auth.uid();
    v := v || jsonb_build_object(t, r);
  end loop;
  return v;
end $$;
create function public.set_retention(p_days integer) returns void language sql security invoker set search_path = '' as $$
  update public.profiles set retention_days = p_days, updated_at = now() where id = auth.uid();
$$;
create function public.delete_my_records(p_before date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a integer; e integer; s integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  delete from public.question_attempts where student_id = auth.uid() and day < p_before; get diagnostics a = row_count;
  delete from public.activity_events where student_id = auth.uid() and day < p_before; get diagnostics e = row_count;
  delete from public.study_sessions where student_id = auth.uid() and day < p_before; get diagnostics s = row_count;
  return jsonb_build_object('attempts', a, 'events', e, 'sessions', s);
end $$;
create function public.apply_my_retention() returns void language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  select retention_days into v from public.profiles where id = auth.uid();
  if v is not null then perform public.delete_my_records(((now() at time zone 'Asia/Yerevan')::date - v)); end if;
end $$;
-- Requires the password to have been entered within the last ten minutes, so an unlocked device is not enough.
create function public.delete_my_account(p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare v_last bigint;
begin
  if auth.uid() is null or not private.mfa_satisfied() then raise exception 'not_authorized' using errcode = '42501'; end if;
  select max((m ->> 'timestamp')::bigint) into v_last from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]')) m;
  if v_last is null or to_timestamp(v_last) < now() - interval '10 minutes' then raise exception 'recent_login_required' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users where id = auth.uid() and lower(email) = lower(btrim(p_email))) then raise exception 'email_mismatch' using errcode = '22023'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ---------------------------------------------------------------- nothing is callable without signing in
revoke all on all functions in schema public from public, anon;
grant execute on function public.me(), public.update_profile(text, text, text), public.create_invitation(text, integer), public.list_invitations(), public.revoke_invitation(uuid),
  public.preview_invitation(text), public.redeem_invitation(text, boolean), public.guardian_status(), public.set_guardian_pin(text, text, text), public.approve_relationship(uuid, text),
  public.revoke_relationship(uuid), public.sync_push(text, jsonb), public.sync_pull(uuid, bigint, bigint, integer), public.mark_read(uuid[], uuid[]), public.save_assignment(jsonb),
  public.save_plan(uuid, jsonb, text), public.grade_attempt(uuid, uuid, text, text), public.review_misconception(uuid, uuid, text, text, text, text), public.mentor_students(),
  public.export_my_data(), public.set_retention(integer), public.delete_my_records(date), public.apply_my_retention(), public.delete_my_account(text) to authenticated;

-- Realtime delivers a row only to subscribers whose own policies allow reading it.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.question_attempts, public.activity_events, public.study_sessions, public.assignments, public.assignment_progress,
      public.educational_messages, public.notifications, public.learning_plans, public.manual_grades, public.mentor_student_relationships;
  end if;
end $$;
