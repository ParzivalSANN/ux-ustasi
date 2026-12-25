'use client';

import * as React from 'react';

import { accentBtn, ghostBtn } from '@/components/patili/ui';
import { t } from '@/lib/patili/i18n';
import { PAYMENT_RETURN_MESSAGE, readMockSession, resolveMockSession } from '@/lib/patili/payments';

type Session = NonNullable<ReturnType<typeof readMockSession>>;

/**
 * Sahte sağlayıcı sayfası (iframe'de). Bilerek hiçbir kart alanı yok: gerçek sağlayıcıda kart bilgisi
 * yalnızca sağlayıcının sayfasına girilir. Burada yalnızca sonucu seçen test düğmeleri var.
 */
export function MockHostedCheckout() {
  const [session, setSession] = React.useState<Session | null | undefined>(undefined);
  const [done, setDone] = React.useState(false);
  const id = React.useRef('');

  React.useEffect(() => {
    id.current = new URLSearchParams(window.location.search).get('oturum') ?? '';
    try {
      const s = readMockSession(window.localStorage, id.current);
      setSession(s && s.status === 'pending' ? s : null);
    } catch {
      setSession(null);
    }
  }, []);

  const finish = (outcome: 'succeeded' | 'failed' | 'cancelled') => {
    resolveMockSession(window.localStorage, id.current, outcome, outcome === 'failed' ? t.hostedPay.failReason : undefined);
    setDone(true);
    // Gerçek sağlayıcıdaki "geri dönüş adresi"nin karşılığı
    window.parent.postMessage({ type: PAYMENT_RETURN_MESSAGE, checkoutId: id.current }, window.location.origin);
  };

  return (
    <main className="min-h-dvh bg-[#f4f6fb] p-4 font-sans text-[#1d2433]">
      <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-[#d5dbe8] bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h1 className="m-0 text-base font-bold">🔐 {t.hostedPay.title}</h1>
          <span className="rounded-full bg-[#1d2433] px-2 py-0.5 text-xs font-bold text-white">{t.hostedPay.badge}</span>
        </div>
        {session === undefined ? null : session === null || done ? (
          <p role="status" className="m-0 text-sm font-bold">
            {done ? t.hostedPay.done : t.hostedPay.notFound}
          </p>
        ) : (
          <>
            <dl className="m-0 space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[#4a5468]">{t.hostedPay.amount}</dt>
                <dd className="m-0 text-lg font-extrabold tabular-nums">{t.common.currency(session.amount)}</dd>
              </div>
              <div>
                <dt className="text-[#4a5468]">{t.hostedPay.description}</dt>
                <dd className="m-0 font-semibold">{session.description}</dd>
              </div>
            </dl>
            <p className="m-0 rounded-xl bg-[#eef2fb] p-3 text-xs text-[#2c3650]">{t.hostedPay.note}</p>
            <div className="grid gap-2">
              <button type="button" className={accentBtn} onClick={() => finish('succeeded')}>
                {t.hostedPay.approve}
              </button>
              <button type="button" className={ghostBtn} onClick={() => finish('failed')}>
                {t.hostedPay.fail}
              </button>
              <button type="button" className={ghostBtn} onClick={() => finish('cancelled')}>
                {t.hostedPay.cancel}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
