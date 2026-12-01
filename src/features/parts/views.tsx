// Views of the technical reference (delivery 3): the sheet of a part — technical data, status and what it lacks to be validated,
// revision history, equivalents, structure, where-used, drawings, P&ID tags and the change requests sent to Vigie. Server
// components; typed text (names, notes, reasons) is shown as typed.
import Link from 'next/link';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag, type TagTone } from '@norma/charte/ds/Tag';
import { EmptyState } from '@/components/app/EmptyState';
import { KeyValueList } from '@/components/app/KeyValueList';
import { SectionCard } from '@/components/app/SectionCard';
import { BOM_REVISION_STATE_LABEL, type BomRevisionState } from '@/domain/bom';
import { DRAWING_STATE_LABEL, type DrawingState } from '@/domain/drawings';
import {
  EQUIVALENT_KIND_LABEL, MAKE_BUY_LABEL, isHistoryChange, PART_TYPE_LABEL, PART_UNIT_LABEL, VALIDATION_GAP, WEAR_SPARE_LABEL, type PartStatus,
} from '@/domain/parts';
import { PART_STATUS_LABEL } from '@/domain/pid';
import type { Lang, T } from '@/i18n/translate';
import { fmtDate, fmtInstant, fmtNum } from '@/lib/format';
import type { partSheet } from '@/server/dal/parts';
import { ECR_STATE_LABEL, vigieChangeUrl } from '@/server/integrations/vigie/ecr';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { AddChildForm, AddEquivalentForm, RemoveChildButton, RemoveEquivalentButton } from './forms';

export const PART_STATUS_TONE: Record<PartStatus, TagTone> = { validated: 'accent', not_validated: 'outline', outdated: 'accent-2', obsolete: 'neutral' };

type Sheet = NonNullable<Awaited<ReturnType<typeof partSheet>>>;

const partLink = (ref: string) => <Link className={p.link} href={`/reference/parts/${encodeURIComponent(ref)}`}><span className={p.ref}>{ref}</span></Link>;

