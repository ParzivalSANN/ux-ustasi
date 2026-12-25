import type { Metadata } from 'next';
import { Fredoka, Nunito } from 'next/font/google';

import { PatiliApp } from '@/components/patili/PatiliApp';

const fredoka = Fredoka({ subsets: ['latin', 'latin-ext'], variable: '--font-fredoka', display: 'swap' });
const nunito = Nunito({ subsets: ['latin', 'latin-ext'], variable: '--font-nunito', display: 'swap' });

export const metadata: Metadata = {
  title: 'Patili Arsalar',
  description: 'Hayvanlara bağış temalı arsa köyü: bağışın, bahçene koyacağın bileşenlerin bütçesi.',
};

export default function PatiliArsalarPage() {
  return (
    <div className={`${fredoka.variable} ${nunito.variable}`}>
      <PatiliApp />
    </div>
  );
}
