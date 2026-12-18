'use client';

import { ChevronRight, Workflow as FlowIcon } from 'lucide-react';
import Link from '@/components/link';
import { Loading, useLoad } from '@/components/shared';
import { formatDay } from '@/lib/labels';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

// Step one after signing in: pick a project. Its flowchart opens next.
export default function Projects() {
  const { user } = useAuth();
  const { data, error } = useLoad(() => api('/projects'), []);
  if (!data) return <Loading error={error} />;
  const { projects } = data;

  const first = (user.name || '').split(' ')[0];
  const daysLeft = (d) => Math.ceil((new Date(d) - Date.now()) / 86400000);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
      <div style={{ animation: 'rise-in 0.6s cubic-bezier(0.2,0.7,0.2,1) both' }}>
        <p className="text-sm font-medium tracking-wide text-primary">
          {first ? `Welcome back, ${first}` : 'Welcome back'}
        </p>
        <h1 className="font-[family-name:var(--font-display)] mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          Choose a project
        </h1>
        <p className="mt-2 text-muted-foreground">Its workflow flowchart opens next.</p>
      </div>

      {projects.length === 0 && (
        <p className="mt-8 rounded-3xl border border-line bg-white p-8 text-center text-muted-foreground">
          You are not on any project yet. Ask your admin to add you in the Project
          Tracker.
        </p>
      )}

      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {projects.map((p, i) => {
          const left = daysLeft(p.deadline);
          return (
            <li
              key={p._id}
              style={{
                animation: `rise-in 0.6s cubic-bezier(0.2,0.7,0.2,1) ${0.1 + i * 0.07}s both`,
              }}
            >
              <Link
                href={`/projects/${p._id}`}
                className="group relative flex items-center gap-4 overflow-hidden rounded-3xl border border-line bg-white p-5 shadow-[0_12px_30px_-22px_rgba(20,37,122,0.5)] transition duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_18px_40px_-22px_rgba(33,71,245,0.45)] active:scale-[0.99]"
              >
                <span className="relative grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <FlowIcon className="size-6" />
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold">
                    {p.title}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">
                    Deadline {formatDay(p.deadline)}
                  </span>
                  {Number.isFinite(left) && (
                    <span
                      className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        left < 0
                          ? 'bg-rose-100 text-rose-700'
                          : left <= 14
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-primary/10 text-primary'
                      }`}
                    >
                      {left < 0
                        ? `${-left} days overdue`
                        : left === 0
                          ? 'Due today'
                          : `${left} days left`}
                    </span>
                  )}
                </span>
                <ChevronRight className="relative size-5 shrink-0 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
