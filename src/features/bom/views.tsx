// Screen of the engineering BOM (delivery 3; docs/spec/03 § 4): per equipment of the project (R-185), the current revision as an
// assembly tree — quantity per unit and for the project, scope, activity, origin, the part's status —, the gap with the BOM sold
// in Modulus (ING-08), the revisions and the comparison with the previous one. Server components; every figure is computed on read.
// No price: prices, valuation and shortages stay in Keystone. While Keystone holds the BOMs, the rows are shown read only.
import Link from 'next/link';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag, type TagTone } from '@norma/charte/ds/Tag';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { BOM_LINE_ORIGIN_LABEL, BOM_REVISION_STATE_LABEL, BOM_SCOPE_LABEL, DIFF_KIND_LABEL, GAP_KIND_LABEL, releasesBom, writesBom, type BomActor, type GapKind } from '@/domain/bom';
import { PART_STATUS_LABEL } from '@/domain/pid';
import type { Lang, T } from '@/i18n/translate';
import { fmtDate, fmtNum } from '@/lib/format';
import type { EquipmentBom, ProjectBom } from '@/server/dal/bom';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { PART_STATUS_TONE } from '@/features/parts/views';
import { EditBomLineForm, NewBomRevisionForm, ReleaseBomForm, RemoveBomLineButton, SeedFromSoldButton } from './forms';

const GAP_TONE: Record<GapKind, TagTone> = { same: 'neutral', quantity: 'accent-2', added: 'outline', removed: 'accent' };
const SOLD_SOURCE_LABEL: Record<ProjectBom['soldSource'], string> = {
  modulus: 'Read in Modulus', simulation: 'Simulated Modulus (demonstration data set)', off: 'Modulus connector off', unavailable: 'Modulus unavailable',
};

export function BomScreen({ t, lang, bom, code, actor }: { t: T; lang: Lang; bom: ProjectBom; code: string; actor: BomActor }) {
  const lines = bom.equipments.flatMap((e) => e.current?.lines ?? []);
  const toCheck = lines.filter((l) => l.partStatus !== 'validated').length;
  const gaps = bom.equipments.reduce((n, e) => n + e.gap.filter((g) => g.kind !== 'same').length, 0);
  return (
    <>
      {!bom.held && (
        <Callout variant="emphasis" role="status">
          {t('Held in Keystone until the BOM’s switch-over: these rows are Keystone’s, read only.')}{' '}
          {t('The administrator switches the BOMs over from « Activity and integrations », after the parts (dry run first).')}
        </Callout>
      )}
      <KpiGrid min={170}>
        <KpiTile label={t('Equipments')} value={bom.equipments.filter((e) => e.ref).length} sub={t('published by Keystone (R-185)')} />
        <KpiTile label={t('BOM lines')} value={lines.length} />
        <KpiTile label={t('Parts to check')} value={toCheck} sub={t('not validated, outdated or obsolete')} tone={toCheck ? 'alert' : 'default'} />
        <KpiTile label={t('Gap with the sold BOM')} value={gaps} sub={bom.soldConfigurations.length ? bom.soldConfigurations.join(' · ') : t(SOLD_SOURCE_LABEL[bom.soldSource])} tone={gaps ? 'alert' : 'default'} />
      </KpiGrid>
      {bom.equipments.length === 0 && <EmptyState variant="boxed">{t('No equipment nor BOM for this project yet.')}</EmptyState>}
      {bom.equipments.map((e) => <EquipmentCard key={e.ref ?? 'common'} t={t} lang={lang} bom={bom} e={e} code={code} actor={actor} />)}
    </>
  );
}

