'use client';

import { ErrorNote } from '@/components/shared';
import { checkForm } from '@/lib/validate';
import { useEffect, useId, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Briefcase, Lock, Mail, Eye, EyeOff, Loader2, UserRound } from 'lucide-react';
import { BrandLoader } from '@/components/brand/loader';
import { Logo } from '@/components/brand/logo';
import { api } from '@/lib/api';
import { PORTALS } from '@/lib/portal';
import { cn } from '@/lib/utils';

const ROLES = [
  { key: 'boss', icon: Briefcase },
  { key: 'employee', icon: UserRound },
];
const DISPLAY = 'font-[family-name:var(--font-display)]';
const REMEMBER = 'tracker-last-section';
const isPortal = (value) => Object.hasOwn(PORTALS, value ?? '');

function Input({ trailing, icon: Icon, className, ...props }) {
  const id = useId();
  return (
    <label htmlFor={id} className="group relative block">
      {Icon && (
        <Icon className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-white/40 transition group-focus-within:text-[#9fb4ff]" />
      )}
      <input
        id={id}
        {...props}
        className={cn(
          'h-[52px] w-full rounded-full border border-white/10 bg-white/[0.06] pr-12 pl-11 text-[16px] lg:h-[48px] text-white backdrop-blur transition outline-none',
          'placeholder:text-white/40! hover:border-white/25 hover:bg-white/[0.09]',
          'focus:border-[#7d97ff] focus:bg-white/[0.12] focus:ring-4 focus:ring-[#2f6bff]/25',
          'autofill:shadow-[inset_0_0_0_100px_#0c1a66] autofill:[-webkit-text-fill-color:white]',
          className,
        )}
      />
      {trailing}
    </label>
  );
}

export function AuthPage() {
  const router = useRouter();
  const params = useSearchParams();
  const asParam = params.get('as');
  const [portal, setPortal] = useState(isPortal(asParam) ? asParam : 'boss');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);

  // Come back to the section the person used last time.
  useEffect(() => {
    if (isPortal(asParam)) return;
    const last = localStorage.getItem(REMEMBER);
    if (isPortal(last)) setPortal(last);
  }, [asParam]);

  function choose(key) {
    setPortal(key);
    setError('');
    localStorage.setItem(REMEMBER, key);
  }

  async function signIn(body) {
    setBusy(true);
    setError('');
    try {
      await api('/auth/login', { method: 'POST', body, portal });
      localStorage.setItem(REMEMBER, portal);
      // A short branded moment, then straight into the app, which shows the same
      // loader until its data arrives. So it feels like one continuous animation.
      setLeaving(true);
      await new Promise((resolve) => setTimeout(resolve, 650));
      router.replace(`/${portal}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const submit = (event) => {
    event.preventDefault();
    if (!checkForm(event.currentTarget)) return;
    signIn(Object.fromEntries(new FormData(event.currentTarget)));
  };

  const index = ROLES.findIndex((r) => r.key === portal);

  const bubbles = [
    ['left-[6%] top-[14%] size-10', 0, 9],
    ['left-[44%] top-[10%] size-6', 2, 11],
    ['left-[3%] top-[44%] size-16', 4, 13],
    ['left-[48%] top-[56%] size-8', 1, 10],
    ['left-[30%] top-[84%] size-12', 3, 12],
    ['left-[12%] top-[82%] size-5', 5, 8],
  ];
  const chips = [
    ['Plan', 'top-[20%] right-[8%]', '0s'],
    ['Track', 'top-[48%] right-[-2%]', '1.2s'],
    ['Deliver', 'bottom-[18%] right-[10%]', '2.4s'],
  ];
  const rise = (n) => ({
    animation: `rise-in 0.7s cubic-bezier(0.2,0.7,0.2,1) ${0.15 + n * 0.09}s both`,
  });

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#030820] text-white">
      {leaving && <BrandLoader overlay message="Signing you in" />}

      <div className="relative flex h-full w-full flex-col overflow-x-hidden overflow-y-auto lg:flex-row lg:overflow-hidden bg-[linear-gradient(135deg,#101a3d_0%,#0b1230_50%,#070b1c_100%)]">
        {/* Aurora glows behind the form */}
        <div
          className="pointer-events-none absolute top-[-20%] right-[-10%] size-[640px] rounded-full bg-[#2147f5]/15 blur-[120px]"
          style={{ animation: 'aurora 14s ease-in-out infinite' }}
        />
        <div
          className="pointer-events-none absolute right-[18%] bottom-[-25%] size-[520px] rounded-full bg-[#7a3ff2]/10 blur-[120px]"
          style={{ animation: 'aurora 18s ease-in-out infinite reverse' }}
        />
        <div className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgba(159,180,255,0.14)_1px,transparent_1px)] [background-size:26px_26px] [mask-image:radial-gradient(60%_70%_at_75%_50%,black,transparent)]" />

        {/* Phones: a light artwork header, with the form as a sheet rising over it */}
        <div className="relative z-0 h-[31dvh] max-h-[280px] min-h-[200px] shrink-0 overflow-hidden bg-[linear-gradient(160deg,#ffffff,#e3eaff_65%,#c3d1ff)] lg:hidden">
          <div className="absolute top-5 left-5 z-10" style={rise(0)}>
            <Logo
              markClassName="size-8"
              nameClassName={cn(DISPLAY, 'text-[17px] text-[#14257a]')}
            />
          </div>
          <p
            className={cn(
              DISPLAY,
              'absolute bottom-12 left-5 z-10 text-[1.35rem] leading-tight font-semibold tracking-tight text-[#14257a]',
            )}
            style={rise(1)}
          >
            Plan it. Track it.
            <br />
            <span className="bg-gradient-to-r from-[#2147f5] to-[#7aa2ff] bg-clip-text text-transparent">
              Deliver it.
            </span>
          </p>
          <span
            className="absolute top-[18%] left-[46%] size-5 rounded-full bg-[#2147f5]/10 shadow-[inset_0_2px_4px_rgba(255,255,255,0.9)]"
            style={{ animation: 'float-up 9s ease-in-out infinite' }}
          />
          <span
            className="absolute bottom-[26%] left-[40%] size-8 rounded-full bg-[#2147f5]/10 shadow-[inset_0_2px_4px_rgba(255,255,255,0.9)]"
            style={{ animation: 'float-up 11s ease-in-out 2s infinite' }}
          />
          <div
            className="absolute top-1/2 right-[-3%] aspect-square h-[78%] -translate-y-[58%]"
            style={{ animation: 'float-y 6s ease-in-out infinite' }}
          >
            <div
              className="absolute -inset-[8%] bg-[conic-gradient(from_0deg,#c9d6ff,#f4f7ff,#9fb4ff,#e3eaff,#c9d6ff)] opacity-80"
              style={{
                animation:
                  'blob-morph 12s ease-in-out infinite, spin-slow 40s linear infinite',
              }}
            />
            <div
              className="absolute inset-[6%] overflow-hidden bg-[#050a2e] shadow-[0_20px_40px_-12px_rgba(33,71,245,0.65),inset_0_0_0_2px_rgba(255,255,255,0.3)]"
              style={{ animation: 'blob-morph 10s ease-in-out infinite' }}
            >
              <img
                src="/hero-drone.jpg"
                alt=""
                draggable={false}
                decoding="async"
                className="h-full w-full scale-110 object-cover object-[20%_55%]"
              />
            </div>
          </div>
        </div>

        {/* Light panel with the curved edge */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-y-0 left-0 hidden h-full w-[66%] drop-shadow-[18px_0_40px_rgba(2,7,26,0.55)] lg:block"
        >
          <defs>
            <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.6" stopColor="#eef2ff" />
              <stop offset="1" stopColor="#d9e2ff" />
            </linearGradient>
          </defs>
          <path
            d="M0 0 H60 C 56 14 70 24 82 40 C 96 58 86 80 80 100 H0 Z"
            fill="url(#panel)"
          />
        </svg>

        <div className="relative hidden w-[66%] shrink-0 overflow-hidden lg:block">
          <div className="absolute top-[7%] left-[6%] z-10" style={rise(0)}>
            <Logo
              markClassName="size-10"
              nameClassName={cn(DISPLAY, 'text-xl text-[#14257a]')}
            />
          </div>

          {bubbles.map(([pos, delay, dur]) => (
            <span
              key={pos}
              className={cn(
                'absolute rounded-full bg-[#2147f5]/[0.08] shadow-[inset_0_2px_6px_rgba(255,255,255,0.9)]',
                pos,
              )}
              style={{ animation: `float-up ${dur}s ease-in-out ${delay}s infinite` }}
            />
          ))}

          {/* The artwork: a morphing blob with a slow halo, floating gently */}
          <div
            className="absolute top-[46%] left-[42%] aspect-square h-[58%] max-w-[78%] -translate-x-1/2 -translate-y-1/2"
            style={{ animation: 'float-y 7s ease-in-out infinite' }}
          >
            <div
              className="absolute -inset-[9%] bg-[conic-gradient(from_0deg,#c9d6ff,#f4f7ff,#9fb4ff,#e3eaff,#c9d6ff)] opacity-80 blur-[2px]"
              style={{
                animation:
                  'blob-morph 12s ease-in-out infinite, spin-slow 40s linear infinite',
              }}
            />
            <div
              className="absolute inset-0 bg-[#dbe3fb]"
              style={{ animation: 'blob-morph 9s ease-in-out infinite reverse' }}
            />
            <div
              className="absolute inset-[8%] overflow-hidden bg-[#050a2e] shadow-[0_30px_70px_-15px_rgba(33,71,245,0.65),inset_0_0_0_2px_rgba(255,255,255,0.25)]"
              style={{ animation: 'blob-morph 10s ease-in-out infinite' }}
            >
              <img
                src="/hero-drone.jpg"
                alt="A glowing low-poly drone"
                draggable={false}
                decoding="async"
                className="h-full w-full scale-110 object-cover object-[20%_55%]"
              />
              <div className="absolute inset-0 bg-[linear-gradient(160deg,rgba(255,255,255,0.18),transparent_40%)]" />
            </div>

            {chips.map(([label, pos, delay]) => (
              <span
                key={label}
                className={cn(
                  DISPLAY,
                  'absolute rounded-full border border-white/70 bg-white/70 px-4 py-1.5 text-[13px] font-semibold text-[#14257a] shadow-[0_10px_30px_-8px_rgba(33,71,245,0.5)] backdrop-blur',
                  pos,
                )}
                style={{ animation: `float-y 5s ease-in-out ${delay} infinite` }}
              >
                {label}
              </span>
            ))}
          </div>

          <p
            className={cn(
              DISPLAY,
              'absolute bottom-[13%] left-[6%] text-[1.6rem] leading-tight font-semibold tracking-tight text-[#14257a]',
            )}
            style={rise(5)}
          >
            Plan it. Track it.
            <br />
            <span className="bg-gradient-to-r from-[#2147f5] to-[#7aa2ff] bg-clip-text text-transparent">
              Deliver it.
            </span>
          </p>
          <p className="absolute bottom-[5%] left-[6%] text-[11px] text-[#14257a]/60">
            © 2026 Hydrone Workflow
          </p>
        </div>

        {/* Form side */}
        <section className="relative z-10 -mt-7 flex min-w-0 flex-1 flex-col justify-center rounded-t-[2rem] bg-[#101a3d] px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[0_-20px_50px_-20px_rgba(2,7,26,0.6)] sm:px-12 lg:mt-0 lg:overflow-y-auto lg:rounded-none lg:bg-transparent lg:py-10 lg:pr-14 lg:pl-4 lg:shadow-none">
          <div className="mx-auto w-full max-w-[390px]">
            <div style={rise(0)}>
              <h1
                className={cn(
                  DISPLAY,
                  'text-shimmer text-[2.8rem] leading-none font-semibold tracking-tight',
                )}
              >
                Login
              </h1>
              <p className="mt-2 text-[15px] text-white/55">
                Welcome back. Sign in to continue.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Section"
              className="relative mt-6 grid grid-cols-2 rounded-full border border-white/10 bg-white/[0.06] p-1 backdrop-blur"
              style={rise(1)}
            >
              <span
                className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-gradient-to-r from-[#2147f5] to-[#5f84ff] shadow-[0_6px_20px_-4px_rgba(47,107,255,0.8)] transition-transform duration-300 ease-out"
                style={{ transform: `translateX(${index * 100}%)` }}
              />
              {ROLES.map(({ key, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={portal === key}
                  onClick={() => choose(key)}
                  className={cn(
                    DISPLAY,
                    'relative z-10 flex h-11 items-center justify-center gap-2 rounded-full text-[14px] font-medium transition-colors',
                    portal === key ? 'text-white' : 'text-white/60 hover:text-white',
                  )}
                >
                  <Icon className="size-[16px]" />
                  {PORTALS[key].name}
                </button>
              ))}
            </div>

            <form key={portal} onSubmit={submit} noValidate className="mt-5 space-y-4">
              <div style={rise(2)}>
                <span className="mb-1.5 block pl-1 text-[14px] text-white/80">Email</span>
                <Input
                  name="email"
                  type="email"
                  icon={Mail}
                  placeholder="Enter your email"
                  autoComplete="email"
                  required
                />
              </div>
              <div style={rise(3)}>
                <span className="mb-1.5 block pl-1 text-[14px] text-white/80">
                  Password
                </span>
                <Input
                  name="password"
                  type={show ? 'text' : 'password'}
                  icon={Lock}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShow((v) => !v)}
                      aria-label={show ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
                    >
                      {show ? (
                        <EyeOff className="size-[18px]" />
                      ) : (
                        <Eye className="size-[18px]" />
                      )}
                    </button>
                  }
                />
              </div>

              <ErrorNote error={error} />

              <button
                type="submit"
                disabled={busy}
                style={rise(4)}
                className={cn(
                  DISPLAY,
                  'group relative mt-2 flex h-[54px] lg:h-[50px] w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-[#2147f5] via-[#3b62ff] to-[#6f8cff] text-[16px] font-medium text-white shadow-[0_14px_40px_-10px_rgba(47,107,255,0.95),inset_0_1px_0_rgba(255,255,255,0.35)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_50px_-10px_rgba(80,120,255,1)] active:translate-y-0 active:scale-[0.99] disabled:opacity-70',
                )}
              >
                <span className="pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-white/25 blur-md [animation:btn-shine_3.2s_ease-in-out_infinite]" />
                {busy ? (
                  <Loader2 className="relative size-5 animate-spin" />
                ) : (
                  <span className="relative">Login</span>
                )}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
