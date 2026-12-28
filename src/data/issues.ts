import type { Difficulty, AnswerMode, Pool, Question } from '../domain/types.ts';

/**
 * Known problems of the supplied question bank. The supplied files are never edited: a registry entry only decides whether a
 * question may still be used. Entries are versioned and are closed by a later registry version, not deleted.
 */
export interface ContentIssue {
  id: string; lessonId: string; questionIds: string[];
  kind: 'impossible-data' | 'misleading-hint' | 'unusual-data' | 'notation' | 'terminology';
  /** `quarantine` removes the questions from every new use; `note` only documents them. */
  action: 'quarantine' | 'note';
  /** What earlier answers to these questions still prove: `void` counts for nothing, `unaided` only when no help was opened. */
  evidence: 'void' | 'unaided' | 'valid';
  status: 'open' | 'resolved'; detectedIn: string; since: string; summary: string; resolvedBy?: string;
}
export interface IssueRegistry { registryVersion: number; contentVersion: string; updated: string; issues: ContentIssue[] }

/** One reviewed replacement or addition. It gets its own id, so answers to the original keep pointing at the original. */
export interface ContentUpdate {
  id: string; lessonId: string; pool: Pool; question: string; answer: string; solution: string; hint: string; difficulty: Difficulty; answerMode: AnswerMode;
  /** For a correction: the quarantined question it replaces and the SHA-256 of that question's supplied text. */
  replaces: string | null; originalHash: string | null; reviewedBy: string; reviewedOn: string; version: string;
}
export interface ContentUpdates { updatesVersion: number; contentVersion: string; questions: ContentUpdate[] }

export const questionFingerprint = (q: Pick<Question, 'question' | 'answer' | 'solution' | 'hint'>) => JSON.stringify([q.question, q.answer, q.solution, q.hint]);
export const activeQuarantine = (r: IssueRegistry): Map<string, ContentIssue> =>
  new Map(r.issues.filter((i) => i.action === 'quarantine' && i.status === 'open').flatMap((i) => i.questionIds.map((q) => [q, i] as const)));
