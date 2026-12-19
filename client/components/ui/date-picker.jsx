'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const pad = (n) => String(n).padStart(2, '0');
const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const sameDay = (a, b) => a && b && toIso(a) === toIso(b);

function parse(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value ?? '');
  if (!m) return null;
  const date = new Date(+m[1], +m[2] - 1, +m[3]);
  return { date, hour: m[4] ? +m[4] : 9, minute: m[5] ? +m[5] : 0 };
}

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);

const SHOW_DATE = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const SPOKEN = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' });

/** The 42 days shown for a month, Monday first. */
function gridFor(view) {
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - offset));
}

const HOURS = Array.from({ length: 24 }, (_, h) => pad(h));
const minuteChoices = (current) => {
  const steps = Array.from({ length: 12 }, (_, i) => pad(i * 5));
  return steps.includes(pad(current)) ? steps : [...steps, pad(current)].sort();
};

/**
 * A themed date (or date and time) picker. It writes `YYYY-MM-DD` (or
 * `YYYY-MM-DDTHH:mm`) into a real form field, so forms read it like a normal input.
 */
export function DatePicker({
  id,
  name,
  defaultValue = '',
  min,
  required = false,
  withTime = false,
  className,
}) {
  const [value, setValue] = useState(defaultValue ?? '');
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(
    () => parse(defaultValue)?.date ?? parse(min)?.date ?? new Date(),
  );
  const [mode, setMode] = useState('days'); // days | months
  const [dir, setDir] = useState(1);
  const [cursor, setCursor] = useState(null);
  const inputRef = useRef(null);
  const gridRef = useRef(null);

  const parsed = parse(value);
  const minDate = parse(min)?.date ?? null;
  const today = useMemo(() => new Date(), []);
  const disabled = useCallback(
    (d) => Boolean(minDate && toIso(d) < toIso(minDate)),
    [minDate],
  );

  // A form reset puts the starting value back.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return undefined;
    const reset = () => setValue(defaultValue ?? '');
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [defaultValue]);

  const write = (date, hour = parsed?.hour ?? 9, minute = parsed?.minute ?? 0) => {
    setValue(withTime ? `${toIso(date)}T${pad(hour)}:${pad(minute)}` : toIso(date));
  };

  function pick(date) {
    if (disabled(date)) return;
    write(date);
    setView(date);
    if (!withTime) setOpen(false);
  }

  function go(delta) {
    setDir(delta);
    setView((v) => addMonths(v, delta));
  }

  function onOpenChange(next) {
    setOpen(next);
    if (next) {
      const start = parsed?.date ?? minDate ?? today;
      setView(start);
      setCursor(start);
      setMode('days');
    }
  }

  // Keep keyboard focus on the day the cursor is on.
  useEffect(() => {
    if (!open || mode !== 'days' || !cursor) return;
    gridRef.current?.querySelector(`[data-date="${toIso(cursor)}"]`)?.focus();
  }, [cursor, open, mode, view]);

  function onKeyDown(event) {
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in moves) {
      event.preventDefault();
      const next = addDays(cursor ?? view, moves[event.key]);
      setCursor(next);
      if (next.getMonth() !== view.getMonth()) setView(next);
    } else if (event.key === 'PageDown' || event.key === 'PageUp') {
      event.preventDefault();
      const delta = event.key === 'PageDown' ? 1 : -1;
      const base = cursor ?? view;
      const next = new Date(base.getFullYear(), base.getMonth() + delta, base.getDate());
      setCursor(next);
      setDir(delta);
      setView(next);
    }
  }

  const label = parsed
    ? withTime
      ? `${SHOW_DATE.format(parsed.date)}, ${pad(parsed.hour)}:${pad(parsed.minute)}`
      : SHOW_DATE.format(parsed.date)
    : null;
  const cells = gridFor(view);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <div className="relative">
        {/* The real form field: carries the value and the "required" check. */}
        <input
          ref={inputRef}
          name={name}
          value={value}
          onChange={() => {}}
          required={required}
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
        />
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            data-date-trigger
            className={cn(
              'group flex h-10 w-full items-center gap-3 rounded-xl border border-input bg-surface-input px-3 text-left text-base transition outline-none hover:border-edge focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-brand-3/20 data-[state=open]:border-brand-4/60 data-[state=open]:ring-4 data-[state=open]:ring-brand-3/20',
              className,
            )}
          >
            <CalendarDays className="size-[18px] shrink-0 text-brand-4 transition-colors group-hover:text-brand-5" />
            <span className={cn('flex-1 truncate', !label && 'text-muted-foreground')}>
              {label ?? (withTime ? 'Pick a date and time' : 'Pick a date')}
            </span>
          </button>
        </PopoverTrigger>
      </div>

      <PopoverContent className="w-[256px] p-3" onKeyDown={onKeyDown}>
        {/* Header */}
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'days' ? 'months' : 'days'))}
            className="rounded-lg px-2 py-1 text-sm font-semibold transition hover:bg-hover"
          >
            {MONTHS[view.getMonth()]} {view.getFullYear()}
            <span className="ml-1.5 text-brand-5">{mode === 'days' ? '▾' : '▴'}</span>
          </button>
          <div className="flex gap-1">
            <button
              type="button"
              aria-label={mode === 'days' ? 'Previous month' : 'Previous year'}
              onClick={() =>
                mode === 'days'
                  ? go(-1)
                  : setView((v) => new Date(v.getFullYear() - 1, v.getMonth(), 1))
              }
              className="grid size-7 place-items-center rounded-lg text-brand-6 transition hover:bg-hover hover:text-foreground active:scale-90"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label={mode === 'days' ? 'Next month' : 'Next year'}
              onClick={() =>
                mode === 'days'
                  ? go(1)
                  : setView((v) => new Date(v.getFullYear() + 1, v.getMonth(), 1))
              }
              className="grid size-7 place-items-center rounded-lg text-brand-6 transition hover:bg-hover hover:text-foreground active:scale-90"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>

        {mode === 'months' ? (
          <div className="grid grid-cols-3 gap-1.5 animate-in duration-200 fade-in zoom-in-95">
            {MONTHS.map((name, i) => {
              const current = i === view.getMonth();
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setView(new Date(view.getFullYear(), i, 1));
                    setMode('days');
                  }}
                  className={cn(
                    'h-9 rounded-lg text-sm font-medium transition hover:bg-hover',
                    current && 'bg-ocean-cyan font-bold text-primary-foreground',
                  )}
                >
                  {name.slice(0, 3)}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <div className="mb-0.5 grid grid-cols-7 text-center">
              {WEEKDAYS.map((d) => (
                <span
                  key={d}
                  className="py-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase"
                >
                  {d}
                </span>
              ))}
            </div>
            <div
              key={`${view.getFullYear()}-${view.getMonth()}`}
              ref={gridRef}
              role="grid"
              className={cn(
                'grid grid-cols-7 gap-y-0.5 animate-in duration-300 fade-in',
                dir > 0 ? 'slide-in-from-right-3' : 'slide-in-from-left-3',
              )}
            >
              {cells.map((d) => {
                const outside = d.getMonth() !== view.getMonth();
                const selected = sameDay(d, parsed?.date);
                const isToday = sameDay(d, today);
                const off = disabled(d);
                const focused = cursor && sameDay(d, cursor);
                return (
                  <button
                    key={toIso(d)}
                    type="button"
                    data-date={toIso(d)}
                    role="gridcell"
                    aria-selected={selected}
                    aria-label={SPOKEN.format(d)}
                    disabled={off}
                    tabIndex={focused ? 0 : -1}
                    onClick={() => pick(d)}
                    onFocus={() => setCursor(d)}
                    className={cn(
                      'mx-auto grid size-8 place-items-center rounded-lg text-xs font-medium transition-all duration-150 outline-none',
                      'hover:bg-hover focus-visible:ring-2 focus-visible:ring-brand-5',
                      outside && 'text-brand-6/45',
                      isToday && !selected && 'text-brand-5 ring-1 ring-brand-5/60',
                      selected &&
                        'bg-ocean-cyan font-bold text-primary-foreground hover:bg-ocean-cyan',
                      off &&
                        'pointer-events-none text-brand-6/35 line-through decoration-slate-600/60',
                    )}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Time */}
        {withTime && (
          <div className="mt-2 flex items-center gap-1.5 border-t border-line pt-2">
            <Clock className="size-[18px] text-brand-4" />
            <Select
              value={pad(parsed?.hour ?? 9)}
              onValueChange={(h) => write(parsed?.date ?? view, +h)}
            >
              <SelectTrigger className="h-8 w-[68px]" aria-label="Hour">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-44">
                {HOURS.map((h) => (
                  <SelectItem key={h} value={h}>
                    {h}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="font-bold text-brand-6">:</span>
            <Select
              value={pad(parsed?.minute ?? 0)}
              onValueChange={(m) => write(parsed?.date ?? view, parsed?.hour ?? 9, +m)}
            >
              <SelectTrigger className="h-8 w-[68px]" aria-label="Minute">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-44">
                {minuteChoices(parsed?.minute ?? 0).map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="ml-auto text-xs text-muted-foreground">24-hour</span>
          </div>
        )}

        {/* Footer */}
        <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
          <button
            type="button"
            disabled={disabled(today)}
            onClick={() => {
              pick(today);
              if (withTime) setView(today);
            }}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-5 transition hover:bg-brand-3/20 disabled:pointer-events-none disabled:opacity-40"
          >
            Today
          </button>
          {withTime ? (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-ocean-cyan px-3 py-1 text-xs font-semibold text-primary-foreground transition hover:brightness-110 active:scale-95"
            >
              Done
            </button>
          ) : (
            !required &&
            value && (
              <button
                type="button"
                onClick={() => {
                  setValue('');
                  setOpen(false);
                }}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-brand-6 transition hover:bg-hover hover:text-foreground"
              >
                <X className="size-4" /> Clear
              </button>
            )
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
