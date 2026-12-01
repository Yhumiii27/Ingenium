// Activity and integrations (administration): every connector of Ingenium, its mode and the request that opens it, then the
// last reads of Keystone (outcome, rows, who asked) and « Read now ». A source that cannot be read is a state shown here,
// never a page error (Norma § 5).
import { notFound } from 'next/navigation';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { ActionButton } from '@/components/app/ActionForm';
import { EmptyState } from '@/components/app/EmptyState';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { canSee } from '@/config/screens';
import { can } from '@/domain/rights';
import { applyBomTransferAction, applyCeTransferAction, applyDrawingsTransferAction, applyInterfacesTransferAction, applyPackTransferAction, applyPartsTransferAction, applyPidTransferAction, applyRegisterTransferAction, dryRunBomTransferAction, dryRunCeTransferAction, dryRunDrawingsTransferAction, dryRunInterfacesTransferAction, dryRunPackTransferAction, dryRunPartsTransferAction, dryRunPidTransferAction, dryRunRegisterTransferAction, readKeystoneNowAction } from '@/features/admin/actions';
import { TRANSFER_OBJECTS, TRANSFER_OBJECT_LABEL } from '@/domain/transfer';
import { objectSwitchovers } from '@/server/db/schema';
import { mirroredRegisterCount, transferRunsOf } from '@/server/integrations/keystone/register';
import { mirroredPidCount } from '@/server/integrations/keystone/pid';
import { mirroredDrawingsCount } from '@/server/integrations/keystone/drawings';
import { mirroredDelivery4Counts } from '@/server/integrations/keystone/delivery4';
import { mirroredPartsCount } from '@/server/integrations/keystone/parts';
import { mirroredBomCount } from '@/server/integrations/keystone/bom';
import { lastVaultSyncs } from '@/server/integrations/pdm/vault';
import { fmtInstant } from '@/lib/format';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { CONNECTORS } from '@/server/integrations/connectors';
import { lastSyncRuns } from '@/server/integrations/keystone/sync';
import { getI18n, getViewer } from '@/server/session';

const MODE_LABEL: Record<string, string> = { off: 'Off', simulation: 'Simulation', views: 'Views of the shared server' };

