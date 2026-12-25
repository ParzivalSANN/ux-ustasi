import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold leading-tight',
  {
    variants: {
      variant: {
        neutral: 'border border-[#efe4d6] bg-[#f7efe4] text-[#6f655c]',
        solid: 'border border-[#047857] bg-[#ecfdf5] text-[#065f46]',
        dashed: 'border border-dashed border-[#d97757] bg-[#fff8ef] text-[#b5532f]',
        framed: 'border border-[#d97757] bg-white text-[#b5532f]',
        warning: 'border border-[#fda4af] bg-[#fff1f2] text-[#be123c]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