export function PartSheetView({ t, lang, sheet, writes, parts }: { t: T; lang: Lang; sheet: Sheet; writes: boolean; parts: readonly { ref: string; name: string }[] }) {
  const x = sheet.part;
  const assemblyOpen = writes && x.status === 'not_validated';
  return (
    <>
      <div className={p.grid2}>
        <SectionCard title={t('Technical data')} hint={t('No price nor stock: they stay in Keystone')}>
          <KeyValueList items={[
            { k: t('Name'), v: x.name },
            { k: t('Revision'), v: x.revision ?? '—' },
            { k: t('Status'), v: <Tag size="xs" tone={PART_STATUS_TONE[x.status]}>{t(PART_STATUS_LABEL[x.status])}</Tag> },
            { k: t('Type'), v: t(PART_TYPE_LABEL[x.partType]) },
            { k: t('Make or buy'), v: t(MAKE_BUY_LABEL[x.makeBuy]) },
            { k: t('Unit'), v: t(PART_UNIT_LABEL[x.unit]) },
            { k: t('Numbering family'), v: x.family ?? '—' },
            { k: t('Customs (HS) code'), v: x.hsNotApplicable ? t('Not applicable') : x.hsCode ?? '—' },
            { k: t('Export control'), v: x.exportReviewed ? (x.exportRestriction ?? t('Reviewed: no restriction')) : t('Not reviewed') },
            { k: t('Manufacturer'), v: [x.manufacturerName, x.manufacturerRef].filter(Boolean).join(' · ') || '—' },
            { k: t('Lead time (weeks)'), v: x.leadWeeks ?? '—' },
            { k: t('Wear or spare part'), v: x.wearSpare ? t(WEAR_SPARE_LABEL[x.wearSpare]) : '—' },
            { k: t('Material'), v: x.material ?? '—' },
            { k: t('Mass (kg)'), v: x.massKg == null ? '—' : fmtNum(x.massKg, lang, 3) },
          ]} />
          {x.technicalNote && <p className={p.muted}>{x.technicalNote}</p>}
        </SectionCard>
        <SectionCard title={t('Validation')} hint={x.validatedByName ? `${x.validatedByName} · ${x.validatedAt ? fmtDate(x.validatedAt, lang) : ''}` : undefined}>
          {x.status === 'not_validated' ? (
            x.gaps.length ? <ul className={p.list}>{x.gaps.map((g) => <li key={g}>{t(VALIDATION_GAP[g])}</li>)}</ul>
              : <p className={p.muted}>{t('Nothing missing: the engineering lead may validate the part.')}</p>
          ) : x.retiredByEco ? <p className={p.muted}>{`${t(PART_STATUS_LABEL[x.status])} · ${x.retiredByEco}`}</p>
            : <p className={p.muted}>{t(PART_STATUS_LABEL[x.status])}</p>}
          {sheet.history.length > 0 && (
            <Table>
              <thead><tr><Th>{t('When')}</Th><Th>{t('Revision')}</Th><Th>{t('Status')}</Th><Th>{t('Change')}</Th><Th>{t('By')}</Th></tr></thead>
              <tbody>
                {sheet.history.map((h, i) => (
                  <tr key={i}>
                    <Td nowrap>{fmtInstant(h.occurredAt, lang)}</Td>
                    <Td nowrap>{h.revision ?? '—'}</Td>
                    <Td nowrap>{t(PART_STATUS_LABEL[h.status])}</Td>
                    <Td>{isHistoryChange(h.change) ? t(h.change) : h.change}</Td>
                    <Td nowrap>{h.byName}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </SectionCard>
      </div>
      <SectionCard
        title={t('Components')} hint={sheet.parents.length ? `${t('Component of')} ${sheet.parents.map((y) => `${y.parentRef} × ${fmtNum(y.quantity, lang, 3)}`).join(' · ')}` : undefined}
        actions={assemblyOpen ? <AddChildForm t={t} p={x} parts={parts} /> : undefined}
      >
        {sheet.tree.length ? (
          <Table>
            <thead><tr><Th>{t('Component')}</Th><Th align="right">{t('Quantity')}</Th><Th>{t('Status')}</Th>{assemblyOpen && <Th align="right">{t('Actions')}</Th>}</tr></thead>
            <tbody>
              {sheet.tree.map((n) => (
                <tr key={n.path}>
                  <Td><span style={{ paddingLeft: `calc(${n.depth - 1} * var(--space-4))` }}>{partLink(n.ref)}</span><span className={r.sub}>{n.name ?? '—'}</span></Td>
                  <Td numeric align="right">{fmtNum(n.quantity, lang, 3)}</Td>
                  <Td nowrap>{n.status ? t(PART_STATUS_LABEL[n.status]) : '—'}</Td>
                  {assemblyOpen && <Td align="right">{n.depth === 1 && <RemoveChildButton part={x.ref} child={n.ref} />}</Td>}
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('This part has no component.')}</EmptyState>}
      </SectionCard>
      <SectionCard title={t('Equivalents')} actions={writes ? <AddEquivalentForm t={t} p={x} parts={parts} /> : undefined}>
        {sheet.equivalents.length ? (
          <Table>
            <thead><tr><Th>{t('Part')}</Th><Th>{t('Kind')}</Th><Th>{t('Status')}</Th><Th>{t('Note')}</Th>{writes && <Th align="right">{t('Actions')}</Th>}</tr></thead>
            <tbody>
              {sheet.equivalents.map((e) => (
                <tr key={e.ref}>
                  <Td>{partLink(e.ref)}<span className={r.sub}>{e.name ?? '—'}</span></Td>
                  <Td nowrap>{e.kind === 'replacement' ? (e.outgoing ? t(EQUIVALENT_KIND_LABEL.replacement) : t('Replaces')) : t(EQUIVALENT_KIND_LABEL.equivalent)}</Td>
                  <Td nowrap>{e.status ? t(PART_STATUS_LABEL[e.status]) : '—'}</Td>
                  <Td>{e.note ?? '—'}</Td>
                  {writes && <Td align="right"><RemoveEquivalentButton t={t} part={x.ref} other={e.ref} /></Td>}
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('No equivalent registered.')}</EmptyState>}
      </SectionCard>
      <div className={p.grid2}>
        <SectionCard title={t('Where used in the BOMs')} hint={t('Projects of your scope')}>
          {sheet.whereUsed.length ? (
            <Table>
              <thead><tr><Th>{t('Project')}</Th><Th>{t('Equipment')}</Th><Th>{t('Revision')}</Th><Th align="right">{t('Quantity')}</Th></tr></thead>
              <tbody>
                {sheet.whereUsed.map((w, i) => (
                  <tr key={i}>
                    <Td nowrap><Link className={p.link} href={`/projects/${encodeURIComponent(w.projectCode)}/bom`}>{w.projectCode}</Link></Td>
                    <Td nowrap>{w.equipmentRef ?? t('Common to the project')}</Td>
                    <Td nowrap>{`${w.revision} · ${t(BOM_REVISION_STATE_LABEL[w.state as BomRevisionState])}`}</Td>
                    <Td numeric align="right">{fmtNum(w.quantity, lang, 3)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState variant="boxed">{t('On no BOM of your projects.')}</EmptyState>}
          {sheet.tags.length > 0 && <p className={p.muted}>{`${t('P&ID tags')} : ${sheet.tags.map((g) => `${g.projectCode} ${g.tag}`).join(' · ')}`}</p>}
        </SectionCard>
        <SectionCard title={t('Linked drawings')}>
          {sheet.drawings.length ? (
            <ul className={p.list}>
              {sheet.drawings.map((d) => <li key={d.number}><span className={p.ref}>{d.number}</span> · {d.title} · {t('rev.')} {d.revision} · {t(DRAWING_STATE_LABEL[d.state as DrawingState])}</li>)}
            </ul>
          ) : <EmptyState variant="boxed">{t('No drawing of the vault defines this part.')}</EmptyState>}
        </SectionCard>
      </div>
      <SectionCard title={t('Change requests sent to Vigie')} hint={t('ECR and ECO stay in Vigie (ING-13)')}>
        {sheet.ecrs.length ? (
          <Table>
            <thead><tr><Th>{t('Requested on')}</Th><Th>{t('Reason')}</Th><Th>{t('By')}</Th><Th>{t('State')}</Th><Th>{t('ECR')}</Th></tr></thead>
            <tbody>
              {sheet.ecrs.map((e) => {
                const url = vigieChangeUrl(e.ecrNumber);
                return (
                  <tr key={e.id}>
                    <Td nowrap>{fmtDate(e.createdAt, lang)}</Td>
                    <Td>{e.reason}</Td>
                    <Td nowrap>{e.requestedByName}</Td>
                    <Td nowrap>{t(ECR_STATE_LABEL[e.state as keyof typeof ECR_STATE_LABEL])}{e.lastError && <span className={r.sub}>{t(e.lastError)}</span>}</Td>
                    <Td nowrap>{e.ecrNumber ? (url && e.state === 'sent' ? <a className={p.link} href={url} target="_blank" rel="noreferrer">{e.ecrNumber}</a> : e.ecrNumber) : '—'}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('No change request for this part.')}</EmptyState>}
      </SectionCard>
    </>
  );
}
