import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { TestDatabase, type Claims } from '../support/database.ts';

let db: TestDatabase;
const user: Record<'mentor' | 'mentor2' | 'student' | 'student2' | 'adult', Claims> = {} as never;
let relationship = '';
const DEVICE = 'device-test-1';
const day = '2027-01-11', at = '2027-01-11T08:00:00.000Z';

const attempt = (over: Record<string, unknown> = {}) => ({ id: randomUUID(), sessionId: null, lessonId: 'n4-mul', questionId: 'n4-mul-v01', pool: 'practice', context: 'practice', contextId: null, answer: '65', expected: '66', correctness: 'incorrect',
  detail: null, selfVerdict: null, reasoning: null, attemptNumber: 1, hintsUsed: 0, solutionShown: false, activeMs: 4200, questionVersion: '0.1.0', snapshot: { question: '22×3=?', answer: '66', solution: 's' }, params: null, tags: [], day, at, ...over });
const event = (over: Record<string, unknown> = {}) => ({ id: randomUUID(), sessionId: null, type: 'lesson-opened', lessonId: 'n4-mul', questionId: null, data: {}, day, at, ...over });
const item = (kind: string, data: Record<string, unknown>) => ({ id: String(data.id ?? randomUUID()), kind, data });
type Push = { results: { id: string; status: string; error: string | null }[] };
const push = async (who: Claims, ...items: ReturnType<typeof item>[]) => (await db.rpc<Push>(who, 'sync_push', { p_device: DEVICE, p_items: items })).results;
type Pull = { attempts: Record<string, unknown>[]; events: Record<string, unknown>[]; attemptSeq: number; assignments: Record<string, unknown>[]; messages: Record<string, unknown>[]; settings: { key: string; value: unknown }[]; plan: Record<string, unknown> | null; grades: unknown[]; assignmentProgress: Record<string, unknown>[] };
const pull = (who: Claims, student: Claims, seq = 0) => db.rpc<Pull>(who, 'sync_pull', { p_student: student.sub, p_attempt_seq: seq });
const assignment = (student: Claims, over: Record<string, unknown> = {}) => ({ id: randomUUID(), studentId: student.sub, type: 'practice', lessonIds: ['n4-mul'], questionIds: ['n4-mul-v01'], difficulty: 'any', estimatedMinutes: 10, dueOn: null, priority: 'normal', instructions: '', feedback: '', requireReasoning: false, status: 'active', ...over });
const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission denied|not_authorized|row-level security|immutable/);

beforeAll(async () => {
  db = await TestDatabase.create();
  for (const k of ['mentor', 'mentor2', 'student', 'student2', 'adult'] as const) user[k] = { sub: await db.addUser(`${k}@example.test`) };
  await db.pg.query(`select private.make_mentor('mentor@example.test')`);
  await db.pg.query(`select private.make_mentor('mentor2@example.test')`);
  await db.pg.query(`select private.set_minor('adult@example.test', false)`);
});

describe('accounts and roles', () => {
  it('creates every new account as a student, whatever its metadata says', async () => {
    await db.pg.query(`insert into auth.users (email, raw_user_meta_data) values ('sneaky@example.test', '{"role":"mentor"}')`);
    const r = await db.pg.query(`select role from public.account_roles r join auth.users u on u.id = r.user_id where email = 'sneaky@example.test'`);
    expect(r.rows).toEqual([{ role: 'student' }]);
  });
  it('blocks self-assigned roles and owner functions', async () => {
    await denied(db.query(user.student, `update public.account_roles set role = 'mentor'`));
    await denied(db.query(user.student, `insert into public.account_roles values (auth.uid(), 'mentor')`));
    await denied(db.query(user.student, `select private.make_mentor('student@example.test')`));
    await denied(db.query(user.student, `update public.profiles set is_minor = false`));
    expect((await db.rpc<{ role: string }>({ ...user.student, user_metadata: { role: 'mentor' } }, 'me')).role).toBe('student');
  });
  it('gives anonymous visitors nothing', async () => {
    const tables = await db.pg.query<{ t: string; rls: boolean }>(`select relname t, relrowsecurity rls from pg_class c join pg_namespace n on n.oid = c.relnamespace where nspname = 'public' and relkind = 'r'`);
    expect(tables.rows.length).toBeGreaterThanOrEqual(24);
    for (const { t, rls } of tables.rows) { expect(rls, t).toBe(true); await denied(db.query(null, `select * from public.${t}`)); }
    const fns = await db.pg.query<{ p: string; anon: boolean; pub: boolean }>(`select p.proname p, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') pub from pg_proc p join pg_namespace n on n.oid = p.pronamespace where nspname = 'public'`);
    expect(fns.rows.filter((f) => f.anon)).toEqual([]);
    expect(fns.rows.length).toBeGreaterThan(20);
  });
  it('keeps secrets unreadable to signed-in clients', async () => {
    await denied(db.query(user.student, `select * from public.guardian_controls`));
    await denied(db.query(user.mentor, `select code_hash from public.invitations`));
    await denied(db.query(user.student, `select * from public.invitation_attempts`));
  });
});

