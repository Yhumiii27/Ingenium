// Wear and spare parts — technical reference (delivery 3): the parts flagged wear (PU) or spare (PR), with the assemblies they are a
// component of. The spare orders and their stock stay in Keystone, which reads the flag in ingenium.pub_articles.
import Link from 'next/link';
import { FilterBar, FilterChips, FilterGroup, FilterLabel } from '@norma/charte/ds/FilterBar';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { EmptyState } from '@/components/app/EmptyState';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { WEAR_SPARE, WEAR_SPARE_LABEL, parentsOf, type WearSpare } from '@/domain/parts';
import { PART_STATUS_LABEL } from '@/domain/pid';
import { PART_STATUS_TONE } from '@/features/parts/views';
import { fmtNum } from '@/lib/format';
import { partsCatalogue } from '@/server/dal/parts';
import { getI18n } from '@/server/session';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';

type SP = Record<string, string | string[] | undefined>;

export default async function SparesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [{ t, lang }, sp, data] = await Promise.all([getI18n(), searchParams, partsCatalogue()]);
  const kind = typeof sp.kind === 'string' && (WEAR_SPARE as readonly string[]).includes(sp.kind) ? (sp.kind as WearSpare) : null;
  const all = data.parts.filter((x) => !!x.wearSpare);
  const rows = all.filter((x) => !kind || x.wearSpare === kind);
  return (
    <>
      <PageHeader
        screen="spares" crumbs={['Technical reference']}
        toolbar={(
          <FilterBar>
            <FilterGroup>
              <FilterLabel>{t('Kind')}</FilterLabel>
              <FilterChips
                label={t('Kind')} value={kind ?? 'all'}
                options={[{ value: 'all', label: t('All'), count: all.length, href: '/reference/spares' },
                  ...WEAR_SPARE.map((k) => ({ value: k, label: t(WEAR_SPARE_LABEL[k]), count: all.filter((x) => x.wearSpare === k).length, href: `/reference/spares?kind=${k}` }))]}
              />
            </FilterGroup>
          </FilterBar>
        )}
      />
      <SectionCard title={t('Wear and spare parts')} hint={t('Spare orders and stock stay in Keystone')}>
        {rows.length ? (
          <Table>
            <thead><tr><Th>{t('Part')}</Th><Th>{t('Kind')}</Th><Th>{t('Status')}</Th><Th>{t('Lead time (weeks)')}</Th><Th>{t('Component of')}</Th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.ref}>
                  <Td><Link className={p.link} href={`/reference/parts/${encodeURIComponent(x.ref)}`}><span className={p.ref}>{x.ref}</span></Link><span className={r.sub}>{x.name}</span></Td>
                  <Td nowrap>{t(WEAR_SPARE_LABEL[x.wearSpare!])}</Td>
                  <Td nowrap><Tag size="xs" tone={PART_STATUS_TONE[x.status]}>{t(PART_STATUS_LABEL[x.status])}</Tag></Td>
                  <Td nowrap>{x.leadWeeks ?? '—'}</Td>
                  <Td>{parentsOf(data.links, x.ref).map((l) => `${l.parentRef} × ${fmtNum(l.quantity, lang, 3)}`).join(' · ') || '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('No wear or spare part.')}</EmptyState>}
      </SectionCard>
    </>
  );
}