function EquipmentCard({ t, lang, bom, e, code, actor }: { t: T; lang: Lang; bom: ProjectBom; e: EquipmentBom; code: string; actor: BomActor }) {
  const cur = e.current;
  const working = cur?.state === 'working';
  const writes = bom.held && writesBom(actor);
  const edits = writes && working;
  const seedable = writes && !!e.ref && !!e.sold && (!cur || (working && cur.lines.length === 0));
  const title = e.ref ? `${e.ref}${e.label ? ` · ${e.label}` : ''}` : t('Common to the project');
  const hint = [e.machineTypeCode, e.ref ? `× ${e.quantity}` : null, e.catalogueCode, cur ? `${t('rev.')} ${cur.revision} · ${t(BOM_REVISION_STATE_LABEL[cur.state])}` : t('No BOM yet')].filter(Boolean).join(' · ');
  return (
    <SectionCard
      title={title} hint={hint}
      actions={(
        <>
          {seedable && <SeedFromSoldButton project={code} equipment={e.ref!} />}
          {writes && cur && !working && <NewBomRevisionForm t={t} project={code} equipment={e.ref} />}
          {bom.held && releasesBom(actor) && working && cur!.lines.length > 0 && <ReleaseBomForm t={t} project={code} equipment={e.ref} version={cur!.rowVersion} revision={cur!.revision} />}
        </>
      )}
    >
      {cur?.note && <p className={p.muted}>{cur.note}</p>}
      {cur?.seededFrom && <p className={p.muted}>{`${t('Started from the sold BOM')} ${cur.seededFrom} v${cur.seededVersion}`}</p>}
      {e.tree.length ? (
        <Table>
          <thead><tr><Th>{t('Part')}</Th><Th>{t('Status')}</Th><Th align="right">{t('Per unit')}</Th><Th align="right">{t('For the project')}</Th><Th>{t('Supply scope')}</Th><Th>{t('Activity')}</Th><Th>{t('Origin')}</Th>{edits && <Th align="right">{t('Actions')}</Th>}</tr></thead>
          <tbody>
            {e.tree.map(({ line: l, depth }) => (
              <tr key={l.id}>
                <Td>
                  <span style={{ paddingLeft: `calc(${depth} * var(--space-4))` }}><Link className={p.link} href={`/reference/parts/${encodeURIComponent(l.partRef)}`}><span className={p.ref}>{l.partRef}</span></Link></span>
                  <span className={r.sub}>{l.partName ?? t('Unknown part reference')}{l.note ? ` · ${l.note}` : ''}</span>
                </Td>
                <Td nowrap>{l.partStatus ? <Tag size="xs" tone={PART_STATUS_TONE[l.partStatus]}>{t(PART_STATUS_LABEL[l.partStatus])}</Tag> : '—'}</Td>
                <Td numeric align="right">{fmtNum(l.quantity, lang, 3)}</Td>
                <Td numeric align="right">{fmtNum(l.quantity * (e.ref ? e.quantity : 1), lang, 3)}</Td>
                <Td nowrap>{t(BOM_SCOPE_LABEL[l.scope])}</Td>
                <Td nowrap>{l.activityCode ?? '—'}</Td>
                <Td nowrap>{t(BOM_LINE_ORIGIN_LABEL[l.origin])}</Td>
                {edits && <Td align="right"><span className={r.rowActions}><EditBomLineForm t={t} project={code} line={l} /><RemoveBomLineButton project={code} id={l.id} /></span></Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState variant="boxed">{e.sold ? t('Empty BOM: start it from the sold BOM, or add its lines.') : t('Empty BOM.')}</EmptyState>}
      {e.sold && (
        <>
          <p className={p.muted}>{`${t('Gap with the sold BOM')} — ${e.sold.configurationRef} v${e.sold.version} · ${t('line')} ${e.sold.line} · ${e.sold.machineCode} (${t('per unit')})`}</p>
          <Table>
            <thead><tr><Th>{t('Part')}</Th><Th>{t('Gap')}</Th><Th align="right">{t('Sold')}</Th><Th align="right">{t('Engineering')}</Th></tr></thead>
            <tbody>
              {e.gap.map((g) => (
                <tr key={g.partRef}>
                  <Td><span className={p.ref}>{g.partRef}</span>{g.designation && <span className={r.sub}>{g.designation}</span>}</Td>
                  <Td nowrap><Tag size="xs" tone={GAP_TONE[g.kind]}>{t(GAP_KIND_LABEL[g.kind])}</Tag></Td>
                  <Td numeric align="right">{fmtNum(g.sold, lang, 3)}</Td>
                  <Td numeric align="right">{fmtNum(g.engineering, lang, 3)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
      {e.revisions.length > 1 && (
        <>
          <p className={p.muted}>{`${t('Revisions')} : ${e.revisions.map((x) => `${x.revision} ${t(BOM_REVISION_STATE_LABEL[x.state])}${x.releasedAt ? ` ${fmtDate(x.releasedAt, lang)} · ${x.releasedByName}` : ''}`).join(' — ')}`}</p>
          {e.diff.length > 0 && (
            <Table>
              <thead><tr><Th>{t('Part')}</Th><Th>{t('Change since the previous revision')}</Th><Th align="right">{t('Before')}</Th><Th align="right">{t('After')}</Th></tr></thead>
              <tbody>
                {e.diff.map((d) => (
                  <tr key={d.partRef}>
                    <Td><span className={p.ref}>{d.partRef}</span></Td>
                    <Td nowrap>{t(DIFF_KIND_LABEL[d.kind])}</Td>
                    <Td numeric align="right">{fmtNum(d.from, lang, 3)}</Td>
                    <Td numeric align="right">{fmtNum(d.to, lang, 3)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      )}
    </SectionCard>
  );
}
