import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { API, CLOUD, LOCAL, RELEASES } from '../support/e2e-setup.ts';
export { API, CLOUD, LOCAL, RELEASES };

const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
export const T: Record<string, string> = { ...read('src/i18n/hy.json'), ...read('content/ui.hy.json'), ...read('src/i18n/mentor.hy.json') };
export const EN: Record<string, string> = { ...T, ...read('src/i18n/shared.en.json'), ...read('src/i18n/mentor.en.json') };
interface Q { id: string; lessonId: string; question: string; answer: string; pool: string }
export const lessons: { id: string; title: string; grade: number; practice: Q[]; masteryEvidenceAvailable: boolean }[] = read('content/curriculum.json');
const variants: Q[] = read('content/variants.json'), questions = [...variants, ...lessons.flatMap((l) => l.practice)];

/** Collects everything a page should never do: log an error, throw, or contact another origin. */
export function guard(page: Page, allowed: string[] = []) {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`));
  page.on('request', (r) => { const o = new URL(r.url()); if (/^(https?|wss?):$/.test(o.protocol) && ![LOCAL, CLOUD, RELEASES, ...allowed].some((a) => new URL(a).host === o.host)) problems.push(`foreign request: ${o.origin}`); });
  return problems;
}
export async function onboard(page: Page, base = LOCAL) {
  if (base === LOCAL) await page.goto(base);
  await page.getByRole('button', { name: T.next2!, exact: true }).click();
  await page.getByRole('button', { name: T.next2!, exact: true }).click();
  await page.getByRole('button', { name: T.startGrade4! }).click();
  await expect(page.locator('.steps')).toBeVisible();
}
export const go = (page: Page, path: string, base = LOCAL) => page.goto(`${base}#${path}`);
/** The accessible source text of the current question, as the content file has it. */
export async function currentQuestion(page: Page): Promise<Q> {
  const shown = await page.locator('.runner .question').evaluate((el) => { const c = el.cloneNode(true) as HTMLElement; c.querySelectorAll('[aria-hidden=true]').forEach((x) => x.remove()); return c.textContent ?? ''; });
  const flat = (s: string) => s.replace(/\s+/g, ''), q = questions.find((x) => flat(x.question) === flat(shown));
  if (!q) throw new Error(`question not found in the content: ${shown}`);
  return q;
}
export async function answer(page: Page, right = true) {
  const q = await currentQuestion(page);
  await page.locator('.answer-field').fill(right ? q.answer : '987654'); await page.locator('.answer-field').press('Enter');
  return q;
}
/** Answers a guided run to its end. */
export async function practise(page: Page, count: number) { for (let i = 0; i < count; i++) { await answer(page); await expect(page.locator('.fb-good')).toBeVisible(); await page.getByRole('button', { name: i === count - 1 ? /./ : T.nextQuestion! }).and(page.locator('.feedback .btn-primary')).click(); } }
/** Answers a silent run (check, test, assessment). */
export async function sit(page: Page, count: number, wrong: number[] = []) { for (let i = 0; i < count; i++) { await expect(page.locator('.runner-top')).toContainText(`${i + 1} / ${count}`); await answer(page, !wrong.includes(i)); } }
export const noOverflow = async (page: Page, where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `horizontal overflow at ${where}`).toBeLessThanOrEqual(0);
export async function api<X>(path: string, body: object = {}): Promise<X> { const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json() as Promise<X>; }
export const sql = <X>(text: string) => api<X[]>('/__test/sql', { sql: text });
