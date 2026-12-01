// Engineering changes — technical reference (delivery 3; ING-13): ECR and ECO stay in Vigie. This page lists the change requests
// Ingenium sent to Vigie from a part (queued, received with Vigie's number, or simulated in the demonstration), with the deep
// link to Vigie's « Modifications techniques ».
import Link from 'next/link';
import { ButtonLink } from '@norma/charte/ds/Button';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/app/shell/page-header';
import { fmtDate } from '@/lib/format';
import { getConfig } from '@/server/config';
import { ecrRequestsOf } from '@/server/dal/parts';
import { ECR_STATE_LABEL, vigieChangeUrl } from '@/server/integrations/vigie/ecr';
import { getI18n, getViewer } from '@/server/session';
import p from '@/features/pages/pages.module.css';
import r from '@/features/register/register.module.css';

export default async function ChangesPage() {
  const [{ t, lang }, viewer] = await Promise.all([getI18n(), getViewer()]);
  const rows = await ecrRequestsOf(viewer);
  const vigie = getConfig().connectors.vigie;
  const link = vigieChangeUrl(null);
  return (
    <>
      <PageHeader screen="changes" crumbs={['Technical reference']} primary={link ? <ButtonLink href={link} variant="secondary" size="sm" target="_blank">{t('Open in Vigie')}</ButtonLink> : undefined} />
      <Callout variant="note" role="status">
        {t('Change requests (ECR) and orders (ECO) are held in Vigie (ING-13). A request is opened from the part’s sheet (« Request a change »).')}{' '}
        {vigie === 'simulation' ? t('Simulated in the demonstration: nothing is sent to Vigie.') : vigie === 'off' ? t('The Vigie connector is off (INGENIUM_VIGIE=off): open the request in Vigie') : ''}
      </Callout>
      <SectionCard title={t('Change requests sent to Vigie')}>
        {rows.length ? (
          <Table>
            <thead><tr><Th>{t('Requested on')}</Th><Th>{t('Part')}</Th><Th>{t('Project')}</Th><Th>{t('Reason')}</Th><Th>{t('By')}</Th><Th>{t('State')}</Th><Th>{t('ECR')}</Th></tr></thead>
            <tbody>
              {rows.map((e) => {
                const url = vigieChangeUrl(e.ecrNumber);
                return (
                  <tr key={e.id}>
                    <Td nowrap>{fmtDate(e.createdAt, lang)}</Td>
                    <Td><Link className={p.link} href={`/reference/parts/${encodeURIComponent(e.partRef)}`}><span className={p.ref}>{e.partRef}</span></Link><span className={r.sub}>{e.partName ?? '—'}</span></Td>
                    <Td nowrap>{e.projectCode ?? '—'}</Td>
                    <Td>{e.reason}</Td>
                    <Td nowrap>{e.requestedByName}</Td>
                    <Td nowrap>{t(ECR_STATE_LABEL[e.state as keyof typeof ECR_STATE_LABEL])}{e.lastError && <span className={r.sub}>{t(e.lastError)}</span>}</Td>
                    <Td nowrap>{e.ecrNumber ? (url && e.state === 'sent' ? <a className={p.link} href={url} target="_blank" rel="noreferrer">{e.ecrNumber}</a> : e.ecrNumber) : '—'}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState variant="boxed">{t('No change request sent yet.')}</EmptyState>}
      </SectionCard>
    </>
  );
}
