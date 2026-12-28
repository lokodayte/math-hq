import { readFileSync } from 'node:fs';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { auditPage } from '../support/audit-page.ts';
import { totp } from '../support/supabase-emulator.ts';
import { answer, API, api, CLOUD, EN, go, guard, lessons, noOverflow, onboard, sql, T } from './helpers.ts';

const title = (id: string) => lessons.find((l) => l.id === id)!.title;
let n = 0;
interface Person { email: string; password: string; id: string }
async function person(kind: 'mentor' | 'student'): Promise<Person> {
  const email = `${kind}-${process.pid}-${Date.now()}-${n++}@example.test`, password = `test-${kind}-password`;
  return { email, password, id: (await api<{ id: string }>('/__test/user', { email, password, mentor: kind === 'mentor' })).id };
}
async function token(p: Person) { return (await api<{ access_token: string }>('/auth/v1/token?grant_type=password', { email: p.email, password: p.password })).access_token; }
async function rpc<X>(jwt: string | null, name: string, body: object = {}): Promise<{ status: number; body: X }> {
  const r = await fetch(`${API}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as X };
}
/** Links two accounts through the same database functions the pages use. */
async function link(mentor: Person, student: Person) {
  const m = await token(mentor), s = await token(student);
  const { code } = (await rpc<{ code: string }>(m, 'create_invitation', { p_label: 'test' })).body;
  await rpc(s, 'redeem_invitation', { p_code: code, p_consent: true });
  await rpc(s, 'set_guardian_pin', { p_guardian_name: 'Test Guardian', p_pin: '482913', p_current_pin: null });
  const { relationships } = (await rpc<{ relationships: { id: string }[] }>(s, 'me')).body, id = relationships[0]!.id;
  expect((await rpc<{ ok: boolean }>(s, 'approve_relationship', { p_id: id, p_pin: '482913' })).body.ok).toBe(true);
  return { id, m, s };
}
async function device(browser: Browser, p: Person, options = {}): Promise<{ page: Page; problems: string[] }> {
  const page = await (await browser.newContext(options)).newPage(), problems = guard(page, [API]);
  await page.goto(CLOUD); await signIn(page, p);
  return { page, problems };
}
async function signIn(page: Page, p: Person) { await page.getByLabel(T.email!).fill(p.email); await page.getByLabel(T.password!, { exact: true }).fill(p.password); await page.getByRole('button', { name: T.signInDo!, exact: true }).click(); }
const synced = (page: Page) => expect(page.locator('.sync').first()).toHaveText(T.sync_done!);
const answers = async (p: Person) => Number((await sql<{ n: string }>(`select count(*) n from public.question_attempts where student_id = '${p.id}'`))[0]!.n);
const at = (p: Person, section: string) => `/mentor/${p.id}/${section}`;

test('the whole loop: invite, approve, learn, investigate, assign, complete, report', async ({ browser }) => {
  test.setTimeout(60_000);
  const [mentor, student] = await Promise.all([person('mentor'), person('student')]);
  const [{ page: m, problems: pm }, { page: s, problems: ps }] = await Promise.all([device(browser, mentor), device(browser, student)]);
  await expect(m).toHaveURL(/#\/mentor/); await go(m, '/mentor/settings', CLOUD);
  await m.locator('#invite').fill('Test'); await m.locator('.inline-form').filter({ has: m.locator('#invite') }).getByRole('button').click();
  const code = await m.getByTestId('invite-code').innerText();

  await onboard(s, CLOUD); await go(s, '/account', CLOUD);
  await s.getByLabel(T.inviteCode!).fill(code); await s.getByLabel(T.inviteCode!).press('Enter');
  const consent = s.locator('.card').filter({ hasText: T.shared1! }); await expect(consent.locator('.btn-primary')).toBeDisabled();
  await consent.getByRole('checkbox').check(); await consent.locator('.btn-primary').click(); await expect(s.getByText(T.rel_pending_guardian!)).toBeVisible();
  expect((await rpc<{ message: string }>(await token(mentor), 'sync_pull', { p_student: student.id, p_attempt_seq: 0, p_event_seq: 0 })).status).toBe(403);
  await s.getByLabel(T.guardianName!).fill('Test Guardian'); await s.getByLabel(T.newPin!).fill('482913'); await s.getByLabel(T.newPin!).press('Enter');
  await s.getByLabel(T.guardianPin!).first().fill('482913'); await s.getByLabel(T.guardianPin!).first().press('Enter'); await expect(s.getByText(T.rel_active!)).toBeVisible();

  // Mistakes in fraction multiplication and, before it, in the addition it builds on.
  const base = 'n5-fadd';
  for (const id of [base, 'n5-fmul']) { await go(s, `/lesson/${id}/3`, CLOUD); await expect(s.getByRole('heading', { level: 1 })).toContainText(title(id)); for (let i = 0; i < 4; i++) { await answer(s, false); await s.locator('.fb-again .btn-secondary').first().click(); } }
  await synced(s);
  await m.goto(CLOUD); await expect(m).toHaveURL(new RegExp(`${student.id}/overview`));
  await expect(m.locator('#main')).toContainText(T['iv_repeated-failures']!); await expect(m.locator('#main')).toContainText(title('n5-fmul'));

  await go(m, at(student, 'mistakes'), CLOUD); const card = m.locator('.card').filter({ has: m.getByRole('button', { name: T['m.revisePrereq']! }) }).first(); await expect(card).toContainText(title('n5-fmul'));
  await card.locator('details summary').first().click(); await card.locator('details button').last().click();
  const detail = m.getByRole('dialog'); await expect(detail).toContainText('987654'); await expect(detail).toContainText(T['m.expected']!); await m.keyboard.press('Escape');
  await card.getByRole('button', { name: T['m.revisePrereq']! }).click();
  const builder = m.getByRole('dialog'); await expect(builder.locator('.chips')).toContainText(title(base)); await expect(builder.getByText(T['m.preview']!.split('(')[0]!)).toBeVisible();
  await builder.getByLabel(T['m.instructions']!).fill('Test instructions'); await builder.locator('select').filter({ hasText: '15' }).selectOption('3'); await builder.getByRole('button', { name: T['m.assign']!, exact: true }).click(); await expect(builder).toHaveCount(0);

  // It arrives by itself, sits in the daily plan and is answered like any other work.
  await go(s, '/', CLOUD); const task = s.locator('.tasks a[href*="/assignment/"]'); await expect(task).toBeVisible(); await task.click();
  await expect(s.getByText('Test instructions')).toBeVisible(); await s.getByRole('button', { name: T.beginWork! }).click();
  for (let i = 0; i < 3; i++) { await expect(s.locator('.runner-top')).toContainText(`${i + 1} / 3`); await answer(s); const next = s.locator('.feedback .btn-primary'); if (await next.count()) await next.click(); }
  await expect(s.getByText(T.assignmentDone!)).toBeVisible(); await synced(s);

  await go(m, at(student, 'assignments'), CLOUD); await m.getByRole('button', { name: T['m.tabDone']! }).click(); await expect(m.locator('.card').first()).toContainText('3 / 3');
  await go(m, at(student, 'messages'), CLOUD); await m.locator('#message').fill('Well done'); await m.getByRole('button', { name: T.send! }).click(); await expect(m.locator('.thread')).toContainText('Well done');
  await go(s, '/messages', CLOUD); await expect(s.locator('.thread')).toContainText('Well done');

  await go(m, at(student, 'reports'), CLOUD); await expect(m.locator('#main')).toContainText('3 / 11');
  const file = m.waitForEvent('download'); await m.getByRole('button', { name: 'JSON' }).click(); const report = readFileSync((await (await file).path())!, 'utf8'); expect(JSON.parse(report)).toBeTruthy(); expect(report).not.toContain(student.email);
  const csv = m.waitForEvent('download'); await m.getByRole('button', { name: T['m.csvAnswers'] ?? /CSV/ }).last().click(); expect(readFileSync((await (await csv).path())!, 'utf8').trim().split('\n').length).toBeGreaterThanOrEqual(12);
  expect([...pm, ...ps]).toEqual([]);
});
test('one learner with two mentors: second code, choice of recipient, separate threads', async ({ browser }) => {
  test.setTimeout(60_000);
  const [first, second, student] = await Promise.all([person('mentor'), person('mentor'), person('student')]); await link(first, student);
  await rpc(await token(first), 'update_profile', { p_display_name: 'Anna', p_locale: 'hy', p_time_zone: 'Asia/Yerevan' });
  const { code } = (await rpc<{ code: string }>(await token(second), 'create_invitation', { p_label: 'second' })).body;
  const { page: s, problems } = await device(browser, student); await onboard(s, CLOUD); await go(s, '/account', CLOUD);
  await s.getByText(T.addMentor!).click(); await s.getByLabel(T.inviteCode!).fill(code); await s.getByLabel(T.inviteCode!).press('Enter');
  const consent = s.locator('.card').filter({ hasText: T.shared1! }); await consent.getByRole('checkbox').check(); await consent.locator('.btn-primary').click();
  await expect(s.getByText(T.rel_pending_guardian!)).toBeVisible();
  expect((await rpc(await token(second), 'sync_pull', { p_student: student.id, p_attempt_seq: 0, p_event_seq: 0 })).status).toBe(403);
  await s.getByLabel(T.guardianPin!).first().fill('482913'); await s.getByLabel(T.guardianPin!).first().press('Enter'); await expect(s.getByText(T.rel_active!)).toHaveCount(2);

  await go(s, '/messages', CLOUD); const pick = s.getByLabel(T.askWhom!); await expect(pick.locator('option')).toHaveCount(2); expect(await auditPage(s)).toEqual([]);
  await pick.selectOption(second.id); await s.locator('#message').fill('only for the second'); await s.getByRole('button', { name: T.send!, exact: true }).click(); await synced(s);
  await pick.selectOption({ label: 'Anna' }); await s.locator('#message').fill('only for Anna'); await s.getByRole('button', { name: T.send!, exact: true }).click(); await synced(s);
  await expect.poll(async () => (await sql<{ mentor_id: string }>(`select mentor_id from public.educational_messages where student_id = '${student.id}' order by created_at`)).map((x) => x.mentor_id)).toEqual([second.id, first.id]);
  const [{ page: a }, { page: b }] = await Promise.all([device(browser, first), device(browser, second)]);
  await go(a, at(student, 'messages'), CLOUD); await expect(a.locator('.thread')).toContainText('only for Anna'); await expect(a.locator('.thread')).not.toContainText('only for the second');
  await go(b, at(student, 'messages'), CLOUD); await expect(b.locator('.thread')).toContainText('only for the second'); await expect(b.locator('.thread')).not.toContainText('only for Anna');

  // Work given by one mentor is visible to both, but only its author can change it.
  await rpc(await token(second), 'save_assignment', { p: { id: crypto.randomUUID(), studentId: student.id, type: 'learn', lessonIds: ['n5-fadd'], questionIds: [], difficulty: 'any', estimatedMinutes: 15, dueOn: null, priority: 'normal', instructions: 'from the second', feedback: '', requireReasoning: false, status: 'active' } });
  await go(a, at(student, 'assignments'), CLOUD); await expect(a.locator('.card').first()).toContainText(T['m.otherMentor']!); await expect(a.getByRole('button', { name: T['m.edit']! })).toHaveCount(0);
  await go(b, at(student, 'assignments'), CLOUD); await expect(b.getByRole('button', { name: T['m.edit']! })).toHaveCount(1);
  expect(problems).toEqual([]);
});
test('offline work is sent once, and two devices end up the same', async ({ browser }) => {
  const student = await person('student'), { page: a } = await device(browser, student);
  await onboard(a, CLOUD); await synced(a); await a.evaluate(() => navigator.serviceWorker.ready); await a.waitForFunction(() => !!navigator.serviceWorker.controller);
  await go(a, '/lesson/n4-part/3', CLOUD); await expect(a.locator('.answer-field')).toBeVisible(); await a.context().setOffline(true);
  for (let i = 0; i < 3; i++) { await answer(a); await a.locator('.fb-good .btn-primary').click(); }
  await expect(a.locator('.sync').first()).toContainText(T.sync_offlinePending!.split('{')[0]!.trim()); expect(await answers(student)).toBe(0);
  await a.reload(); await expect(a.locator('.runner-top')).toContainText('4 / 6'); await a.context().setOffline(false); await synced(a); expect(await answers(student)).toBe(3);
  await a.reload(); await synced(a); expect(await answers(student)).toBe(3);
  const { page: b } = await device(browser, student, { viewport: { width: 390, height: 844 } }); await expect(b.locator('.hero')).toBeVisible(); await go(b, '/lesson/n4-part/5', CLOUD); await expect(b.locator('.evidence')).toContainText('3 / 3');
  await go(b, '/lesson/n4-part/3', CLOUD); await answer(b); await synced(b); await go(a, '/lesson/n4-part/5', CLOUD); await expect(a.locator('.evidence')).toContainText('4 / 4');
});
test('strangers see nothing and a revoked mentor loses access at once', async ({ browser }) => {
  const [mentor, other, student] = await Promise.all([person('mentor'), person('mentor'), person('student')]), { id, m: jwt, s: sjwt } = await link(mentor, student);
  const { page: s } = await device(browser, student); await onboard(s, CLOUD); await go(s, '/lesson/n4-part/3', CLOUD); await answer(s); await synced(s);
  const { page: m } = await device(browser, mentor); await expect(m).toHaveURL(/overview/); await expect(m.locator('#main')).toContainText(title('n4-part'));
  const { page: o } = await device(browser, other); await go(o, at(student, 'overview'), CLOUD); await expect(o.getByText(T['m.accessEnded']!)).toBeVisible();
  await s.goto(`${CLOUD}#${at(student, 'overview')}`); await expect(s.locator('#main')).not.toContainText(T['m.needsAttention'] ?? '—none—');
  expect((await rpc(sjwt, 'revoke_relationship', { p_id: id })).status).toBe(200);
  expect((await rpc(jwt, 'sync_pull', { p_student: student.id, p_attempt_seq: 0, p_event_seq: 0 })).status).toBe(403);
  await go(m, at(student, 'activity'), CLOUD); await m.reload(); await expect(m.locator('#main')).not.toContainText(title('n4-part'));
  expect((await rpc(null, 'sync_pull', { p_student: student.id, p_attempt_seq: 0, p_event_seq: 0 })).status).not.toBe(200);
  expect((await fetch(`${API}/auth/v1/signup`, { method: 'POST', body: '{}' })).status).toBe(422); expect(await answers(student)).toBe(1);
});
test('signing out removes the private copy and the next account starts clean', async ({ browser }) => {
  const [one, two] = await Promise.all([person('student'), person('student')]), { page } = await device(browser, one);
  await onboard(page, CLOUD); await go(page, '/lesson/n4-part/3', CLOUD); await answer(page); await synced(page); await go(page, '/account', CLOUD);
  await page.getByRole('button', { name: T.signOut!, exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: T.signOut!, exact: true }).click(); await expect(page.getByLabel(T.email!)).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).join())).not.toContain(one.id);
  await signIn(page, two); await onboard(page, CLOUD); await go(page, '/mistakes', CLOUD); expect(await answers(two)).toBe(0); await go(page, '/lesson/n4-part/5', CLOUD); await expect(page.locator('.evidence')).toHaveCount(1); await expect(page.locator('.evidence')).not.toContainText('1 / 1');
});
test('a wrong password explains itself and a forgotten one can be replaced', async ({ browser }) => {
  const student = await person('student'), page = await (await browser.newContext()).newPage(); await page.goto(CLOUD); await signIn(page, { ...student, password: 'not-the-password' }); await expect(page.getByRole('alert')).toHaveText(T.auth_invalid_credentials!);
  await page.getByRole('button', { name: T.forgot! }).click(); await page.getByLabel(T.email!).fill(student.email); await page.getByRole('button', { name: T.sendReset! }).click(); await expect(page.getByText(T.resetSent!)).toBeVisible();
  const mail = (await api<{ email: string; link: string }[]>('/__test/outbox')).filter((x) => x.email === student.email).at(-1)!; await page.goto(mail.link);
  await expect(page.getByRole('heading', { name: T.newPassword! })).toBeVisible(); await page.getByLabel(T.newPassword!, { exact: true }).fill('a-new-test-password'); await page.getByLabel(T.repeatPassword!).fill('a-new-test-password'); await page.getByLabel(T.repeatPassword!).press('Enter');
  await expect(page.getByRole('button', { name: T.next2!, exact: true })).toBeVisible(); expect(page.url()).not.toContain('code=');
});
test('mentor second factor: set up, then required at the next sign-in', async ({ browser }) => {
  const [mentor, student] = await Promise.all([person('mentor'), person('student')]); await link(mentor, student); const { page } = await device(browser, mentor); await go(page, '/mentor/settings', CLOUD);
  await page.getByRole('button', { name: T.mfaSetup! }).click(); const secret = await page.locator('.secret').innerText(); await page.getByLabel(T.mfaCode!).fill('000000'); await page.getByRole('dialog').locator('.btn-primary').click(); await expect(page.getByText(T.auth_mfa_verification_failed!)).toBeVisible();
  await page.getByLabel(T.mfaCode!).fill(totp(secret)); await page.getByRole('dialog').locator('.btn-primary').click(); await expect(page.getByText(T.mfaIsOn!)).toBeVisible();
  // The password alone now opens nothing in the database, whatever the page shows.
  const weak = await token(mentor); expect((await rpc<unknown[]>(weak, 'mentor_students')).body ?? []).toEqual([]); expect((await rpc(weak, 'sync_pull', { p_student: student.id, p_attempt_seq: 0, p_event_seq: 0 })).status).toBe(403);
  const { page: again } = await device(browser, mentor); await expect(again.getByRole('heading', { name: T.mfaTitle! })).toBeVisible(); await again.getByLabel(T.mfaCode!).fill(totp(secret)); await again.getByRole('button', { name: T.confirm! }).click(); await expect(again).toHaveURL(/#\/mentor/); await expect(again.getByLabel(T.mfaCode!)).toHaveCount(0);
  // A reset link alone must not bypass the second factor.
  const third = await (await browser.newContext()).newPage(); await third.goto(CLOUD); await third.getByRole('button', { name: T.forgot! }).click(); await third.getByLabel(T.email!).fill(mentor.email); await third.getByRole('button', { name: T.sendReset! }).click(); await expect(third.getByText(T.resetSent!)).toBeVisible();
  await third.goto((await api<{ email: string; link: string }[]>('/__test/outbox')).filter((x) => x.email === mentor.email).at(-1)!.link); await third.getByLabel(T.mfaCode!).fill(totp(secret)); await third.getByRole('button', { name: T.confirm! }).click(); await expect(third.getByRole('heading', { name: T.newPassword! })).toBeVisible();
});
test('every mentor page is clean and accessible in both languages, on phone and desktop', async ({ browser }) => {
  const [mentor, student] = await Promise.all([person('mentor'), person('student')]); await link(mentor, student);
  const { page: s } = await device(browser, student); await onboard(s, CLOUD); await go(s, '/lesson/n5-fadd/3', CLOUD); await answer(s); await s.locator('.fb-good .btn-primary').click(); await answer(s, false); await synced(s);
  const { page, problems } = await device(browser, mentor); await expect(page).toHaveURL(/overview/);
  for (const [dict, lang, width] of [[T, 'hy', 1280], [T, 'hy', 360], [EN, 'en', 360]] as const) {
    await page.setViewportSize({ width, height: 800 });
    if (lang === 'en') { await go(page, '/mentor/settings', CLOUD); await page.getByRole('radio').nth(1).click(); await expect(page.getByRole('heading', { level: 1, name: EN['m.settings']! })).toBeVisible(); }
    for (const [r, key] of [['overview', ''], ['activity', 'm.activity'], ['map', ''], ['map?view=links&lesson=n5-fadd', ''], ['map?view=grades', ''], ['mistakes', 'm.mistakes'], ['assignments', 'm.assignments'], ['assessments', 'm.assessments'], ['planner', ''], ['reports', 'm.reports'], ['messages', 'm.messages']] as const) {
      await go(page, at(student, r), CLOUD); await expect(page.locator('#main h1')).toHaveText(key ? dict[key]! : /./); await noOverflow(page, `${r} ${lang}`); expect(await page.locator('#main').innerText()).not.toMatch(/undefined|NaN|\[object|\{\w+\}/);
    }
  }
  await go(page, '/mentor/activity', CLOUD); await expect(page).toHaveURL(new RegExp(`${student.id}/overview`)); expect(problems).toEqual([]);
  const audit: Record<string, string[]> = {}; for (const width of [390, 1280]) { await page.setViewportSize({ width, height: 860 }); for (const r of ['overview', 'activity', 'map?view=links&lesson=n5-fadd', 'mistakes', 'assignments', 'assessments', 'planner', 'reports', 'messages']) { await go(page, at(student, r), CLOUD); await expect(page.locator('#main h1').first()).toBeVisible(); const p = await auditPage(page); if (p.length) audit[`${r} ${width}`] = p; } }
  expect(audit).toEqual({});
});
test('planner changes reach the student with the reason', async ({ browser }) => {
  const [mentor, student] = await Promise.all([person('mentor'), person('student')]); await link(mentor, student);
  const { page: s } = await device(browser, student); await onboard(s, CLOUD); await go(s, '/', CLOUD); const { page: m } = await device(browser, mentor); await expect(m).toHaveURL(/overview/); await go(m, at(student, 'planner'), CLOUD);
  await m.locator('#main input[type=number]').first().fill('45'); await m.locator('#main textarea').last().fill('Test reason'); await m.getByRole('button', { name: T['m.savePlan']! }).click();
  await expect(s.locator('#main')).toContainText('Test reason'); await go(s, '/settings', CLOUD); await expect(s.getByRole('radio', { name: T.minutesN!.replace('{n}', '45') })).toBeChecked();
});
test('a scratchpad reaches the mentor only when the learner attaches it, and can be taken back', async ({ browser }) => {
  const [mentor, other, student] = await Promise.all([person('mentor'), person('mentor'), person('student')]), { m: jwt } = await link(mentor, student), stranger = await token(other);
  const { page: s, problems: ps } = await device(browser, student); await onboard(s, CLOUD); await go(s, '/lesson/n4-part/3', CLOUD); await s.locator('.pad-toggle').click(); const sheet = s.locator('.pad-page.live'); await sheet.scrollIntoViewIfNeeded();
  const r = (await sheet.boundingBox())!; await s.mouse.move(r.x + 40, r.y + 40); await s.mouse.down(); await s.mouse.move(r.x + 160, r.y + 90); await s.mouse.up(); await expect(sheet).toHaveAttribute('aria-label', T.padPage!.replace('{n}', '1'));
  const rows = async () => Number((await sql<{ n: string }>(`select count(*) n from public.shared_drawings where student_id = '${student.id}'`))[0]!.n), ask = async (attach: boolean, text: string) => { await s.getByRole('button', { name: T.askMentor! }).click(); const d = s.getByRole('dialog'); await d.getByLabel(T.messageOptional!).fill(text); const box = d.getByRole('switch').or(d.getByRole('checkbox')); await expect(box).not.toBeChecked(); if (attach) await box.check(); await d.locator('.btn-primary').click(); await expect(d).toHaveCount(0); await synced(s); };
  await ask(false, 'without the page'); await expect.poll(async () => (await sql(`select id from public.educational_messages where student_id = '${student.id}'`)).length).toBe(1); expect(await rows()).toBe(0);
  await ask(true, 'with the page'); await expect.poll(rows).toBe(1); const id = (await sql<{ message_id: string }>(`select message_id from public.shared_drawings where student_id = '${student.id}'`))[0]!.message_id;
  expect((await rpc<{ items: unknown[] }>(jwt, 'get_drawing', { p_message: id })).body.items).toHaveLength(1); expect((await rpc(stranger, 'get_drawing', { p_message: id })).body).toBeNull(); expect((await rpc(null, 'get_drawing', { p_message: id })).status).not.toBe(200);
  const { page: m, problems: pm } = await device(browser, mentor); await expect(m).toHaveURL(/overview/); await go(m, at(student, 'messages'), CLOUD); await expect(m.locator('.shared-drawing')).toHaveCount(1); await m.locator('.shared-drawing .btn').first().click(); await expect(m.getByRole('dialog').locator('.pad-page path')).toHaveCount(1); await m.keyboard.press('Escape');
  await go(s, '/messages', CLOUD); await s.getByRole('button', { name: T.padWithdraw! }).click(); await expect.poll(rows).toBe(0); expect((await rpc(jwt, 'get_drawing', { p_message: id })).body).toBeNull(); expect([...ps, ...pm]).toEqual([]);
});
test('a test account can export and delete itself', async ({ browser }) => {
  const student = await person('student'), { page } = await device(browser, student); await onboard(page, CLOUD); await go(page, '/lesson/n4-part/3', CLOUD); await answer(page); await synced(page); await go(page, '/account', CLOUD);
  const file = page.waitForEvent('download'); await page.getByRole('button', { name: T.exportAccount! }).click(); expect(readFileSync((await (await file).path())!, 'utf8')).toMatch(/n4-part[\s\S]*"sharedDrawings"/);
  await page.getByRole('button', { name: T.deleteAccount!, exact: true }).click(); await page.getByLabel(T.typeEmail!).fill(student.email); await page.getByRole('dialog').getByRole('button', { name: T.deleteForever! }).click(); await expect(page.getByLabel(T.password!, { exact: true })).toBeVisible();
  expect(await answers(student)).toBe(0); expect(await sql(`select id from auth.users where id = '${student.id}'`)).toHaveLength(0);
});
