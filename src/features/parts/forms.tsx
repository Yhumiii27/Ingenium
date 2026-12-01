// Forms of the technical reference, each in a side panel opened by a header or row button (Norma § 7: no form open in a page;
// the panel closes on success). Server components: the Server Functions of ./actions.ts do every check again.
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import {
  EQUIVALENT_KIND_LABEL, EQUIVALENT_KINDS, MAKE_BUY, MAKE_BUY_LABEL, PART_MOVE_LABEL, PART_TYPE_LABEL, PART_TYPES, PART_UNIT_LABEL, PART_UNITS, WEAR_SPARE,
  WEAR_SPARE_LABEL, nextRevision, type PartMove,
} from '@/domain/parts';
import type { T } from '@/i18n/translate';
import type { PartView } from '@/server/dal/parts';
import s from '@/features/register/register.module.css';
import {
  addChildAction, addEquivalentAction, createPartAction, editPartAction, movePartAction, newPartRevisionAction, removeChildAction, removeEquivalentAction, requestChangeAction,
} from './actions';

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;
const Check = ({ name, label, on }: { name: string; label: string; on?: boolean }) => (
  <label className={s.check}><input type="checkbox" name={name} value="on" defaultChecked={on} /> {label}</label>
);
type PartOption = { ref: string; name: string };
const PartList = ({ id, parts }: { id: string; parts: readonly PartOption[] }) => <datalist id={id}>{parts.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}</datalist>;

/** The technical data fields (creation and edition). */
function DataFields({ t, p }: { t: T; p?: PartView }) {
  return (
    <>
      <Field label={t('Name')} required span="full"><Input name="name" required maxLength={200} defaultValue={p?.name} /></Field>
      <Field label={t('Type')} required><Select name="type" defaultValue={p?.partType ?? 'mechanical'} options={PART_TYPES.map((x) => ({ value: x, label: t(PART_TYPE_LABEL[x]) }))} /></Field>
      <Field label={t('Make or buy')} required><Select name="makeBuy" defaultValue={p?.makeBuy ?? 'manufactured'} options={MAKE_BUY.map((x) => ({ value: x, label: t(MAKE_BUY_LABEL[x]) }))} /></Field>
      <Field label={t('Unit')} required><Select name="unit" defaultValue={p?.unit ?? 'pc'} options={PART_UNITS.map((x) => ({ value: x, label: t(PART_UNIT_LABEL[x]) }))} /></Field>
      <Field label={t('Customs (HS) code')} hint={t('Four to ten digits (8413.70)')}><Input name="hs" maxLength={13} defaultValue={p?.hsCode ?? ''} placeholder="8413.70" /></Field>
      <Field label={t('Customs and export')} span="full">
        <div className={s.checks}>
          <Check name="hsNa" label={t('No customs code (not applicable)')} on={p?.hsNotApplicable} />
          <Check name="exportReviewed" label={t('Export control reviewed')} on={p?.exportReviewed} />
        </div>
      </Field>
      <Field label={t('Export restriction')} hint={t('Empty = none')}><Input name="exportRestriction" maxLength={200} defaultValue={p?.exportRestriction ?? ''} /></Field>
      <Field label={t('Manufacturer')}><Input name="manufacturer" maxLength={120} defaultValue={p?.manufacturerName ?? ''} /></Field>
      <Field label={t('Manufacturer reference')}><Input name="manufacturerRef" maxLength={60} defaultValue={p?.manufacturerRef ?? ''} /></Field>
      <Field label={t('Lead time (weeks)')}><Input name="lead" type="number" min={0} max={520} defaultValue={p?.leadWeeks ?? ''} /></Field>
      <Field label={t('Wear or spare part')}>
        <Select name="wearSpare" defaultValue={p?.wearSpare ?? ''}>
          <option value="">{t('Neither')}</option>
          {WEAR_SPARE.map((w) => <option key={w} value={w}>{t(WEAR_SPARE_LABEL[w])}</option>)}
        </Select>
      </Field>
      <Field label={t('Material')}><Input name="material" maxLength={80} defaultValue={p?.material ?? ''} /></Field>
      <Field label={t('Mass (kg)')}><Input name="mass" type="number" min={0} step="0.001" defaultValue={p?.massKg ?? ''} /></Field>
      <Field label={t('Technical note')} span="full"><Textarea name="note" short maxLength={1000} defaultValue={p?.technicalNote ?? ''} /></Field>
    </>
  );
}

/** « New part »: the next number of the chosen family of the numbering file, or a typed reference when no file is read. */
export function NewPartForm({ t, families, variant }: { t: T; families: readonly string[] | null; variant?: 'primary' | 'secondary' }) {
  return (
    <Folded summary="New part" variant={variant}>
      <ActionForm action={createPartAction} submit="Create" done="Part created">
        {families ? (
          <Field label={t('Numbering family')} required hint={t('The reference is the next free number of the family in the numbering file (ING-D5)')}>
            <Select name="family" options={families.map((f) => ({ value: f, label: f }))} />
          </Field>
        ) : (
          <Field label={t('Part reference')} required hint={t('No numbering file is read: type the reference given by the design office')}><Input name="ref" required maxLength={40} placeholder="ART-100400" /></Field>
        )}
        <Field label={t('Revision')} required><Input name="revision" required defaultValue="A" maxLength={3} /></Field>
        <DataFields t={t} />
      </ActionForm>
    </Folded>
  );
}

