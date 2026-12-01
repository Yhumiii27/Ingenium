// The sheet of a part (delivery 3; docs/spec/03 § 4): technical data, revision and status, what it lacks to be validated, history,
// structure, equivalents, where-used in the BOMs of the viewer's projects, drawings and change requests sent to Vigie. Actions:
// edit the data (a part not validated yet), new revision, validate or mark outdated / obsolete (engineering lead, an ECO released in
// Vigie for the latter), request a change (ECR in Vigie). Until the parts' switch-over the sheet is Keystone's, read only.
import { notFound } from 'next/navigation';
import { Callout } from '@/components/app/Callout';
import { PageHeader } from '@/components/app/shell/page-header';
import { isPartRef, validatesParts, writesParts } from '@/domain/parts';
import { EditPartForm, MovePartForm, NewRevisionForm, RequestChangeForm } from '@/features/parts/forms';
import { PartSheetView } from '@/features/parts/views';
import { getConfig } from '@/server/config';
import { partSheet, partsCatalogue } from '@/server/dal/parts';
import { getI18n, getViewer } from '@/server/session';

export default async function PartPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref: raw } = await params;
  const ref = decodeURIComponent(raw);
  if (!isPartRef(ref)) notFound();
  const [{ t, lang }, viewer] = await Promise.all([getI18n(), getViewer()]);
  const sheet = await partSheet(viewer, ref);
  if (!sheet) notFound();
  const { parts } = await partsCatalogue();
  const x = sheet.part;
  const writes = sheet.held && writesParts(viewer.roles);
  const lead = sheet.held && validatesParts(viewer.roles);
  const vigie = getConfig().connectors.vigie;
  const primary = lead && x.status === 'not_validated' && !x.gaps.length ? <MovePartForm t={t} p={x} move="validate" /> : writes && x.status === 'not_validated' ? <EditPartForm t={t} p={x} /> : undefined;
  return (
    <>
      <PageHeader
        screen="parts" crumbs={['Technical reference', 'Parts']} crumbData={x.ref} title={`${x.ref} · ${x.name}`}
        subtitle={`${t('rev.')} ${x.revision ?? '—'}`}
        primary={primary}
        actions={writes || lead ? (
          <>
            {lead && x.status === 'not_validated' && !x.gaps.length && writes && <EditPartForm t={t} p={x} />}
            {writes && x.status !== 'obsolete' && <NewRevisionForm t={t} p={x} />}
            {lead && x.status === 'validated' && <MovePartForm t={t} p={x} move="outdate" />}
            {lead && (x.status === 'validated' || x.status === 'outdated') && <MovePartForm t={t} p={x} move="obsolete" />}
            {writes && vigie !== 'off' && <RequestChangeForm t={t} p={x} simulated={vigie === 'simulation'} />}
          </>
        ) : undefined}
      />
      {!sheet.held && <Callout variant="emphasis" role="status">{t('Held in Keystone until the parts’ switch-over: these rows are Keystone’s, read only.')}</Callout>}
      <PartSheetView t={t} lang={lang} sheet={sheet} writes={writes} parts={parts.filter((p) => p.ref !== x.ref && p.status !== 'obsolete').map((p) => ({ ref: p.ref, name: p.name }))} />
    </>
  );
}
