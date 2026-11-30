// The imports of a discipline's lists (lot 2b-bis), on the discipline's screen: each staged import with its plan — mapping used,
// differences with the previous revision of the list, refusals, consistency checks it reveals — and its actions, then the history.
// Server components; every plan is computed on read (src/domain/list-import.ts). Typed data (file names, values of the lists,
// names) are shown as typed.
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { Callout } from '@/components/app/Callout';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { SectionCard } from '@/components/app/SectionCard';
import { CHECK_SEVERITY_LABEL } from '@/domain/register';
import { LIST_FIELD_LABEL, LIST_IMPORT_STATUS_LABEL, LIST_KIND_LABEL } from '@/domain/list-import';
import type { Lang, T } from '@/i18n/translate';
import { fmtInstant } from '@/lib/format';
import type { ImportView } from '@/server/dal/imports';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';
import { ApplyListImportForm, DiscardListImportButton } from './forms';

const MAX_LINES = 40;

function StagedImport({ t, lang, imp, code, writes, draft }: { t: T; lang: Lang; imp: ImportView; code: string; writes: boolean; draft: boolean }) {
  const moved = imp.delta.lines.filter((l) => l.action !== 'unchanged');
  return (
    <SectionCard
      title={`${imp.documentNumber} · ${t('rev.')} ${imp.revision} · ${t(LIST_KIND_LABEL[imp.listKind])}`}
      hint={`${imp.toolLabel} · ${imp.fileName} · ${imp.stagedByName} · ${fmtInstant(imp.stagedAt, lang)}`}
      actions={writes ? <><DiscardListImportButton project={code} id={imp.id} /><ApplyListImportForm t={t} project={code} id={imp.id} discipline={imp.discipline} draft={draft} /></> : undefined}
    >
      <KpiGrid min={150}>
        <KpiTile label={t('Rows read')} value={imp.rows.length} sub={imp.previousRevision ? `${t('compared with rev.')} ${imp.previousRevision}` : t('first import of this list')} />
        <KpiTile label={t('New')} value={imp.delta.counts.new} />
        <KpiTile label={t('Changed')} value={imp.delta.counts.changed} />
        <KpiTile label={t('Removed')} value={imp.delta.counts.removed} tone={imp.delta.counts.removed ? 'alert' : 'default'} />
        <KpiTile label={t('Refused')} value={imp.refusals.length} tone={imp.refusals.length ? 'alert' : 'default'} />
        <KpiTile label={t('Checks detected')} value={imp.detected.length} tone={imp.detected.length ? 'alert' : 'default'} />
      </KpiGrid>
      <p className={p.muted}>
        {`${t('Columns read')} : ${imp.mapping.map((m) => `${t(LIST_FIELD_LABEL[m.field])} ← ${m.column}`).join(' · ')}`}
        {imp.unmapped.length > 0 && ` · ${t('not read')} : ${imp.unmapped.join(', ')}`}
      </p>
      {imp.detected.length > 0 && (
        <Callout variant="emphasis" role="status">
          <strong>{t('Consistency checks opened when the import is applied')}</strong>
          <ul className={p.list}>{imp.detected.map((d) => <li key={d.title}><Tag size="xs" tone={d.severity === 'blocking' ? 'accent' : 'outline'}>{t(CHECK_SEVERITY_LABEL[d.severity])}</Tag> {d.title} · {d.detail}</li>)}</ul>
        </Callout>
      )}
      {moved.length > 0 || imp.delta.removed.length > 0 ? (
        <Table>
          <thead><tr><Th>{t('Key')}</Th><Th>{t('Difference')}</Th><Th>{t('Detail')}</Th></tr></thead>
          <tbody>
            {moved.slice(0, MAX_LINES).map((l) => {
              const row = imp.rows.find((x) => x.key === l.key);
              return (
                <tr key={l.key}>
                  <Td nowrap><span className={p.ref}>{l.key}</span></Td>
                  <Td nowrap><Tag size="xs" tone={l.action === 'new' ? 'accent' : 'outline'}>{l.action === 'new' ? t('New') : t('Changed')}</Tag></Td>
                  <Td>{l.action === 'new' ? row?.values.description ?? '—' : l.changes.map((c) => `${t(LIST_FIELD_LABEL[c.field])} : ${c.before ?? '—'} → ${c.after ?? '—'}`).join(' · ')}</Td>
                </tr>
              );
            })}
            {imp.delta.removed.slice(0, MAX_LINES).map((k) => (
              <tr key={`x-${k}`}><Td nowrap><span className={p.ref}>{k}</span></Td><Td nowrap><Tag size="xs" tone="neutral">{t('Removed')}</Tag></Td><Td>{t('In the previous revision, not in this one')}</Td></tr>
            ))}
          </tbody>
        </Table>
      ) : <p className={p.muted}>{t('No difference with the previous revision.')}</p>}
      {imp.refusals.length > 0 && (
        <p className={p.muted}>{`${t('Refused lines')} : ${imp.refusals.slice(0, 12).map((x) => `${t('line')} ${x.line} (${x.key}) ${t(x.reason)}`).join(' · ')}`}</p>
      )}
    </SectionCard>
  );
}

export function ListImports({ t, lang, imports, code, writes, drafts }: { t: T; lang: Lang; imports: readonly ImportView[]; code: string; writes: boolean; drafts: ReadonlySet<string> }) {
  const staged = imports.filter((i) => i.status === 'staged');
  const closed = imports.filter((i) => i.status !== 'staged');
  return (
    <>
      {staged.map((imp) => <StagedImport key={imp.id} t={t} lang={lang} imp={imp} code={code} writes={writes} draft={drafts.has(imp.documentNumber)} />)}
      {closed.length > 0 && (
        <SectionCard title={t('Lists imported')} hint={t('Each import of a list, applied once or discarded (journal)')}>
          <Table>
            <thead><tr><Th>{t('List')}</Th><Th>{t('Tool')}</Th><Th>{t('State')}</Th><Th align="right">{t('New')}</Th><Th align="right">{t('Changed')}</Th><Th align="right">{t('Removed')}</Th><Th>{t('Frozen as input')}</Th><Th>{t('Checks opened')}</Th><Th>{t('By')}</Th></tr></thead>
            <tbody>
              {closed.map((i) => (
                <tr key={i.id}>
                  <Td nowrap><span className={p.ref}>{i.documentNumber}</span> · {t('rev.')} {i.revision}<span className={r.sub}>{i.fileName}</span></Td>
                  <Td>{i.toolLabel}</Td>
                  <Td nowrap><Tag size="xs" tone={i.status === 'applied' ? 'accent' : 'neutral'}>{t(LIST_IMPORT_STATUS_LABEL[i.status])}</Tag></Td>
                  <Td numeric align="right">{i.counts?.new ?? '—'}</Td>
                  <Td numeric align="right">{i.counts?.changed ?? '—'}</Td>
                  <Td numeric align="right">{i.counts?.removed ?? '—'}</Td>
                  <Td nowrap>{i.frozen == null ? '—' : i.frozen ? t('Yes') : t('No')}</Td>
                  <Td nowrap>{i.openedChecks?.length ? i.openedChecks.join(', ') : '—'}</Td>
                  <Td nowrap>{i.closedByName ?? '—'}{i.closedAt && <span className={r.sub}>{fmtInstant(i.closedAt, lang)}</span>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </SectionCard>
      )}
    </>
  );
}