export default async function ActivityPage() {
  const [{ t, lang }, viewer] = await Promise.all([getI18n(), getViewer()]);
  if (!canSee(viewer.roles, 'activity')) notFound();
  const cfg = getConfig();
  const db = await getDb();
  const [runs, switched, transfersRegister, transfersPid, transfersDrawings, transfersParts, transfersBom, transfersPack, transfersIf, transfersCe, mirrored, mirroredPid, mirroredDrawings, mirroredParts, mirroredBom, mirroredD4, vaultSyncs] = await Promise.all([
    lastSyncRuns(db, 20), db.select().from(objectSwitchovers), transferRunsOf(db, 'register'), transferRunsOf(db, 'pid'), transferRunsOf(db, 'drawings'),
    transferRunsOf(db, 'parts'), transferRunsOf(db, 'bom'), transferRunsOf(db, 'pack'), transferRunsOf(db, 'interfaces'), transferRunsOf(db, 'ce'),
    mirroredRegisterCount(db), mirroredPidCount(db), mirroredDrawingsCount(db), mirroredPartsCount(db), mirroredBomCount(db), mirroredDelivery4Counts(db), lastVaultSyncs(db, 10),
  ]);
  const transfers = [...transfersRegister, ...transfersPid, ...transfersDrawings, ...transfersParts, ...transfersBom, ...transfersPack, ...transfersIf, ...transfersCe].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime()).slice(0, 10);
  const registerHeld = switched.some((x) => x.object === 'register');
  const pidHeld = switched.some((x) => x.object === 'pid');
  const drawingsHeld = switched.some((x) => x.object === 'drawings');
  const partsHeld = switched.some((x) => x.object === 'parts');
  const bomHeld = switched.some((x) => x.object === 'bom');
  const packHeld = switched.some((x) => x.object === 'pack');
  const ifHeld = switched.some((x) => x.object === 'interfaces');
  const ceHeld = switched.some((x) => x.object === 'ce');
  const admin = can(viewer.roles, 'administration');
  const modeOf = (variable: string | null): string => {
    if (variable === 'INGENIUM_KEYSTONE') return t(MODE_LABEL[cfg.connectors.keystone]);
    if (variable === 'INGENIUM_SUITE_TASKS') return t(MODE_LABEL[cfg.connectors.suiteTasks]);
    if (variable === 'INGENIUM_CODEX') return t(MODE_LABEL[cfg.connectors.codex]);
    if (variable === 'INGENIUM_VIGIE') return t(MODE_LABEL[cfg.connectors.vigie]);
    if (variable === 'INGENIUM_PDM') return t(MODE_LABEL[cfg.connectors.pdm]);
    if (variable === 'INGENIUM_MODULUS') return t(MODE_LABEL[cfg.connectors.modulus]);
    if (variable === 'CODEX_DOCUMENTS_TOKEN') return cfg.connectors.codex === 'simulation' ? t(MODE_LABEL.simulation) : cfg.connectors.codex === 'views' && cfg.codex.depositConfigured ? t('On') : t('Off');
    if (variable === 'INGENIUM_ACCESS_FROM_CLAVIS') return process.env.INGENIUM_ACCESS_FROM_CLAVIS === 'on' ? t('On') : t('Off');
    if (variable === 'MATRIX_URL') return process.env.MATRIX_URL ? t('On') : t('Off');
    return t('Not built yet');
  };
  return (
    <>
      <PageHeader
        screen="activity"
        crumbs={['Administration']}
        primary={can(viewer.roles, 'administration') && cfg.connectors.keystone !== 'off' ? <ActionButton run={readKeystoneNowAction} label="Read Keystone now" done="Keystone read" variant="primary" /> : undefined}
      />
      <SectionCard title={t('Connectors')} hint={t('Reading through the pub_ views of the shared server, writing through the owner’s API (Norma § 5)')}>
        <Table>
          <thead><tr><Th>{t('Tool')}</Th><Th>{t('Object')}</Th><Th>{t('Nature')}</Th><Th>{t('Use')}</Th><Th>{t('Mode')}</Th><Th>{t('Delivery')}</Th><Th>{t('Request')}</Th></tr></thead>
          <tbody>
            {CONNECTORS.map((c) => (
              <tr key={`${c.tool}-${c.object}`}>
                <Td nowrap>{c.tool}</Td>
                <Td>{/[./]/.test(c.object) ? <code>{c.object}</code> : t(c.object)}</Td>
                <Td nowrap>{c.nature === 'read' ? t('Reading') : t('Writing')}</Td>
                <Td>{t(c.how)}</Td>
                <Td nowrap><Tag tone={c.variable ? 'outline' : 'neutral'} size="xs">{modeOf(c.variable)}</Tag></Td>
                <Td numeric>{c.delivery}</Td>
                <Td nowrap>{c.request}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </SectionCard>
      <SectionCard title={t('Switch-over from Keystone')} hint={t('One source per object: Keystone until its switch-over, Ingenium afterwards (docs/spec/06)')}
        actions={admin && (!registerHeld || !pidHeld || !drawingsHeld || !partsHeld || !bomHeld || !packHeld || !ifHeld || !ceHeld) && cfg.connectors.keystone !== 'off' ? (
          <>
            {!registerHeld && <ActionButton run={dryRunRegisterTransferAction} label="Dry run of the register" done="Dry run recorded" />}
            {!registerHeld && <ActionButton run={applyRegisterTransferAction} label="Switch the register over" done="Register held by Ingenium" variant="primary" />}
            {!pidHeld && <ActionButton run={dryRunPidTransferAction} label="Dry run of the P&ID" done="Dry run recorded" />}
            {!pidHeld && <ActionButton run={applyPidTransferAction} label="Switch the P&ID over" done="P&ID held by Ingenium" variant="primary" />}
            {!drawingsHeld && <ActionButton run={dryRunDrawingsTransferAction} label="Dry run of the drawings" done="Dry run recorded" />}
            {!drawingsHeld && <ActionButton run={applyDrawingsTransferAction} label="Switch the drawings over" done="Drawings held by Ingenium" variant="primary" />}
            {!partsHeld && <ActionButton run={dryRunPartsTransferAction} label="Dry run of the parts" done="Dry run recorded" />}
            {!partsHeld && <ActionButton run={applyPartsTransferAction} label="Switch the parts over" done="Parts held by Ingenium" variant="primary" />}
            {!bomHeld && <ActionButton run={dryRunBomTransferAction} label="Dry run of the BOMs" done="Dry run recorded" />}
            {!bomHeld && partsHeld && <ActionButton run={applyBomTransferAction} label="Switch the BOMs over" done="BOMs held by Ingenium" variant="primary" />}
            {!packHeld && <ActionButton run={dryRunPackTransferAction} label="Dry run of the pack" done="Dry run recorded" />}
            {!packHeld && <ActionButton run={applyPackTransferAction} label="Switch the pack over" done="Engineering pack held by Ingenium" variant="primary" />}
            {!ifHeld && <ActionButton run={dryRunInterfacesTransferAction} label="Dry run of the interfaces" done="Dry run recorded" />}
            {!ifHeld && <ActionButton run={applyInterfacesTransferAction} label="Switch the interfaces over" done="Interfaces held by Ingenium" variant="primary" />}
            {!ceHeld && <ActionButton run={dryRunCeTransferAction} label="Dry run of the CE files" done="Dry run recorded" />}
            {!ceHeld && <ActionButton run={applyCeTransferAction} label="Switch the CE files over" done="CE files held by Ingenium" variant="primary" />}
          </>
        ) : undefined}
      >
        <Table>
          <thead><tr><Th>{t('Object')}</Th><Th>{t('Held by')}</Th><Th>{t('Since')}</Th></tr></thead>
          <tbody>
            {TRANSFER_OBJECTS.map((o) => {
              const sw = switched.find((x) => x.object === o);
              return (
                <tr key={o}>
                  <Td>{t(TRANSFER_OBJECT_LABEL[o])}</Td>
                  <Td nowrap><Tag size="xs" tone={sw ? 'accent' : 'outline'}>{sw ? 'Ingenium' : 'Keystone'}</Tag></Td>
                  <Td nowrap>{sw ? `${fmtInstant(sw.switchedAt, lang)} · ${sw.byName}` : o === 'register' ? `${mirrored} ${t('deliverables mirrored from Keystone')}` : o === 'pid' ? `${mirroredPid} ${t('tags mirrored from Keystone')}` : o === 'drawings' ? `${mirroredDrawings} ${t('drawings mirrored from Keystone')}` : o === 'parts' ? `${mirroredParts} ${t('parts mirrored from Keystone')}` : o === 'bom' ? `${mirroredBom} ${t('BOM lines mirrored from Keystone')}` : o === 'pack' ? `${mirroredD4.pack} ${t('equipments mirrored from Keystone')}` : o === 'interfaces' ? `${mirroredD4.interfaces} ${t('interfaces mirrored from Keystone')}` : o === 'ce' ? `${mirroredD4.ce} ${t('CE files mirrored from Keystone')}` : t('Later lot')}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        {transfers.length > 0 && (
          <Table>
            <thead><tr><Th>{t('Run')}</Th><Th>{t('Object')}</Th><Th>{t('Mode')}</Th><Th align="right">{t('Rows read')}</Th><Th align="right">{t('Refused')}</Th><Th>{t('Refusals')}</Th><Th align="right">{t('Gaps')}</Th><Th>{t('Gaps noted')}</Th><Th>{t('By')}</Th></tr></thead>
            <tbody>
              {transfers.map((r) => (
                <tr key={r.id}>
                  <Td nowrap>{fmtInstant(r.occurredAt, lang)}</Td>
                  <Td nowrap>{t(TRANSFER_OBJECT_LABEL[r.object as keyof typeof TRANSFER_OBJECT_LABEL])}</Td>
                  <Td nowrap>{r.mode === 'applied' ? t('Applied') : t('Dry run')}</Td>
                  <Td numeric align="right">{r.counts.read ?? 0}</Td>
                  <Td numeric align="right">{r.refused}</Td>
                  <Td>{r.refusals.length ? r.refusals.slice(0, 5).map((x) => `${x.key}: ${t(x.reason)}`).join(' · ') : '—'}</Td>
                  <Td numeric align="right">{r.gaps.length}</Td>
                  <Td>
                    {r.gaps.length ? r.gaps.slice(0, 5).map((x) => `${x.key}: ${t(x.reason)}`).join(' · ') : '—'}
                    {r.gaps.length > 5 && (
                      <details><summary>{`${t('All gaps')} (${r.gaps.length})`}</summary>{r.gaps.slice(5).map((x, i) => <div key={i}>{`${x.nature} · ${x.key}: ${t(x.reason)}`}</div>)}</details>
                    )}
                  </Td>
                  <Td nowrap>{r.byName}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </SectionCard>
      <SectionCard title={t('Last synchronisations of the PDM vault')} hint={cfg.connectors.pdm === 'simulation' ? t('Simulated vault: the real connector waits for the IT department (ING-09)') : undefined}>
        {vaultSyncs.length ? (
          <Table>
            <thead><tr><Th>{t('Started')}</Th><Th>{t('Outcome')}</Th><Th align="right">{t('In the vault')}</Th><Th align="right">{t('New')}</Th><Th align="right">{t('Updated')}</Th><Th align="right">{t('Absent')}</Th><Th>{t('Asked by')}</Th></tr></thead>
            <tbody>
              {vaultSyncs.map((r) => (
                <tr key={r.id}>
                  <Td nowrap>{fmtInstant(r.startedAt, lang)}</Td>
                  <Td nowrap><Tag tone={r.outcome === 'ok' ? 'accent' : 'outline'} size="xs">{r.outcome === 'ok' ? t('Read') : t('Source unavailable')}</Tag></Td>
                  <Td numeric align="right">{r.drawingsInVault}</Td>
                  <Td numeric align="right">{r.created}</Td>
                  <Td numeric align="right">{r.updated}</Td>
                  <Td numeric align="right">{r.absent}</Td>
                  <Td>{r.requestedByName ?? t('Scheduled job')}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('The vault has not been synchronised yet.')}</EmptyState>}
      </SectionCard>
      <SectionCard title={t('Last reads of Keystone')}>
        {runs.length ? (
          <Table>
            <thead><tr><Th>{t('Started')}</Th><Th>{t('Outcome')}</Th><Th align="right">{t('Rows')}</Th><Th>{t('Message')}</Th><Th>{t('Asked by')}</Th></tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <Td nowrap>{fmtInstant(r.startedAt, lang)}</Td>
                  <Td nowrap><Tag tone={r.outcome === 'ok' ? 'accent' : 'outline'} size="xs">{r.outcome === 'ok' ? t('Read') : t('Source unavailable')}</Tag></Td>
                  <Td numeric align="right">{r.rows}</Td>
                  <Td>{r.message ? t(r.message) : '—'}</Td>
                  <Td>{r.requestedBy ? t('Read now') : t('Scheduled job')}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState variant="boxed">{t('Keystone has not been read yet.')}</EmptyState>
        )}
      </SectionCard>
    </>
  );
}
