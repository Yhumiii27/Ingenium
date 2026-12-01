// The CE technical file of each equipment of a project (delivery 4, ING-11): regime, Annex I category, conformity route (choice
// lists, no legal advice), the assessment of the essential requirements (Annex III headings), the headings of the technical file
// with the Codex reference of each document (Annex IV; Codex hosts the files), the EU declaration and the CE marking; readiness
// computed on read; the process safety studies of Vigie linked to the project (ING-14). Server component.
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KeyValueList } from '@/components/app/KeyValueList';
import { SectionCard } from '@/components/app/SectionCard';
import {
  CE_APPLICATION_DATE, CE_CATEGORIES, CE_CATEGORY_LABEL, CE_ITEM_STATUS_LABEL, CE_KINDS, CE_KIND_LABEL, CE_REGIMES, CE_REGIME_LABEL, CE_ROUTES, CE_ROUTE_LABEL,
  statusesOf, underRegulation, type CeKind,
} from '@/domain/ce';
import { studyStatusLabel, studyTypeLabel, type SafetyStudy } from '@/domain/safety-studies';
import type { Lang, T } from '@/i18n/translate';
import { fmtDate } from '@/lib/format';
import type { CeFileRow, CeRequirementRow } from '@/server/dal/delivery4';
import type { StudiesSource } from '@/server/integrations/vigie/studies';
import { vigieStudyUrl } from '@/server/integrations/vigie/studies';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { assessCeItemAction, editCeFileAction, openCeFileAction, saveCeRequirementAction } from './actions';

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;
const opts = <K extends string>(t: T, list: readonly K[], labels: Record<K, string>) => [{ value: '', label: '—' }, ...list.map((v) => ({ value: v, label: t(labels[v]) }))];
const ITEM_TONE = { todo: 'neutral', applies: 'accent', met: 'outline', na: 'outline', done: 'outline' } as const;

/** Title of a list entry: a default heading is an EN source string (translated), an added one is shown as typed. */
export const requirementTitle = (t: T, q: { title: string; isDefault: boolean }) => (q.isDefault ? t(q.title) : q.title);

export function OpenCeFileForm({ t, project, equipments, variant }: { t: T; project: string; equipments: readonly string[]; variant?: 'primary' | 'secondary' }) {
  return (
    <Folded summary="Open a CE file" variant={variant}>
      <ActionForm action={openCeFileAction} submit="Open" done="CE file opened">
        <Hidden name="project" value={project} />
        <Field label={t('Equipment of the project')} required hint={t('One file per equipment (R-185)')}>
          <Input name="equipment" required maxLength={60} list="ce-equipments" />
          <datalist id="ce-equipments">{equipments.map((e) => <option key={e} value={e} />)}</datalist>
        </Field>
        <Field label={t('Planned placing on the market')}><Input name="placedOn" type="date" /></Field>
        <Field label={t('Regime')}><Select name="regime" options={opts(t, CE_REGIMES, CE_REGIME_LABEL)} /></Field>
        <Field label={t('Annex I category')}><Select name="category" options={opts(t, CE_CATEGORIES, CE_CATEGORY_LABEL)} /></Field>
        <Field label={t('Conformity route')} span="full"><Select name="route" options={opts(t, CE_ROUTES, CE_ROUTE_LABEL)} /></Field>
      </ActionForm>
    </Folded>
  );
}

function EditFileForm({ t, project, f }: { t: T; project: string; f: CeFileRow }) {
  return (
    <Folded summary="Edit" variant="ghost" title="Edit the CE file">
      <ActionForm action={editCeFileAction} submit="Record" done="CE file recorded">
        <Hidden name="project" value={project} /><Hidden name="id" value={f.id} /><Hidden name="version" value={String(f.rowVersion)} />
        <Field label={t('Regime')}><Select name="regime" defaultValue={f.regime ?? ''} options={opts(t, CE_REGIMES, CE_REGIME_LABEL)} /></Field>
        <Field label={t('Annex I category')}><Select name="category" defaultValue={f.category ?? ''} options={opts(t, CE_CATEGORIES, CE_CATEGORY_LABEL)} /></Field>
        <Field label={t('Conformity route')} span="full"><Select name="route" defaultValue={f.route ?? ''} options={opts(t, CE_ROUTES, CE_ROUTE_LABEL)} /></Field>
        <Field label={t('Planned placing on the market')}><Input name="placedOn" type="date" defaultValue={f.placedOnMarketOn ?? ''} /></Field>
        <Field label={t('Harmonised standards applied')} hint={t('One per line')} span="full"><Textarea name="standards" short maxLength={2000} defaultValue={f.standards.join('\n')} /></Field>
        <Field label={t('Risk assessment (Codex number)')}><Input name="riskRef" maxLength={30} defaultValue={f.riskAssessmentRef ?? ''} /></Field>
        <Field label={t('Instructions for use (Codex number)')}><Input name="instructionsRef" maxLength={30} defaultValue={f.instructionsRef ?? ''} /></Field>
        <Field label={t('EU declaration (Codex number)')}><Input name="declarationRef" maxLength={30} defaultValue={f.declarationRef ?? ''} /></Field>
        <Field label={t('Signatory of the declaration')}><Input name="signatory" maxLength={120} defaultValue={f.declarationSignatory ?? ''} /></Field>
        <Field label={t('Declaration signed on')}><Input name="declarationOn" type="date" defaultValue={f.declarationOn ?? ''} /></Field>
        <Field label={t('CE marking on')}><Input name="ceMarkingOn" type="date" defaultValue={f.ceMarkingOn ?? ''} /></Field>
      </ActionForm>
    </Folded>
  );
}

