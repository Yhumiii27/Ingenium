// Home — « Ma discipline » (Norma 3.1, COQUE.md § 2 bis.2; default answer of ING-23): what waits for the person's discipline,
// then one card per project of their engineering team, then the « To handle » box (first tasks and approvals of the whole
// suite, linking to My tasks). The register's blocks (outdated inputs, deliverables to release, open checks) are computed from
// lot 2a, the P&ID tags not tied to a part and the P&ID coverage from lot 2b, the parts to validate from delivery 3; ECO keys come
// with a later delivery and say so. Delivery 4 adds the interfaces late or due soon and the pack on each project card
// instead of showing an invented figure.
import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react/dist/ssr';
import { dedupe, isLate, isOpen, sortTasks } from '@norma/charte/ds/task-rules';
import { ButtonLink } from '@norma/charte/ds/Button';
import { Tag } from '@norma/charte/ds/Tag';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { screenHref } from '@/config/screens';
import { DISCIPLINE_LABEL, projectLabel, type DisciplineCode } from '@/domain/vocab';
import { isOpenCheck } from '@/domain/register';
import { derivedRegisters } from '@/server/dal/register';
import { derivedPids } from '@/server/dal/pid';
import { interfacesOf, packsOf } from '@/server/dal/delivery4';
import { interfaceDue } from '@/domain/interfaces';
import { pidCoverage, tagsToMap } from '@/domain/pid';
import { getDb } from '@/server/db/client';
import s from '@/features/pages/pages.module.css';
import { fmtDate } from '@/lib/format';
import { businessToday } from '@/server/clock';
import { projectsInScope } from '@/server/dal/projects';
import { projectFilterHref } from '@/domain/confidential';
import { allTasksOf } from '@/server/dal/tasks';
import { partsCatalogue } from '@/server/dal/parts';
import { getI18n, getViewer } from '@/server/session';

/** The blocks of « Ma discipline » filled by a later lot (docs/PLAN.md). */
const LATER_BLOCKS: readonly { label: string; lot: string }[] = [
  { label: 'ECO keys expected', lot: '4' },
];

