import { lazy, Suspense, type ComponentType } from 'react';
import { t, tx } from '../i18n/index.ts';
import { GROUPS, LESSON_LABS, type LabId } from './catalog.ts';

const load = { number: () => import('./number.tsx'), algebra: () => import('./algebra.tsx'), geometry: () => import('./geometry.tsx'), analysis: () => import('./analysis.tsx'), data: () => import('./data.tsx') };
/** Each branch is one chunk that is fetched only when one of its pictures is opened. */
const VIEWS = Object.fromEntries((Object.keys(GROUPS) as (keyof typeof GROUPS)[]).flatMap((g) => GROUPS[g].map((id) => [id, lazy(async () => ({ default: ((await load[g]()).default as Record<string, ComponentType>)[id]! }))]))) as unknown as Record<LabId, ComponentType>;
export const labTitle = (id: LabId) => tx(`labt_${id}`);
export function LabFigure({ id }: { id: LabId }) {
  const View = VIEWS[id];
  return <figure className="lab-figure" data-lab={id}><figcaption>{labTitle(id)}</figcaption><Suspense fallback={<p className="lab-wait muted" role="status">{t('loading')}</p>}><View /></Suspense></figure>;
}
export function LessonLab({ lessonId }: { lessonId: string }) { return <>{(LESSON_LABS[lessonId] ?? []).map((id) => <LabFigure key={id} id={id} />)}</>; }
