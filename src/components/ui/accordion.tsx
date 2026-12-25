'use client';

import * as React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';

import { cn } from '@/lib/utils';

export const Accordion = AccordionPrimitive.Root;

export const AccordionItem = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>
>(({ className, ...props }, ref) => (
  <AccordionPrimitive.Item
    ref={ref}
    className={cn('border-b border-[#e5d7c4] last:border-b-0', className)}
    {...props}
  />
));
AccordionItem.displayName = 'AccordionItem';

export const AccordionTrigger = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Header className="m-0 flex">
    <AccordionPrimitive.Trigger
      ref={ref}
      className={cn(
        'group flex min-h-[44px] flex-1 items-center justify-between gap-3 py-3 text-left text-sm font-semibold text-[#1f1a17] transition-colors hover:bg-[#f7efe4]/60 px-2',
        className,
      )}
      {...props}
    >
      <span className="min-w-0 break-words">{children}</span>
      <span
        aria-hidden="true"
        className="font-tech-mono shrink-0 text-xs text-[#6f655c] group-data-[state=open]:hidden"
      >
        [+]
      </span>
      <span
        aria-hidden="true"
        className="font-tech-mono hidden shrink-0 text-xs text-[#1f1a17] group-data-[state=open]:inline"
      >
        [-]
      </span>
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
));
AccordionTrigger.displayName = AccordionPrimitive.Trigger.displayName;

export const AccordionContent = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Content
    ref={ref}
    className={cn(
      'overflow-hidden px-2 pb-3 text-sm text-[#6f655c]',
      className,
    )}
    {...props}
  >
    <div className="pt-1">{children}</div>
  </AccordionPrimitive.Content>
));
AccordionContent.displayName = AccordionPrimitive.Content.displayName;
