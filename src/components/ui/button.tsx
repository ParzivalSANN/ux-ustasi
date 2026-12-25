'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium',
    'rounded-full border text-sm font-semibold transition-all duration-150 active:scale-[0.97]',
    'min-h-[44px] px-3.5 py-2',
    'disabled:opacity-45 disabled:pointer-events-none',
  ].join(' '),
  {
    variants: {
      variant: {
        primary:
          'border-[#b5532f] bg-[#b5532f] text-white shadow-[0_6px_16px_-8px_rgba(181,83,47,0.8)] hover:bg-[#9a4527] hover:-translate-y-px',
        outline:
          'border-[#e5d7c4] bg-white text-[#1f1a17] hover:border-[#d97757] hover:bg-[#fff8ef]',
        subtle:
          'border-transparent bg-transparent text-[#6f655c] hover:bg-[#f7efe4] hover:text-[#1f1a17]',
        warning:
          'border-[#fda4af] bg-[#fff1f2] text-[#be123c] hover:bg-[#ffe4e6]',
      },
      size: {
        default: 'min-h-[44px] px-5 py-2 text-sm',
        compact: 'min-h-[44px] sm:min-h-[36px] px-4 py-1.5 text-sm',
      },
    },
    defaultVariants: {
      variant: 'outline',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = 'button', ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
