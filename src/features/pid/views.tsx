// Screen of the P&ID validation (lot 2b): per sheet of the project's P&ID, its revision against Codex's, the coverage of the tags
// of our scope, the validation steps up to the release for construction, the tags and their mapping to a part, then the imports
// of tag lists (plan before write). Server components; every status is computed on read (src/domain/pid.ts). While Keystone holds
// the P&ID, its rows are shown read-only with the banner « Held in Keystone ». Typed text (descriptions, notes, names) is shown
// as typed.
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag, type TagTone } from '@norma/charte/ds/Tag';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { CODEX_STATUS_LABEL, type CodexStatus } from '@/domain/codex';
import {
  IMPORT_STATUS_LABEL, PART_STATUS_LABEL, PID_ROLE_LABEL, PID_SCOPE_LABEL, PID_SHEET_STATUS_LABEL, PID_STEP, PID_STEP_STATE_LABEL, PID_TAG_KIND_LABEL,
  PID_TAG_STATUS_LABEL, TAG_FIELD_LABEL, mapsTags, mayTakePidStep, pidStepRefusal, type DerivedPidSheet, type ImportStatus, type PidStepAction,
} from '@/domain/pid';
import type { RegisterActor } from '@/domain/register';
import type { Lang, T } from '@/i18n/translate';
import { fmtDate, fmtInstant } from '@/lib/format';
import type { ProjectPid } from '@/server/dal/pid';
import { codexDocumentUrl } from '@/server/integrations/codex/documents';
import s from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { ApplyImportButton, DiscardImportButton, MapTagButton, PidStepButton, UnlinkTagButton } from './forms';

const TONE_STATUS = {
  linked: 'outline', client: 'neutral', unmapped: 'accent', unknown_ref: 'accent', part_not_validated: 'accent-2', part_outdated: 'accent-2', part_obsolete: 'accent-2',
} as const satisfies Record<string, TagTone>;
const TONE_STEP = { todo: 'neutral', doing: 'accent-2', done: 'outline' } as const satisfies Record<string, TagTone>;
const CODEX_SOURCE_LABEL: Record<ProjectPid['codexSource'], string> = {
  codex: 'Read in Codex', simulation: 'Simulated Codex (demonstration data set)', off: 'Codex connector off', unavailable: 'Codex unavailable: compared with the register',
};

function HeldBanner({ t, pid }: { t: T; pid: ProjectPid }) {
  if (pid.held) return null;
  return (
    <Callout variant="emphasis" role="status">
      {t('Held in Keystone until its switch-over to Ingenium: these rows are Keystone’s, read only.')}{' '}
      {t('The administrator switches the P&ID over from « Activity and integrations » (dry run first).')}
    </Callout>
  );
}

