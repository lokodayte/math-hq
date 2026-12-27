-- Math HQ schema. Every exposed table has row level security; nothing is granted to anonymous visitors.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------- accounts
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  locale text not null default 'hy' check (locale in ('hy', 'en')),
  time_zone text not null default 'Asia/Yerevan' check (char_length(time_zone) <= 64),
  is_minor boolean not null default true,
  retention_days integer check (retention_days is null or retention_days between 30 and 3650),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.account_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'student' check (role in ('student', 'mentor')),
  granted_at timestamptz not null default now()
);
-- Never selectable by clients: only the functions below touch it.
create table public.guardian_controls (
  student_id uuid primary key references auth.users (id) on delete cascade,
  guardian_name text not null check (char_length(guardian_name) between 2 and 80),
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references auth.users (id) on delete cascade,
  label text not null default '' check (char_length(label) <= 60),
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);
create index invitations_mentor_idx on public.invitations (mentor_id, created_at desc);
create table public.invitation_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index invitation_attempts_user_idx on public.invitation_attempts (user_id, at desc);
create table public.mentor_student_relationships (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references auth.users (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  invitation_id uuid references public.invitations (id) on delete set null,
  status text not null check (status in ('pending_guardian', 'active', 'revoked')),
  student_consented_at timestamptz not null default now(),
  guardian_name text,
  guardian_approved_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  check (mentor_id <> student_id)
);
create unique index relationships_one_open_idx on public.mentor_student_relationships (mentor_id, student_id) where status <> 'revoked';
create index relationships_student_idx on public.mentor_student_relationships (student_id, status);

-- ---------------------------------------------------------------- learning records
create table public.content_versions (
  version text primary key,
  lesson_count integer not null, question_count integer not null,
  status text not null, released_at timestamptz not null default now()
);
create table public.student_settings (
  student_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (key ~ '^(settings|note:[a-z0-9-]{1,40}|bookmark:[a-z0-9-]{1,40})$'),
  value jsonb not null check (pg_column_size(value) <= 16384),
  client_updated_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (student_id, key)
);
create table public.study_sessions (
  id uuid primary key,
  student_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  last_active_at timestamptz not null,
  ended_at timestamptz,
  day date not null,
  active_ms bigint not null default 0 check (active_ms between 0 and 86400000),
  state text not null check (state in ('active', 'paused', 'ended')),
  lesson_id text check (char_length(lesson_id) <= 40),
  updated_at timestamptz not null default now()
);
create index sessions_student_idx on public.study_sessions (student_id, day desc);
create table public.activity_events (
  id uuid primary key,
  seq bigint generated always as identity unique,
  student_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid,
  type text not null check (type in ('session-started','session-paused','session-resumed','session-ended','lesson-opened','lesson-completed',
    'exercise-presented','answer-submitted','answer-checked','hint-requested','solution-viewed','exercise-retried','exercise-skipped','assessment-started',
    'assessment-completed','review-completed','mastery-changed','assignment-completed','help-requested','mistake-tagged','rest-day')),
  lesson_id text check (char_length(lesson_id) <= 40),
  question_id text check (char_length(question_id) <= 60),
  data jsonb not null default '{}' check (pg_column_size(data) <= 8192),
  day date not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index events_student_seq_idx on public.activity_events (student_id, seq);
create index events_student_day_idx on public.activity_events (student_id, day desc);
create table public.question_attempts (
  id uuid primary key,
  seq bigint generated always as identity unique,
  student_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid,
  lesson_id text not null check (char_length(lesson_id) <= 40),
  question_id text not null check (char_length(question_id) <= 60),
  pool text not null check (pool in ('practice', 'mastery', 'review', 'diagnostic')),
  context text not null check (context in ('practice','check','review','refresh','diagnostic','exam','assignment','assessment')),
  context_id text check (char_length(context_id) <= 80),
  answer text not null check (char_length(answer) <= 400),
  expected text not null check (char_length(expected) <= 400),
  correctness text not null check (correctness in ('correct', 'incorrect', 'self-reviewed', 'unverified')),
  detail text check (char_length(detail) <= 40),
  self_verdict text check (self_verdict in ('understood', 'not-yet')),
  reasoning text check (char_length(reasoning) <= 4000),
  attempt_number integer not null check (attempt_number between 1 and 1000),
  hints_used integer not null default 0 check (hints_used between 0 and 100),
  solution_shown boolean not null default false,
  active_ms bigint not null default 0 check (active_ms between 0 and 86400000),
  question_version text not null check (char_length(question_version) <= 20),
  snapshot jsonb not null check (snapshot ? 'question' and snapshot ? 'answer' and pg_column_size(snapshot) <= 16384),
  params jsonb,
  tags text[] not null default '{}' check (cardinality(tags) <= 10),
  day date not null,
  submitted_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index attempts_student_seq_idx on public.question_attempts (student_id, seq);
create index attempts_student_lesson_idx on public.question_attempts (student_id, lesson_id, submitted_at);
create index attempts_question_idx on public.question_attempts (student_id, question_id);
-- Aggregates maintained by the server from immutable attempts; clients can only read them.
create table public.skill_progress (
  student_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  attempts integer not null default 0, correct integer not null default 0, incorrect integer not null default 0, assisted integer not null default 0,
  independent_total integer not null default 0, independent_correct integer not null default 0,
  active_ms bigint not null default 0,
  first_at timestamptz not null, last_at timestamptz not null,
  primary key (student_id, lesson_id)
);
create table public.mastery_evidence (
  id uuid primary key,
  student_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null check (char_length(lesson_id) <= 40),
  kind text not null check (kind in ('proficient', 'retained')),
  attempt_ids uuid[] not null check (cardinality(attempt_ids) between 3 and 60),
  day date not null,
  created_at timestamptz not null default now(),
  unique (student_id, lesson_id, kind, day)
);
create table public.review_schedules (
  student_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null check (char_length(lesson_id) <= 40),
  stage integer not null check (stage between 0 and 5),
  kind text not null check (kind in ('retention', 'refresh')),
  due_on date not null,
  client_updated_at timestamptz not null,
  primary key (student_id, lesson_id)
);
create index review_due_idx on public.review_schedules (student_id, due_on);

-- ---------------------------------------------------------------- mentor work
create table public.learning_plans (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 500),
  preferences jsonb not null check (pg_column_size(preferences) <= 16384),
  created_at timestamptz not null default now()
);
create index plans_student_idx on public.learning_plans (student_id, created_at desc);
create table public.assignments (
  id uuid primary key,
  student_id uuid not null references auth.users (id) on delete cascade,
  mentor_id uuid references auth.users (id) on delete set null,
  type text not null check (type in ('learn','practice','review','mistakes','assessment','mixed','grade')),
  lesson_ids text[] not null check (cardinality(lesson_ids) between 1 and 40),
  question_ids text[] not null default '{}' check (cardinality(question_ids) <= 60),
  difficulty text not null default 'any' check (difficulty in ('any', 'basic', 'standard', 'transfer')),
  estimated_minutes integer not null check (estimated_minutes between 3 and 300),
  due_on date,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  instructions text not null default '' check (char_length(instructions) <= 1000),
  feedback text not null default '' check (char_length(feedback) <= 2000),
  require_reasoning boolean not null default false,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type = 'learn' or cardinality(question_ids) > 0)
);
create index assignments_student_idx on public.assignments (student_id, status, due_on);
create table public.assignment_progress (
  assignment_id uuid primary key references public.assignments (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  completed integer not null check (completed >= 0),
  total integer not null check (total >= 0),
  started_at timestamptz not null,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  check (completed <= total)
);
create index assignment_progress_student_idx on public.assignment_progress (student_id);
-- An assessment is the definition (who set it, which questions); its outcome is a separate immutable row.
create table public.assessments (
  id text primary key check (char_length(id) <= 80),
  student_id uuid not null references auth.users (id) on delete cascade,
  assignment_id uuid references public.assignments (id) on delete set null,
  kind text not null check (kind in ('exam', 'diagnostic', 'assignment')),
  lesson_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index assessments_student_idx on public.assessments (student_id, created_at desc);
create table public.assessment_results (
  id uuid primary key,
  assessment_id text not null references public.assessments (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  attempt_ids uuid[] not null default '{}' check (cardinality(attempt_ids) <= 100),
  correct integer not null check (correct >= 0), incorrect integer not null check (incorrect >= 0), pending integer not null check (pending >= 0),
  day date not null,
  submitted_at timestamptz not null
);
create index results_student_idx on public.assessment_results (student_id, submitted_at desc);
create table public.manual_grades (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.question_attempts (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  mentor_id uuid references auth.users (id) on delete set null,
  verdict text not null check (verdict in ('correct', 'partial', 'incorrect')),
  comment text not null default '' check (char_length(comment) <= 2000),
  created_at timestamptz not null default now()
);
create index grades_student_idx on public.manual_grades (student_id, created_at);
create table public.misconception_records (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.question_attempts (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  mentor_id uuid references auth.users (id) on delete set null,
  lesson_id text not null check (char_length(lesson_id) <= 40),
  category text not null check (category in ('conceptual','missing-prerequisite','arithmetic','sign','wrong-operation','formula','fraction','algebraic',
    'geometry','interpretation','hint-reliance','repeated-strategy','insufficient-evidence')),
  verdict text not null check (verdict in ('confirmed', 'corrected', 'dismissed')),
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index misconceptions_student_idx on public.misconception_records (student_id, created_at);

-- ---------------------------------------------------------------- communication and synchronization
create table public.educational_messages (
  id uuid primary key,
  student_id uuid not null references auth.users (id) on delete cascade,
  mentor_id uuid not null references auth.users (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('text','dont-understand','need-help','want-review','ready-next','encouragement','instruction')),
  body text not null default '' check (char_length(body) <= 2000),
  lesson_id text check (char_length(lesson_id) <= 40),
  question_id text check (char_length(question_id) <= 60),
  attempt_id uuid references public.question_attempts (id) on delete set null,
  assignment_id uuid references public.assignments (id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id in (student_id, mentor_id)),
  check (kind <> 'text' or char_length(btrim(body)) > 0)
);
create index messages_thread_idx on public.educational_messages (student_id, mentor_id, created_at);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  student_id uuid references auth.users (id) on delete cascade,
  kind text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create table public.sync_metadata (
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 8 and 64),
  last_push_at timestamptz not null default now(),
  accepted bigint not null default 0, duplicates bigint not null default 0, rejected bigint not null default 0,
  primary key (user_id, device_id)
);

insert into public.content_versions (version, lesson_count, question_count, status)
values ('0.1.0', 136, 2616, 'provisional; detailed 2026 annex inaccessible');
