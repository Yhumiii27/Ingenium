// Sidebar model (pure): the common block (Norma's base-nav, norma/charte/COQUE.md § 2 bis) then the one-level bar of Norma 3.4
// (§ 2 quater): the « Project » entry (one icon opening the summary of the current project — the one of the page, else the last
// one opened, else the first of the viewer's scope; left out without a project in scope; its pages are the tabs of the project
// pages) and one icon per section (Administration). The technical reference has no section: the common block's entry opens
// /reference, whose pages are tabs. Every page the viewer may open stays in `pages`, for the ⌘K page search.
import type { RoleKey } from '@/config/roles';
import { SCREENS, SECTION_LABEL, canSee, matchScreen, screenHref, type ScreenId, type Section } from '@/config/screens';
import { baseNav, type BaseNavItem } from '@norma/charte/ds/base-nav';

export interface NavEntry {
  id: ScreenId;
  label: string;
  href: string;
  active: boolean;
  count?: number;
}

export interface NavSection {
  key: Exclude<Section, 'base'>;
  label: string;
  entries: NavEntry[];
  active: boolean;
  /** Context line (the current project), typed data shown as is. */
  context?: string;
}

export interface NavInput {
  roles: readonly RoleKey[];
  pathname: string;
  /** Current project (code and label), null when none is in scope. */
  project: { code: string; label: string } | null;
  /** Badges of the common block (open tasks and approvals of the person in the whole suite). */
  counts?: { tasks?: number; approvals?: number };
}

export interface Nav {
  base: BaseNavItem[];
  /** Every section the viewer sees, with its pages (for the ⌘K page search). */
  sections: NavSection[];
  /** The « Project » entry of the bar (summary of the current project), null without a project in scope. */
  project: (NavEntry & { context: string }) | null;
  /** The sections shown as one icon each in the bar (after the project entry). */
  rail: NavSection[];
}

export function buildNav({ roles, pathname, project, counts = {} }: NavInput): Nav {
  const active = matchScreen(pathname)?.id ?? null;
  const base = baseNav('ingenium', { counts });
  const sections: NavSection[] = [];
  for (const key of ['project', 'reference', 'admin'] as const) {
    if (key === 'project' && !project) continue;
    const entries = SCREENS.filter((s) => s.section === key && canSee(roles, s.id)).map((s) => ({
      id: s.id,
      label: s.title,
      href: s.path.includes('[code]') ? screenHref(s.id, { code: project!.code }) : s.path,
      active: s.id === active,
    }));
    if (entries.length)
      sections.push({ key, label: SECTION_LABEL[key], entries, active: entries.some((e) => e.active), ...(key === 'project' ? { context: project!.label } : {}) });
  }
  const proj = sections.find((s) => s.key === 'project');
  return {
    base,
    sections,
    project: proj && project
      ? { id: 'projectSummary', label: SECTION_LABEL.project, href: screenHref('projectSummary', { code: project.code }), active: proj.active, context: project.label }
      : null,
    rail: sections.filter((s) => s.key === 'admin'),
  };
}

/** Rows of the bar for `railProblem` (COQUE.md § 2 quater): the common block, the project entry and the section icons. */
export function railShape(nav: Nav): { base: number; sections: number; selectors: number } {
  return { base: nav.base.length, sections: (nav.project ? 1 : 0) + nav.rail.length, selectors: 0 };
}
