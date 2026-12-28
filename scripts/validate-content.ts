import { readContent } from '../src/data/content.node.ts';
import { validateContent } from '../src/data/content.ts';
import { findDefects, recompute } from '../src/domain/audit.ts';
import { checkAnswer, isAutoCheckable } from '../src/domain/checker.ts';
import { eq, parseNumber } from '../src/domain/rational.ts';

const { content, variants } = readContent();
const problems = validateContent(content, variants);
for (const v of variants) if (checkAnswer(v, v.answer).verdict !== 'correct') problems.push(`${v.id}: its own key is not accepted`);
let recomputed = 0;
for (const v of variants) {
  const e = recompute(v), key = parseNumber(v.answer);
  if (!e || !key) problems.push(`${v.id}: prompt not recognised: ${v.question}`);
  else if (!eq(e, key.value)) problems.push(`${v.id}: recomputed value differs from the key`);
  else recomputed++;
}
// The registry must withdraw exactly the questions that the automatic search finds: no forgotten defect and no needless withdrawal.
const defective = [...content.question.values()].filter((q) => !q.version && findDefects(q).length).map((q) => q.id);
for (const id of defective) if (!content.quarantined.has(id)) problems.push(`${id}: defective but not withdrawn`);
for (const id of content.quarantined.keys()) if (!defective.includes(id)) problems.push(`${id}: withdrawn, but no defect was found automatically`);
for (const q of content.updates.questions) for (const d of findDefects(q)) problems.push(`${q.id}: ${d}`);
for (const l of content.lessons) for (const p of l.practice) if (checkAnswer(p, p.answer).verdict !== 'correct') problems.push(`${p.id}: its own key is not accepted`);
const manual = content.lessons.flatMap((l) => l.practice.map((p) => ({ ...p, lessonId: l.id }))).filter((q) => !isAutoCheckable(q));
console.log(`lessons ${content.lessons.length}, questions ${content.question.size}, glossary ${content.glossary.length}`);
console.log(`generated keys recomputed independently: ${recomputed}/${variants.length}`);
console.log(`withdrawn by registry version ${content.registry.registryVersion}: ${content.quarantined.size}; reviewed updates in use: ${content.updates.questions.length}`);
console.log(`authored items that need a person to compare: ${manual.length}`);
if (process.argv.includes('--manual')) for (const q of manual) console.log(' ', q.id, q.answer);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('content validation passed');
