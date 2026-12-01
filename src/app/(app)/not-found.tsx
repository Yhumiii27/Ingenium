// 404 inside the app shell (notFound() of a page: unknown project, part, screen, or an object outside the viewer's scope).
import { PageHeader as CoqueHeader } from '@norma/charte/ds/PageHeader';
import { IngeniumPrefs } from '@/components/app/shell/prefs';
import { NOT_FOUND_TEXT, NotFoundContent } from '@/features/pages/not-found';
import { getI18n, getTheme } from '@/server/session';

export default async function AppNotFound() {
  const [{ t, lang }, theme] = await Promise.all([getI18n(), getTheme()]);
  return (
    <>
      <CoqueHeader crumbs={[]} title={t(NOT_FOUND_TEXT.title)} prefs={<IngeniumPrefs lang={lang} theme={theme} />} />
      <NotFoundContent />
    </>
  );
}
