// 404 of an address no route matches (outside the app shell), translated like the rest of the interface.
import { Card } from '@norma/charte/ds/Card';
import { ToolLogo } from '@norma/charte/ds/ToolLogo';
import s from '@/features/auth/sign-in.module.css';
import { NOT_FOUND_TEXT, NotFoundContent } from '@/features/pages/not-found';
import { getI18n } from '@/server/session';

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className={s.page}>
      <Card elev="lg" className={s.card}>
        <div className={s.brand}>
          <ToolLogo code="ingenium" />
          <div className={s.wordmark}>Ingenium</div>
        </div>
        <h1 className="card-title">{t(NOT_FOUND_TEXT.title)}</h1>
        <NotFoundContent />
      </Card>
    </main>
  );
}
