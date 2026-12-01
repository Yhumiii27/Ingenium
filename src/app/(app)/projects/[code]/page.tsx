// Summary of a project (spec 03 § 4): the register's summary (lot 2a: « who waits for what », progress of the deliverables by
// discipline, open checks, recent changes), then the project and its engineering team read in Keystone. The card of the
// engineering pack, the interfaces and the design reviews (delivery 4) and the process safety studies read in Vigie (ING-14).
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { EmptyState } from '@/components/app/EmptyState';
import { KeyValueList } from '@/components/app/KeyValueList';
import { SectionCard } from '@/components/app/SectionCard';
import { DISCIPLINE_LABEL, TEAM_ORIGIN_LABEL } from '@/domain/vocab';
import s from '@/features/pages/pages.module.css';
import { AddChangeForm, RaiseCheckForm } from '@/features/register/forms';
import { RegisterSummary } from '@/features/register/views';
import { writesDiscipline, mayTake } from '@/domain/register';
import { DISCIPLINE_CODES } from '@/domain/vocab';
import { projectRegister } from '@/server/dal/register';
import { ProjectHeader, projectOrNotFound } from '@/features/pages/project';
import { fmtInstant } from '@/lib/format';
import { getI18n, getViewer } from '@/server/session';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { screenHref } from '@/config/screens';
import { PACK_TARGET_PCT } from '@/domain/pack';
import { interfaceCounts } from '@/domain/interfaces';
import { SafetyStudiesCard } from '@/features/ce/views';
import { businessToday } from '@/server/clock';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { interfacesOf, packsOf, reviewsOf } from '@/server/dal/delivery4';
import { vigieStudies } from '@/server/integrations/vigie/studies';

export default async function ProjectSummaryPage({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, { t, lang }] = await Promise.all([params, getI18n()]);
  const p = await projectOrNotFound(code);
  const [viewer, reg, db, today] = await Promise.all([getViewer(), projectRegister(p.code), getDb(), businessToday()]);
  const [packs, ifaces, reviews, studies] = await Promise.all([
    packsOf(db, [p.code]), interfacesOf(db, [p.code]), reviewsOf(db, [p.code]), vigieStudies(db, [p.code], getConfig().connectors.vigie, today),
  ]);
  const pack = packs.get(p.code)!.completeness;
  const ifc = interfaceCounts(ifaces.get(p.code) ?? [], today);
  const openFindings = (reviews.get(p.code) ?? []).flatMap((v) => v.findings).filter((f) => f.status === 'open');
  const actor = { roles: viewer.roles, disciplines: p.myDisciplines };
  const writes = reg.held && (DISCIPLINE_CODES.some((d) => writesDiscipline(actor, d)) || mayTake(actor, 'lead', 'process'));
  return (
    <>
      <ProjectHeader
        project={p} screen="projectSummary" path=""
        actions={writes ? <><RaiseCheckForm t={t} project={p.code} rules={reg.rules} /><AddChangeForm t={t} project={p.code} /></> : undefined}
      />
      <RegisterSummary t={t} lang={lang} reg={reg} code={p.code} actor={actor} />
      <SectionCard title={t('Pack, interfaces and reviews')} hint={t('Delivery 4')}>
        <KpiGrid min={170}>
          <KpiTile label={t('Engineering pack')} value={pack.measured ? `${pack.pct} %` : '—'} sub={`${t('G2 target')} > ${PACK_TARGET_PCT} %`} tone={pack.measured && !pack.meetsTarget ? 'alert' : 'default'} />
          <KpiTile label={t('Interfaces late')} value={ifc.late} sub={`${ifc.dueSoon} ${t('due soon')} · ${ifc.received} / ${ifc.total} ${t('received')}`} tone={ifc.late ? 'alert' : 'default'} />
          <KpiTile label={t('Open findings')} value={openFindings.length} sub={`${openFindings.filter((f) => f.severity === 'major').length} ${t('major')}`} />
        </KpiGrid>
        <span className={s.muted}>
          <a className={s.link} href={screenHref('pack', { code: p.code })}>{t('Engineering pack')}</a>{' · '}
          <a className={s.link} href={screenHref('interfaces', { code: p.code })}>{t('Interfaces')}</a>{' · '}
          <a className={s.link} href={screenHref('reviews', { code: p.code })}>{t('Design reviews')}</a>{' · '}
          <a className={s.link} href={screenHref('ceFile', { code: p.code })}>{t('CE technical file')}</a>
        </span>
      </SectionCard>
      <SafetyStudiesCard t={t} lang={lang} source={studies.source} studies={studies.studies} />
      <div className={s.grid2}>
        <SectionCard title={t('Project')} hint={t('Read in Keystone')}>
          <KeyValueList
            items={[
              { k: t('Keystone code'), v: p.code },
              { k: t('Design office number'), v: p.designOfficeNumber ?? '—' },
              { k: t('Client'), v: p.client ?? '—' },
              { k: t('Phase'), v: p.phase ?? '—' },
              { k: t('Confidentiality'), v: p.confidential ? t('Confidential: seen by the project team and Keystone’s portfolio director only') : t('Normal') },
              { k: t('Read on'), v: fmtInstant(p.syncedAt, lang) },
            ]}
          />
        </SectionCard>
        <SectionCard title={t('Project team')} hint={t('Read in Keystone: assigned to a task or stakeholder')}>
          {p.team.length ? (
            <Table>
              <thead><tr><Th>{t('Person')}</Th><Th>{t('Discipline')}</Th><Th>{t('Activity')}</Th><Th>{t('On the team as')}</Th></tr></thead>
              <tbody>
                {p.team.map((m, i) => (
                  <tr key={`${m.personName}-${i}`}>
                    <Td>{m.personName}</Td>
                    <Td>{m.discipline ? t(DISCIPLINE_LABEL[m.discipline]) : '—'}</Td>
                    <Td>{m.activity ?? '—'}</Td>
                    <Td>{t(TEAM_ORIGIN_LABEL[m.origin])}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <EmptyState variant="boxed">{t('No team member published by Keystone.')}</EmptyState>
          )}
        </SectionCard>
      </div>
    </>
  );
}
