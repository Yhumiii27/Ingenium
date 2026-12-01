// The interface register of a project (delivery 4, ING-10): IF-nn, side, other party, data expected, need date (late or due soon,
// computed with the business day), received on, state, owner, equipment, deliverables fed, open points and their answers. Forms in
// side panels; the Server Functions of ./actions.ts do every check again. Typed text is shown as typed.
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import {
  INTERFACE_DUE_LABEL, INTERFACE_NOTICE_DAYS, INTERFACE_SIDES, INTERFACE_SIDE_LABEL, INTERFACE_STATUS_LABEL, INTERFACE_STEP, interfaceCounts, interfaceDue,
  interfaceStepsFrom, mayTakeInterfaceStep, writesInterface, type InterfaceStep,
} from '@/domain/interfaces';
import type { RegisterActor } from '@/domain/register';
import type { Lang, T } from '@/i18n/translate';
import { fmtDate } from '@/lib/format';
import type { InterfaceRow } from '@/server/dal/delivery4';
import type { TeamPerson } from '@/server/d4/team';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { addInterfaceAction, addPointAction, closePointAction, editInterfaceAction, interfaceStepAction } from './actions';

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;
const DUE_TONE = { received: 'outline', late: 'accent', due_soon: 'accent-2', later: 'neutral', cancelled: 'neutral' } as const;

function Fields({ t, team, row, sides }: { t: T; team: readonly TeamPerson[]; row?: InterfaceRow; sides: readonly string[] }) {
  return (
    <>
      <Field label={t('Side of the engineering')} required><Select name="side" defaultValue={row?.side} options={sides.map((s) => ({ value: s, label: t(INTERFACE_SIDE_LABEL[s as keyof typeof INTERFACE_SIDE_LABEL]) }))} /></Field>
      <Field label={t('Need date')} required><Input name="neededBy" type="date" required defaultValue={row?.neededBy} /></Field>
      <Field label={t('Title')} required span="full"><Input name="title" required maxLength={200} defaultValue={row?.title} /></Field>
      <Field label={t('Other party')} required hint={t('Client, supplier, another discipline or equipment')}><Input name="otherParty" required maxLength={120} defaultValue={row?.otherParty} /></Field>
      <Field label={t('Owner')} required>
        <Select name="owner" defaultValue={row?.ownerEmail ?? undefined} options={team.map((m) => ({ value: m.email, label: m.name }))} />
      </Field>
      <Field label={t('Data expected')} required span="full"><Textarea name="dataExpected" short required maxLength={500} defaultValue={row?.dataExpected} /></Field>
      <Field label={t('Equipment of the project')}><Input name="equipment" maxLength={60} defaultValue={row?.equipmentRef ?? ''} /></Field>
      <Field label={t('Deliverables fed (Codex numbers)')} hint={t('Separated by spaces or commas')}><Input name="deliverables" maxLength={400} defaultValue={row?.deliverables.join(' ')} /></Field>
    </>
  );
}

export function AddInterfaceForm({ t, project, team, sides, variant }: { t: T; project: string; team: readonly TeamPerson[]; sides: readonly string[]; variant?: 'primary' | 'secondary' }) {
  return (
    <Folded summary="Add an interface" variant={variant}>
      <ActionForm action={addInterfaceAction} submit="Add" done="Interface added">
        <Hidden name="project" value={project} />
        <Fields t={t} team={team} sides={sides} />
      </ActionForm>
    </Folded>
  );
}

function StepButton({ t, project, row, step }: { t: T; project: string; row: InterfaceRow; step: InterfaceStep }) {
  const def = INTERFACE_STEP[step];
  const hidden = <><Hidden name="project" value={project} /><Hidden name="id" value={row.id} /><Hidden name="version" value={String(row.rowVersion)} /><Hidden name="step" value={step} /></>;
  if (!def.reason) return <ActionForm action={interfaceStepAction} submit={def.label} done="Step recorded" inline variant="ghost">{hidden}</ActionForm>;
  return (
    <Folded summary={def.label} variant="ghost">
      <ActionForm action={interfaceStepAction} submit={def.label} done="Step recorded">
        {hidden}
        <Field label={t('Reason')} required span="full"><Textarea name="reason" short required maxLength={500} /></Field>
      </ActionForm>
    </Folded>
  );
}

