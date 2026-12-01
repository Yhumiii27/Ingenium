// The « page not found » content (an unknown address, or an object outside the viewer's scope, which is a 404 by rule —
// norma/REGLES.md § 6): translated, never Next.js's English default, and it never says whether the object exists. Server component.
import { House, MagnifyingGlass } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { EmptyState } from '@/components/app/EmptyState';
import { getI18n } from '@/server/session';
import { NOT_FOUND_TEXT } from './not-found-text';

export { NOT_FOUND_TEXT };

export async function NotFoundContent() {
  const { t } = await getI18n();
  return (
    <>
      <EmptyState variant="boxed" icon={MagnifyingGlass}>{t(NOT_FOUND_TEXT.lead)}</EmptyState>
      <p>
        <Link className="btn btn-secondary" href="/">
          <House size={14} aria-hidden /> {t(NOT_FOUND_TEXT.home)}
        </Link>
      </p>
    </>
  );
}
