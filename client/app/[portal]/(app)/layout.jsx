'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { BrandLoader } from '@/components/brand/loader';
import { Logo } from '@/components/brand/logo';
import Link from '@/components/link';
import { usePortalRouter } from '@/components/link';
import { Loading } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { api, setScreenUser } from '@/lib/api';
import { AuthContext } from '@/lib/auth';
import { PORTALS, portalOf } from '@/lib/portal';

// Everything after sign-in: a slim top bar and the page. The server enforces access.
export default function AppLayout({ children }) {
  const router = usePortalRouter();
  const portal = portalOf(usePathname());
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/auth/me')
      .then((data) => {
        setScreenUser(data.user.id);
        setUser(data.user);
      })
      .catch((err) => {
        if ([401, 403].includes(err.status)) router.replace('/login');
        else setError('Cannot reach the server. Is it running?');
      });
  }, [router]);

  async function signOut() {
    await api('/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  if (!user) {
    return error ? (
      <main className="mx-auto max-w-3xl p-8">
        <Loading error={error} />
      </main>
    ) : (
      <BrandLoader message="Checking your sign-in" />
    );
  }

  const initial = (user.name || '?').trim().charAt(0).toUpperCase();
  const header = (
    <header className="relative z-10 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-white/80 px-4 backdrop-blur-xl sm:px-8">
      <Link href="/" aria-label="All projects">
        <Logo
          markClassName="size-9"
          nameClassName="font-[family-name:var(--font-display)] text-lg"
        />
      </Link>
      <div className="ml-auto flex items-center gap-3">
        <span className="flex items-center gap-2.5 rounded-full border border-line bg-white py-1 pr-4 pl-1 max-sm:hidden">
          <span className="grid size-8 place-items-center rounded-full bg-primary text-sm font-semibold text-white">
            {initial}
          </span>
          <span className="text-sm text-foreground/80">
            {user.name} · {PORTALS[portal]?.name}
          </span>
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={signOut}
          className="h-10 rounded-full px-4"
        >
          <LogOut /> Sign out
        </Button>
      </div>
    </header>
  );

  const shell = (children) => (
    <div className="backdrop flex h-dvh flex-col overflow-hidden">
      {header}
      {children}
    </div>
  );

  if (user.mustChangePassword) {
    return shell(
      <main className="relative mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl font-semibold">Choose your own password first</h1>
        <p className="mt-2 text-muted-foreground">
          You signed in with a temporary password. Open the Hydrone Project Tracker,
          choose a password of your own there, then come back.
        </p>
      </main>,
    );
  }

  return (
    <AuthContext.Provider value={{ user }}>
      {shell(<main className="relative min-h-0 flex-1 overflow-y-auto">{children}</main>)}
    </AuthContext.Provider>
  );
}
