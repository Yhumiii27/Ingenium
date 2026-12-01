// Engineering pack of a project (delivery 4, ING-12): completeness by family against the standard list of the equipments' machine
// types, the pieces counted (deliverables of the register and their state in Codex), the equipments and their type, and what is
// published for Arche (contract K-08, G2 criterion > 80 %). Server component; every figure is computed on read.
import { Field, Input, Select } from '@norma/charte/ds/Field';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { PACK_FAMILIES, PACK_FAMILY_LABEL, PACK_TARGET_PCT, codexTypeOfNumber } from '@/domain/pack';
import { DELIVERABLE_STATUS_LABEL } from '@/domain/register';
import { CODEX_STATUS_LABEL, type CodexDoc } from '@/domain/codex';
import type { Lang, T } from '@/i18n/translate';
import { fmtInstant } from '@/lib/format';
import type { projectPack } from '@/server/dal/delivery4';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { saveDocumentTypeAction, saveTemplateAction, setEquipmentTypeAction } from './actions';

type Pack = Awaited<ReturnType<typeof projectPack>>;
const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;

export function HeldD4Banner({ t, lang, held, switchedAt, object }: { t: T; lang: Lang; held: boolean; switchedAt: Date | null; object: string }) {
  if (held) return switchedAt ? <Callout variant="compact">{`${t('Held by Ingenium since')} ${fmtInstant(switchedAt, lang)}`}</Callout> : null;
  return (
    <Callout variant="emphasis" role="status">
      {t('Held in Keystone until its switch-over to Ingenium: these rows are Keystone’s, read only.')} {t(object)}
    </Callout>
  );
}

