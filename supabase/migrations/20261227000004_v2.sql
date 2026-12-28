-- Version 2: independent checks may use unused review questions, delayed reviews may use unused diagnostic questions,
-- and a learner may attach one scratchpad drawing to a help request. Existing rows are not changed.

create or replace function private.count_attempt() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_assisted boolean := new.hints_used > 0 or new.solution_shown or new.attempt_number > 1;
  v_independent boolean;
begin
  v_independent := (new.pool in ('mastery', 'review') or (new.pool = 'diagnostic' and new.context = 'review')) and new.context <> 'refresh' and not v_assisted and new.correctness in ('correct', 'incorrect')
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

-- The standard is unchanged: six fresh unaided answers with 90% correct, and three fresh correct answers for a delayed review.
create or replace function private.check_evidence() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_total integer; v_correct integer;
begin
  select count(distinct a.question_id), count(distinct a.question_id) filter (where a.correctness = 'correct') into v_total, v_correct
  from public.question_attempts a
  where a.id = any (new.attempt_ids) and a.student_id = new.student_id and a.lesson_id = new.lesson_id
    and a.hints_used = 0 and not a.solution_shown and a.attempt_number = 1 and a.context <> 'refresh' and a.correctness in ('correct', 'incorrect')
    and case new.kind
      when 'proficient' then a.pool = 'mastery' or (a.pool = 'review' and a.context = 'check')
      else (a.pool = 'review' and a.context <> 'check') or (a.pool = 'diagnostic' and a.context = 'review') end;
  if v_total <> cardinality(new.attempt_ids)
    or (new.kind = 'proficient' and (v_total < 6 or v_correct < 0.9 * v_total))
    or (new.kind = 'retained' and (v_total < 3 or v_correct <> v_total)) then
    raise exception 'evidence does not support this claim' using errcode = '23514';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- shared scratchpad drawings
-- A drawing reaches the server only when the learner attaches it to a help request. It holds strokes and shapes, never an image of the screen.
create table public.shared_drawings (
  message_id uuid primary key references public.educational_messages (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  mentor_id uuid not null references auth.users (id) on delete cascade,
  drawing jsonb not null check (jsonb_typeof(drawing) = 'object' and jsonb_typeof(drawing -> 'items') = 'array' and jsonb_array_length(drawing -> 'items') between 1 and 600 and pg_column_size(drawing) <= 200000 and length(drawing::text) <= 400000),
  created_at timestamptz not null default now()
);
create index drawings_student_idx on public.shared_drawings (student_id, created_at desc);
alter table public.shared_drawings enable row level security;
alter table public.shared_drawings force row level security;
revoke all on public.shared_drawings from public, anon, authenticated;
grant select, insert, delete on public.shared_drawings to authenticated;
create policy "thread members see drawing" on public.shared_drawings for select to authenticated
  using (student_id = (select auth.uid()) or (mentor_id = (select auth.uid()) and private.is_active_mentor(student_id)));
create policy "learner shares own drawing" on public.shared_drawings for insert to authenticated with check (
  student_id = (select auth.uid()) and private.has_active_mentor(mentor_id)
  and exists (select 1 from public.educational_messages m where m.id = message_id and m.student_id = (select auth.uid()) and m.sender_id = (select auth.uid()) and m.mentor_id = shared_drawings.mentor_id));
create policy "learner withdraws own drawing" on public.shared_drawings for delete to authenticated using (student_id = (select auth.uid()));

create function public.share_drawing(p_message uuid, p_drawing jsonb) returns void language sql security invoker set search_path = '' as $$
  insert into public.shared_drawings (message_id, student_id, mentor_id, drawing)
  select m.id, m.student_id, m.mentor_id, p_drawing from public.educational_messages m where m.id = p_message and m.sender_id = auth.uid() and m.student_id = auth.uid()
  on conflict (message_id) do nothing;
$$;
create function public.get_drawing(p_message uuid) returns jsonb language sql stable security invoker set search_path = '' as $$
  select drawing from public.shared_drawings where message_id = p_message;
$$;
create function public.drawing_ids(p_student uuid) returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(message_id), '[]') from public.shared_drawings where student_id = p_student;
$$;
create function public.withdraw_drawing(p_message uuid) returns void language sql security invoker set search_path = '' as $$
  delete from public.shared_drawings where message_id = p_message;
$$;
-- The export of one's own records includes the drawings one shared.
create function public.export_my_drawings() returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('messageId', message_id, 'createdAt', created_at, 'drawing', drawing) order by created_at), '[]') from public.shared_drawings where student_id = auth.uid();
$$;
revoke all on function public.share_drawing(uuid, jsonb), public.get_drawing(uuid), public.drawing_ids(uuid), public.withdraw_drawing(uuid), public.export_my_drawings() from public, anon;
grant execute on function public.share_drawing(uuid, jsonb), public.get_drawing(uuid), public.drawing_ids(uuid), public.withdraw_drawing(uuid), public.export_my_drawings() to authenticated;
