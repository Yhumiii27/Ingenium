// Import tools and mappings (administration, lot 2b-bis): the tools whose exports the import assistant reads, the kind of list
// each one gives, its structure (delimited text or XML) and the mapping of its columns to Ingenium's fields. Seeded with the
// fictitious formats of the beta (ING-D3, owner 30 Nov 2026: fictitious data only); a real export changes the mapping here. A
// tool is never deleted: it is deactivated (its imports keep it).
import { notFound } from 'next/navigation';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { Callout } from '@/components/app/Callout';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { canSee } from '@/config/screens';
import { EXPORT_FORMAT_LABEL, LIST_FIELD_LABEL, LIST_KIND_LABEL, LIST_SHAPE } from '@/domain/list-import';
import { can } from '@/domain/rights';
import { DISCIPLINE_LABEL } from '@/domain/vocab';
import { EditImportToolForm } from '@/features/imports/forms';
import { getDb } from '@/server/db/client';
import { importToolsOf } from '@/server/dal/imports';
import { getI18n, getViewer } from '@/server/session';

export default async function ImportToolsPage() {
  const [{ t }, viewer] = await Promise.all([getI18n(), getViewer()]);
  if (!canSee(viewer.roles, 'importTools')) notFound();
  const tools = await importToolsOf(await getDb(), { all: true });
  const edits = can(viewer.roles, 'administration') || can(viewer.roles, 'validate_parts');
  return (
    <>
      <PageHeader screen="importTools" crumbs={['Administration']} />
      <Callout variant="note" role="status">
        {t('The formats below are those of the fictitious exports of the beta (fictitious company, ING-D3): a real export changes the mapping of its tool here.')}
      </Callout>
      <SectionCard title={t('Import tools')} hint={t('One kind of list per tool; the key column identifies a row from one revision to the next')}>
        <Table>
          <thead><tr><Th>{t('Tool')}</Th><Th>{t('Discipline')}</Th><Th>{t('List')}</Th><Th>{t('Structure')}</Th><Th>{t('Column mapping')}</Th><Th>{t('State')}</Th><Th align="right">{t('Actions')}</Th></tr></thead>
          <tbody>
            {tools.map((x) => (
              <tr key={x.code}>
                <Td>{x.label}<code style={{ display: 'block' }}>{x.code}</code></Td>
                <Td nowrap>{t(DISCIPLINE_LABEL[x.discipline])}</Td>
                <Td nowrap>{t(LIST_KIND_LABEL[x.listKind])}</Td>
                <Td nowrap>{t(EXPORT_FORMAT_LABEL[x.format])}{x.xmlElement ? ` · <${x.xmlElement}>` : ''}</Td>
                <Td>
                  {x.mappings.map((m) => `${m.column} → ${t(LIST_FIELD_LABEL[m.field])}${m.field === LIST_SHAPE[x.listKind].key ? ` (${t('key')})` : ''}`).join(' · ')}
                </Td>
                <Td nowrap><Tag size="xs" tone={x.active ? 'outline' : 'neutral'}>{x.active ? t('Active') : t('Inactive')}</Tag></Td>
                <Td align="right">{edits && <EditImportToolForm t={t} tool={x} />}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </SectionCard>
    </>
  );
}