export function SetEquipmentTypeForm({ t, project, types, equipment, variant }: { t: T; project: string; types: readonly string[]; equipment?: { ref: string; type: string; position: number }; variant?: 'primary' | 'secondary' | 'ghost' }) {
  return (
    <Folded summary={equipment ? 'Change the machine type' : 'Add an equipment to the pack'} variant={variant}>
      <ActionForm action={setEquipmentTypeAction} submit="Record" done="Machine type recorded">
        <Hidden name="project" value={project} />
        <Field label={t('Equipment of the project')} required hint={t('Until Keystone publishes the equipments (DI-K3), typed as is')}>
          {equipment ? <><Input name="equipment" defaultValue={equipment.ref} readOnly /></> : <Input name="equipment" required maxLength={60} placeholder="UPR-026-02" />}
        </Field>
        <Field label={t('Machine type')} required><Select name="machineType" defaultValue={equipment?.type} options={types.map((x) => ({ value: x, label: x }))} /></Field>
        <Field label={t('Position (0 = the main machine)')} required><Input name="position" type="number" min={0} max={99} defaultValue={String(equipment?.position ?? 1)} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function PackScreen({ t, code, pack, codex, lead }: { t: T; code: string; pack: Pack; codex: Map<string, CodexDoc>; lead: boolean }) {
  const c = pack.completeness;
  const pieces = pack.pieces;
  return (
    <>
      <KpiGrid min={170}>
        <KpiTile size="lg" label={t('Weighted completeness')} value={c.measured ? `${c.pct} %` : '—'} sub={`${t('G2 target')} > ${PACK_TARGET_PCT} %`} tone={c.measured && !c.meetsTarget ? 'alert' : 'default'} />
        <KpiTile label={t('Families of the pack')} value={pack.standard.length} sub={t('from the machine types of the equipments')} />
        <KpiTile label={t('Documents expected')} value={c.families.reduce((n, f) => n + f.expected, 0)} />
        <KpiTile label={t('Documents released')} value={c.families.reduce((n, f) => n + f.validated, 0)} />
      </KpiGrid>
      <SectionCard title={t('Completeness by family')} hint={t('Published for Arche (contract K-08): same columns as Keystone’s view')}>
        {pack.standard.length ? (
          <Table>
            <thead><tr><Th>{t('Family')}</Th><Th align="right">{t('Weight')}</Th><Th align="right">{t('Minimum')}</Th><Th align="right">{t('Expected')}</Th><Th align="right">{t('Released')}</Th><Th align="right">{t('Completeness')}</Th></tr></thead>
            <tbody>
              {c.families.map((f) => (
                <tr key={f.family}>
                  <Td>{t(PACK_FAMILY_LABEL[f.family])}</Td>
                  <Td numeric align="right">{f.weight} %</Td>
                  <Td numeric align="right">{f.minExpected}</Td>
                  <Td numeric align="right">{f.expected}</Td>
                  <Td numeric align="right">{f.validated}</Td>
                  <Td numeric align="right"><Tag size="xs" tone={f.ratio >= 1 ? 'outline' : f.ratio > 0 ? 'accent-2' : 'accent'}>{Math.round(f.ratio * 100)} %</Tag></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('No equipment with a machine type: the pack is not measured yet.')}</EmptyState>}
      </SectionCard>
      <div className={p.grid2}>
        <SectionCard title={t('Equipments and machine types')} hint={t('R-185: a project supplies several machines')}>
          {pack.equipments.length ? (
            <Table>
              <thead><tr><Th>{t('Equipment')}</Th><Th>{t('Machine type')}</Th><Th align="right">{t('Position')}</Th>{lead && <Th align="right">{t('Actions')}</Th>}</tr></thead>
              <tbody>
                {pack.equipments.map((e) => (
                  <tr key={e.id}>
                    <Td><span className={p.ref}>{e.equipmentRef}</span></Td>
                    <Td nowrap>{e.machineType}{!e.known && <span className={r.sub}>{t('No standard list for this type')}</span>}</Td>
                    <Td numeric align="right">{e.position === 0 ? t('Main') : e.position}</Td>
                    {lead && <Td align="right"><SetEquipmentTypeForm t={t} project={code} types={pack.templates.map((x) => x.machineType)} equipment={{ ref: e.equipmentRef, type: e.machineType, position: e.position }} variant="ghost" /></Td>}
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState variant="boxed">{t('No equipment recorded.')}</EmptyState>}
        </SectionCard>
        <SectionCard title={t('Pieces counted')} hint={t('Deliverables of the register whose Codex type maps to a family')}>
          {pieces.length ? (
            <Table>
              <thead><tr><Th>{t('Deliverable')}</Th><Th>{t('Family')}</Th><Th>{t('Register')}</Th><Th>{t('Codex')}</Th></tr></thead>
              <tbody>
                {pieces.map((x) => {
                  const doc = codex.get(x.number);
                  return (
                    <tr key={x.number}>
                      <Td><span className={p.ref}>{x.number}</span><span className={r.sub}>{x.title}</span></Td>
                      <Td nowrap>{t(PACK_FAMILY_LABEL[x.family])}<span className={r.sub}>{codexTypeOfNumber(x.number)}</span></Td>
                      <Td nowrap><Tag size="xs" tone={x.status === 'released' ? 'outline' : 'neutral'}>{t(DELIVERABLE_STATUS_LABEL[x.status])}</Tag> {x.revision}</Td>
                      <Td nowrap>{doc ? `${doc.status ? t(CODEX_STATUS_LABEL[doc.status]) : "—"}${doc.revInForce ? ` · ${doc.revInForce}` : ''}` : '—'}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : <EmptyState variant="boxed">{t('No deliverable of the register counts in the pack.')}</EmptyState>}
        </SectionCard>
      </div>
    </>
  );
}

/** « Pack templates » (administration): the standard list of each machine type and the mapping of the Codex document types. */
export function TemplateForm({ t, machineType, rows }: { t: T; machineType?: string; rows?: readonly { family: string; weight: number; minExpected: number }[] }) {
  return (
    <Folded summary={machineType ? 'Edit' : 'Add a machine type'} variant={machineType ? 'ghost' : 'primary'} title={machineType ? 'Edit the standard list' : undefined}>
      <ActionForm action={saveTemplateAction} submit="Record" done="Standard list recorded">
        <Field label={t('Machine type')} required span="full">
          {machineType ? <Input name="machineType" defaultValue={machineType} readOnly /> : <Input name="machineType" required maxLength={8} placeholder="UPR" />}
        </Field>
        {PACK_FAMILIES.map((f) => {
          const cur = rows?.find((x) => x.family === f);
          return (
            <div key={f} className={r.checks}>
              <Field label={`${t(PACK_FAMILY_LABEL[f])} · ${t('weight %')}`} required><Input name={`weight_${f}`} type="number" min={0} max={100} defaultValue={String(cur?.weight ?? 20)} /></Field>
              <Field label={t('Minimum')} required><Input name={`min_${f}`} type="number" min={0} max={99} defaultValue={String(cur?.minExpected ?? 1)} /></Field>
            </div>
          );
        })}
      </ActionForm>
    </Folded>
  );
}

export function DocumentTypeForm({ t }: { t: T }) {
  return (
    <Folded summary="Map a Codex type">
      <ActionForm action={saveDocumentTypeAction} submit="Record" done="Mapping recorded">
        <Field label={t('Codex document type')} required><Input name="codexType" required maxLength={6} placeholder="PID" /></Field>
        <Field label={t('Family')} required><Select name="family" options={PACK_FAMILIES.map((f) => ({ value: f, label: t(PACK_FAMILY_LABEL[f]) }))} /></Field>
      </ActionForm>
    </Folded>
  );
}
