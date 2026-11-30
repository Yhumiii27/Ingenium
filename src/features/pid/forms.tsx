// Forms of the P&ID validation, each in a side panel opened by a header or row button (Norma § 7: no form open in a page; the
// panel closes on success). Server components: the Server Functions of ./actions.ts do every check again.
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import {
  PID_ROLE_LABEL, PID_ROLES, PID_SCOPE_LABEL, PID_SCOPES, PID_STEP, PID_STEP_ACTION_LABEL, PID_TAG_KIND_LABEL, PID_TAG_KINDS, PLC_TYPES, TAG_FIELD_LABEL, TAG_FIELDS,
  type PidStepAction, type PidStepKind,
} from '@/domain/pid';
import type { T } from '@/i18n/translate';
import { addSheetAction, addTagAction, applyImportAction, discardImportAction, mapTagAction, pidStepAction, stageImportAction } from './actions';

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;

type SheetOption = { id: string; number: string; revision: string; latest: string | null };
const sheetOptions = (sheets: readonly SheetOption[]) => sheets.map((s) => ({ value: s.id, label: `${s.number} · ${s.revision}` }));

export function AddSheetForm({ t, project }: { t: T; project: string }) {
  return (
    <Folded summary="Register a P&ID sheet">
      <ActionForm action={addSheetAction} submit="Register" done="P&ID sheet registered">
        <Hidden name="project" value={project} />
        <Field label={t('Codex document number')} required hint={t('The file stays in Codex: Ingenium keeps the reference only')}><Input name="number" required placeholder="PID-HLT-026" /></Field>
        <Field label={t('Title')} required span="full"><Input name="title" required maxLength={200} /></Field>
        <Field label={t('Revision')} required><Input name="revision" required defaultValue="A" maxLength={3} /></Field>
        <Field label={t('Folios')} required><Input name="folios" type="number" min={1} max={999} required defaultValue="1" /></Field>
        <Field label={t('Checker')}><Input name="checker" maxLength={120} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function ImportListForm({ t, project, sheets, variant }: { t: T; project: string; sheets: readonly SheetOption[]; variant?: 'primary' | 'secondary' }) {
  return (
    <Folded summary="Import a tag list" variant={variant}>
      <ActionForm action={stageImportAction} submit="Prepare the import" done="Import prepared: check its plan, then apply it">
        <Hidden name="project" value={project} />
        <Field label={t('P&ID sheet')} required><Select name="sheet" options={sheetOptions(sheets)} /></Field>
        <Field label={t('Revision of the P&ID the list comes from')} required><Input name="revision" required maxLength={3} defaultValue={sheets[0]?.latest ?? sheets[0]?.revision ?? 'A'} /></Field>
        <Field label={t('Tool the list comes from')} required hint={t('AutoCAD P&ID, EPLAN, a spreadsheet… The tools’ native files are read once their samples are given (ING-D3)')}>
          <Input name="origin" required maxLength={60} defaultValue="AutoCAD P&ID" />
        </Field>
        <Field
          label={t('Tag list')} required span="full"
          hint={`${t('Paste the list with its first line of column headers (tab, semicolon or comma); recognised columns:')} ${TAG_FIELDS.map((f) => t(TAG_FIELD_LABEL[f])).join(', ')}`}
        >
          <Textarea name="list" required rows={10} placeholder={'Repère;Description;Type;Périmètre;Article\nLT-101;Transmetteur de niveau;Instrument;Surcouche;EL-PLC-S7'} />
        </Field>
      </ActionForm>
    </Folded>
  );
}

export function AddTagForm({ t, project, sheets }: { t: T; project: string; sheets: readonly SheetOption[] }) {
  return (
    <Folded summary="Add a tag">
      <ActionForm action={addTagAction} submit="Add" done="Tag added">
        <Hidden name="project" value={project} />
        <Field label={t('P&ID sheet')} required><Select name="sheet" options={sheetOptions(sheets)} /></Field>
        <Field label={t('Tag')} required><Input name="tag" required placeholder="LT-101" maxLength={17} /></Field>
        <Field label={t('Description')} required span="full"><Input name="description" required maxLength={200} /></Field>
        <Field label={t('Kind')} required><Select name="kind" options={PID_TAG_KINDS.map((k) => ({ value: k, label: t(PID_TAG_KIND_LABEL[k]) }))} /></Field>
        <Field label={t('Supply scope')} required><Select name="scope" options={PID_SCOPES.map((k) => ({ value: k, label: t(PID_SCOPE_LABEL[k]) }))} /></Field>
        <Field label={t('Role')} required><Select name="role" options={PID_ROLES.map((k) => ({ value: k, label: t(PID_ROLE_LABEL[k]) }))} /></Field>
        <Field label={t('PLC')}>
          <Select name="plc" defaultValue="">
            <option value="">—</option>
            {PLC_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label={t('Activity')}><Input name="activity" maxLength={20} placeholder="A1410" /></Field>
        <Field label={t('Folio')}><Input name="folio" type="number" min={1} max={999} /></Field>
        <Field label={t('Note')} span="full"><Input name="note" maxLength={200} /></Field>
      </ActionForm>
    </Folded>
  );
}

/** Maps a tag (or changes its part, or clears it with an empty reference). */
export function MapTagButton({ t, project, id, version, tag, part, equipment, parts }: {
  t: T; project: string; id: string; version: number; tag: string; part: string | null; equipment: string | null; parts: readonly { ref: string; name: string }[];
}) {
  const list = `pid-parts-${id}`;
  return (
    <Folded summary={part ? 'Change the part' : 'Map to a part'} variant="ghost" title={`${t('Map to a part')} · ${tag}`}>
      <ActionForm action={mapTagAction} submit="Record" done="Mapping recorded">
        <Hidden name="project" value={project} /><Hidden name="id" value={id} /><Hidden name="version" value={String(version)} />
        <Field label={t('Part reference')} hint={t('Read in Keystone’s parts until the technical reference comes to Ingenium (delivery 3); empty = not mapped')}>
          <Input name="part" defaultValue={part ?? ''} list={list} maxLength={40} />
          <datalist id={list}>{parts.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}</datalist>
        </Field>
        <Field label={t('Equipment of the project')} hint={t('Until Keystone publishes the equipments (DI-K3), typed as is')}><Input name="equipment" defaultValue={equipment ?? ''} maxLength={60} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function UnlinkTagButton({ project, id, version }: { project: string; id: string; version: number }) {
  return (
    <ActionForm action={mapTagAction} submit="Unlink" done="Mapping recorded" inline variant="ghost">
      <Hidden name="project" value={project} /><Hidden name="id" value={id} /><Hidden name="version" value={String(version)} /><Hidden name="part" value="" />
    </ActionForm>
  );
}

export function PidStepButton({ t, project, sheet, version, kind, action }: { t: T; project: string; sheet: string; version: number; kind: PidStepKind; action: PidStepAction }) {
  const hidden = <><Hidden name="project" value={project} /><Hidden name="sheet" value={sheet} /><Hidden name="version" value={String(version)} /><Hidden name="step" value={kind} /><Hidden name="action" value={action} /></>;
  if (action !== 'reopen') return <ActionForm action={pidStepAction} submit={PID_STEP_ACTION_LABEL[action]} done="Step recorded" inline variant="ghost">{hidden}</ActionForm>;
  return (
    <Folded summary={PID_STEP_ACTION_LABEL[action]} variant="ghost" title={`${t('Reopen')} · ${t(PID_STEP[kind].label)}`}>
      <ActionForm action={pidStepAction} submit="Reopen" done="Step recorded">
        {hidden}
        <Field label={t('Reason')} required span="full"><Textarea name="reason" short required maxLength={500} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function ApplyImportButton({ project, id }: { project: string; id: string }) {
  return <ActionForm action={applyImportAction} submit="Apply the import" done="Import applied" inline><Hidden name="project" value={project} /><Hidden name="id" value={id} /></ActionForm>;
}

export function DiscardImportButton({ project, id }: { project: string; id: string }) {
  return <ActionForm action={discardImportAction} submit="Discard" done="Import discarded" inline variant="ghost"><Hidden name="project" value={project} /><Hidden name="id" value={id} /></ActionForm>;
}