function AssessForm({ t, project, f, kind, code, cur }: { t: T; project: string; f: CeFileRow; kind: CeKind; code: string; cur?: CeFileRow['items'][number] }) {
  return (
    <Folded summary="Assess" variant="ghost" title={`${code}`}>
      <ActionForm action={assessCeItemAction} submit="Record" done="Assessment recorded">
        <Hidden name="project" value={project} /><Hidden name="id" value={f.id} /><Hidden name="kind" value={kind} /><Hidden name="code" value={code} />
        <Field label={t('Status')} required><Select name="status" defaultValue={cur?.status ?? 'todo'} options={statusesOf(kind).map((s) => ({ value: s, label: t(CE_ITEM_STATUS_LABEL[s]) }))} /></Field>
        <Field label={t('Codex number of the document')} hint={kind === 'techfile' ? t('Required for a heading done: Codex hosts the file') : undefined}><Input name="codexRef" maxLength={30} defaultValue={cur?.codexRef ?? ''} /></Field>
        <Field label={t('Deliverable of the register')}><Input name="deliverable" maxLength={30} defaultValue={cur?.deliverable ?? ''} /></Field>
        <Field label={t('Note')} span="full"><Textarea name="note" short maxLength={500} defaultValue={cur?.note ?? ''} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function CeScreen({ t, lang, files, requirements, code, held, lead, assesses }: {
  t: T; lang: Lang; files: readonly CeFileRow[]; requirements: readonly CeRequirementRow[]; code: string; held: boolean; lead: boolean; assesses: boolean;
}) {
  if (!files.length) return <EmptyState variant="boxed">{t('No CE file opened for this project.')}</EmptyState>;
  return (
    <>
      {files.map((f) => (
        <SectionCard
          key={f.id} title={`${t('CE file')} · ${f.equipmentRef}`}
          hint={f.readiness.ready ? t('Ready: file complete and EU declaration recorded') : `${f.readiness.pct} % ${t('of the headings settled')}`}
          actions={held && lead ? <EditFileForm t={t} project={code} f={f} /> : undefined}
        >
          {underRegulation(f.placedOnMarketOn) && <Callout variant="compact">{`${t('Placed on the market after')} ${fmtDate(CE_APPLICATION_DATE, lang)} : ${t('Regulation (EU) 2023/1230 applies')}`}</Callout>}
          <div className={p.grid2}>
            <KeyValueList items={[
              { k: t('Regime'), v: f.regime ? t(CE_REGIME_LABEL[f.regime as keyof typeof CE_REGIME_LABEL]) : '—' },
              { k: t('Annex I category'), v: f.category ? t(CE_CATEGORY_LABEL[f.category as keyof typeof CE_CATEGORY_LABEL]) : '—' },
              { k: t('Conformity route'), v: f.route ? t(CE_ROUTE_LABEL[f.route as keyof typeof CE_ROUTE_LABEL]) : '—' },
              { k: t('Harmonised standards applied'), v: f.standards.length ? f.standards.join(' · ') : '—' },
              { k: t('Planned placing on the market'), v: f.placedOnMarketOn ? fmtDate(f.placedOnMarketOn, lang) : '—' },
            ]} />
            <KeyValueList items={[
              { k: t('Risk assessment'), v: f.riskAssessmentRef ?? '—' },
              { k: t('Instructions for use'), v: f.instructionsRef ?? '—' },
              { k: t('EU declaration'), v: f.declarationRef ? `${f.declarationRef}${f.declarationOn ? ` · ${fmtDate(f.declarationOn, lang)}` : ''}${f.declarationSignatory ? ` · ${f.declarationSignatory}` : ''}` : '—' },
              { k: t('CE marking'), v: f.ceMarkingOn ? fmtDate(f.ceMarkingOn, lang) : '—' },
              { k: t('To do'), v: `${f.readiness.ehsrToAssess} ${t('to assess')} · ${f.readiness.ehsrToDemonstrate} ${t('to demonstrate')} · ${f.readiness.techToDo + f.readiness.techWithoutRef} ${t('headings to complete')}` },
            ]} />
          </div>
          {CE_KINDS.map((kind) => (
            <Table key={kind}>
              <thead><tr><Th>{t(CE_KIND_LABEL[kind])}</Th><Th>{t('Status')}</Th><Th>{t('Codex')}</Th><Th>{t('Note')}</Th>{held && assesses && <Th align="right">{t('Actions')}</Th>}</tr></thead>
              <tbody>
                {requirements.filter((q) => q.kind === kind).map((q) => {
                  const cur = f.items.find((i) => i.kind === kind && i.code === q.code);
                  const status = cur?.status ?? 'todo';
                  return (
                    <tr key={q.id}>
                      <Td><span className={p.ref}>{q.code}</span> {requirementTitle(t, q)}</Td>
                      <Td nowrap><Tag size="xs" tone={ITEM_TONE[status]}>{t(CE_ITEM_STATUS_LABEL[status])}</Tag></Td>
                      <Td nowrap>{cur?.codexRef ?? '—'}{cur?.deliverable && <span className={r.sub}>{cur.deliverable}</span>}{cur?.keystoneDeliverable && <span className={r.sub}>{`${t('Keystone deliverable')} ${cur.keystoneDeliverable}`}</span>}</Td>
                      <Td>{cur?.note ?? ''}{cur && <span className={r.sub}>{cur.updatedByName}</span>}</Td>
                      {held && assesses && <Td align="right"><AssessForm t={t} project={code} f={f} kind={kind} code={q.code} cur={cur} /></Td>}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ))}
        </SectionCard>
      ))}
    </>
  );
}

const SOURCE_NOTE: Record<StudiesSource, string> = {
  off: 'The Vigie connector is off (INGENIUM_VIGIE=off)', simulation: 'Simulated Vigie (demonstration data set)', vigie: 'Read in Vigie', unavailable: 'Vigie unavailable',
};

/** The process safety studies of Vigie linked to the project (read only, ING-14). */
export function SafetyStudiesCard({ t, lang, source, studies }: { t: T; lang: Lang; source: StudiesSource; studies: readonly SafetyStudy[] }) {
  return (
    <SectionCard title={t('Process safety studies (Vigie)')} hint={t(SOURCE_NOTE[source])}>
      {studies.length ? (
        <Table>
          <thead><tr><Th>{t('Study')}</Th><Th>{t('Milestone')}</Th><Th>{t('State')}</Th><Th>{t('Session')}</Th><Th align="right">{t('Recommendations open')}</Th><Th align="right">{t('Blocking reserves')}</Th></tr></thead>
          <tbody>
            {studies.map((s) => {
              const url = vigieStudyUrl(s.link);
              return (
                <tr key={s.ref}>
                  <Td>{url ? <a className={p.link} href={url}>{s.ref}</a> : <span className={p.ref}>{s.ref}</span>} {t(studyTypeLabel(s.type))}{s.conclusion && <span className={r.sub}>{s.conclusion}</span>}</Td>
                  <Td nowrap>{s.milestone}</Td>
                  <Td nowrap><Tag size="xs" tone={s.status === 'validee' ? 'outline' : 'neutral'}>{t(studyStatusLabel(s.status))}</Tag></Td>
                  <Td nowrap>{s.sessionOn ? fmtDate(s.sessionOn, lang) : '—'}</Td>
                  <Td numeric align="right">{s.openRecommendations}{s.lateRecommendations ? ` (${s.lateRecommendations} ${t('late')})` : ''}</Td>
                  <Td numeric align="right">{s.blockingReserves ? <Tag size="xs" tone="accent">{s.blockingReserves}</Tag> : 0}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : <EmptyState variant="boxed">{source === 'unavailable' ? t('Vigie unavailable') : t('No study of Vigie for this project.')}</EmptyState>}
    </SectionCard>
  );
}

/** An entry of the CE lists (administration). */
export function RequirementForm({ t, entry }: { t: T; entry?: CeRequirementRow }) {
  return (
    <Folded summary={entry ? 'Edit' : 'Add an entry'} variant={entry ? 'ghost' : 'primary'} title={entry ? 'Edit the entry' : undefined}>
      <ActionForm action={saveCeRequirementAction} submit="Record" done="Entry recorded">
        <Field label={t('List')} required>
          {entry ? <><Hidden name="kind" value={entry.kind} /><Input value={t(CE_KIND_LABEL[entry.kind])} readOnly /></> : <Select name="kind" options={CE_KINDS.map((k) => ({ value: k, label: t(CE_KIND_LABEL[k]) }))} />}
        </Field>
        <Field label={t('Number or key')} required hint={t('« 1.1.9 » for Annex III, « lowercase_key » for Annex IV')}>
          {entry ? <Input name="code" defaultValue={entry.code} readOnly /> : <Input name="code" required maxLength={40} />}
        </Field>
        <Field label={t('Short title')} required span="full" hint={entry?.isDefault ? t('A default heading keeps its title') : undefined}><Input name="title" required maxLength={160} defaultValue={entry?.title} readOnly={entry?.isDefault} /></Field>
        <Field label={t('Active')}><Select name="active" defaultValue={entry && !entry.active ? 'off' : 'on'} options={[{ value: 'on', label: t('Yes') }, { value: 'off', label: t('No') }]} /></Field>
      </ActionForm>
    </Folded>
  );
}
