import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateContent } from '../data/content.ts';
import { MODELED_LESSONS, modelExpected } from '../domain/misconceptions.ts';
import { eq, parseNumber } from '../domain/rational.ts';
import hy from '../i18n/hy.json';
import en from '../i18n/mentor.en.json';
import mentorHy from '../i18n/mentor.hy.json';
import { content, variants } from './helpers.ts';

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });

describe('supplied content', () => {
  it('matches the manifest and has a valid prerequisite graph', () => expect(validateContent(content, variants)).toEqual([]));
  it('covers nine grades', () => expect(new Set(content.lessons.map((l) => l.grade)).size).toBe(9));
  it('is byte-for-byte the supplied release', () => {
    const recorded = JSON.parse(readFileSync('docs/content-checksums.json', 'utf8')) as Record<string, string>;
    for (const [file, sum] of Object.entries(recorded)) expect(createHash('sha256').update(readFileSync(file)).digest('hex'), file).toBe(sum);
  });
  it('agrees with independently recomputed generated keys', () => {
    for (const q of variants) if (MODELED_LESSONS.includes(q.lessonId)) expect(eq(modelExpected(q.lessonId, q.question)!, parseNumber(q.answer)!.value), q.id).toBe(true);
  });
});

describe('localization', () => {
  it('has the same mentor keys in both languages', () => expect(Object.keys(en).sort()).toEqual(Object.keys(mentorHy).sort()));
  it('uses the same placeholders in both languages', () => {
    const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(slots(en[k]), String(k)).toBe(slots(mentorHy[k]));
  });
  it('contains no English words in learner strings', () => {
    const allowed = /cos|sin|GitHub|JSON|CSV|PDF|IndexedDB|Supabase|ARLIS|Asia\/Yerevan|MATH|TOTP|QR|PIN|ABCD-EFGH-JKLM|\{\w+\}/g;
    for (const [k, s] of Object.entries({ ...hy, ...mentorHy })) expect(s.replace(allowed, '').match(/[A-Za-z]{3,}/), `${k}: ${s}`).toBeNull();
  });
  it('keeps Armenian interface text out of components', () => {
    for (const f of files('src').filter((f) => /\.tsx?$/.test(f) && !/tests|domain|i18n/.test(f))) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
      expect(code.match(/[\u0531-\u0587]{2,}/), f).toBeNull();
    }
  });
});
