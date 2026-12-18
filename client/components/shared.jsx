'use client';

import { InfoTip } from '@/components/info-tip';
import { useCallback, useEffect, useId, useState } from 'react';
import { Check, CircleCheck, Clock, Info, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { LogoMark } from '@/components/brand/logo';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { checkForm } from '@/lib/validate';

const TONES = {
  good: 'bg-ocean-cyan/15 text-ice-1 ring-1 ring-ocean-cyan/35',
  warn: 'bg-hover text-ice-2 ring-1 ring-edge',
  bad: 'bg-bad text-bad-fg font-bold ring-1 ring-edge',
  info: 'bg-brand-4/20 text-brand-5 ring-1 ring-brand-4/45',
  neutral: 'bg-hover text-brand-6 ring-1 ring-edge',
};
const TONE_ICONS = { good: CircleCheck, warn: Clock, bad: TriangleAlert, info: Info };

export function Status({ label, tone = 'neutral' }) {
  const Icon = TONE_ICONS[tone];
  return (
    <Badge
      variant="secondary"
      className={cn('animate-in duration-500 fade-in zoom-in-95', TONES[tone])}
    >
      {Icon && <Icon className="size-3" />}
      {label}
    </Badge>
  );
}

/** A labelled input, textarea or (with `options`) dropdown. */
export function Field({ label, hint, multiline, options, placeholder, ...props }) {
  const id = useId();
  let control;
  if (options) {
    control = (
      <Select {...props}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map(([value, text]) => (
            <SelectItem key={value} value={value}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  } else if (props.type === 'date' || props.type === 'datetime-local') {
    // The browser's own calendar cannot be styled, so dates use ours.
    control = (
      <DatePicker
        id={id}
        name={props.name}
        defaultValue={props.defaultValue}
        min={props.min}
        required={props.required}
        withTime={props.type === 'datetime-local'}
      />
    );
  } else {
    const Control = multiline ? Textarea : Input;
    control = <Control id={id} placeholder={placeholder} {...props} />;
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        {hint && <InfoTip label={`About ${label}`}>{hint}</InfoTip>}
      </div>
      {control}
    </div>
  );
}

export function ErrorNote({ error, inline = false }) {
  useEffect(() => {
    if (error && !inline) {
      toast.error('That did not work', { id: error, description: error });
    }
  }, [error, inline]);
  if (!error || !inline) return null;
  return (
    <Alert variant="destructive">
      <AlertTitle>That did not work</AlertTitle>
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

/** A form that shows server errors, blocks double submits and confirms success. */
export function Form({
  onSubmit,
  submitLabel,
  success,
  children,
  reset = false,
  className = 'space-y-4',
  submitClassName,
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function handle(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!checkForm(form)) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(Object.fromEntries(new FormData(form)));
      if (success) toast.success(success);
      if (reset) form.reset();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={handle} className={className} noValidate>
      {children}
      <ErrorNote error={error} />
      <Button type="submit" disabled={busy} className={submitClassName}>
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </form>
  );
}

/** Runs a button action; failures appear as a message at the bottom. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (fn, success) => {
    setBusy(true);
    try {
      await fn();
      if (success) toast.success(success);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

/** A button that explains what will happen and asks before doing it. */
export function Confirm({ trigger, title, description, confirmLabel, onConfirm }) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Go back</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button onClick={onConfirm}>{confirmLabel}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A row of numbered stages showing where something is. */
export function Steps({ steps, current }) {
  return (
    <ol className="flex flex-wrap gap-x-6 gap-y-2">
      {steps.map((step, i) => (
        <li
          key={step}
          aria-current={i === current ? 'step' : undefined}
          className="flex items-center gap-2 text-sm"
        >
          <span
            className={cn(
              'flex size-6 items-center justify-center rounded-full border text-xs font-semibold',
              i < current && 'border-ocean-cyan bg-ocean-cyan text-primary-foreground',
              i === current && 'border-primary bg-primary text-primary-foreground',
              i > current && 'text-muted-foreground',
            )}
          >
            {i < current ? <Check className="size-3.5" aria-label="done" /> : i + 1}
          </span>
          <span className={i === current ? 'font-semibold' : 'text-muted-foreground'}>
            {step}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function NextStep({ children, action }) {
  return (
    <Alert className="border-brand-4/30 bg-brand-3/10">
      <AlertTitle>What happens now</AlertTitle>
      <AlertDescription className="text-brand-6">
        <p>{children}</p>
        {action && <div className="mt-3">{action}</div>}
      </AlertDescription>
    </Alert>
  );
}

export function Loading({ error }) {
  if (error) return <ErrorNote inline error={error} />;
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <div className="flex items-center gap-3 text-brand-6">
        <LogoMark animated className="size-10" />
        <span className="text-sm font-medium">Loading…</span>
      </div>
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function useLoad(loader, deps) {
  const [state, setState] = useState({ data: null, error: '' });
  // The caller lists the dependencies of `loader`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(loader, deps);
  const reload = useCallback(
    () =>
      load()
        .then((data) => setState({ data, error: '' }))
        .catch((err) => setState({ data: null, error: err.message })),
    [load],
  );
  useEffect(() => {
    reload();
  }, [reload]);
  return { ...state, reload };
}

export const splitLines = (text) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
