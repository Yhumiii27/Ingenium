// Forms of the import assistant, each in a side panel opened by a header or row button (Norma § 7: no form open in a page; the
// panel closes on success). Server components: the Server Functions of ./actions.ts do every check again.
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import { LIST_FIELD_LABEL, LIST_SHAPE, type ListField } from '@/domain/list-import';
import { DISCIPLINE_CODES, DISCIPLINE_LABEL, type DisciplineCode } from '@/domain/vocab';
import type { T } from '@/i18n/translate';
import type { ToolRow } from '@/server/dal/imports';
import s from '@/features/register/register.module.css';
import { applyListImportAction, discardListImportAction, saveImportToolAction, stageListImportAction } from './actions';

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;

export function StageListImportForm({ t, project, discipline, tools, deliverables, variant }: {
  t: T; project: string; discipline: DisciplineCode; tools: readonly ToolRow[]; deliverables: readonly { number: string; title: string; revision: string }[]; variant?: 'primary' | 'secondary';
}) {
  return (
    <Folded summary="Import a list" variant={variant} title={`${t('Import a list')} · ${t(DISCIPLINE_LABEL[discipline])}`}>
      <ActionForm action={stageListImportAction} submit="Prepare the import" done="Import prepared: check its plan, then apply it">
        <Hidden name="project" value={project} /><Hidden name="discipline" value={discipline} />
        <Field label={t('Tool the list comes from')} required span="full" hint={t('The tool’s column mapping is kept in « Import tools and mappings »')}>
          <Select name="tool" options={tools.map((x) => ({ value: x.code, label: x.label }))} />
        </Field>
        <Field label={t('Deliverable the list is')} required span="full" hint={t('The list is imported at the deliverable’s current revision')}>
          <Select name="docrev" options={deliverables.map((d) => ({ value: `${d.number}|${d.revision}`, label: `${d.number} · ${t('rev.')} ${d.revision} · ${d.title}` }))} />
        </Field>
        <Field label={t('Exported file')} span="full" hint={t('CSV or XML exported by the tool; read once, never kept (the document stays in Codex)')}>
          <input type="file" name="file" accept=".csv,.txt,.xml,text/csv,text/xml,application/xml" />
        </Field>
        <Field label={t('Or paste its content')} span="full"><Textarea name="content" rows={6} /></Field>
        <Field label={t('Name of the file')}><Input name="name" maxLength={200} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function ApplyListImportForm({ t, project, id, discipline, draft }: { t: T; project: string; id: string; discipline: DisciplineCode; draft: boolean }) {
  return (
    <Folded summary="Apply the import" variant="primary">
      <ActionForm action={applyListImportAction} submit="Apply the import" done="Import applied">
        <Hidden name="project" value={project} /><Hidden name="id" value={id} />
        <Field label={t('Freeze this revision as input')} span="full" hint={draft ? t('The deliverable is a draft: freezing it makes this revision the reference of the disciplines that consume it') : t('The deliverable is already frozen or released at this revision')}>
          <label className={s.check}><input type="checkbox" name="freeze" value="on" defaultChecked={draft} /> {t('Freeze this revision')}</label>
        </Field>
        <Field label={t('Give it as an input to')} span="full" hint={t('Each discipline chosen confirms the revision in its register')}>
          <div className={s.checks}>
            {DISCIPLINE_CODES.filter((d) => d !== discipline).map((d) => (
              <label key={d} className={s.check}><input type="checkbox" name="consumers" value={d} /> {t(DISCIPLINE_LABEL[d])}</label>
            ))}
          </div>
        </Field>
      </ActionForm>
    </Folded>
  );
}

export function DiscardListImportButton({ project, id }: { project: string; id: string }) {
  return <ActionForm action={discardListImportAction} submit="Discard" done="Import discarded" inline variant="ghost"><Hidden name="project" value={project} /><Hidden name="id" value={id} /></ActionForm>;
}

export function EditImportToolForm({ t, tool }: { t: T; tool: ToolRow }) {
  const column = (f: ListField) => tool.mappings.find((m) => m.field === f)?.column ?? '';
  return (
    <Folded summary="Edit" variant="ghost" title={`${t('Edit the tool')} · ${tool.label}`}>
      <ActionForm action={saveImportToolAction} submit="Record" done="Tool recorded">
        <Hidden name="code" value={tool.code} />
        <Field label={t('Name')} required span="full"><Input name="label" required maxLength={120} defaultValue={tool.label} /></Field>
        {tool.format === 'xml' && <Field label={t('XML element of one row')} required><Input name="xmlElement" required maxLength={64} defaultValue={tool.xmlElement ?? ''} /></Field>}
        <Field label={t('State')}>
          <Select name="active" defaultValue={tool.active ? 'on' : 'off'} options={[{ value: 'on', label: t('Active') }, { value: 'off', label: t('Inactive') }]} />
        </Field>
        {LIST_SHAPE[tool.listKind].fields.map((f) => (
          <Field key={f} label={`${t(LIST_FIELD_LABEL[f])}${f === LIST_SHAPE[tool.listKind].key ? ` (${t('key')})` : ''}`} required={f === LIST_SHAPE[tool.listKind].key}
            hint={t('Column of the export, as headed (empty: not read)')}>
            <Input name={`col_${f}`} maxLength={120} defaultValue={column(f)} required={f === LIST_SHAPE[tool.listKind].key} />
          </Field>
        ))}
      </ActionForm>
    </Folded>
  );
}
