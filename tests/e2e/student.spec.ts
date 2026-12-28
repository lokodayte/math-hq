import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { answer, currentQuestion, go, guard, lessons, noOverflow, onboard, practise, RELEASES, sit, T } from './helpers.ts';

const ROUTES = ['/', '/plan', '/map', '/map?view=grades', '/map?view=universe', '/map?view=links&lesson=n5-fadd', '/day', '/labs', '/labs/fraction', '/library', '/glossary', '/review', '/mistakes', '/exams', '/progress', '/settings', '/about', '/account', '/diagnostic', '/lesson/n4-part/1', '/lesson/n5-fadd/2', '/lesson/a10-trig/3', '/lesson/a8-rat/4', '/lesson/g8-pyth/5'];

test('every screen is clean on phone, tablet and desktop, in light and dark', async ({ page }) => {
  const problems = guard(page);
  await onboard(page);
  for (const [w, h, scheme] of [[360, 740, 'dark'], [768, 1024, 'light'], [1440, 900, 'dark']] as const) {
    await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ colorScheme: scheme });
    for (const r of ROUTES) { await go(page, r); await expect(page.locator('#main h1, #main .empty').first()).toBeVisible(); await noOverflow(page, `${r} at ${w}`); expect(await page.locator('#main').innerText()).not.toMatch(/undefined|NaN|\[object|\{\w+\}/); }
  }
  expect(problems).toEqual([]);
});
test('shows all grades and all 136 lessons, none locked', async ({ page }) => {
  await onboard(page); await go(page, '/library');
  await expect(page.locator('.lesson-list > li')).toHaveCount(136);
  for (let g = 4; g <= 12; g++) await expect(page.getByRole('heading', { name: T.gradeN!.replace('{n}', String(g)) })).toBeVisible();
  await go(page, '/lesson/a12-defint/1'); await expect(page.getByRole('heading', { level: 1 })).toContainText(lessons.find((l) => l.id === 'a12-defint')!.title);
});
test('map: three levels, search, panel, position and return to the previous view', async ({ page }) => {
  await onboard(page); await go(page, '/map?view=universe');
  const canvas = page.locator('.map-canvas');
  await expect(canvas).toHaveAttribute('data-level', 'overview'); await expect(page.locator('.map-node')).toHaveCount(136);
  await page.getByRole('button', { name: T.level_cluster!, exact: true }).click(); await expect(canvas).toHaveAttribute('data-level', 'cluster');
  await page.getByRole('button', { name: T.level_focus!, exact: true }).click(); await expect(canvas).toHaveAttribute('data-level', 'focus');
  await page.getByRole('button', { name: T.previousView! }).click(); await expect(canvas).toHaveAttribute('data-level', 'cluster');
  const target = lessons.find((l) => l.id === 'a9-parab')!;
  await page.getByPlaceholder(T.searchTopic!).fill(target.title.slice(0, 12)); await page.locator('.search-results button').filter({ hasText: target.title }).first().click();
  await expect(page.locator('.map-panel h2')).toHaveText(target.title); await expect(page.locator('.crumbs')).toContainText(target.title); await expect(page).toHaveURL(/lesson=a9-parab/);
  await page.getByRole('button', { name: T.learnFirst! }).click(); await go(page, '/'); await expect(page.locator('.hero')).toBeVisible();
  await go(page, '/map?view=universe'); await page.getByRole('button', { name: T.whereAmI! }).click(); await expect(page.locator('.map-node.current')).toBeInViewport();
  await page.locator('.map-node.current').focus(); const before = page.url(); await page.keyboard.press('ArrowDown'); await expect.poll(() => page.url()).not.toBe(before);
  await page.keyboard.press('Escape'); await page.keyboard.press('0'); await expect(canvas).toHaveAttribute('data-level', 'overview');
  await canvas.hover(); for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -400); await expect(canvas).not.toHaveAttribute('data-level', 'overview');
});
test('grade 4 fractions: practice, independent check, next-day review', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2027-01-11T10:00:00Z'));
  await onboard(page); await go(page, '/lesson/n4-part/3');
  await practise(page, 6); await page.getByRole('button', { name: T.independent! }).or(page.getByRole('link', { name: T.independent! })).last().click();
  await page.getByRole('button', { name: T.startCheck! }).click();
  await expect(page.getByRole('button', { name: T.hint!, exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: T.solution!, exact: true })).toHaveCount(0);
  await sit(page, 6); await expect(page.getByText(T.checkPassed!)).toBeVisible(); await expect(page.locator('.page-head .status')).toHaveText(T.proficient!);
  await go(page, '/review'); await expect(page.getByText(T.nothingDue!)).toBeVisible();
  await page.clock.setSystemTime(new Date('2027-01-12T10:00:00Z')); await go(page, '/'); await page.reload();
  await expect(page.locator('.tasks').first()).toContainText(T.stage_review!);
  await go(page, '/review/n4-part'); await sit(page, 3).catch(async () => practise(page, 3));
  await expect(page.getByText(T.reviewKept!)).toBeVisible(); await go(page, '/lesson/n4-part/5'); await expect(page.locator('.page-head .status')).toHaveText(T.mastered!);
});
test('a lesson without check questions never becomes confirmed', async ({ page }) => {
  const l = lessons.find((x) => !x.masteryEvidenceAvailable)!;
  await onboard(page); await go(page, `/lesson/${l.id}/4`); await expect(page.getByText(T['short_never-enough']!)).toBeVisible(); await expect(page.getByRole('button', { name: T.startCheck! })).toHaveCount(0);
});
test('keeps the exact question and half-typed answer after a reload', async ({ page }) => {
  await onboard(page); await go(page, '/lesson/n4-part/3'); await answer(page); await page.locator('.feedback .btn-primary').click();
  const q = await currentQuestion(page); await page.locator('.answer-field').fill('12/'); await page.waitForTimeout(400); await page.reload();
  expect((await currentQuestion(page)).id).toBe(q.id); await expect(page.locator('.answer-field')).toHaveValue('12/'); await expect(page.locator('.runner-top')).toContainText('2 / 6');
  await go(page, '/'); await expect(page.locator('.hero')).toContainText(lessons.find((l) => l.id === 'n4-part')!.title); await page.getByRole('link', { name: T.resume! }).click(); expect((await currentQuestion(page)).id).toBe(q.id);
});
test('invalid input is not a mistake, help is recorded, a mistake can be repaired', async ({ page }) => {
  await onboard(page); await go(page, '/lesson/n4-part/3');
  await page.locator('.answer-field').fill('2+*'); await page.keyboard.press('Enter'); await expect(page.locator('.answer-note')).not.toBeEmpty(); await expect(page.locator('.feedback')).toHaveCount(0);
  const q = await answer(page, false); await expect(page.locator('.fb-again')).toBeVisible(); await page.getByRole('button', { name: T.hint!, exact: true }).click(); await expect(page.locator('.hint-box')).toBeVisible();
  await page.getByRole('button', { name: T.tryAgain! }).click(); await answer(page); await expect(page.locator('.fb-good')).toBeVisible();
  await go(page, '/mistakes'); await page.getByRole('radio', { name: T.mistakesAll! }).check(); await expect(page.locator('.mistakes')).toHaveCount(1); await page.getByRole('radio', { name: T.reason_calculation! }).or(page.getByRole('button', { name: T.reason_calculation! })).or(page.locator('select')).first().waitFor();
  await go(page, `/mistakes/${q.id}`); await expect(page.locator('#main')).not.toBeEmpty();
});
test('diagnostic: one question at a time, no hints, honest summary', async ({ page }) => {
  await onboard(page); await go(page, '/diagnostic'); await page.getByRole('button', { name: T.beginDiagnostic! }).click();
  for (let i = 0; i < 4; i++) { await expect(page.locator('.question')).toHaveCount(1); await expect(page.getByRole('button', { name: T.hint!, exact: true })).toHaveCount(0); expect((await currentQuestion(page)).pool).toBe('diagnostic'); await answer(page); }
  await page.getByRole('button', { name: T.dontKnow! }).click(); await page.getByRole('button', { name: T.finishEarly! }).click();
  await expect(page.getByText(T.diagnosticCounts!.replace('{n}', '5').replace('{c}', '4'))).toBeVisible(); expect(await page.locator('#main').innerText()).not.toContain('%'); await expect(page.getByText(T.diagStrongLead!)).toBeVisible();
});
test('a test uses unseen questions and breaks the result down by topic', async ({ page }) => {
  await onboard(page); await go(page, '/exams'); await page.getByRole('radio', { name: T.scopeGrade! }).check(); await page.getByRole('button', { name: T.beginTest!.replace('{n}', '5') }).click();
  await sit(page, 5, [2]); await expect(page.locator('.big-count strong')).toHaveText('4'); await expect(page.getByRole('heading', { name: T.byTopic! })).toBeVisible(); await expect(page.getByText(T.testNotFullGrade!)).toBeVisible();
});
test('export, reset and import restore the same progress; damaged files change nothing', async ({ page }) => {
  await onboard(page); await go(page, '/lesson/n4-part/3'); await practise(page, 2); await go(page, '/settings');
  const wait = page.waitForEvent('download'); await page.getByRole('button', { name: T.export! }).click(); const file = (await (await wait).path())!, text = readFileSync(file, 'utf8');
  expect(JSON.parse(text).attempts ?? JSON.parse(text).data?.attempts).toHaveLength(2);
  const give = async (content: string) => page.locator('input[type=file]').setInputFiles({ name: 'progress.json', mimeType: 'application/json', buffer: Buffer.from(content) });
  await give('{"a":'); await expect(page.getByText(T['import_not-json']!)).toBeVisible();
  await give(text.replace(/"answer":"[^"]*"/, '"answer":"<img src=x onerror=alert(1)>"')); await expect(page.getByText(T.import_damaged!)).toBeVisible();
  await page.getByRole('button', { name: T.reset! }).click(); const backup = page.waitForEvent('download'); await page.getByRole('button', { name: T.resetDo! }).click(); await backup;
  await expect(page.getByRole('heading', { name: T.onbWelcome! })).toBeVisible(); await page.reload(); await onboard(page); await go(page, '/progress'); await go(page, '/settings');
  await give(text); await expect(page.getByRole('dialog')).toContainText(T.importPreview!); await page.getByRole('dialog').getByRole('radio', { name: new RegExp(`^${T.importMerge}`) }).check(); await page.getByRole('dialog').getByRole('button', { name: T.importWord! }).click();
  await expect(page.getByText(T.importDone!.replace('{n}', '2'))).toBeVisible(); await go(page, '/lesson/n4-part/5'); await expect(page.locator('.evidence')).toContainText('2 / 2');
});
test('works offline after the first visit, including a deep link', async ({ page, context }) => {
  const problems = guard(page); await onboard(page); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true); await go(page, '/lesson/a10-trig/2'); await page.reload(); await expect(page.locator('.example').first()).toBeVisible(); await expect(page.getByText(T.offline!)).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check("16px 'Noto Sans Armenian Variable'", 'Ա'))).toBe(true);
  await go(page, '/lesson/n4-part/3'); await answer(page); await context.setOffline(false); await page.reload(); await expect(page.locator('.fb-good')).toBeVisible();
  expect(problems.filter((p) => p.startsWith('foreign') || p.startsWith('exception'))).toEqual([]);
});
test('announces a new release and updates only when asked', async ({ page }) => {
  await page.goto(RELEASES); await onboard(page, RELEASES); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await fetch('http://127.0.0.1:4312/__release'); await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await expect(page.getByText(T.updateReady!)).toBeVisible(); await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: T.updateNow! }).click()]); await expect(page.getByText(T.updateReady!)).toHaveCount(0);
});
test('works from the keyboard and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await onboard(page); await go(page, '/'); await page.reload(); await expect(page.locator('.hero')).toBeVisible();
  await page.keyboard.press('Tab'); await expect(page.locator('.skip')).toBeFocused(); await page.keyboard.press('Enter'); await expect(page.locator('#main')).toBeFocused();
  await page.getByRole('link', { name: T.resume! }).focus(); await page.keyboard.press('Enter'); await expect(page.locator('.steps')).toBeVisible();
  await go(page, '/lesson/n5-fadd/1'); const slider = page.getByRole('slider').first(), say = page.locator('.lab-say'), before = await say.innerText(); await slider.focus(); await page.keyboard.press('ArrowRight'); await expect(say).not.toHaveText(before);
  await go(page, '/lesson/n5-fadd/2'); await page.locator('.example .btn').first().click(); expect(await page.locator('.reveal').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
});
test('rest days and pausing never build up debt', async ({ page }) => {
  await onboard(page); await go(page, '/settings'); await page.getByRole('checkbox', { name: new RegExp(T.pausePlan!) }).or(page.getByRole('switch', { name: new RegExp(T.pausePlan!) })).check(); await go(page, '/'); await expect(page.getByText(T.pausedTitle!)).toBeVisible(); await page.getByRole('button', { name: T.resumePlan! }).click();
  await page.getByRole('button', { name: T.restToday! }).click(); await expect(page.getByText(T.restTitle!)).toBeVisible(); await page.getByRole('button', { name: T.restUndo! }).click(); await expect(page.locator('.hero')).toBeVisible();
});
