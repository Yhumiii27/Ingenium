// Design reviews of a project (delivery 4, ING-15): each review with its kind, date, chair, equipment, deliverables reviewed,
// participants (present or not), findings (actions of their owner in My tasks) and conclusion. Forms in side panels; the Server
// Functions of ./actions.ts do every check again. Typed text is shown as typed.
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import type { RegisterActor } from '@/domain/register';
import {
  FINDING_SEVERITIES, FINDING_SEVERITY_LABEL, FINDING_STATUS_LABEL, REVIEW_KINDS, REVIEW_KIND_LABEL, REVIEW_STATUS_LABEL, closesFinding, findingLate, leadsReviews, recordsFindings,
} from '@/domain/reviews';
import { DISCIPLINE_CODES, DISCIPLINE_LABEL } from '@/domain/vocab';
import type { Lang, T } from '@/i18n/translate';
import { fmtDate } from '@/lib/format';
import type { ReviewRow } from '@/server/dal/delivery4';
import type { TeamPerson } from '@/server/d4/team';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { addFindingAction, closeFindingAction, closeReviewAction, holdReviewAction, planReviewAction } from './actions';

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;
const STATUS_TONE = { planned: 'neutral', held: 'accent-2', closed: 'outline', cancelled: 'neutral' } as const;
const SEVERITY_TONE = { major: 'accent', minor: 'accent-2', observation: 'outline' } as const;

export function PlanReviewForm({ t, project, team, today, variant }: { t: T; project: string; team: readonly TeamPerson[]; today: string; variant?: 'primary' | 'secondary' }) {
  return (
    <Folded summary="Plan a review" variant={variant}>
      <ActionForm action={planReviewAction} submit="Plan" done="Review planned">
        <Hidden name="project" value={project} />
        <Field label={t('Kind of review')} required><Select name="kind" options={REVIEW_KINDS.map((k) => ({ value: k, label: t(REVIEW_KIND_LABEL[k]) }))} /></Field>
        <Field label={t('Planned on')} required><Input name="plannedOn" type="date" required defaultValue={today} /></Field>
        <Field label={t('Title')} required span="full"><Input name="title" required maxLength={200} /></Field>
        <Field label={t('Chair')} required><Select name="chair" options={team.map((m) => ({ value: m.email, label: m.name }))} /></Field>
        <Field label={t('Equipment of the project')}><Input name="equipment" maxLength={60} /></Field>
        <Field label={t('Deliverables reviewed (Codex numbers)')} hint={t('Separated by spaces or commas')} span="full"><Input name="deliverables" maxLength={400} /></Field>
        <Field label={t('Participants of the team')} span="full">
          <div className={r.checks}>{team.map((m) => <label key={m.email} className={r.check}><input type="checkbox" name="participants" value={m.email} /> {m.name}</label>)}</div>
        </Field>
        <Field label={t('Other participants')} hint={t('One per line: « Name — role » (client, site…)')} span="full"><Textarea name="others" short maxLength={2000} /></Field>
      </ActionForm>
    </Folded>
  );
}