export function InterfacesScreen({ t, lang, rows, code, actor, team, held, today }: {
  t: T; lang: Lang; rows: readonly InterfaceRow[]; code: string; actor: RegisterActor; team: readonly TeamPerson[]; held: boolean; today: string;
}) {
  const counts = interfaceCounts(rows, today);
  return (
    <>
      <KpiGrid min={160}>
        <KpiTile label={t('Interfaces')} value={counts.total} sub={`${counts.received} ${t('received')}`} />
        <KpiTile label={t('Late')} value={counts.late} tone={counts.late ? 'alert' : 'default'} />
        <KpiTile label={t('Due soon')} value={counts.dueSoon} sub={`${INTERFACE_NOTICE_DAYS} ${t('days')}`} />
        <KpiTile label={t('Open points')} value={counts.openPoints} />
      </KpiGrid>
      <SectionCard title={t('Interface register')} hint={t('IF-nn never changes; the project lead reads it and gets its due dates in My tasks')}>
        {rows.length ? (
          <Table>
            <thead><tr><Th>{t('Interface')}</Th><Th>{t('Side')}</Th><Th>{t('Other party')}</Th><Th>{t('Need date')}</Th><Th>{t('State')}</Th><Th>{t('Owner')}</Th><Th>{t('Open points')}</Th><Th align="right">{t('Actions')}</Th></tr></thead>
            <tbody>
              {rows.map((i) => {
                const due = interfaceDue(i, today);
                const writes = held && writesInterface(actor, i.side);
                const steps = held ? interfaceStepsFrom(i.status).filter((s) => mayTakeInterfaceStep(actor, s, i.side)) : [];
                return (
                  <tr key={i.id}>
                    <Td>
                      <span className={p.ref}>{i.number}</span> {i.title}
                      <span className={r.sub}>{i.dataExpected}</span>
                      {(i.equipmentRef || i.deliverables.length > 0) && <span className={r.sub}>{[i.equipmentRef, ...i.deliverables].filter(Boolean).join(' · ')}</span>}
                      {i.reason && <span className={r.sub}>{i.reason}</span>}
                    </Td>
                    <Td nowrap>{t(INTERFACE_SIDE_LABEL[i.side])}</Td>
                    <Td>{i.otherParty}</Td>
                    <Td nowrap>{fmtDate(i.neededBy, lang)}{i.receivedOn && <span className={r.sub}>{`${t('Received on')} ${fmtDate(i.receivedOn, lang)}`}</span>}</Td>
                    <Td nowrap>
                      <Tag size="xs" tone={i.status === 'received' ? 'outline' : 'neutral'}>{t(INTERFACE_STATUS_LABEL[i.status])}</Tag>
                      {(due === 'late' || due === 'due_soon') && <> <Tag size="xs" tone={DUE_TONE[due]}>{t(INTERFACE_DUE_LABEL[due])}</Tag></>}
                    </Td>
                    <Td nowrap>{i.ownerName}</Td>
                    <Td>
                      {i.points.length ? i.points.map((pt) => (
                        <span key={pt.id} className={r.sub}>
                          {pt.closedOn ? '✓ ' : '• '}{pt.text}{pt.answer ? ` → ${pt.answer}` : ''} <span className={p.muted}>({pt.raisedByName}, {fmtDate(pt.raisedOn, lang)})</span>
                          {!pt.closedOn && writes && (
                            <Folded summary="Answer" variant="ghost">
                              <ActionForm action={closePointAction} submit="Close the point" done="Point closed">
                                <Hidden name="project" value={code} /><Hidden name="point" value={pt.id} />
                                <Field label={t('Answer')} required span="full"><Textarea name="answer" short required maxLength={500} /></Field>
                              </ActionForm>
                            </Folded>
                          )}
                        </span>
                      )) : '—'}
                    </Td>
                    <Td>
                      <div className={r.rowActions}>
                        {steps.map((s) => <StepButton key={s} t={t} project={code} row={i} step={s} />)}
                        {writes && i.status !== 'cancelled' && i.status !== 'received' && (
                          <Folded summary="Raise a point" variant="ghost">
                            <ActionForm action={addPointAction} submit="Raise" done="Point raised">
                              <Hidden name="project" value={code} /><Hidden name="id" value={i.id} /><Hidden name="version" value={String(i.rowVersion)} />
                              <Field label={t('Open point')} required span="full"><Textarea name="text" short required maxLength={500} /></Field>
                            </ActionForm>
                          </Folded>
                        )}
                        {writes && i.status !== 'cancelled' && (
                          <Folded summary="Edit" variant="ghost" title="Edit the interface">
                            <ActionForm action={editInterfaceAction} submit="Record" done="Interface recorded">
                              <Hidden name="project" value={code} /><Hidden name="id" value={i.id} /><Hidden name="version" value={String(i.rowVersion)} />
                              <Fields t={t} team={team} row={i} sides={INTERFACE_SIDES.filter((s) => writesInterface(actor, s))} />
                            </ActionForm>
                          </Folded>
                        )}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('No interface recorded.')}</EmptyState>}
      </SectionCard>
    </>
  );
}
