'use client';

import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import Link from '@/components/link';
import { Loading, useLoad } from '@/components/shared';
import { Workflow } from '@/components/workflow';
import { api } from '@/lib/api';

// The flowchart of one project. The admin of the project edits; a team lead
// works on their own team's steps; everyone else views.
export default function ProjectWorkflow() {
  const { projectId } = useParams();
  const { data, error } = useLoad(() => api(`/projects/${projectId}`), [projectId]);
  if (!data) return <Loading error={error} />;
  const { project, myRole } = data;

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-3 px-4 pt-4 pb-1 sm:px-6 sm:pt-5 sm:pb-3">
        <Link
          href="/"
          aria-label="All projects"
          className="grid size-9 place-items-center rounded-full border border-line transition hover:bg-hover"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">
          {project.title}
        </h1>
      </header>
      <div className="min-h-0 flex-1">
        <Workflow
          projectId={projectId}
          project={project}
          canEdit={myRole === 'lead' && project.status !== 'completed'}
        />
      </div>
    </div>
  );
}
