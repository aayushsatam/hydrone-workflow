'use client';

import { CircleAlert } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** A small "!" beside a heading or label; clicking it shows the tip. */
export function InfoTip({ children, label = 'Show tip', className }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className={cn(
            'inline-grid size-5 shrink-0 place-items-center rounded-full align-middle text-brand-5 transition hover:scale-110 hover:bg-ocean-cyan/15 data-[state=open]:bg-ocean-cyan/20',
            className,
          )}
        >
          <CircleAlert className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        className="w-auto max-w-72 border-l-2 border-ocean-cyan px-3 py-2 font-sans text-sm leading-5 font-normal tracking-normal text-foreground normal-case"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
