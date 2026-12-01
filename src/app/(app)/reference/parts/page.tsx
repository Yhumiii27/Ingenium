// Parts — technical reference (delivery 3; docs/spec/03 § 4, ING-06): every part with its revision, status, type, make or buy,
// customs code, wear or spare flag and what it lacks to be validated; filters by status and type, and a search, in the URL.
// Until the parts' switch-over the rows are Keystone's, read only. No price nor stock: they stay in Keystone.
import Link from 'next/link';
import { Input } from '@norma/charte/ds/Field';
import { FilterBar, FilterChips, FilterGroup, FilterLabel, FilterNote } from '@norma/charte/ds/FilterBar';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { MAKE_BUY_LABEL, PART_STATUSES, PART_TYPE_LABEL, VALIDATION_GAP, WEAR_SPARE_LABEL, filterParts, isPartType, partCounts, writesParts, type PartStatus } from '@/domain/parts';
import { PART_STATUS_LABEL } from '@/domain/pid';
import { NewPartForm } from '@/features/parts/forms';
import { PART_STATUS_TONE } from '@/features/parts/views';
import { partsCatalogue } from '@/server/dal/parts';
import { readNumbering } from '@/server/parts/numbering';
import { getI18n, getViewer } from '@/server/session';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';

type SP = Record<string, string | string[] | undefined>;

export default async function PartsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [{ t }, viewer, sp, data] = await Promise.all([getI18n(), getViewer(), searchParams, partsCatalogue()]);
  const status = typeof sp.status === 'string' && (PART_STATUSES as readonly string[]).includes(sp.status) ? (sp.status as PartStatus) : null;
  const type = isPartType(sp.type) ? sp.type : null;
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 80) : '';
  const rows = filterParts(data.parts, { status, type, q });
  const counts = partCounts(data.parts.map((x) => ({ ...x, gaps: x.gaps.length })));
  const writes = data.held && writesParts(viewer.roles);
  const numbering = writes ? await readNumbering() : null;
  const href = (st: string | null, ty: string | null = type) => {
    const u = new URLSearchParams({ ...(st ? { status: st } : {}), ...(ty ? { type: ty } : {}), ...(q ? { q } : {}) });
    return `/reference/parts${u.size ? `?${u}` : ''}`;
  };
  const types = [...new Set(data.parts.map((x) => x.partType))];
  return (
    <>
      <PageHeader
        screen="parts" crumbs={['Technical reference']}
        primary={writes ? <NewPartForm t={t} families={numbering?.numbering ? numbering.numbering.ranges.map((x) => x.family) : null} variant="primary" /> : undefined}
        toolbar={(
          <FilterBar>
            <FilterGroup>
              <FilterLabel>{t('Status')}</FilterLabel>
              <FilterChips
                label={t('Status')} value={status ?? 'all'}
                options={[{ value: 'all', label: t('All'), count: data.parts.length, href: href(null) },
                  ...PART_STATUSES.map((x) => ({ value: x, label: t(PART_STATUS_LABEL[x]), count: data.parts.filter((y) => y.status === x).length, href: href(x) }))]}
              />
            </FilterGroup>
            <FilterGroup>
              <FilterLabel>{t('Type')}</FilterLabel>
              <FilterChips
                label={t('Type')} value={type ?? 'all'}
                options={[{ value: 'all', label: t('All'), count: data.parts.length, href: href(status, null) },
                  ...types.map((x) => ({ value: x, label: t(PART_TYPE_LABEL[x]), count: data.parts.filter((y) => y.partType === x).length, href: href(status, x) }))]}
              />
            </FilterGroup>
            <form method="get" className="coque-filter-group">
              {status && <input type="hidden" name="status" value={status} />}
              {type && <input type="hidden" name="type" value={type} />}
              <Input name="q" size="sm" defaultValue={q} placeholder={t('Reference, name, manufacturer reference')} aria-label={t('Search')} />
            </form>
            <FilterNote>{`${rows.length} / ${data.parts.length}`}</FilterNote>
          </FilterBar>
        )}
      />
      {!data.held && (
        <Callout variant="emphasis" role="status">
          {t('Held in Keystone until the parts’ switch-over: these rows are Keystone’s, read only.')} {t('The administrator switches the parts over from « Activity and integrations » (dry run first).')}
        </Callout>
      )}
      <KpiGrid min={160}>
        <KpiTile label={t('Parts')} value={counts.total} />
        <KpiTile label={t('Validated')} value={counts.validated} />
        <KpiTile label={t('Parts to validate')} value={counts.toValidate} sub={`${counts.incomplete} ${t('with data missing')}`} tone={counts.toValidate ? 'alert' : 'default'} />
        <KpiTile label={t('Outdated or obsolete')} value={counts.retired} />
        <KpiTile label={t('Wear and spare parts')} value={counts.spares} />
      </KpiGrid>
      <SectionCard title={t('Parts')} hint={t('Technical data only: prices and stock stay in Keystone')}>
        {rows.length ? (
          <Table>
            <thead><tr><Th>{t('Part')}</Th><Th>{t('Revision')}</Th><Th>{t('Status')}</Th><Th>{t('Type')}</Th><Th>{t('Make or buy')}</Th><Th>{t('Customs (HS) code')}</Th><Th>{t('Wear or spare part')}</Th><Th>{t('Missing to validate')}</Th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.ref}>
                  <Td>
                    <Link className={p.link} href={`/reference/parts/${encodeURIComponent(x.ref)}`}><span className={p.ref}>{x.ref}</span></Link>
                    <span className={r.sub}>{x.name}</span>
                  </Td>
                  <Td nowrap>{x.revision ?? '—'}</Td>
                  <Td nowrap><Tag size="xs" tone={PART_STATUS_TONE[x.status]}>{t(PART_STATUS_LABEL[x.status])}</Tag></Td>
                  <Td nowrap>{t(PART_TYPE_LABEL[x.partType])}</Td>
                  <Td nowrap>{t(MAKE_BUY_LABEL[x.makeBuy])}</Td>
                  <Td nowrap>{x.hsNotApplicable ? t('Not applicable') : x.hsCode ?? '—'}</Td>
                  <Td nowrap>{x.wearSpare ? t(WEAR_SPARE_LABEL[x.wearSpare]) : '—'}</Td>
                  <Td>{x.status === 'not_validated' ? (x.gaps.length ? x.gaps.map((g) => t(VALIDATION_GAP[g])).join(' · ') : t('Nothing: ready to validate')) : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{data.parts.length ? t('No part matches the filters.') : t('No part read yet.')}</EmptyState>}
      </SectionCard>
    </>
  );
}