export function EditPartForm({ t, p }: { t: T; p: PartView }) {
  return (
    <Folded summary="Edit the technical data">
      <ActionForm action={editPartAction} submit="Record" done="Technical data recorded">
        <Hidden name="part" value={p.ref} /><Hidden name="version" value={String(p.rowVersion)} />
        <DataFields t={t} p={p} />
      </ActionForm>
    </Folded>
  );
}

export function NewRevisionForm({ t, p }: { t: T; p: PartView }) {
  return (
    <Folded summary="New revision">
      <ActionForm action={newPartRevisionAction} submit="Start the revision" done="New revision started">
        <Hidden name="part" value={p.ref} /><Hidden name="version" value={String(p.rowVersion)} />
        <Field label={t('Revision')} required hint={t('The part goes back to « not validated » until the engineering lead validates it again')}>
          <Input name="revision" required maxLength={3} defaultValue={nextRevision(p.revision)} />
        </Field>
        <Field label={t('Reason')} required span="full"><Textarea name="reason" short required maxLength={500} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function MovePartForm({ t, p, move, variant }: { t: T; p: PartView; move: PartMove; variant?: 'primary' | 'secondary' }) {
  const hidden = <><Hidden name="part" value={p.ref} /><Hidden name="version" value={String(p.rowVersion)} /><Hidden name="move" value={move} /></>;
  if (move === 'validate') return <ActionForm action={movePartAction} submit={PART_MOVE_LABEL[move]} done="Part validated" inline variant={variant ?? 'primary'}>{hidden}</ActionForm>;
  return (
    <Folded summary={PART_MOVE_LABEL[move]}>
      <ActionForm action={movePartAction} submit={PART_MOVE_LABEL[move]} done="Status recorded">
        {hidden}
        <Field label={t('ECO released in Vigie')} required hint={t('Outdated and obsolete only through an ECO released in Vigie')}><Input name="eco" required placeholder="ECO-2026-014" maxLength={15} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function AddEquivalentForm({ t, p, parts }: { t: T; p: PartView; parts: readonly PartOption[] }) {
  return (
    <Folded summary="Add an equivalent">
      <ActionForm action={addEquivalentAction} submit="Add" done="Equivalent added">
        <Hidden name="part" value={p.ref} />
        <Field label={t('Part')} required><Input name="equivalent" required list="eq-parts" maxLength={40} /><PartList id="eq-parts" parts={parts} /></Field>
        <Field label={t('Kind')} required><Select name="kind" options={EQUIVALENT_KINDS.map((k) => ({ value: k, label: t(EQUIVALENT_KIND_LABEL[k]) }))} /></Field>
        <Field label={t('Note')} span="full"><Input name="note" maxLength={200} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function RemoveEquivalentButton({ t, part, other }: { t: T; part: string; other: string }) {
  return (
    <Folded summary="Remove" variant="ghost" title={`${t('Remove the equivalent')} · ${other}`}>
      <ActionForm action={removeEquivalentAction} submit="Remove" done="Equivalent removed">
        <Hidden name="part" value={part} /><Hidden name="other" value={other} />
        <Field label={t('Reason')} required span="full"><Textarea name="reason" short required maxLength={500} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function AddChildForm({ t, p, parts }: { t: T; p: PartView; parts: readonly PartOption[] }) {
  return (
    <Folded summary="Add a component">
      <ActionForm action={addChildAction} submit="Add" done="Component added">
        <Hidden name="part" value={p.ref} />
        <Field label={t('Component')} required><Input name="child" required list="child-parts" maxLength={40} /><PartList id="child-parts" parts={parts} /></Field>
        <Field label={t('Quantity')} required><Input name="quantity" type="number" required min={0.001} step="0.001" defaultValue="1" /></Field>
        <Field label={t('Note')} span="full"><Input name="note" maxLength={200} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function RemoveChildButton({ part, child }: { part: string; child: string }) {
  return (
    <ActionForm action={removeChildAction} submit="Remove" done="Component removed" inline variant="ghost">
      <Hidden name="part" value={part} /><Hidden name="child" value={child} />
    </ActionForm>
  );
}

export function RequestChangeForm({ t, p, simulated }: { t: T; p: PartView; simulated: boolean }) {
  return (
    <Folded summary="Request a change">
      <ActionForm action={requestChangeAction} submit="Send to Vigie" done="Change request sent to Vigie">
        <Hidden name="part" value={p.ref} />
        <Field label={t('Reason')} required span="full" hint={simulated ? t('Simulated in the demonstration: nothing is sent to Vigie') : t('Vigie opens the change request (ECR) and gives its number')}>
          <Textarea name="reason" short required maxLength={2000} />
        </Field>
        <Field label={t('Description')} span="full"><Textarea name="description" maxLength={4000} /></Field>
      </ActionForm>
    </Folded>
  );
}
