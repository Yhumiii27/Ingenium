// CE lists (administration, delivery 4; ING-11): the headings of Annex III (essential requirements) and of Annex IV (technical
// file) by number and short title — never the text of the Regulation; to be validated by QHSE. An entry is never deleted: it is
// deactivated (the files keep their assessments).
import { notFound } from 'next/navigation';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { canSee } from '@/config/screens';
import { CE_KINDS, CE_KIND_LABEL } from '@/domain/ce';
import { can } from '@/domain/rights';
import { RequirementForm, requirementTitle } from '@/features/ce/views';
import { getDb } from '@/server/db/client';
import { ceRequirementsOf } from '@/server/dal/delivery4';
import { getI18n, getViewer } from '@/server/session';

export default async function CeListsPage() {
  const [{ t }, viewer, db] = await Promise.all([getI18n(), getViewer(), getDb()]);
  if (!canSee(viewer.roles, 'ceLists')) notFound();
  const all = await ceRequirementsOf(db, false);
  const edits = can(viewer.roles, 'administration') || can(viewer.roles, 'validate_parts');
  return (
    <>
      <PageHeader screen="ceLists" crumbs={['Administration']} primary={edits ? <RequirementForm t={t} /> : undefined} />
      {CE_KINDS.map((k) => (
        <SectionCard key={k} title={t(CE_KIND_LABEL[k])} hint={t('Numbers and short titles only, to be validated by QHSE')}>
          <Table>
            <thead><tr><Th>{t('Number or key')}</Th><Th>{t('Short title')}</Th><Th>{t('State')}</Th>{edits && <Th align="right">{t('Actions')}</Th>}</tr></thead>
            <tbody>
              {all.filter((q) => q.kind === k).map((q) => (
                <tr key={q.id}>
                  <Td nowrap>{q.code}</Td>
                  <Td>{requirementTitle(t, q)}</Td>
                  <Td nowrap><Tag size="xs" tone={q.active ? 'outline' : 'neutral'}>{q.active ? t('Active') : t('Inactive')}</Tag></Td>
                  {edits && <Td align="right"><RequirementForm t={t} entry={q} /></Td>}
                </tr>
              ))}
            </tbody>
          </Table>
        </SectionCard>
      ))}
    </>
  );
}
