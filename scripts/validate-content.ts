import { readContent } from '../src/data/content.node.ts';
import { validateContent } from '../src/data/content.ts';
import { checkAnswer, isAutoCheckable } from '../src/domain/checker.ts';
import { MODELED_LESSONS, modelExpected } from '../src/domain/misconceptions.ts';
import { eq, parseNumber } from '../src/domain/rational.ts';

const { content, variants } = readContent();
const problems = validateContent(content, variants);
for (const v of variants) if (checkAnswer(v, v.answer).verdict !== 'correct') problems.push(`${v.id}: its own key is not accepted`);
let recomputed = 0;
for (const v of variants) if (MODELED_LESSONS.includes(v.lessonId)) {
  const e = modelExpected(v.lessonId, v.question), key = parseNumber(v.answer);
  if (!e || !key) problems.push(`${v.id}: prompt not recognised: ${v.question}`);
  else if (!eq(e, key.value)) problems.push(`${v.id}: recomputed value differs from the key`);
  else recomputed++;
}
for (const l of content.lessons) for (const p of l.practice) if (checkAnswer(p, p.answer).verdict !== 'correct') problems.push(`${p.id}: its own key is not accepted`);
const manual = content.lessons.flatMap((l) => l.practice.map((p) => ({ ...p, lessonId: l.id }))).filter((q) => !isAutoCheckable(q));
console.log(`lessons ${content.lessons.length}, questions ${content.question.size}, glossary ${content.glossary.length}`);
console.log(`generated keys recomputed independently: ${recomputed}/${variants.length}`);
console.log(`authored items that need a person to compare: ${manual.length}`);
if (process.argv.includes('--manual')) for (const q of manual) console.log(' ', q.id, q.answer);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('content validation passed');