function ReviewCard({ t, lang, v, code, actor, team, today }: { t: T; lang: Lang; v: ReviewRow; code: string; actor: RegisterActor & { email: string }; team: readonly TeamPerson[]; today: string }) {
  const lead = leadsReviews(actor);
  const hidden = <><Hidden name="project" value={code} /><Hidden name="id" value={v.id} /><Hidden name="version" value={String(v.rowVersion)} /></>;
  const live = v.status === 'planned' || v.status === 'held';
  return (
    <SectionCard
      title={`${v.number} · ${v.title}`}
      hint={`${t(REVIEW_KIND_LABEL[v.kind])} · ${fmtDate(v.heldOn ?? v.plannedOn, lang)} · ${v.chairName}`}
      actions={(
        <div className={r.rowActions}>
          <Tag size="xs" tone={STATUS_TONE[v.status]}>{t(REVIEW_STATUS_LABEL[v.status])}</Tag>
          {lead && v.status === 'planned' && (
            <Folded summary="Record the holding" variant="ghost">
              <ActionForm action={holdReviewAction} submit="Record" done="Review held">
                {hidden}
                <Field label={t('Held on')} required><Input name="heldOn" type="date" required defaultValue={v.plannedOn <= today ? v.plannedOn : today} /></Field>
                <Field label={t('Present')} span="full">
                  <div className={r.checks}>{v.participants.map((m) => <label key={m.id} className={r.check}><input type="checkbox" name="attended" value={m.id} defaultChecked /> {m.personName}</label>)}</div>
                </Field>
              </ActionForm>
            </Folded>
          )}
          {recordsFindings(actor) && v.status === 'held' && (
            <Folded summary="Record a finding" variant="ghost">
              <ActionForm action={addFindingAction} submit="Record" done="Finding recorded">
                {hidden}
                <Field label={t('Finding')} required span="full"><Textarea name="text" short required maxLength={1000} /></Field>
                <Field label={t('Severity')} required><Select name="severity" options={FINDING_SEVERITIES.map((s) => ({ value: s, label: t(FINDING_SEVERITY_LABEL[s]) }))} /></Field>
                <Field label={t('Owner')} required><Select name="owner" options={team.map((m) => ({ value: m.email, label: m.name }))} /></Field>
                <Field label={t('Discipline')}><Select name="discipline" options={[{ value: '', label: '—' }, ...DISCIPLINE_CODES.map((d) => ({ value: d, label: t(DISCIPLINE_LABEL[d]) }))]} /></Field>
                <Field label={t('Due on')}><Input name="dueOn" type="date" /></Field>
                <Field label={t('Deliverable concerned')}><Input name="deliverable" maxLength={30} /></Field>
              </ActionForm>
            </Folded>
          )}
          {lead && v.status === 'held' && (
            <Folded summary="Close the review" variant="ghost">
              <ActionForm action={closeReviewAction} submit="Close" done="Review closed">
                {hidden}<Hidden name="step" value="close" />
                <Field label={t('Conclusion')} required span="full"><Textarea name="conclusion" short required maxLength={1000} /></Field>
              </ActionForm>
            </Folded>
          )}
          {lead && live && (
            <Folded summary="Cancel" variant="ghost" title="Cancel the review">
              <ActionForm action={closeReviewAction} submit="Cancel" done="Review cancelled">
                {hidden}<Hidden name="step" value="cancel" />
                <Field label={t('Reason')} required span="full"><Textarea name="reason" short required maxLength={1000} /></Field>
              </ActionForm>
            </Folded>
          )}
        </div>
      )}
    >
      <span className={p.muted}>
        {[v.equipmentRef, ...v.deliverables].filter(Boolean).join(' · ') || '—'}
        {' · '}{t('Participants')}: {v.participants.map((m) => `${m.personName}${m.roleLabel ? ` (${m.roleLabel})` : ''}${m.attended === false ? ` — ${t('absent')}` : ''}`).join(', ')}
      </span>
      {v.conclusion && <span className={r.sub}>{`${t('Conclusion')} : `}{v.conclusion}</span>}
      {v.reason && <span className={r.sub}>{`${t('Reason')} : `}{v.reason}</span>}
      {v.findings.length > 0 && (
        <Table>
          <thead><tr><Th>{t('Finding')}</Th><Th>{t('Severity')}</Th><Th>{t('Owner')}</Th><Th>{t('Due on')}</Th><Th>{t('State')}</Th><Th align="right">{t('Actions')}</Th></tr></thead>
          <tbody>
            {v.findings.map((f) => (
              <tr key={f.id}>
                <Td><span className={p.ref}>{f.number}</span> {f.text}{f.deliverable && <span className={r.sub}>{f.deliverable}</span>}{f.closingNote && <span className={r.sub}>{f.closingNote}{f.closedByName ? ` · ${f.closedByName}` : ''}</span>}</Td>
                <Td nowrap><Tag size="xs" tone={SEVERITY_TONE[f.severity]}>{t(FINDING_SEVERITY_LABEL[f.severity])}</Tag></Td>
                <Td nowrap>{f.ownerName}</Td>
                <Td nowrap>{f.dueOn ? fmtDate(f.dueOn, lang) : '—'}{findingLate(f, today) && <> <Tag size="xs" tone="accent">{t('Late')}</Tag></>}</Td>
                <Td nowrap><Tag size="xs" tone={f.status === 'open' ? 'neutral' : 'outline'}>{t(FINDING_STATUS_LABEL[f.status])}</Tag></Td>
                <Td align="right">
                  {f.status === 'open' && closesFinding(actor, f) && (
                    <Folded summary="Close the finding" variant="ghost">
                      <ActionForm action={closeFindingAction} submit="Record" done="Finding closed">
                        <Hidden name="project" value={code} /><Hidden name="finding" value={f.id} /><Hidden name="version" value={String(f.rowVersion)} />
                        <Field label={t('Outcome')} required><Select name="outcome" options={[{ value: 'done', label: t('Done') }, ...(lead ? [{ value: 'cancelled', label: t('Cancelled') }] : [])]} /></Field>
                        <Field label={t('Note')} required span="full"><Textarea name="note" short required maxLength={500} /></Field>
                      </ActionForm>
                    </Folded>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </SectionCard>
  );
}

export function ReviewsScreen({ t, lang, reviews, code, actor, team, today }: { t: T; lang: Lang; reviews: readonly ReviewRow[]; code: string; actor: RegisterActor & { email: string }; team: readonly TeamPerson[]; today: string }) {
  const findings = reviews.flatMap((v) => v.findings);
  const open = findings.filter((f) => f.status === 'open');
  return (
    <>
      <KpiGrid min={160}>
        <KpiTile label={t('Reviews')} value={reviews.filter((v) => v.status !== 'cancelled').length} sub={`${reviews.filter((v) => v.status === 'closed').length} ${t('closed')}`} />
        <KpiTile label={t('Planned')} value={reviews.filter((v) => v.status === 'planned').length} />
        <KpiTile label={t('Open findings')} value={open.length} sub={`${open.filter((f) => f.severity === 'major').length} ${t('major')}`} tone={open.some((f) => f.severity === 'major') ? 'alert' : 'default'} />
        <KpiTile label={t('Late findings')} value={open.filter((f) => findingLate(f, today)).length} />
      </KpiGrid>
      {reviews.length ? reviews.map((v) => <ReviewCard key={v.id} t={t} lang={lang} v={v} code={code} actor={actor} team={team} today={today} />)
        : <EmptyState variant="boxed">{t('No design review for this project.')}</EmptyState>}
    </>
  );
}