export default async function HomePage() {
  const [{ t, lang }, viewer, today] = await Promise.all([getI18n(), getViewer(), businessToday()]);
  const [projects, tasks] = await Promise.all([projectsInScope(viewer), allTasksOf(viewer, today)]);
  const mine = projects.filter((p) => p.mine && p.open);
  const shown = (mine.length ? mine : projects.filter((p) => p.open)).slice(0, 6);
  const open = dedupe(tasks.rows).filter(isOpen);
  const late = open.filter((r) => isLate(r, today));
  const toHandle = sortTasks(open).slice(0, 3);
  // « Ma discipline » (lot 2a): computed on the registers of the viewer's projects, in their disciplines (every discipline for
  // a person without one on the project, e.g. the engineering lead).
  const db = await getDb();
  const [registers, pids, catalogue, packs, ifaces] = await Promise.all([
    derivedRegisters(db, shown.map((p) => p.code)), derivedPids(db, shown.map((p) => p.code)), partsCatalogue(), packsOf(db, shown.map((p) => p.code)), interfacesOf(db, shown.map((p) => p.code)),
  ]);
  // Delivery 3: parts of the reference waiting for their validation (ready, or with data missing).
  const toValidate = catalogue.parts.filter((x) => x.status === 'not_validated');
  const inMine = (p: (typeof shown)[number], d: DisciplineCode) => !p.myDisciplines.length || p.myDisciplines.includes(d);
  // Delivery 4: interfaces late or due soon on the projects shown, in my sides (every side for the engineering lead).
  const dueInterfaces = shown.reduce((n, p) => n + (ifaces.get(p.code) ?? []).filter((i) => {
    const d = interfaceDue(i, today);
    return (d === 'late' || d === 'due_soon') && (i.side === 'site' || inMine(p, i.side));
  }).length, 0);
  // Lot 2b: tags of our scope not tied to a validated part, on the projects shown.
  const unmappedTags = shown.reduce((n, p) => n + tagsToMap(pids.get(p.code) ?? []).length, 0);
  const coverageOf = (code: string) => pidCoverage((pids.get(code) ?? []).filter((x) => x.status !== 'obsolete').flatMap((x) => x.tags.map((g) => g.status)));
  let waitingInputs = 0, toRelease = 0, openChecks = 0, blocking = 0;
  for (const p of shown) {
    const r = registers.get(p.code)!;
    waitingInputs += r.inputs.filter((i) => i.state === 'outdated' && inMine(p, i.consumer)).length;
    toRelease += r.deliverables.filter((d) => (d.status === 'frozen' || d.status === 'release_proposed') && inMine(p, d.discipline)).length;
    const checks = r.checks.filter((c) => isOpenCheck(c.status) && inMine(p, c.owner));
    openChecks += checks.length;
    blocking += checks.filter((c) => c.severity === 'blocking').length;
  }
  return (
    <>
      <PageHeader screen="home" title={t('My discipline')} subtitle={`${viewer.name} · ${fmtDate(today, lang)}`} />
      <KpiGrid min={170}>
        <KpiTile size="lg" label={t('Projects of my team')} value={projects.filter((p) => p.mine).length} sub={`${projects.filter((p) => p.mine && p.open).length} ${t('open')}`} />
        <KpiTile size="lg" label={t('Projects in progress')} value={projects.filter((p) => p.open).length} sub={t('read in Keystone')} />
        <KpiTile size="lg" lead label={t('Tasks to do')} value={open.filter((r) => r.nature === 'tache').length} sub={`${late.length} ${t('late')}`} tone={late.length ? 'alert' : 'default'} />
        <KpiTile size="lg" label={t('Approvals to decide')} value={open.filter((r) => r.nature === 'approbation').length} sub={t('whole suite')} />
      </KpiGrid>
      <div className={s.grid2}>
        <SectionCard title={t('My discipline')} hint={t('On the projects shown below, in my disciplines')}>
          <ul className={s.list}>
            <li>{t('Outdated inputs')} · <strong>{waitingInputs}</strong></li>
            <li>{t('Deliverables frozen, to release')} · <strong>{toRelease}</strong></li>
            <li>{t('Open consistency checks')} · <strong>{openChecks}</strong>{blocking ? <span className={s.muted}> · {blocking} {t('blocking')}</span> : null}</li>
            <li>{t('P&ID tags not tied to a part')} · <strong>{unmappedTags}</strong></li>
            <li>{t('Interfaces late or due within 14 days')} · <strong>{dueInterfaces}</strong></li>
            <li>
              <Link className={s.link} href="/reference/parts?status=not_validated">{t('Parts to validate')}</Link> · <strong>{toValidate.length}</strong>
              {toValidate.some((x) => x.gaps.length) ? <span className={s.muted}> · {toValidate.filter((x) => x.gaps.length).length} {t('with data missing')}</span> : null}
            </li>
            {LATER_BLOCKS.map((b) => (
              <li key={b.label}>
                {t(b.label)} <span className={s.muted}>· {t('lot')} {b.lot}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard
          title={t('To handle')}
          hint={t('First tasks and approvals of the whole suite')}
          actions={<ButtonLink href={screenHref('tasks')} size="sm" variant="ghost" iconRight={ArrowRight}>{t('My tasks')}</ButtonLink>}
        >
          {toHandle.length ? (
            <ul className={s.list}>
              {toHandle.map((r) => (
                <li key={`${r.outil}:${r.tache_id}`}>
                  {r.sensible ? r.type_libelle : r.titre} <span className={s.muted}>· {r.objet_ref ?? r.type_libelle}{r.echeance ? ` · ${fmtDate(r.echeance, lang)}` : ''}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState variant="boxed">{t('Nothing to handle')}</EmptyState>
          )}
          {tasks.simulated && <Callout variant="compact">{t('Tasks of the other tools simulated (demonstration data set)')}</Callout>}
        </SectionCard>
      </div>
      <SectionCard title={mine.length ? t('Projects of my team') : t('Open projects')} hint={t('Deliverables released by discipline, P&ID coverage, engineering pack')}>
        {shown.length ? (
          <div className={s.grid3}>
            {shown.map((p) => (
              <SectionCard key={p.code} variant="tinted" href={screenHref('projectSummary', { code: p.code })} title={projectLabel(p)} subtitle={p.name}>
                <div className={s.tags}>
                  {p.phase && <Tag tone="outline" size="sm">{p.phase}</Tag>}
                  {p.confidential && <Tag tone="accent-2" size="sm">{t('Confidential')}</Tag>}
                  {p.myDisciplines.map((d) => <Tag key={d} tone="accent" size="sm">{t(DISCIPLINE_LABEL[d])}</Tag>)}
                </div>
                <span className={s.muted}>
                  {registers.get(p.code)!.summary.map((x) => `${t(DISCIPLINE_LABEL[x.discipline])} ${x.releasedShare == null ? '—' : `${x.releasedShare} %`}`).join(' · ')}
                </span>
                <span className={s.muted}>
                  {`${registers.get(p.code)!.checks.filter((c) => isOpenCheck(c.status)).length} ${t('open checks')}`}
                  {coverageOf(p.code).share != null ? ` · ${t('P&ID coverage')} ${coverageOf(p.code).share} %` : ''}
                  {packs.get(p.code)?.completeness.measured ? ` · ${t('Engineering pack')} ${packs.get(p.code)!.completeness.pct} %` : ''}
                </span>
              </SectionCard>
            ))}
          </div>
        ) : (
          <EmptyState variant="boxed">{t('No project in your scope: Keystone’s projects appear once the connector has read them.')}</EmptyState>
        )}
        {projects.length > shown.length && (
          <Link className={s.link} href={projectFilterHref('all')}>{t('Every project in progress')} ({projects.filter((p) => p.open).length})</Link>
        )}
      </SectionCard>
    </>
  );
}
