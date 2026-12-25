'use client';

import * as React from 'react';

import { SPRITE_FRAMES } from '@/lib/patili/config';

/**
 * Pasif düğme: opaklıkla silikleştirmek yerine kesik kenarlı açık zemin + koyu metin.
 * Kontrast: #4f3f30 / #efe7dc ≈ 8.4:1, koyu temada #d9cbb9 / #2b241f ≈ 9:1 (WCAG AA ≥ 4.5).
 */
const disabled =
  'disabled:cursor-not-allowed disabled:border disabled:border-dashed disabled:border-[#a8957c] disabled:bg-[#efe7dc] disabled:text-[#4f3f30] disabled:shadow-none disabled:active:scale-100 dark:disabled:border-[#6b5d50] dark:disabled:bg-[#2b241f] dark:disabled:text-[#d9cbb9]';

export const btn = `min-h-[44px] whitespace-nowrap rounded-2xl px-4 font-bold transition-transform active:scale-95 ${disabled}`;
export const accentBtn = `${btn} bg-[#FF7A1A] text-[#2b2118] hover:bg-[#ff8c3a]`;
export const ghostBtn = `${btn} border border-[#e6d9c6] bg-white text-[#2b2118] hover:border-[#b85a10] dark:border-[#4a4038] dark:bg-[#2b241f] dark:text-[#f5ede3]`;
/** Pasifliğin nedenini anlatan satır (düğmeye aria-describedby ile bağlanır). */
export const disabledReasonCls = 'text-xs font-semibold text-[#4f3f30] dark:text-[#d9cbb9]';

export function SpritePreview({ src, reduced }: { src: string | undefined; reduced: boolean }) {
  // 24 karelik yatay şerit; dönüş CSS steps() ile (azaltılmış harekette ilk kare)
  return (
    <span
      aria-hidden="true"
      className={`block h-12 w-12 bg-no-repeat ${reduced ? '' : 'patili-spin'}`}
      style={{ backgroundImage: src ? `url(${src})` : undefined, backgroundSize: `${SPRITE_FRAMES * 48}px 48px` }}
    />
  );
}
