'use client';

import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';

import { cn } from '@/lib/utils';

export interface ProgressProps
  extends React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> {
  /** Görsel dolgu yüzdesi: her zaman [0, 100] aralığında kesilir. */
  value?: number;
  valueText?: string;
}

export const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  ProgressProps
>(({ className, value = 0, valueText, ...props }, ref) => {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));

  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={clamped}
      max={100}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      aria-valuetext={valueText}
      className={cn(
        'relative h-3.5 w-full overflow-hidden rounded-full border border-[#e5d7c4] bg-[#f7efe4]',
        className,
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className="h-full bg-[#1f1a17] transition-[width] duration-200"
        style={{ width: `${clamped}%` }}
      />
    </ProgressPrimitive.Root>
  );
});
Progress.displayName = ProgressPrimitive.Root.displayName;
