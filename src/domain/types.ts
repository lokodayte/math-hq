export const BRANCHES = ['number', 'model', 'geometry', 'algebra', 'data', 'calculus'] as const;
export type Branch = (typeof BRANCHES)[number];
export const GRADES = [4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export type Pool = 'practice' | 'mastery' | 'review' | 'diagnostic';
export type AnswerMode = 'rational' | 'reviewable';
export type Difficulty = 'basic' | 'standard' | 'transfer';

export interface WorkedExample { id: string; question: string; solution: string; answer: string }
export interface Question {
  id: string; lessonId: string; question: string; answer: string; solution: string; hint: string;
  answerMode: AnswerMode; difficulty: Difficulty; pool: Pool;
  /** Set only on reviewed corrections and additions; supplied questions carry the version of the whole bank. */
  version?: string;
}
export interface Lesson {
  id: string; grade: number; branch: Branch; title: string; prerequisites: string[]; explanation: string;
  workedExamples: WorkedExample[]; practice: Omit<Question, 'lessonId'>[];
  track: 'common' | 'standard' | 'advanced' | 'placement-unverified';
  sourceReference: string; alignmentStatus: string; languageReview: string; estimatedMinutes: number;
  variantCount: number; masteryEvidenceAvailable: boolean;
}
export interface GlossaryEntry { term: string; definition: string; example: string; lessonId: string }

export type Correctness = 'correct' | 'incorrect' | 'self-reviewed' | 'unverified';
export type AttemptContext = 'practice' | 'check' | 'review' | 'refresh' | 'diagnostic' | 'exam' | 'assignment' | 'assessment';
export const STUDENT_REASONS = ['calculation', 'operation-order', 'sign', 'concept', 'reading', 'format', 'unknown'] as const;
export type StudentReason = (typeof STUDENT_REASONS)[number];

export interface QuestionSnapshot {
  question: string; answer: string; solution: string; hint: string; difficulty: Difficulty; answerMode: AnswerMode;
}
/** One immutable answer. Later corrections are separate records; an attempt is never edited. */
export interface Attempt {
  id: string; sessionId: string; lessonId: string; questionId: string; pool: Pool;
  context: AttemptContext; contextId: string | null;
  answer: string; expected: string; correctness: Correctness; detail: string | null;
  selfVerdict: 'understood' | 'not-yet' | null; reasoning: string | null;
  attemptNumber: number; hintsUsed: number; solutionShown: boolean; activeMs: number;
  at: string; day: string; questionVersion: string; snapshot: QuestionSnapshot;
  params: Record<string, number> | null; tags: string[];
}

export const EVENT_TYPES = [
  'session-started', 'session-paused', 'session-resumed', 'session-ended',
  'lesson-opened', 'lesson-completed', 'exercise-presented', 'answer-submitted', 'answer-checked', 'hint-requested',
  'solution-viewed', 'exercise-retried', 'exercise-skipped', 'assessment-started', 'assessment-completed',
  'review-completed', 'mastery-changed', 'assignment-completed', 'help-requested', 'mistake-tagged', 'rest-day',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export interface ActivityEvent {
  id: string; sessionId: string; type: EventType; lessonId: string | null; questionId: string | null;
  at: string; day: string; data: Record<string, unknown>;
}
export interface StudySession {
  id: string; startedAt: string; lastActiveAt: string; endedAt: string | null; day: string; activeMs: number;
  state: 'active' | 'paused' | 'ended'; lessonId: string | null;
}

export interface Settings {
  nickname: string; grade: number | null; dailyMinutes: number; goal: 'foundation' | 'school'; schoolTopic: string | null;
  startLesson: string | null; trackView: 'all' | 'standard'; timeZone: string;
  /** `themeSetAt` is empty until the learner chooses: the old default ('system') is then not mistaken for a choice. */
  theme: 'system' | 'light' | 'dark'; themeSetAt: string;
  restWeekdays: number[]; restDates: string[]; paused: boolean; onboarded: boolean; mapHintSeen: boolean; minutesSetAt: string;
  /** Whether a new topic opens with its explanation or with worked examples. */
  startWith: 'explanation' | 'examples';
  celebrations: boolean;
  /** The day for which the learner asked for a shorter session. */
  shortDay: string | null;
}
/** Preferences set by a mentor. Append-only on the server; the newest one applies. */
export interface PlanPrefs {
  id: string; createdAt: string; authorId: string; reason: string;
  dailyMinutes: number | null; studyWeekdays: number[] | null; restDates: string[];
  weeklyLessons: number | null; weeklyMinutes: number | null; targetGrade: number | null; targetTopics: string[];
  schoolTopic: string | null; exams: { date: string; title: string; lessonIds: string[] }[];
  priorities: { lessonId: string; until: string }[];
}
export const ASSIGNMENT_TYPES = ['learn', 'practice', 'review', 'mistakes', 'assessment', 'mixed', 'grade'] as const;
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];
export interface Assignment {
  id: string; studentId: string; mentorId: string; type: AssignmentType; lessonIds: string[]; questionIds: string[];
  difficulty: Difficulty | 'any'; estimatedMinutes: number; dueOn: string | null; priority: 'low' | 'normal' | 'high';
  instructions: string; status: 'active' | 'cancelled'; feedback: string; requireReasoning: boolean; createdAt: string; updatedAt: string;
}
export interface AssignmentProgress { assignmentId: string; completed: number; total: number; startedAt: string; completedAt: string | null; updatedAt: string }
export interface AssessmentResult {
  id: string; kind: 'exam' | 'diagnostic' | 'assignment'; contextId: string; at: string; day: string; attemptIds: string[];
  correct: number; incorrect: number; pending: number; lessonIds: string[];
}
export interface ManualGrade { id: string; attemptId: string; mentorId: string; verdict: 'correct' | 'partial' | 'incorrect'; comment: string; createdAt: string }
export interface MisconceptionReview {
  id: string; attemptId: string; lessonId: string; category: string; verdict: 'confirmed' | 'corrected' | 'dismissed'; note: string; createdAt: string;
}
export type MessageKind = 'text' | 'dont-understand' | 'need-help' | 'want-review' | 'ready-next' | 'encouragement' | 'instruction';
export interface Message {
  id: string; studentId: string; mentorId: string; senderId: string; kind: MessageKind; body: string;
  lessonId: string | null; questionId: string | null; attemptId: string | null; assignmentId: string | null; createdAt: string; readAt: string | null;
}
export interface Notification { id: string; kind: string; data: Record<string, unknown>; createdAt: string; readAt: string | null }

/** Everything known about one learner. Student screens and the mentor dashboard derive from this same shape. */
export interface StudentData {
  attempts: Attempt[]; events: ActivityEvent[]; sessions: StudySession[]; settings: Settings;
  bookmarks: string[]; notes: Record<string, string>;
  plan: PlanPrefs | null; assignments: Assignment[]; assignmentProgress: AssignmentProgress[]; results: AssessmentResult[];
  grades: ManualGrade[]; misconceptionReviews: MisconceptionReview[]; messages: Message[]; notifications: Notification[];
}
