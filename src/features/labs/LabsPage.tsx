import { Link, useParams } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Empty, PageHead, Section } from '../../components/ui.tsx';
import { t } from '../../i18n/index.ts';
import { GROUPS, lessonsOf, type LabId } from '../../visuals/catalog.ts';
import { LabFigure, labTitle } from '../../visuals/labs.tsx';

const groups = Object.keys(GROUPS) as (keyof typeof GROUPS)[], isLab = (id: string): id is LabId => groups.some((g) => (GROUPS[g] as readonly string[]).includes(id));
/** Free exploration: nothing on these pages is graded or recorded. */
export default function LabsPage() {
  return <><PageHead title={t('labs')} lead={t('labsLead')} />{groups.map((g) => <Section key={g} title={t(`labs_${g}`)}><ul className="lab-index">{GROUPS[g].map((id) => <li key={id}><Link to={`/labs/${id}`}>{labTitle(id)}<Icon name="right" size={16} /></Link></li>)}</ul></Section>)}</>;
}
export function LabPage() {
  const { id = '' } = useParams(), { content } = useStudent();
  if (!isLab(id)) return <Empty action={<Link to="/labs">{t('labsAll')}</Link>}>{t('labUnknown')}</Empty>;
  const lessons = lessonsOf(id);
  return <><PageHead title={labTitle(id)} back={{ to: '/labs', label: t('labsAll') }} /><LabFigure key={id} id={id} />
    <Section title={t('labsLessons')}><ul className="plain">{lessons.map((l) => <li key={l}><Link to={`/lesson/${l}`}>{content.lesson.get(l)!.title}</Link> <span className="muted">{t('gradeN', { n: content.lesson.get(l)!.grade })}</span></li>)}</ul></Section></>;
}
