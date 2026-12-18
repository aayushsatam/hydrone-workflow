'use client';

import { Toaster } from 'sonner';

/**
 * Notifications slide in at the bottom right, with a line showing the time left.
 * The animation and the line are in globals.css under `.app-toast`.
 */
export function ThemedToaster() {
  return (
    <Toaster
      position="bottom-right"
      theme="light"
      duration={6000}
      visibleToasts={4}
      expand
      closeButton
      gap={8}
      style={{ '--width': '330px' }}
      offset={16}
      toastOptions={{
        classNames: {
          toast:
            'app-toast !gap-2.5 !rounded-xl !p-3 !border !border-edge !border-l-4 !border-l-ocean-cyan !bg-popover !text-foreground !shadow-xl !shadow-black/30',
          title: '!text-base !leading-5 !font-semibold',
          description: '!text-[0.9375rem] !leading-5 !text-foreground/85',
          actionButton:
            '!h-8 !px-3 !text-sm !rounded-lg !bg-ocean-cyan !font-semibold !text-primary-foreground',
          closeButton: '!border-edge !bg-popover !text-foreground',
        },
      }}
    />
  );
}
