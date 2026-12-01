// Structures — technical reference (delivery 3): every assembly and its components (quantity, position), read from the structures
// of the parts (pub_structures_articles once Ingenium holds the parts). Edited from the part's sheet.
import Link from 'next/link';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { EmptyState } from '@/components/app/EmptyState';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { structureTree } from '@/domain/parts';
import { PART_STATUS_LABEL } from '@/domain/pid';
import { PART_STATUS_TONE } from '@/features/parts/views';
import { fmtNum } from '@/lib/format';
import { partsCatalogue } from '@/server/dal/parts';
import { getI18n } from '@/server/session';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';

export default async function StructuresPage() {
  const [{ t, lang }, data] = await Promise.all([getI18n(), partsCatalogue()]);
  const byRef = new Map(data.parts.map((x) => [x.ref, x]));
  const roots = [...new Set(data.links.map((l) => l.parentRef))].filter((ref) => !data.links.some((l) => l.childRef === ref)).sort();
  const subs = [...new Set(data.links.map((l) => l.parentRef))].filter((ref) => !roots.includes(ref)).sort();
  return (
    <>
      <PageHeader screen="structures" crumbs={['Technical reference']} subtitle={`${roots.length + subs.length} ${t('assemblies')}`} />
      {roots.length + subs.length === 0 && <EmptyState variant="boxed">{t('No structure registered.')}</EmptyState>}
      {[...roots, ...subs].map((root) => {
        const part = byRef.get(root);
        return (
          <SectionCard
            key={root}
            title={<Link className={p.link} href={`/reference/parts/${encodeURIComponent(root)}`}>{root}</Link>}
            hint={`${part?.name ?? '—'}${part?.revision ? ` · ${t('rev.')} ${part.revision}` : ''}`}
            actions={part ? <Tag size="xs" tone={PART_STATUS_TONE[part.status]}>{t(PART_STATUS_LABEL[part.status])}</Tag> : undefined}
          >
            <Table>
              <thead><tr><Th>{t('Component')}</Th><Th align="right">{t('Quantity')}</Th><Th>{t('Status')}</Th></tr></thead>
              <tbody>
                {structureTree(data.links, root).map((n) => {
                  const c = byRef.get(n.ref);
                  return (
                    <tr key={n.path}>
                      <Td>
                        <span style={{ paddingLeft: `calc(${n.depth - 1} * var(--space-4))` }}><Link className={p.link} href={`/reference/parts/${encodeURIComponent(n.ref)}`}><span className={p.ref}>{n.ref}</span></Link></span>
                        <span className={r.sub}>{c?.name ?? '—'}</span>
                      </Td>
                      <Td numeric align="right">{fmtNum(n.quantity, lang, 3)}</Td>
                      <Td nowrap>{c ? t(PART_STATUS_LABEL[c.status]) : '—'}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </SectionCard>
        );
      })}
    </>
  );
}
