import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ui from '../../content/ui.hy.json';
import { DEFAULT_INTERVENTION_RULES } from '../domain/analytics.ts';
import { CATEGORIES } from '../domain/misconceptions.ts';
import { ASSIGNMENT_TYPES, BRANCHES, EVENT_TYPES, STUDENT_REASONS } from '../domain/types.ts';
import hy from '../i18n/hy.json';
import { hasText, setLocale, t } from '../i18n/index.ts';
import mentorEn from '../i18n/mentor.en.json';
import mentorHy from '../i18n/mentor.hy.json';
import sharedEn from '../i18n/shared.en.json';

const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`) : [`${d}/${f}`]));
const has: Record<string, string> = { ...hy, ...ui, ...mentorHy }, en: Record<string, string> = { ...sharedEn, ...mentorEn };
const used = (path: string) => [...readFileSync(path, 'utf8').matchAll(/\b(?:t|tx)\(\s*(?:[^'"`()]*\?\s*)?'([\w.-]+)'(?:\s*:\s*'([\w.-]+)')?/g)].flatMap((m) => [m[1], m[2]]).filter((k): k is string => !!k);
const patterns = [...readFileSync('src/domain/misconceptions.ts', 'utf8').matchAll(/pattern: '([\w-]+)'|\bw\('[\w-]+', '([\w-]+)'/g)].map((m) => (m[1] ?? m[2])!);
/** Every family of keys that is assembled from data. */
const families: Record<string, readonly string[]> = {
  'atype_': ASSIGNMENT_TYPES, 'branch_': BRANCHES, 'ev_': EVENT_TYPES, 'reason_': STUDENT_REASONS, 'cat_': CATEGORIES, 'pattern_': [...patterns, 'student-reported'],
  'msg_': ['text', 'dont-understand', 'need-help', 'want-review', 'ready-next', 'encouragement', 'instruction'], 'diff_': ['basic', 'standard', 'transfer'], 'priority_': ['low', 'normal', 'high'],
  'grade_': ['correct', 'partial', 'incorrect'], 'verdict_': ['correct', 'partial', 'incorrect'], 'corr_': ['correct', 'incorrect', 'self-reviewed', 'unverified'], 'conf_': ['low', 'medium', 'high', 'confirmed'],
  'result_': ['exam', 'diagnostic', 'assignment'], 'presence_': ['studying', 'paused', 'recent', 'offline'], 'rel_': ['active', 'pending_guardian', 'revoked'], 'level_': ['overview', 'cluster', 'focus'], 'm.rule_': Object.keys(DEFAULT_INTERVENTION_RULES), 'm.span_': ['day', 'week', 'month', 'custom'], 'm.group_': ['answers', 'lessons', 'sessions', 'help'],
  'iv_': ['repeated-failures', 'prerequisite-gap', 'declining-accuracy', 'forgotten', 'hint-dependence', 'hard-assignment', 'missed-reviews', 'absence', 'help-requested'], 'act_': ['assign-review', 'assign-prerequisite', 'encourage', 'assess', 'adjust-plan', 'reply'],
  'rec_': ['prerequisite', 'review', 'correct-mistakes', 'assess', 'continue', 'routine'], 'note_': ['assignment-new', 'assignment-changed', 'assignment-cancelled', 'assignment-feedback', 'assignment-completed', 'plan-changed', 'message', 'help-requested', 'graded', 'link-active', 'link-revoked'],
  'check_': ['empty', 'unsupported', 'number-only', 'form-reduced', 'form-improper', 'form-mixed', 'form-denominator', 'form-fraction', 'form-ratio', 'form-expression', 'missing-unit', 'different-unit', 'cannot-verify', 'dont-know'], '': ['notAssessed', 'notStarted', 'learning', 'needsPractice', 'practiced', 'proficient', 'mastered', 'reviewDue', 'weakPrerequisite', 'assigned', 'insufficientContent'],
};
families['ivWhy_'] = families['iv_']!; families['recWhy_'] = families['rec_']!;
const learnerOnly: Record<string, readonly string[]> = {
  'statusMeans_': ['notStarted', 'learning', 'needsPractice', 'practiced', 'proficient', 'mastered'], 'track_': ['common', 'standard', 'advanced', 'placement-unverified'], 'import_': ['too-large', 'not-json', 'wrong-file', 'newer-version', 'damaged', 'invalid-record'],
  'task_': ['review', 'refresh', 'explain', 'practice', 'check', 'assignment'], 'purpose_': ['due-review', 'refresh', 'foundation', 'continue', 'weak-prerequisite', 'school', 'mentor-priority', 'mentor-assignment', 'exam-prep'],
  'link_': [...new Set([...readFileSync('supabase/migrations/20261227000003_functions.sql', 'utf8').matchAll(/'reason', '(\w+)'|o_reason := '(\w+)'/g)].map((m) => (m[1] ?? m[2])!))],
};
learnerOnly['purposeLong_'] = learnerOnly['purpose_']!;
const keys = (f: Record<string, readonly string[]>) => Object.entries(f).flatMap(([p, l]) => l.map((k) => p + k));

describe('interface texts', () => {
  it('has Armenian text for every key the application can ask for', () => {
    expect(patterns.length).toBeGreaterThan(40); expect(learnerOnly['link_']!.length).toBeGreaterThan(8);
    const wanted = [...files('src').filter((f) => /\.tsx?$/.test(f) && !f.includes('tests')).flatMap(used), ...keys(families), ...keys(learnerOnly)];
    expect([...new Set(wanted)].filter((k) => !(k in has))).toEqual([]);
  });
  it('has English text for everything the mentor workspace shows', () => {
    const shared = ['src/components/ui.tsx', 'src/components/charts.tsx', 'src/app/Layout.tsx', 'src/features/map/KnowledgeMap.tsx', 'src/features/map/MapCanvas.tsx', 'src/features/auth/Security.tsx'];
    const wanted = [...[...shared, ...files('src/features/mentor')].flatMap(used), ...keys(families)];
    expect([...new Set(wanted)].filter((k) => !(k in en))).toEqual([]);
    expect(Object.keys(en).filter((k) => !(k in has))).toEqual([]);
    expect(Object.entries(en).filter(([k, s]) => /[\u0531-\u0587]/.test(s) && k !== 'm.lang_hy')).toEqual([]);
  });
  it('switches language and back', () => { setLocale('en'); expect(t('gradeN', { n: 5 })).toBe('Grade 5'); setLocale('hy'); expect(t('gradeN', { n: 5 })).toBe('5-րդ դասարան'); expect(hasText('nothing')).toBe(false); });
});
