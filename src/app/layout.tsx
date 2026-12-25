import type { Metadata } from 'next';
import { Bricolage_Grotesque, IBM_Plex_Mono } from 'next/font/google';
import type { ReactNode } from 'react';

import './globals.css';

const ibmPlexSans = Bricolage_Grotesque({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-plex-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'UX Ustası | Sözleşme Tabanlı Arayüz ve İzleme Oynatıcısı',
  description:
    '16 temel bileşen kataloğu, deterministik denetleyici ve gerçek zamanlı NDJSON izleme oynatıcısı.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="tr"
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
