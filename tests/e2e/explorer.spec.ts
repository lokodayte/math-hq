import { expect, type Page, test } from '@playwright/test';
import { auditPage } from '../support/audit-page.ts';
import { answer, currentQuestion, go, guard, LOCAL, noOverflow, onboard, practise, sit, T } from './helpers.ts';

const LABS = ['place', 'line', 'round', 'array', 'division', 'equivalent', 'fcircle', 'fraction', 'multiply', 'decimal', 'percent', 'ratio', 'balance', 'tiles', 'point', 'linear', 'system', 'parabola', 'quadineq', 'inequality', 'abs', 'transform', 'poly', 'exp', 'log', 'angle', 'parallel', 'triangle', 'sides', 'congruent', 'similar', 'pyth', 'quad', 'rect', 'area', 'circleArea', 'inscribed', 'symmetry', 'vector', 'distance', 'solids', 'rt', 'circle', 'wave', 'arith', 'geom', 'limit', 'derivative', 'extrema', 'integral', 'mean', 'hist', 'dice', 'indep', 'normal', 'corr', 'pascal', 'sets'];
const BAD = /undefined|NaN|Infinity|\[object|\{\w+\}/;
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
/** The kinds of help open one after another in the side column. */
const ladder = (page: Page) => page.locator('.ladder');

test('welcome: every step can be answered, revisited and is kept', async ({ page }) => {
  await page.goto(LOCAL); await expect(page.getByRole('heading', { name: T.onbWelcome! })).toBeVisible(); await page.getByLabel(T.nickname!).fill('Test');
  const next = page.getByRole('button', { name: T.next2!, exact: true }); await next.click(); await page.getByRole('radio', { name: '7', exact: true }).check(); await next.click();
  await page.getByRole('radio', { name: T.minutesN!.replace('{n}', '45') }).check(); await page.getByRole('button', { name: T.back!, exact: true }).click(); await expect(page.getByRole('radio', { name: '7', exact: true })).toBeChecked(); await next.click(); await next.click();
  await page.getByRole('button', { name: T.skipForNow! }).click(); await expect(page.locator('.hero')).toBeVisible();
  await go(page, '/settings'); await expect(page.getByLabel(T.nickname!)).toHaveValue('Test'); await expect(page.getByRole('radio', { name: T.minutesN!.replace('{n}', '45') })).toBeChecked();
});
test('the light theme is the default, and an explicit choice is kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' }); await onboard(page); expect(await theme(page)).toBe('light');
  await go(page, '/settings'); await page.getByRole('radio', { name: T.themeDark!, exact: true }).check(); expect(await theme(page)).toBe('dark'); await page.reload(); await expect(page.locator('#main h1')).toBeVisible(); expect(await theme(page)).toBe('dark');
  await page.getByRole('radio', { name: T.themeSystem! }).check(); expect(await theme(page)).toBe('dark'); await page.emulateMedia({ colorScheme: 'light' }); await expect.poll(() => theme(page)).toBe('light');
});
test('the four map views show one topic and lead to its lesson', async ({ page }) => {
  await onboard(page); await go(page, '/map'); await expect(page.locator('.journey .stop.stop-here, .journey .stop-text .stop-here')).not.toHaveCount(0); await expect(page.locator('.journey .stop-text .stop-here')).toHaveCount(1);
  const view = (k: string) => page.locator('.map-views').getByRole('button', { name: new RegExp(`^${T[k]!}`) });
  await view('mv_grades').click(); await expect(page.locator('.terrace')).toHaveCount(9);
  await view('mv_universe').click(); await expect(page.locator('.map-node')).toHaveCount(136);
  await go(page, '/map?view=links&lesson=n5-fadd'); await expect(page.locator('.link-graph .centre')).toHaveCount(1); await expect(page.locator('.link-node').first()).toBeVisible();
  const other = page.locator('.link-graph .link-node:not(.centre)').first(), before = page.url(); await other.click(); await expect.poll(() => page.url()).not.toBe(before);
  await page.locator('.link-row.parts a').first().click(); await expect(page.locator('.steps')).toBeVisible();
});
test('help grows step by step, the solution counts as shown, and a new problem follows it', async ({ page }) => {
  await onboard(page); await go(page, '/lesson/n5-fadd/3'); const q = await currentQuestion(page), solution = ladder(page).getByRole('button', { name: T.as_solution! });
  await expect(solution).toHaveCount(0); await answer(page, false); await expect(page.locator('.fb-again')).toBeVisible();
  const kinds = [T.as_hint!, T.as_example!, T.as_partial!]; let opened = 0;
  for (const k of kinds) { const b = ladder(page).getByRole('button', { name: k, exact: true }); if (await b.count()) { await b.click(); await expect(ladder(page).locator('.hint-box')).toHaveCount(++opened); } }
  expect(opened).toBeGreaterThanOrEqual(2); await solution.click(); await expect(ladder(page).locator('.solution')).toBeVisible();
  await page.getByRole('button', { name: T.freshOne! }).click(); await expect(page.locator('.runner-top')).toContainText('2 / 7'); expect((await currentQuestion(page)).id).not.toBe(q.id);
  await answer(page); await expect(page.locator('.fb-good')).toBeVisible(); await expect(page.getByText(T.assistedNote!)).toHaveCount(0);
});
test('scratchpad: draw, write, undo, erase, keep, clear; nothing leaves the device', async ({ page }) => {
  const sent: string[] = []; page.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
  await onboard(page); await go(page, '/lesson/n4-part/3'); await page.locator('.pad-toggle').click(); const sheet = page.locator('.pad-page.live'), count = (n: number) => expect(sheet).toHaveAttribute('aria-label', T.padPage!.replace('{n}', String(n)));
  await sheet.scrollIntoViewIfNeeded(); const tool = (k: string) => page.locator('.pad-tools').getByRole('button', { name: T[k]!, exact: true });
  const drag = async (a: [number, number], b: [number, number]) => { await sheet.scrollIntoViewIfNeeded(); const r = (await sheet.boundingBox())!; await page.mouse.move(r.x + r.width * a[0], r.y + r.height * a[1]); await page.mouse.down(); await page.mouse.move(r.x + r.width * (a[0] + b[0]) / 2, r.y + r.height * (a[1] + b[1]) / 2); await page.mouse.move(r.x + r.width * b[0], r.y + r.height * b[1]); await page.mouse.up(); };
  await count(0); await drag([0.1, 0.2], [0.3, 0.3]); await count(1);
  let n = 1; for (const k of ['pad_line', 'pad_rect', 'pad_circle', 'pad_triangle']) { await tool(k).click(); await expect(tool(k)).toHaveAttribute('aria-pressed', 'true'); await drag([0.1 + n * 0.17, 0.5], [0.22 + n * 0.17, 0.8]); await count(++n); }
  await tool('pad_text').click(); const r = (await sheet.boundingBox())!; await page.mouse.click(r.x + r.width * 0.55, r.y + r.height * 0.25); await page.keyboard.type('3/4'); await page.keyboard.press('Enter'); await count(6); await expect(sheet.locator('text')).toHaveText('3/4');
  await tool('padUndo').click(); await count(5); await tool('padRedo').click(); await count(6);
  await tool('pad_erase').click(); await drag([0.05, 0.15], [0.2, 0.25]); await count(5);
  await page.waitForTimeout(200); await page.reload(); await count(5); await answer(page); await page.locator('.feedback .btn-primary').click(); await count(0);
  await page.waitForTimeout(200); await go(page, '/lesson/n4-part/1'); await go(page, '/lesson/n4-part/3'); await drag([0.1, 0.2], [0.3, 0.3]); await tool('padClear').click(); await page.getByRole('dialog').getByRole('button', { name: T.padClearDo!, exact: true }).click(); await count(0);
  expect(sent).toEqual([]);
});
test('the end of a day names what was learnt and nothing that did not happen', async ({ page }) => {
  await onboard(page); await go(page, '/day'); await expect(page.getByText(T.dayNothing!)).toBeVisible();
  await go(page, '/lesson/n4-part/3'); await practise(page, 6); await go(page, '/day'); await expect(page.locator('.day')).toContainText(T.daySolo!.replace('{n}', '6').replace('{of}', '6')); await expect(page.locator('.day-list a').first()).toBeVisible();
  await go(page, '/lesson/n4-part/4'); await page.getByRole('button', { name: T.startCheck! }).click(); await sit(page, 6, [0, 1, 2, 3]); await go(page, '/progress'); expect(await page.locator('#main').innerText()).not.toMatch(BAD);
});
for (let part = 0; part < 3; part++) test(`every laboratory works at its limits (${part + 1} of 3)`, async ({ page }) => {
  const problems = guard(page); await onboard(page);
  for (const id of LABS.filter((_, i) => i % 3 === part)) {
    await go(page, `/labs/${id}`); await expect(page.locator('.lab').first()).toBeVisible(); const say = page.locator('.lab-say').first(), sliders = page.locator('.lab input[type=range]');
    for (const key of ['Home', 'End']) { for (let i = 0; i < await sliders.count(); i++) await sliders.nth(i).press(key); const text = await page.locator('.lab').first().innerText(); expect(text, `${id} at ${key}`).not.toMatch(BAD); expect(await page.locator('.lab svg').first().evaluate((s) => s.outerHTML), id).not.toMatch(/NaN|Infinity|undefined/); }
    if (await say.count()) await expect(say).not.toBeEmpty();
  }
  expect(problems).toEqual([]);
});
const VIEWS = ['/', '/map', '/map?view=grades', '/map?view=links&lesson=n5-fadd', '/map?view=universe', '/lesson/n5-fadd/1', '/lesson/n5-fadd/2', '/lesson/n5-fadd/3', '/day', '/progress', '/labs', '/labs/parabola', '/library', '/glossary', '/mistakes', '/settings', '/diagnostic', '/exams', '/account'];
for (const look of ['light', 'dark'] as const) test(`names, headings, targets and contrast hold on every screen (${look})`, async ({ page }) => {
  await onboard(page); await go(page, '/settings'); await page.getByRole('radio', { name: look === 'dark' ? T.themeDark! : T.themeLight!, exact: true }).check(); await go(page, '/lesson/n5-fadd/3'); await answer(page, false);
  const found: Record<string, string[]> = {};
  for (const width of [390, 1280]) { await page.setViewportSize({ width, height: 860 }); for (const r of VIEWS) { await go(page, r); await expect(page.locator('#main h1').first()).toBeVisible(); await expect(page.locator('.loading')).toHaveCount(0); const p = await auditPage(page); if (p.length) found[`${r} ${width}`] = p; } }
  expect(found).toEqual({});
});
test('phone, tablet and landscape sizes keep everything reachable', async ({ page }) => {
  await onboard(page);
  for (const [w, h] of [[320, 640], [390, 844], [844, 390], [768, 1024], [1024, 768], [1920, 1080]] as const) { await page.setViewportSize({ width: w, height: h }); for (const r of ['/', '/map', '/map?view=universe', '/map?view=links&lesson=n5-fadd', '/lesson/n5-fadd/1', '/lesson/n5-fadd/3', '/labs/linear', '/day']) { await go(page, r); await expect(page.locator('#main h1').first()).toBeVisible(); await noOverflow(page, `${r} at ${w}x${h}`); } }
});
