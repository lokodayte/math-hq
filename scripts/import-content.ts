import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { checkUpdate } from '../src/domain/audit.ts';
import { buildContent } from '../src/data/content.ts';
import { readContent } from '../src/data/content.node.ts';
import { questionFingerprint, type ContentUpdate, type ContentUpdates } from '../src/data/issues.ts';
import { checkAnswer } from '../src/domain/checker.ts';

/**
 * Adds reviewed corrections and new questions. The supplied files in content/ are never touched.
 *   node scripts/import-content.ts --hash g9-heron-v01          prints the hash a correction of that question must carry
 *   node scripts/import-content.ts corrections.json             checks only
 *   node scripts/import-content.ts corrections.json --write     checks everything, then adds all of it or nothing
 */
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const args = process.argv.slice(2), { content, variants } = readContent();
if (args[0] === '--hash') {
  const q = content.question.get(args[1] ?? '');
  if (!q) { console.error('unknown question'); process.exit(1); }
  console.log(sha(questionFingerprint(q)));
} else if (!args[0]) { console.error('usage: node scripts/import-content.ts <file.json> [--write]'); process.exit(1); }
else {
  const list = JSON.parse(readFileSync(args[0], 'utf8')) as ContentUpdate[];
  if (!Array.isArray(list) || !list.length) { console.error('the file must contain a non-empty list of questions'); process.exit(1); }
  const keys = ['id', 'lessonId', 'pool', 'question', 'answer', 'solution', 'hint', 'difficulty', 'answerMode', 'replaces', 'originalHash', 'reviewedBy', 'reviewedOn', 'version'] as const;
  const clean = list.map((u) => Object.fromEntries(keys.map((k) => [k, u[k] ?? null])) as unknown as ContentUpdate);
  const problems = clean.flatMap((u) => checkUpdate(content, u, sha, (q) => checkAnswer(q, q.answer).verdict === 'correct'));
  if (new Set(clean.map((u) => u.id)).size !== clean.length) problems.push('two questions in the file have the same id');
  if (problems.length) { console.error(problems.join('\n')); console.error('nothing was imported'); process.exit(1); }
  const next: ContentUpdates = { ...content.updates, updatesVersion: content.updates.updatesVersion + 1, questions: [...content.updates.questions, ...clean] };
  buildContent(content.manifest, content.lessons, variants, content.glossary, content.registry, next);
  console.log(`${clean.length} question(s) passed every check`);
  if (args.includes('--write')) { writeFileSync(new URL('../src/data/content-updates.json', import.meta.url), JSON.stringify(next, null, 2) + '\n'); console.log(`written as updates version ${next.updatesVersion}`); }
  else console.log('checked only; add --write to import');
}
