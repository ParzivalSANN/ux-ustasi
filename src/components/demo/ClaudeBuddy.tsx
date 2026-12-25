'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export interface ClaudeBuddyProps {
  size?: number;
  walking?: boolean;
  /** Sırtında taşıdığı bileşen kartının etiketi. */
  carrying?: string | null;
  /** Konuşma balonu metni. */
  say?: string | null;
  facing?: 1 | -1;
  mood?: 'happy' | 'worried';
  className?: string;
}

/** Küçük Claude maskotu: yürür, kart taşır, konuşur. Saf SVG + CSS animasyonu. */
export function ClaudeBuddy({
  size = 48,
  walking = false,
  carrying = null,
  say = null,
  facing = 1,
  mood = 'happy',
  className = '',
}: ClaudeBuddyProps) {
  return (
    <span
      className={`relative inline-flex flex-col items-center ${className}`}
      style={{ width: size }}
      aria-hidden="true"
    >
      {carrying ? (
        <span className="absolute bottom-[78%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl border-2 border-[#d97757] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1f1a17] shadow-[0_8px_18px_-8px_rgba(181,83,47,0.7)] rotate-[-4deg]">
          {carrying}
        </span>
      ) : null}

      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className={walking ? 'buddy-walking' : 'buddy-idle'}
        style={{ transform: `scaleX(${facing})`, overflow: 'visible' }}
      >
        <g className="buddy-leg-a">
          <rect x="22" y="50" width="6" height="11" rx="3" fill="#9a4527" />
        </g>
        <g className="buddy-leg-b">
          <rect x="36" y="50" width="6" height="11" rx="3" fill="#9a4527" />
        </g>
        <g className="buddy-body">
          {/* kollar: taşırken yukarıda */}
          {carrying ? (
            <>
              <rect x="6" y="14" width="6" height="18" rx="3" fill="#c4663f" transform="rotate(-12 9 30)" />
              <rect x="52" y="14" width="6" height="18" rx="3" fill="#c4663f" transform="rotate(12 55 30)" />
            </>
          ) : (
            <>
              <rect x="6" y="30" width="6" height="14" rx="3" fill="#c4663f" />
              <rect x="52" y="30" width="6" height="14" rx="3" fill="#c4663f" />
            </>
          )}
          <rect x="10" y="20" width="44" height="34" rx="16" fill="#d97757" />
          <ellipse cx="32" cy="46" rx="14" ry="5" fill="#e8946f" opacity="0.6" />
          {/* gözler */}
          <g className="buddy-eye">
            <circle cx="24" cy="34" r="4.2" fill="#1f1a17" />
            <circle cx="25.3" cy="32.6" r="1.3" fill="#fff" />
          </g>
          <g className="buddy-eye">
            <circle cx="40" cy="34" r="4.2" fill="#1f1a17" />
            <circle cx="41.3" cy="32.6" r="1.3" fill="#fff" />
          </g>
          <circle cx="18" cy="41" r="2.6" fill="#f3a183" />
          <circle cx="46" cy="41" r="2.6" fill="#f3a183" />
          {mood === 'happy' ? (
            <path d="M27 41 Q32 46 37 41" stroke="#1f1a17" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          ) : (
            <path d="M27 44 Q32 40 37 44" stroke="#1f1a17" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          )}
          {/* başındaki kıvılcım */}
          <line x1="32" y1="20" x2="32" y2="12" stroke="#9a4527" strokeWidth="2" />
          <g className="buddy-spark">
            <path d="M32 2 L34 8 L40 10 L34 12 L32 18 L30 12 L24 10 L30 8 Z" fill="#f2b84b" />
          </g>
        </g>
      </svg>

      <AnimatePresence mode="popLayout">
        {say ? (
          <motion.span
            key={say}
            initial={{ opacity: 0, scale: 0.8, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="absolute left-[110%] top-1 w-max max-w-[260px] rounded-2xl rounded-bl-sm border border-[#efe4d6] bg-white px-3 py-1.5 text-xs font-medium text-[#1f1a17] shadow-sm"
          >
            {say}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </span>
  );
}
