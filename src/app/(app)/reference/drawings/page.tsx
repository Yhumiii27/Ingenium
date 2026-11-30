// Drawings (PDM) — technical reference (lot 2c; docs/spec/03 § 4, ING-09): the mirror of the PDM / 3DEXPERIENCE vault (number,
// title, revision, state, linked part, project, ECO, revision history), the state of the last synchronisation and « Synchronise
// the vault ». The vault is simulated until the IT department validates the connector, and the page says so. Until the drawings'
// switch-over the rows are Keystone's, read only. A drawing of a confidential project is seen by its team only.
import { Input } from '@norma/charte/ds/Field';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { FilterBar, FilterChips, FilterGroup, FilterLabel, FilterNote } from '@norma/charte/ds/FilterBar';
import { ActionButton } from '@/components/app/ActionForm';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { DRAWING_STATE_LABEL, DRAWING_STATES, drawingCounts, filterDrawings, isDrawingState } from '@/domain/drawings';
import { can } from '@/domain/rights';
import { syncVaultAction } from '@/features/drawings/actions';
import { fmtDate, fmtInstant } from '@/lib/format';
import { getConfig } from '@/server/config';
import { drawingsOf } from '@/server/dal/drawings';
import { getI18n, getViewer } from '@/server/session';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';

type SP = Record<string, string | string[] | undefined>;
const TONE = { released: 'accent', wip: 'outline', under_review: 'accent-2', obsolete: 'neutral' } as const;

export default async function DrawingsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [{ t, lang }, viewer, sp] = await Promise.all([getI18n(), getViewer(), searchParams]);
  const state = isDrawingState(sp.state) ? sp.state : null;
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 80) : '';
  const data = await drawingsOf(viewer);
  const pdm = getConfig().connectors.pdm;
  const rows = filterDrawings(data.drawings, state, q);
  const counts = drawingCounts(data.drawings);
  const syncs = data.held && pdm !== 'off' && (can(viewer.roles, 'parts') || can(viewer.roles, 'administration'));
  const href = (s: string | null) => `/reference/drawings${s || q ? `?${new URLSearchParams({ ...(s ? { state: s } : {}), ...(q ? { q } : {}) })}` : ''}`;
  return (
    <>
      <PageHeader
        screen="drawings" crumbs={['Technical reference']}
        primary={syncs ? <ActionButton run={syncVaultAction} label="Synchronise the vault" done="Vault synchronised" variant="primary" /> : undefined}
        toolbar={(
          <FilterBar>
            <FilterGroup>
              <FilterLabel>{t('State')}</FilterLabel>
              <FilterChips
                label={t('State')} value={state ?? 'all'}
                options={[{ value: 'all', label: t('All'), count: data.drawings.length, href: href(null) },
                  ...DRAWING_STATES.map((s) => ({ value: s, label: t(DRAWING_STATE_LABEL[s]), count: data.drawings.filter((d) => d.state === s).length, href: href(s) }))]}
              />
            </FilterGroup>
            <form method="get" className="coque-filter-group">
              {state && <input type="hidden" name="state" value={state} />}
              <Input name="q" size="sm" defaultValue={q} placeholder={t('Number, title, part, project')} aria-label={t('Search')} />
            </form>
            <FilterNote>{`${rows.length} / ${data.drawings.length}`}</FilterNote>
          </FilterBar>
        )}
      />
      {!data.held ? (
        <Callout variant="emphasis" role="status">
          {t('Held in Keystone until the drawings’ switch-over: these rows are Keystone’s, read only.')} {t('The administrator switches the drawings over from « Activity and integrations » (dry run first).')}
        </Callout>
      ) : pdm === 'simulation' ? (
        <Callout variant="note" role="status">{t('Simulated PDM vault: the drawings of the fictitious company of the beta. The real connector (SolidWorks PDM or 3DEXPERIENCE) waits for the IT department’s validation (ING-09).')}</Callout>
      ) : pdm === 'off' ? <Callout variant="note" role="status">{t('The PDM connector is off (INGENIUM_PDM=off): the mirror keeps the last synchronisation.')}</Callout> : null}
      <KpiGrid min={160}>
        <KpiTile label={t('Drawings in the vault')} value={counts.inVault} sub={data.lastSync ? `${t('last synchronisation')} ${fmtInstant(data.lastSync.startedAt, lang)}` : t('not synchronised yet')} />
        <KpiTile label={t('Released')} value={counts.released} />
        <KpiTile label={t('In progress or under review')} value={counts.inProgress} />
        <KpiTile label={t('Obsolete')} value={counts.obsolete} tone={counts.obsolete ? 'alert' : 'default'} />
        <KpiTile label={t('Linked to a part')} value={counts.linked} />
        <KpiTile label={t('No longer in the vault')} value={counts.absent} tone={counts.absent ? 'alert' : 'default'} />
      </KpiGrid>
      <SectionCard title={t('Drawings')} hint={t('Read-only mirror of the vault: revisions and states change in the vault')}>
        {rows.length ? (
          <Table>
            <thead><tr><Th>{t('Drawing')}</Th><Th>{t('Revision')}</Th><Th>{t('State')}</Th><Th>{t('Part')}</Th><Th>{t('Project')}</Th><Th>{t('ECO')}</Th><Th>{t('Last check-in')}</Th><Th>{t('Files in the vault')}</Th></tr></thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id}>
                  <Td>
                    <span className={p.ref}>{d.number}</span>
                    <span className={r.sub}>{d.title} · {d.vaultPath}</span>
                    {!d.inVault && <Tag size="xs" tone="neutral">{t('No longer in the vault')}</Tag>}
                  </Td>
                  <Td nowrap>
                    {d.revision}
                    {d.history.length > 0 && <span className={r.sub}>{d.history.map((h) => `${h.revision} ${t(DRAWING_STATE_LABEL[h.state])}`).join(' · ')}</span>}
                  </Td>
                  <Td nowrap><Tag size="xs" tone={TONE[d.state]}>{t(DRAWING_STATE_LABEL[d.state])}</Tag></Td>
                  <Td>{d.partRef ? <span className={p.ref}>{d.partRef}</span> : '—'}{d.partName && <span className={r.sub}>{d.partName}</span>}</Td>
                  <Td nowrap>{d.projectCode ?? t('Standard')}</Td>
                  <Td nowrap>{d.ecoNumber ?? '—'}</Td>
                  <Td nowrap>{fmtDate(d.checkedInOn, lang)}<span className={r.sub}>{d.checkedInByName}</span></Td>
                  <Td>{d.formats.join(' · ')}{pdm === 'simulation' && d.pdmId && <span className={r.sub}>{t('Open in PDM: simulated')}</span>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{data.drawings.length ? t('No drawing matches the filters.') : t('No drawing read yet.')}</EmptyState>}
      </SectionCard>
    </>
  );
}
