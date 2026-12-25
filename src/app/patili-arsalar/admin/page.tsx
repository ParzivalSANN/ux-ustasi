import type { Metadata } from 'next';
import { Fredoka, Nunito } from 'next/font/google';

import { AdminApp } from '@/components/patili/AdminApp';
import { t } from '@/lib/patili/i18n';

const fredoka = Fredoka({ subsets: ['latin', 'latin-ext'], variable: '--font-fredoka', display: 'swap' });
const nunito = Nunito({ subsets: ['latin', 'latin-ext'], variable: '--font-nunito', display: 'swap' });

export const metadata: Metadata = {
  title: 'Patili Arsalar · Yönetim',
  robots: { index: false },
};

export default function PatiliAdminPage() {
  return (
    <div className={`${fredoka.variable} ${nunito.variable} min-h-dvh bg-[#fffaf3] text-[#2b2118] dark:bg-[#1c1714] dark:text-[#f5ede3]`} style={{ fontFamily: 'var(--font-nunito)' }}>
      {/* Sunucuda çizilen başlık: ilk anlamlı boyama JS beklemez */}
      <div className="mx-auto max-w-3xl space-y-2 px-4 pb-4 pt-4 sm:px-8 sm:pt-8 [&:has(+*_nav)]:hidden">
        <h1 className="m-0 text-2xl font-bold" style={{ fontFamily: 'var(--font-fredoka)' }}>
          🐾 {t.admin.signInTitle}
        </h1>
        <p className="m-0 text-sm text-[#5b4a3a] dark:text-[#c9b8a4]">{t.admin.signInNote}</p>
      </div>
      <AdminApp />
    </div>
  );
}
