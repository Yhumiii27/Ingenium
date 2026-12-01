// The workload of a project by discipline (delivery 3; ING-17: read only — hours, assignments and the workload plan stay in Keystone
// and Cursus). Per discipline, the people assigned to the project from today on, their period and planned hours as Keystone
// publishes them. Server component; names and activities are shown as published.
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { DISCIPLINE_CODES, DISCIPLINE_LABEL, type DisciplineCode } from '@/domain/vocab';
import type { Lang, T } from '@/i18n/translate';
import { fmtDate, fmtNum } from '@/lib/format';
import type { WorkloadRow, WorkloadSource } from '@/server/integrations/keystone/workload';

const SOURCE_LABEL: Record<WorkloadSource, string> = {
  keystone: 'Read in Keystone (keystone.pub_affectations)', simulation: 'Simulated Keystone (demonstration data set)', off: 'The Keystone connector is off (INGENIUM_KEYSTONE=off)',
  unavailable: 'Keystone views not readable (grant of Matrix missing or view absent)',
};

export function WorkloadView({ t, lang, rows, source }: { t: T; lang: Lang; rows: readonly WorkloadRow[]; source: WorkloadSource }) {
  const groups: (DisciplineCode | null)[] = [...DISCIPLINE_CODES, null];
  const hours = (list: readonly WorkloadRow[]) => list.reduce((n, r) => n + (r.plannedHours ?? 0), 0);
  return (
    <>
      <Callout variant="note" role="status">{t('Read only: hours, assignments and the workload plan stay in Keystone and Cursus (ING-17).')} {t(SOURCE_LABEL[source])}</Callout>
      <KpiGrid min={160}>
        {DISCIPLINE_CODES.map((d) => {
          const list = rows.filter((r) => r.discipline === d);
          return <KpiTile key={d} label={t(DISCIPLINE_LABEL[d])} value={`${fmtNum(hours(list), lang, 0)} h`} sub={`${list.length} ${t('assignments')}`} />;
        })}
      </KpiGrid>
      {rows.length ? groups.map((d) => {
        const list = rows.filter((r) => r.discipline === d);
        if (!list.length) return null;
        return (
          <SectionCard key={d ?? 'other'} title={d ? t(DISCIPLINE_LABEL[d]) : t('Other activities')} hint={`${fmtNum(hours(list), lang, 0)} h ${t('planned')}`}>
            <Table>
              <thead><tr><Th>{t('Person')}</Th><Th>{t('Activity')}</Th><Th>{t('From')}</Th><Th>{t('To')}</Th><Th align="right">{t('Planned hours')}</Th></tr></thead>
              <tbody>
                {list.map((r, i) => (
                  <tr key={i}>
                    <Td nowrap>{r.personName}</Td>
                    <Td>{r.activity ?? '—'}</Td>
                    <Td nowrap>{fmtDate(r.from, lang)}</Td>
                    <Td nowrap>{fmtDate(r.to, lang)}</Td>
                    <Td numeric align="right">{r.plannedHours == null ? '—' : fmtNum(r.plannedHours, lang, 0)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </SectionCard>
        );
      }) : <EmptyState variant="boxed">{t('No assignment of the project from today on.')}</EmptyState>}
    </>
  );
}
