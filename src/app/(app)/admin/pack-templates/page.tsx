// Pack templates (administration, delivery 4; ING-12, ING-D4): the standard list of the engineering pack per machine type
// (families, weights totalling 100 %, minimum documents) and the mapping of Codex document types to the families. The beta holds
// the fictitious list of type UPR and Keystone's provisional list (type LEV). Until the pack's switch-over these rows are
// Keystone's, read only.
import { notFound } from 'next/navigation';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { canSee } from '@/config/screens';
import { PACK_FAMILY_LABEL, normalisePackRows, packWeightTotal } from '@/domain/pack';
import { can } from '@/domain/rights';
import { DocumentTypeForm, HeldD4Banner, TemplateForm } from '@/features/pack/views';
import { getDb } from '@/server/db/client';
import { packMappingOf, packTemplatesOf } from '@/server/dal/delivery4';
import { switchoverOf } from '@/server/integrations/keystone/register';
import { getI18n, getViewer } from '@/server/session';

export default async function PackTemplatesPage() {
  const [{ t, lang }, viewer, db] = await Promise.all([getI18n(), getViewer(), getDb()]);
  if (!canSee(viewer.roles, 'packTemplates')) notFound();
  const [templates, mapping, sw] = await Promise.all([packTemplatesOf(db), packMappingOf(db), switchoverOf(db, 'pack')]);
  const edits = !!sw && (can(viewer.roles, 'administration') || can(viewer.roles, 'validate_parts'));
  return (
    <>
      <PageHeader screen="packTemplates" crumbs={['Administration']} primary={edits ? <TemplateForm t={t} /> : undefined} actions={edits ? <DocumentTypeForm t={t} /> : undefined} />
      <HeldD4Banner t={t} lang={lang} held={!!sw} switchedAt={sw?.switchedAt ?? null} object="The administrator switches it over from « Activity and integrations » (dry run first)." />
      <SectionCard title={t('Standard lists by machine type')} hint={t('Weight of each family (total 100 %) and minimum number of documents expected')}>
        <Table>
          <thead><tr><Th>{t('Machine type')}</Th>{normalisePackRows([]).map((f) => <Th key={f.family} align="right">{t(PACK_FAMILY_LABEL[f.family])}</Th>)}<Th align="right">{t('Total')}</Th>{edits && <Th align="right">{t('Actions')}</Th>}</tr></thead>
          <tbody>
            {templates.map((x) => (
              <tr key={x.machineType}>
                <Td nowrap>{x.machineType}</Td>
                {normalisePackRows(x.rows).map((f) => <Td key={f.family} numeric align="right">{`${f.weight} % · ${f.minExpected}`}</Td>)}
                <Td numeric align="right">{packWeightTotal(x.rows)} %</Td>
                {edits && <Td align="right"><TemplateForm t={t} machineType={x.machineType} rows={x.rows} /></Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      </SectionCard>
      <SectionCard title={t('Codex document types counted')} hint={t('The prefix of a deliverable’s number is its Codex type')}>
        <Table>
          <thead><tr><Th>{t('Codex document type')}</Th><Th>{t('Family')}</Th></tr></thead>
          <tbody>{Object.entries(mapping).map(([k, f]) => <tr key={k}><Td nowrap>{k}</Td><Td>{t(PACK_FAMILY_LABEL[f])}</Td></tr>)}</tbody>
        </Table>
      </SectionCard>
    </>
  );
}
