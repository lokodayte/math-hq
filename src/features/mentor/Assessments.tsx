import { useState } from 'react';
import { AnswerList } from '../../components/Runner.tsx';
import { Button, Dialog, Empty, PageHead, Section } from '../../components/ui.tsx';
import { ratio } from '../../domain/analytics.ts';
import type { AssessmentResult } from '../../domain/types.ts';
import { fmtDateTime, t, tx } from '../../i18n/index.ts';
import { AssignmentList, usePreset } from './Assignments.tsx';
import { Builder } from './Builder.tsx';
import { useMentor } from './context.tsx';
import { RatioText } from './shared.tsx';

export function AssessmentsPage() {
  const { data, content } = useMentor(), preset = usePreset(), [open, setOpen] = useState(!!preset), [result, setResult] = useState<AssessmentResult | null>(null), tests = data.assignments.filter((a) => a.type === 'assessment').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)), results = [...data.results].sort((a, b) => (a.at < b.at ? 1 : -1));
  const attempts = result ? data.attempts.filter((a) => result.attemptIds.includes(a.id)) : [], topics = [...new Set(attempts.map((a) => a.lessonId))];
  return <><PageHead title={t('m.assessments')} lead={t('m.assessmentsLead')}><Button variant="primary" icon="plus" onClick={() => setOpen(true)}>{t('m.newTest')}</Button></PageHead>
    <Section title={t('m.testsGiven')}>{tests.length ? <AssignmentList items={tests} /> : <Empty>{t('m.noTests')}</Empty>}</Section>
    <Section title={t('m.results')}>{results.length ? <div className="table-scroll"><table className="table"><thead><tr><th>{t('m.when')}</th><th>{t('m.kind')}</th><th>{t('result')}</th><th>{t('awaitingReview')}</th><th><span className="sr-only">{t('open')}</span></th></tr></thead><tbody>{results.map((r) => <tr key={r.id}><td>{fmtDateTime(r.at)}</td><td>{tx(`result_${r.kind}`)}</td><td><RatioText r={ratio(r.correct, r.correct + r.incorrect)} /></td><td>{r.pending || '—'}</td><td><Button small onClick={() => setResult(r)}>{t('m.details')}</Button></td></tr>)}</tbody></table></div> : <Empty>{t('m.noResults')}</Empty>}</Section>
    <Dialog open={!!result} wide title={result ? tx(`result_${result.kind}`) : ''} onClose={() => setResult(null)}>{result && <><table className="table"><thead><tr><th>{t('topic')}</th><th>{t('result')}</th></tr></thead><tbody>{topics.map((id) => { const l = attempts.filter((a) => a.lessonId === id); return <tr key={id}><td>{content.lesson.get(id)?.title ?? id}</td><td>{t('nOf', { n: l.filter((a) => a.correctness === 'correct').length, of: l.length })}</td></tr>; })}</tbody></table><AnswerList content={content} answerLabel={t('m.studentAnswer')} attempts={attempts} grades={data.grades} showLesson /></>}</Dialog>
    {open && <Builder open assessment preset={preset} onClose={() => setOpen(false)} />}</>;
}
