// The project of a project page, read in the viewer's scope (404 outside it, Norma § 6), and its header: breadcrumb
// « Project › #026 · HLT-026 », the project switcher right of the title, the Keystone name under it, and the project's pages as
// tabs under the header (Norma 3.4, COQUE.md § 2 quater: the sidebar has a single « Project » icon).
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ObjectTabs } from '@norma/charte/ds/RailNav';
import { PageHeader } from '@/components/app/shell/page-header';
import { objectTabGroups, type ScreenId } from '@/config/screens';
import { projectLabel } from '@/domain/vocab';
import { projectInScope, projectsInScope, type ProjectRow } from '@/server/dal/projects';
import { getI18n, getViewer } from '@/server/session';
import { ProjectSwitcher } from './project-switcher';

export async function projectOrNotFound(code: string): Promise<ProjectRow> {
  const viewer = await getViewer();
  const p = await projectInScope(viewer, decodeURIComponent(code));
  if (!p) notFound();
  return p;
}

export async function ProjectHeader({ project, screen, path, primary, actions }: { project: ProjectRow; screen: ScreenId; path: string; primary?: ReactNode; actions?: ReactNode }) {
  const [{ t }, viewer] = await Promise.all([getI18n(), getViewer()]);
  const all = await projectsInScope(viewer);
  return (
    <PageHeader
      screen={screen}
      crumbs={['Project']}
      crumbData={projectLabel(project)}
      primary={primary}
      actions={actions}
      subtitle={`${project.name}${project.client ? ` · ${project.client}` : ''}`}
      titleAside={<ProjectSwitcher current={project.code} path={path} options={all.map((p) => ({ value: p.code, label: `${projectLabel(p)} — ${p.name}` }))} label={t('Project')} />}
      toolbar={
        <ObjectTabs
          label={t('Project pages')}
          groups={objectTabGroups('project', viewer.roles, project.code).map((g) => ({ label: t(g.label), pages: g.pages.map((p) => ({ href: p.href, label: t(p.label) })) }))}
        />
      }
    />
  );
}
