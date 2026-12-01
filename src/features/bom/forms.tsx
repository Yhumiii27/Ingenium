// Forms of the engineering BOM, each in a side panel opened by a header or row button (Norma § 7). Server components: the Server
// Functions of ./actions.ts do every check again.
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import { BOM_SCOPE_LABEL, BOM_SCOPES, type BomScope } from '@/domain/bom';
import type { T } from '@/i18n/translate';
import { addBomLineAction, editBomLineAction, newBomRevisionAction, releaseBomAction, removeBomLineAction, seedFromSoldAction } from './actions';

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;
type Equipment = { ref: string | null; label: string | null };
const eqLabel = (t: T, e: Equipment) => (e.ref ? `${e.ref}${e.label ? ` · ${e.label}` : ''}` : t('Common to the project'));

export function AddBomLineForm({ t, project, equipments, parts, variant }: {
  t: T; project: string; equipments: readonly Equipment[]; parts: readonly { ref: string; name: string }[]; variant?: 'primary' | 'secondary';
}) {
  return (
    <Folded summary="Add a line" variant={variant}>
      <ActionForm action={addBomLineAction} submit="Add" done="Line added">
        <Hidden name="project" value={project} />
        <Field label={t('Equipment of the project')} required hint={t('Equipments published by Keystone (R-185); a line common to the project has none')}>
          <Select name="equipment" options={equipments.map((e) => ({ value: e.ref ?? '', label: eqLabel(t, e) }))} />
        </Field>
        <Field label={t('Part')} required><Input name="part" required list="bom-parts" maxLength={40} /><datalist id="bom-parts">{parts.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}</datalist></Field>
        <Field label={t('Quantity per unit of the equipment')} required><Input name="quantity" type="number" required min={0.001} step="0.001" defaultValue="1" /></Field>
        <Field label={t('Supply scope')} required><Select name="scope" options={BOM_SCOPES.map((s) => ({ value: s, label: t(BOM_SCOPE_LABEL[s]) }))} /></Field>
        <Field label={t('Under the assembly')} hint={t('A part already on the BOM; empty = at the root')}><Input name="parent" list="bom-parts" maxLength={40} /></Field>
        <Field label={t('Activity')}><Input name="activity" maxLength={20} placeholder="A1410" /></Field>
        <Field label={t('Note')} span="full"><Input name="note" maxLength={200} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function EditBomLineForm({ t, project, line }: { t: T; project: string; line: { id: string; rowVersion: number; partRef: string; quantity: number; scope: BomScope; activityCode: string | null; note: string | null } }) {
  return (
    <Folded summary="Edit" variant="ghost" title={`${t('Edit the line')} · ${line.partRef}`}>
      <ActionForm action={editBomLineAction} submit="Record" done="Line recorded">
        <Hidden name="project" value={project} /><Hidden name="id" value={line.id} /><Hidden name="version" value={String(line.rowVersion)} />
        <Field label={t('Quantity per unit of the equipment')} required><Input name="quantity" type="number" required min={0.001} step="0.001" defaultValue={String(line.quantity)} /></Field>
        <Field label={t('Supply scope')} required><Select name="scope" defaultValue={line.scope} options={BOM_SCOPES.map((s) => ({ value: s, label: t(BOM_SCOPE_LABEL[s]) }))} /></Field>
        <Field label={t('Activity')}><Input name="activity" maxLength={20} defaultValue={line.activityCode ?? ''} /></Field>
        <Field label={t('Note')} span="full"><Input name="note" maxLength={200} defaultValue={line.note ?? ''} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function RemoveBomLineButton({ project, id }: { project: string; id: string }) {
  return <ActionForm action={removeBomLineAction} submit="Remove" done="Line removed" inline variant="ghost"><Hidden name="project" value={project} /><Hidden name="id" value={id} /></ActionForm>;
}

export function SeedFromSoldButton({ project, equipment }: { project: string; equipment: string }) {
  return <ActionForm action={seedFromSoldAction} submit="Start from the sold BOM" done="BOM started from the sold BOM" inline variant="secondary"><Hidden name="project" value={project} /><Hidden name="equipment" value={equipment} /></ActionForm>;
}

export function ReleaseBomForm({ t, project, equipment, version, revision }: { t: T; project: string; equipment: string | null; version: number; revision: string }) {
  return (
    <Folded summary="Release the revision" title={`${t('Release the revision')} ${revision}`}>
      <ActionForm action={releaseBomAction} submit="Release" done="Revision released">
        <Hidden name="project" value={project} /><Hidden name="equipment" value={equipment ?? ''} /><Hidden name="version" value={String(version)} />
        <Field label={t('Note')} span="full" hint={t('A released revision is frozen: a change starts the next revision')}><Textarea name="note" short maxLength={500} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function NewBomRevisionForm({ t, project, equipment }: { t: T; project: string; equipment: string | null }) {
  return (
    <Folded summary="New revision">
      <ActionForm action={newBomRevisionAction} submit="Start the revision" done="New revision started">
        <Hidden name="project" value={project} /><Hidden name="equipment" value={equipment ?? ''} />
        <Field label={t('Reason')} required span="full" hint={t('The lines of the last released revision are copied')}><Textarea name="note" short required maxLength={500} /></Field>
      </ActionForm>
    </Folded>
  );
}