function SheetCard({ t, lang, pid, sheet, code, actor }: { t: T; lang: Lang; pid: ProjectPid; sheet: DerivedPidSheet; code: string; actor: RegisterActor }) {
  const codex = pid.codex.get(sheet.number);
  const link = codexDocumentUrl(sheet.number);
  const writes = pid.held && mapsTags(actor) && sheet.status !== 'obsolete';
  const unmapped = sheet.tags.filter((x) => x.status === 'unmapped').length;
  const refs = sheet.tags.filter((x) => x.status !== 'linked' && x.status !== 'client' && x.status !== 'unmapped').length;
  const actionsOf = (kind: DerivedPidSheet['steps'][number]['kind'], state: DerivedPidSheet['steps'][number]['state']): PidStepAction[] => {
    if (!pid.held) return [];
    const wanted: PidStepAction[] = state === 'done' ? ['reopen'] : state === 'doing' ? ['complete'] : ['start', 'complete'];
    return wanted.filter((a) => mayTakePidStep(actor, a === 'reopen' ? 'lead' : PID_STEP[kind].who)
      && !pidStepRefusal(kind, a, { steps: sheet.steps, coverage: sheet.coverage, gap: sheet.gap, sheetStatus: sheet.status }));
  };
  return (
    <SectionCard
      title={`${sheet.number} · ${t('rev.')} ${sheet.revision}`}
      hint={`${sheet.title} · ${sheet.folios} ${t('folios')} · ${sheet.authorName}${sheet.checkerName ? ` / ${sheet.checkerName}` : ''} · ${fmtDate(sheet.issuedOn, lang)}`}
      actions={<Tag size="sm" tone={sheet.status === 'released' ? 'accent' : 'outline'}>{t(PID_SHEET_STATUS_LABEL[sheet.status])}</Tag>}
    >
      <KpiGrid min={170}>
        <KpiTile label={t('P&ID coverage')} value={sheet.coverage.share == null ? '—' : `${sheet.coverage.share} %`} sub={`${sheet.coverage.linked} / ${sheet.coverage.inScope} ${t('tags of our scope linked')}`} tone={sheet.coverage.share === 100 ? 'default' : 'alert'} />
        <KpiTile label={t('Tags not mapped')} value={unmapped} sub={`${sheet.tags.length} ${t('tags')}`} tone={unmapped ? 'alert' : 'default'} />
        <KpiTile label={t('Parts to check')} value={refs} sub={t('unknown, not validated, outdated or obsolete')} tone={refs ? 'alert' : 'default'} />
        <KpiTile label={t('Revision in Codex')} value={codex?.revInForce ?? sheet.latestRevision ?? '—'} sub={codex?.status ? t(CODEX_STATUS_LABEL[codex.status as CodexStatus]) : t(CODEX_SOURCE_LABEL[pid.codexSource])} />
      </KpiGrid>
      {sheet.gap && (
        <Callout variant="emphasis" role="status">
          {`${t('The tags come from rev.')} ${sheet.revision} — ${t('the latest revision is')} ${sheet.latestRevision}. ${t('Import the tag list of this revision before the review and the release for construction.')}`}
        </Callout>
      )}
      {link && <a className={s.link} href={link} target="_blank" rel="noreferrer">{t('Open in Codex')}</a>}
      <Table>
        <thead><tr><Th>{t('Validation step')}</Th><Th>{t('State')}</Th><Th>{t('Expected from')}</Th><Th>{t('Done')}</Th><Th align="right">{t('Actions')}</Th></tr></thead>
        <tbody>
          {sheet.steps.map((st) => (
            <tr key={st.kind}>
              <Td>{t(PID_STEP[st.kind].label)}{st.note && <span className={r.sub}>{st.note}</span>}</Td>
              <Td nowrap><Tag size="xs" tone={TONE_STEP[st.state]}>{t(PID_STEP_STATE_LABEL[st.state])}</Tag></Td>
              <Td>{st.expectedBy ?? '—'}</Td>
              <Td nowrap>{st.doneOn ? `${fmtDate(st.doneOn, lang)}${st.doneByName ? ` · ${st.doneByName}` : ''}` : '—'}</Td>
              <Td>
                <div className={r.rowActions}>
                  {actionsOf(st.kind, st.state).map((a) => <PidStepButton key={a} t={t} project={code} sheet={sheet.id} version={sheet.rowVersion} kind={st.kind} action={a} />)}
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {sheet.tags.length ? (
        <Table>
          <thead><tr><Th>{t('Tag')}</Th><Th>{t('Kind')}</Th><Th>{t('Supply scope')}</Th><Th>{t('Part')}</Th><Th>{t('State')}</Th><Th>{t('Activity')}</Th><Th>{t('PLC')}</Th><Th>{t('Folio')}</Th><Th align="right">{t('Actions')}</Th></tr></thead>
          <tbody>
            {sheet.tags.map((x) => (
              <tr key={x.id}>
                <Td>
                  <span className={s.ref}>{x.tag}</span>
                  <span className={r.sub}>{x.description}{x.note ? ` · ${x.note}` : ''}{x.stateFeedback ? ` · ${x.stateFeedback}` : ''}</span>
                </Td>
                <Td nowrap>{t(PID_TAG_KIND_LABEL[x.kind])}<span className={r.sub}>{t(PID_ROLE_LABEL[x.role])}</span></Td>
                <Td nowrap>{t(PID_SCOPE_LABEL[x.scope])}</Td>
                <Td>
                  {x.partRef ? <span className={s.ref}>{x.partRef}</span> : '—'}
                  {x.partName && <span className={r.sub}>{x.partName}{x.partStatus ? ` · ${t(PART_STATUS_LABEL[x.partStatus])}` : ''}</span>}
                  {(x.mappedByName || x.equipmentRef) && <span className={r.sub}>{[x.equipmentRef, x.mappedByName].filter(Boolean).join(' · ')}</span>}
                </Td>
                <Td nowrap><Tag size="xs" tone={TONE_STATUS[x.status]}>{t(PID_TAG_STATUS_LABEL[x.status])}</Tag></Td>
                <Td nowrap>{x.activityCode ?? '—'}</Td>
                <Td nowrap>{x.plcType ?? '—'}</Td>
                <Td numeric>{x.folio ?? '—'}</Td>
                <Td>
                  <div className={r.rowActions}>
                    {writes && x.scope !== 'client' && (
                      <MapTagButton t={t} project={code} id={x.id} version={x.rowVersion} tag={x.tag} part={x.partRef} equipment={x.equipmentRef} parts={pid.parts} />
                    )}
                    {writes && x.partRef && <UnlinkTagButton project={code} id={x.id} version={x.rowVersion} />}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <EmptyState variant="boxed">{t('No tag on this sheet: import its tag list.')}</EmptyState>}
    </SectionCard>
  );
}

function StagedImports({ t, lang, pid, code, actor }: { t: T; lang: Lang; pid: ProjectPid; code: string; actor: RegisterActor }) {
  if (!pid.staged.length && !pid.history.length) return null;
  const number = (id: string) => pid.sheets.find((x) => x.id === id)?.number ?? '—';
  return (
    <SectionCard title={t('Imports of tag lists')} hint={t('Plan before write: nothing changes until the import is applied; absent tags are kept')}>
      {pid.staged.map((i) => (
        <SectionCard
          key={i.id} variant="tinted"
          title={`${number(i.sheetId)} · ${t('rev.')} ${i.revision} · ${i.origin}`}
          hint={`${i.stagedByName} · ${fmtInstant(i.stagedAt, lang)}`}
          actions={pid.held && mapsTags(actor) ? <><ApplyImportButton project={code} id={i.id} /><DiscardImportButton project={code} id={i.id} /></> : undefined}
        >
          <KpiGrid min={140}>
            <KpiTile label={t('New tags')} value={i.plan.counts.new} />
            <KpiTile label={t('Changed tags')} value={i.plan.counts.changed} />
            <KpiTile label={t('Unchanged')} value={i.plan.counts.unchanged} />
            <KpiTile label={t('Absent from the list (kept)')} value={i.plan.counts.missing} tone={i.plan.counts.missing ? 'alert' : 'default'} />
            <KpiTile label={t('Lines refused')} value={i.refusals.length} tone={i.refusals.length ? 'alert' : 'default'} />
          </KpiGrid>
          {i.plan.lines.some((l) => l.action !== 'unchanged') && (
            <Table>
              <thead><tr><Th>{t('Line')}</Th><Th>{t('Tag')}</Th><Th>{t('What the import does')}</Th></tr></thead>
              <tbody>
                {i.plan.lines.filter((l) => l.action !== 'unchanged').slice(0, 50).map((l) => (
                  <tr key={l.tag}>
                    <Td numeric>{l.line}</Td>
                    <Td nowrap>{l.tag}</Td>
                    <Td>{l.action === 'new' ? t('New tag') : `${t('Changed:')} ${l.changes.map((c) => t(TAG_FIELD_LABEL[c])).join(', ')}`}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {i.refusals.length > 0 && <span className={s.muted}>{i.refusals.slice(0, 10).map((x) => `${t('line')} ${x.line} (${x.key}): ${t(x.reason)}`).join(' · ')}</span>}
          {i.plan.missing.length > 0 && <span className={s.muted}>{t('Absent from the list (kept)')} : {i.plan.missing.join(', ')}</span>}
        </SectionCard>
      ))}
      {pid.history.length > 0 && (
        <Table>
          <thead><tr><Th>{t('Sheet')}</Th><Th>{t('Revision')}</Th><Th>{t('Tool')}</Th><Th>{t('State')}</Th><Th>{t('Result')}</Th><Th>{t('By')}</Th></tr></thead>
          <tbody>
            {pid.history.map((h) => (
              <tr key={h.id}>
                <Td nowrap>{number(h.sheetId)}</Td>
                <Td nowrap>{h.revision}</Td>
                <Td>{h.origin}</Td>
                <Td nowrap>{t(IMPORT_STATUS_LABEL[h.status as ImportStatus])}</Td>
                <Td>{h.counts ? `${h.counts.new ?? 0} ${t('new')} · ${h.counts.changed ?? 0} ${t('changed')} · ${h.counts.missing ?? 0} ${t('absent')}` : '—'}</Td>
                <Td nowrap>{h.closedByName ? `${h.closedByName} · ${h.closedAt ? fmtInstant(h.closedAt, lang) : ''}` : '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </SectionCard>
  );
}

/** The P&ID screen of a project. */
export function PidScreen({ t, lang, pid, code, actor }: { t: T; lang: Lang; pid: ProjectPid; code: string; actor: RegisterActor }) {
  return (
    <>
      <HeldBanner t={t} pid={pid} />
      {pid.codexSource === 'simulation' && <Callout variant="compact">{t('Simulated Codex (demonstration data set)')}</Callout>}
      {pid.sheets.length
        ? pid.sheets.map((sheet) => <SheetCard key={sheet.id} t={t} lang={lang} pid={pid} sheet={sheet} code={code} actor={actor} />)
        : <EmptyState variant="boxed">{t('No P&ID sheet registered for this project.')}</EmptyState>}
      <StagedImports t={t} lang={lang} pid={pid} code={code} actor={actor} />
    </>
  );
}
