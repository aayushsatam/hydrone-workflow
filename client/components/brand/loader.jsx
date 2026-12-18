'use client';

import { LogoMark } from '@/components/brand/logo';
import { cn } from '@/lib/utils';

/**
 * The branded loading screen: the drone hovers with spinning rotors over a soft
 * glow, and a light sweeps along a progress line.
 * `overlay` covers the page at once (used right after signing in). Otherwise it
 * waits a moment before appearing, so very quick loads never flash it.
 */
export function BrandLoader({ message = 'Loading your workspace', overlay = false }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={message}
      className={cn(
        'relative grid place-items-center overflow-hidden bg-background text-foreground',
        overlay ? 'fixed inset-0 z-[100] animate-in duration-300 fade-in' : 'min-h-dvh',
      )}
      style={
        overlay ? undefined : { animation: 'fade-in-late 0.45s ease-out 0.18s both' }
      }
    >
      <div className="relative flex flex-col items-center">
        {/* Drone with pulsing rings */}
        <div className="relative grid size-40 place-items-center">
          <span
            className="absolute size-24 rounded-full border border-brand-4/40"
            style={{ animation: 'ping-soft 2.2s ease-out infinite' }}
          />
          <span
            className="absolute size-24 rounded-full border border-brand-5/30"
            style={{ animation: 'ping-soft 2.2s ease-out 1.1s infinite' }}
          />
          <LogoMark
            animated
            className="relative size-24 drop-shadow-md shadow-black/15"
          />
        </div>

        <p
          className="mt-4 text-2xl font-bold tracking-tight"
          style={{ animation: 'rise-in 0.7s cubic-bezier(0.2,0.7,0.2,1) 0.1s both' }}
        >
          Hydrone Workflow
        </p>

        {/* Sweeping progress line */}
        <div className="mt-6 h-1 w-56 overflow-hidden rounded-full bg-hover">
          <div
            className="h-full w-1/3 rounded-full bg-gradient-to-r from-transparent via-brand-4 to-brand-6"
            style={{ animation: 'bar-sweep 1.3s cubic-bezier(0.4,0,0.2,1) infinite' }}
          />
        </div>

        <p
          className="mt-4 text-sm text-brand-6"
          style={{ animation: 'rise-in 0.7s cubic-bezier(0.2,0.7,0.2,1) 0.25s both' }}
        >
          {message}
        </p>
      </div>
    </div>
  );
}