describe('links made by the owner', () => {
  const owner = async (mentor: string, student: string) => (await db.pg.query<{ r: string }>(`select private.link_mentor($1, $2) r`, [`${mentor}@example.test`, `${student}@example.test`])).rows[0]!.r;
  it('gives a mentor access only once the owner has linked the two accounts', async () => {
    await denied(pull(user.mentor, user.student));
    expect(await owner('Mentor', ' student')).toBe('linked');
    await expect(pull(user.mentor, user.student)).resolves.toBeTruthy();
    const mine = (await db.rpc<{ relationships: { id: string; status: string; consentedAt: string | null }[] }>(user.student, 'me')).relationships;
    expect(mine).toMatchObject([{ status: 'active', consentedAt: null }]);
    relationship = mine[0]!.id;
    expect(await owner('mentor', 'student')).toBe('already linked');
    expect(await db.query(user.student, `select 1 from public.mentor_student_relationships`)).toHaveLength(1);
    expect((await db.query<{ kind: string }>(user.student, `select kind from public.notifications`)).map((x) => x.kind)).toEqual(['link-active']);
    expect(await owner('mentor2', 'adult')).toBe('linked');
  });
  it('checks both roles, so a mistyped address cannot open records to a student', async () => {
    await expect(owner('student2', 'student')).rejects.toThrow(/No mentor account/);
    await expect(owner('mentor', 'mentor2')).rejects.toThrow(/No student account/);
    await expect(owner('mentor', 'nobody')).rejects.toThrow(/No student account/);
  });
  it('offers no way to make a link from the website', async () => {
    for (const who of [user.student2, user.mentor2]) {
      await denied(db.query(who, `select private.link_mentor('mentor2@example.test', 'student@example.test')`));
      await denied(db.query(who, `insert into public.mentor_student_relationships (mentor_id, student_id, status) values ($1, $2, 'active')`, [user.mentor2.sub, user.student.sub]));
      for (const [fn, args] of [['create_invitation', { p_label: 'x' }], ['list_invitations', {}], ['preview_invitation', { p_code: 'x' }], ['redeem_invitation', { p_code: 'x', p_consent: true }], ['guardian_status', {}], ['set_guardian_pin', { p_guardian_name: 'x', p_pin: '482913' }], ['approve_relationship', { p_id: relationship, p_pin: '482913' }], ['revoke_invitation', { p_id: relationship }]] as const) await denied(db.rpc(who, fn, args));
    }
  });
  it('shows the open page to a linked mentor and to nobody else', async () => {
    const place = (path: string, updatedAt: string) => item('setting', { key: 'place', value: { path, run: null }, updatedAt });
    await push(user.student, place('/map', '2027-01-11T08:00:00.000Z')); await push(user.student, place('/lesson/n4-mul/3', '2027-01-11T08:00:05.000Z'));
    // A late packet from before must not move the learner back.
    await push(user.student, place('/library', '2027-01-11T08:00:01.000Z'));
    expect((await pull(user.mentor, user.student)).settings.filter((x) => x.key === 'place').map((x) => x.value)).toEqual([{ path: '/lesson/n4-mul/3', run: null }]);
    for (const who of [user.mentor2, user.student2]) { await denied(pull(who, user.student)); expect(await db.query(who, `select 1 from public.student_settings where student_id = $1`, [user.student.sub])).toEqual([]); }
    await denied(db.query(user.mentor, `update public.student_settings set value = '{}' where key = 'place'`).then((r) => { if (!r.length) throw new Error('not_authorized'); return r; }));
    expect((await pull(user.mentor, user.student)).settings.find((x) => x.key === 'place')!.value).toMatchObject({ path: '/lesson/n4-mul/3' });
  });
});

describe('learning records', () => {
  const a = attempt();
  it('stores an exact attempt once, however often it is retried', async () => {
    expect(await push(user.student, item('attempt', a))).toMatchObject([{ status: 'accepted' }]);
    expect(await push(user.student, item('attempt', a), item('attempt', { ...a, answer: 'changed' }))).toMatchObject([{ status: 'duplicate' }, { status: 'duplicate' }]);
    const got = await pull(user.mentor, user.student);
    expect(got.attempts).toHaveLength(1);
    expect(got.attempts[0]).toEqual(a);
  });
  it('keeps good items when one item in the batch is invalid', async () => {
    const r = await push(user.student, item('event', event()), item('attempt', attempt({ pool: 'nonsense' })), item('mystery', {}), item('event', event({ type: 'lesson-completed' })));
    expect(r.map((x) => x.status)).toEqual(['accepted', 'rejected', 'rejected', 'accepted']);
  });
  it('never lets anyone rewrite or delete history through the API', async () => {
    for (const who of [user.student, user.mentor]) {
      await denied(db.query(who, `update public.question_attempts set correctness = 'correct'`));
      await denied(db.query(who, `delete from public.question_attempts`));
      await denied(db.query(who, `update public.activity_events set day = '2000-01-01'`));
    }
    await denied(db.pg.query(`update public.question_attempts set correctness = 'correct'`) as Promise<unknown>);
  });
  it('separates students from each other and from other mentors', async () => {
    await denied(pull(user.student2, user.student));
    await denied(pull(user.mentor2, user.student));
    await denied(pull(user.adult, user.student));
    for (const t of ['question_attempts', 'activity_events', 'skill_progress', 'student_settings', 'study_sessions', 'sync_metadata']) {
      expect(await db.query(user.student2, `select 1 from public.${t} where ${t === 'sync_metadata' ? 'user_id' : 'student_id'} = $1`, [user.student.sub]), t).toEqual([]);
      expect(await db.query(user.mentor2, `select 1 from public.${t} where ${t === 'sync_metadata' ? 'user_id' : 'student_id'} = $1`, [user.student.sub]), t).toEqual([]);
    }
  });
  it('keeps personal notebook text private from the mentor', async () => {
    const at2 = '2027-01-11T09:00:00.000Z';
    await push(user.student, item('setting', { key: 'note:n4-mul', value: 'private note', updatedAt: at2 }), item('setting', { key: 'bookmark:n4-mul', value: true, updatedAt: at2 }));
    expect((await pull(user.student, user.student)).settings.map((s) => s.key)).toContain('note:n4-mul');
    const seen = (await pull(user.mentor, user.student)).settings.map((s) => s.key);
    expect(seen).toContain('bookmark:n4-mul'); expect(seen).not.toContain('note:n4-mul');
  });
  it('ignores a forged student id and blocks mentors from adding answers', async () => {
    const forged = attempt({ studentId: user.student.sub });
    await push(user.student2, item('attempt', forged));
    expect((await pull(user.student, user.student)).attempts.some((x) => x.id === forged.id)).toBe(false);
    expect(await push(user.mentor, item('attempt', attempt()))).toMatchObject([{ status: 'rejected' }]);
    await denied(db.query(user.mentor, `insert into public.question_attempts (id, student_id, lesson_id, question_id, pool, context, answer, expected, correctness, attempt_number, question_version, snapshot, day, submitted_at) values (gen_random_uuid(), $1, 'x', 'x', 'mastery', 'check', '1', '1', 'correct', 1, '1', '{"question":"","answer":""}', now(), now())`, [user.student.sub]));
  });
  it('accepts mastery claims only when stored attempts support them', async () => {
    const six = Array.from({ length: 6 }, (_, i) => attempt({ pool: 'mastery', context: 'check', correctness: 'correct', questionId: `n4-mul-v${10 + i}` }));
    await push(user.student, ...six.map((x) => item('attempt', x)));
    const claim = (attemptIds: string[], kind = 'proficient') => item('evidence', { id: randomUUID(), lessonId: 'n4-mul', kind, attemptIds, day });
    expect(await push(user.student, claim(six.slice(0, 5).map((x) => x.id)))).toMatchObject([{ status: 'rejected' }]);
    expect(await push(user.student, claim([...six.slice(0, 5).map((x) => x.id), a.id]))).toMatchObject([{ status: 'rejected' }]);
    expect(await push(user.student2, claim(six.map((x) => x.id)))).toMatchObject([{ status: 'rejected' }]);
    expect(await push(user.student, claim(six.map((x) => x.id)))).toMatchObject([{ status: 'accepted' }]);
    const agg = await db.query(user.mentor, `select attempts, independent_total, independent_correct from public.skill_progress where lesson_id = 'n4-mul'`);
    expect(agg).toEqual([{ attempts: 7, independent_total: 6, independent_correct: 6 }]);
    await denied(db.query(user.mentor, `insert into public.mastery_evidence (id, student_id, lesson_id, kind, attempt_ids, day) values (gen_random_uuid(), $1, 'n4-mul', 'proficient', $2, '2027-01-12')`, [user.student.sub, six.map((x) => x.id)]));
  });
  it('accepts the second round of a check, and delayed reviews with unused diagnostic questions, at the same standard', async () => {
    const make = (n: number, over: Record<string, unknown>) => Array.from({ length: n }, (_, i) => attempt({ lessonId: 'n4-round', questionId: `n4-round-${String(over.pool)}-${String(over.context)}-${i}`, answer: '1', expected: '1', correctness: 'correct', ...over }));
    const claim = async (kind: string, list: { id: string }[]) => (await push(user.adult, item('evidence', { id: randomUUID(), lessonId: 'n4-round', kind, attemptIds: list.map((a) => a.id), day })))[0]!.status;
    const check = make(6, { pool: 'review', context: 'check' }), review = make(3, { pool: 'review', context: 'review' }), spare = make(3, { pool: 'diagnostic', context: 'review' }), diagnostic = make(3, { pool: 'diagnostic', context: 'diagnostic' });
    expect((await push(user.adult, ...[...check, ...review, ...spare, ...diagnostic].map((a) => item('attempt', a)))).every((r) => r.status === 'accepted')).toBe(true);
    expect(await claim('proficient', check.slice(0, 5))).toBe('rejected');
    expect(await claim('proficient', [...check.slice(0, 5), review[0]!])).toBe('rejected');
    expect(await claim('retained', diagnostic)).toBe('rejected');
    expect(await claim('retained', check.slice(0, 3))).toBe('rejected');
    // The same question answered six times is one question, not six.
    const again = Array.from({ length: 6 }, () => attempt({ lessonId: 'n4-round', questionId: 'n4-round-v09', pool: 'mastery', context: 'check', answer: '1', expected: '1', correctness: 'correct' }));
    await push(user.adult, ...again.map((a) => item('attempt', a)));
    expect(await claim('proficient', again)).toBe('rejected');
    expect(await claim('proficient', check)).toBe('accepted');
    expect(await claim('retained', spare)).toBe('accepted');
  });
  it('merges devices: newest setting wins, study time never shrinks', async () => {
    const s = (minutes: number, updatedAt: string) => item('setting', { key: 'settings', value: { dailyMinutes: minutes }, updatedAt });
    await push(user.student, s(45, '2027-01-11T10:00:00Z'));
    expect(await push(user.student, s(15, '2027-01-11T09:00:00Z'))).toMatchObject([{ status: 'duplicate' }]);
    expect((await pull(user.student, user.student)).settings.find((x) => x.key === 'settings')!.value).toEqual({ dailyMinutes: 45 });
    const id = randomUUID(), session = (activeMs: number, last: string) => item('session', { id, startedAt: at, lastActiveAt: last, endedAt: null, day, activeMs, state: 'active', lessonId: null });
    await push(user.student, session(9000, '2027-01-11T08:10:00Z'));
    await push(user.student, session(4000, '2027-01-11T08:05:00Z'));
    expect(await db.query(user.student, `select active_ms::int from public.study_sessions where id = $1`, [id])).toEqual([{ active_ms: 9000 }]);
    expect(await push(user.student2, item('session', { id, startedAt: at, lastActiveAt: '2027-01-12T08:10:00Z', endedAt: null, day, activeMs: 1, state: 'ended', lessonId: null }))).not.toMatchObject([{ status: 'accepted' }]);
  });
  it('pages incrementally', async () => {
    const first = await db.rpc<Pull & { more: boolean }>(user.student, 'sync_pull', { p_student: user.student.sub, p_limit: 3 });
    expect(first.attempts).toHaveLength(3); expect(first.more).toBe(true);
    expect((await pull(user.student, user.student, first.attemptSeq)).attempts).toHaveLength(4);
  });
});

describe('mentor work', () => {
  const work = () => assignment(user.student);
  let id = '';
  it('lets an authorized mentor assign and the student complete', async () => {
    const w = work(); id = w.id;
    await db.rpc(user.mentor, 'save_assignment', { p: w });
    expect((await pull(user.student, user.student)).assignments).toMatchObject([{ id, mentorId: user.mentor.sub }]);
    await denied(db.rpc(user.mentor2, 'save_assignment', { p: assignment(user.student) }));
    await denied(db.rpc(user.student, 'save_assignment', { p: assignment(user.student) }));
    const progress = (completed: number, completedAt: string | null) => item('progress', { assignmentId: id, completed, total: 4, startedAt: at, completedAt, updatedAt: at });
    expect(await push(user.student2, progress(4, at))).toMatchObject([{ status: 'rejected' }]);
    await push(user.student, progress(4, at)); await push(user.student, progress(2, null));
    expect((await pull(user.mentor, user.student)).assignmentProgress).toMatchObject([{ completed: 4, completedAt: at }]);
    expect((await db.rpc<{ notifications: { kind: string }[] }>(user.mentor, 'me')).notifications.map((n) => n.kind)).toContain('assignment-completed');
  });
  it('supports editing, feedback and cancellation by the owner only', async () => {
    await db.rpc(user.mentor, 'save_assignment', { p: { ...work(), id, feedback: 'ok', status: 'cancelled' } });
    expect((await pull(user.student, user.student)).assignments[0]).toMatchObject({ feedback: 'ok', status: 'cancelled' });
    await denied(db.query(user.student, `update public.assignments set student_id = $1`, [user.student2.sub]));
    expect(await db.query(user.student, `update public.assignments set status = 'active' returning id`)).toEqual([]);
    await denied(db.query(user.mentor, `update public.assignments set mentor_id = $1`, [user.mentor2.sub]));
  });
  it('plans, grades and classifies without touching the attempt', async () => {
    await db.rpc(user.mentor, 'save_plan', { p_student: user.student.sub, p_preferences: { dailyMinutes: 40 }, p_reason: 'exam' });
    await denied(db.rpc(user.mentor2, 'save_plan', { p_student: user.student.sub, p_preferences: {}, p_reason: 'x' }));
    const own = (await pull(user.student, user.student));
    expect(own.plan).toMatchObject({ dailyMinutes: 40, reason: 'exam', authorId: user.mentor.sub });
    const target = own.attempts[0]!;
    await db.rpc(user.mentor, 'grade_attempt', { p_student: user.student.sub, p_attempt: target.id, p_verdict: 'partial', p_comment: 'c' });
    await db.rpc(user.mentor, 'review_misconception', { p_student: user.student.sub, p_attempt: target.id, p_lesson: 'n4-mul', p_category: 'arithmetic', p_verdict: 'confirmed', p_note: '' });
    await denied(db.rpc(user.mentor2, 'grade_attempt', { p_student: user.student.sub, p_attempt: target.id, p_verdict: 'correct', p_comment: '' }));
    await denied(db.rpc(user.mentor2, 'grade_attempt', { p_student: user.adult.sub, p_attempt: target.id, p_verdict: 'correct', p_comment: '' }));
    const after = await pull(user.student, user.student);
    expect(after.attempts[0]).toEqual(target); expect(after.grades).toHaveLength(1);
  });
  it('keeps messages inside an active thread and honest about the sender', async () => {
    const message = (over: Record<string, unknown>) => item('message', { id: randomUUID(), studentId: user.student.sub, mentorId: user.mentor.sub, kind: 'need-help', body: '', lessonId: 'n4-mul', questionId: null, attemptId: null, assignmentId: null, createdAt: at, ...over });
    expect(await push(user.student, message({}))).toMatchObject([{ status: 'accepted' }]);
    expect(await push(user.mentor, message({ kind: 'text', body: 'hi' }))).toMatchObject([{ status: 'accepted' }]);
    expect(await push(user.student, message({ mentorId: user.mentor2.sub }))).toMatchObject([{ status: 'rejected' }]);
    expect(await push(user.student2, message({}))).toMatchObject([{ status: 'rejected' }]);
    await denied(db.query(user.student, `insert into public.educational_messages (id, student_id, mentor_id, sender_id, kind, body) values (gen_random_uuid(), auth.uid(), $1, $1, 'text', 'fake')`, [user.mentor.sub]));
    const got = (await pull(user.mentor, user.student)).messages;
    expect(got.map((m) => m.senderId).sort()).toEqual([user.student.sub, user.mentor.sub].sort());
    const mine = got.find((m) => m.senderId === user.student.sub)!;
    await db.rpc(user.student, 'mark_read', { p_messages: [mine.id], p_notifications: [] });
    expect((await pull(user.mentor, user.student)).messages.find((m) => m.id === mine.id)!.readAt).toBeNull();
    await db.rpc(user.mentor, 'mark_read', { p_messages: [mine.id], p_notifications: [] });
    expect((await pull(user.mentor, user.student)).messages.find((m) => m.id === mine.id)!.readAt).not.toBeNull();
    await denied(db.query(user.mentor, `update public.educational_messages set body = 'edited'`));
  });
  it('shares a drawing only with the mentor of that request, and only when the learner attaches it', async () => {
    const id = randomUUID(), drawing = { v: 1, w: 800, h: 500, items: [{ t: 'pen', p: [1, 2, 3, 4] }] };
    const message = { id, studentId: user.student.sub, mentorId: user.mentor.sub, kind: 'need-help', body: '', lessonId: 'n4-mul', questionId: null, attemptId: null, assignmentId: null, createdAt: at };
    expect((await push(user.student, item('message', message)))[0]!.status).toBe('accepted');
    expect(await db.rpc(user.mentor, 'get_drawing', { p_message: id })).toBeNull();
    // Nobody else can attach something to the learner's request.
    await db.rpc(user.mentor, 'share_drawing', { p_message: id, p_drawing: drawing }).catch(() => {});
    await db.rpc(user.student2, 'share_drawing', { p_message: id, p_drawing: drawing }).catch(() => {});
    await denied(db.query(user.student2, `insert into public.shared_drawings (message_id, student_id, mentor_id, drawing) values ($1, $2, $3, $4)`, [id, user.student.sub, user.mentor.sub, drawing]));
    await denied(db.query(user.mentor, `insert into public.shared_drawings (message_id, student_id, mentor_id, drawing) values ($1, $2, $3, $4)`, [id, user.student.sub, user.mentor.sub, drawing]));
    expect(await db.rpc(user.student, 'get_drawing', { p_message: id })).toBeNull();
    await db.rpc(user.student, 'share_drawing', { p_message: id, p_drawing: drawing });
    expect(await db.rpc(user.mentor, 'get_drawing', { p_message: id })).toEqual(drawing);
    expect(await db.rpc(user.mentor, 'drawing_ids', { p_student: user.student.sub })).toEqual([id]);
    for (const other of [user.mentor2, user.student2]) { expect(await db.rpc(other, 'get_drawing', { p_message: id })).toBeNull(); expect(await db.rpc(other, 'drawing_ids', { p_student: user.student.sub })).toEqual([]); }
    await denied(db.query(user.mentor, `update public.shared_drawings set drawing = '{}'`));
    await db.query(user.mentor, `delete from public.shared_drawings`);
    expect(await db.rpc(user.student, 'export_my_drawings')).toHaveLength(1);
    await expect(db.rpc(user.student, 'share_drawing', { p_message: id, p_drawing: { v: 1, items: [] } })).rejects.toThrow(/check constraint/);
    await db.rpc(user.student, 'withdraw_drawing', { p_message: id });
    expect(await db.rpc(user.mentor, 'get_drawing', { p_message: id })).toBeNull();
    await db.rpc(user.student, 'share_drawing', { p_message: id, p_drawing: drawing });
  });
  it('requires the second factor once a mentor has enrolled one', async () => {
    await db.pg.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [user.mentor.sub]);
    await denied(pull(user.mentor, user.student));
    expect(await db.rpc(user.mentor, 'mentor_students')).toEqual([]);
    await denied(db.rpc(user.mentor, 'create_invitation', { p_label: 'x' }));
    await expect(pull({ ...user.mentor, aal: 'aal2' }, user.student)).resolves.toBeTruthy();
    await db.pg.query(`delete from auth.mfa_factors`);
  });
  it('summarises only linked learners', async () => {
    expect(await db.rpc(user.mentor, 'mentor_students')).toMatchObject([{ studentId: user.student.sub, attempts: 7 }]);
    expect(await db.rpc(user.student, 'mentor_students')).toEqual([]);
  });
});

describe('revocation, retention and deletion', () => {
  it('cuts access immediately when the student revokes', async () => {
    await denied(Promise.resolve(db.rpc(user.mentor2, 'revoke_relationship', { p_id: relationship })).catch((e) => { throw new Error(`not_authorized ${e}`); }));
    await db.rpc(user.student, 'revoke_relationship', { p_id: relationship });
    await denied(pull(user.mentor, user.student));
    for (const t of ['question_attempts', 'activity_events', 'educational_messages', 'assignments', 'skill_progress', 'study_sessions', 'learning_plans']) expect(await db.query(user.mentor, `select 1 from public.${t}`), t).toEqual([]);
    await denied(db.rpc(user.mentor, 'save_assignment', { p: assignment(user.student) }));
    expect((await pull(user.student, user.student)).attempts).toHaveLength(7);
  });
  it('hides shared drawings after the student revokes access', async () => {
    expect(await db.rpc<unknown[]>(user.mentor, 'drawing_ids', { p_student: user.student.sub })).toEqual([]);
    expect(await db.rpc<unknown[]>(user.student, 'export_my_drawings')).toHaveLength(1);
  });
  it('exports, trims and deletes on request', async () => {
    const out = await db.rpc<Record<string, unknown[]>>(user.student, 'export_my_data');
    expect(out.question_attempts).toHaveLength(7); expect(out.educational_messages).toHaveLength(3);
    expect((await db.rpc<Record<string, unknown[]>>(user.student2, 'export_my_data')).question_attempts!.every((x) => (x as { student_id: string }).student_id === user.student2.sub)).toBe(true);
    await db.rpc(user.student, 'set_retention', { p_days: 30 });
    await push(user.student, item('event', event({ day: '2020-01-01' })));
    await db.rpc(user.student, 'apply_my_retention');
    expect(await db.query(user.student, `select 1 from public.activity_events where day = '2020-01-01'`)).toEqual([]);
    const fresh = { ...user.student, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] };
    await expect(db.rpc(user.student, 'delete_my_account', { p_email: 'student@example.test' })).rejects.toThrow(/recent_login/);
    await expect(db.rpc(fresh, 'delete_my_account', { p_email: 'student2@example.test' })).rejects.toThrow(/email_mismatch/);
    await db.rpc(fresh, 'delete_my_account', { p_email: 'student@example.test' });
    const left = await db.pg.query<{ n: number }>(`select (select count(*) from public.question_attempts where student_id = $1)::int + (select count(*) from public.profiles where id = $1)::int n`, [user.student.sub]);
    expect(left.rows[0]!.n).toBe(0);
  });
  it('contains no secret material in migrations or frontend configuration', () => {
    for (const f of ['.env.example', 'supabase/migrations/20261227000001_schema.sql', 'supabase/migrations/20261227000002_security.sql', 'supabase/migrations/20261227000003_functions.sql']) expect(readFileSync(f, 'utf8')).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}|sb_secret_[A-Za-z0-9]{8,}|postgres:\/\/\S+:\S+@/);
  });
});
