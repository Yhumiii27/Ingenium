// The screens of a project: one per discipline (lot 2a, the register of the discipline), then the screens of later lots
// (P&ID, delivery 4's pack, interfaces, CE technical file and design reviews) and the BOM as a navigable placeholder until
// delivery 3 (docs/PLAN.md). The project
// is read in the viewer's scope: outside it, 404.
import { notFound } from 'next/navigation';
import { SCREEN_CONTENT } from '@/config/screen-content';
import { SCREENS } from '@/config/screens';
import { mayTake, writesDiscipline } from '@/domain/register';
import { isDiscipline } from '@/domain/vocab';
import { Placeholder } from '@/features/pages/placeholder';
import { CePage, InterfacesPage, PackPage, ReviewsPage } from '@/features/pages/delivery4-pages';
import { ProjectHeader, projectOrNotFound } from '@/features/pages/project';
import { AddDeliverableForm, AddInputForm, AddOutputForm, DepositDeliverableForm, RaiseCheckForm } from '@/features/register/forms';
import { codexDocuments } from '@/server/integrations/codex/documents';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { DisciplineRegister } from '@/features/register/views';
import { projectRegister } from '@/server/dal/register';
import { projectPid } from '@/server/dal/pid';
import { mapsTags, mayTakePidStep } from '@/domain/pid';
import { AddSheetForm, AddTagForm, ImportListForm } from '@/features/pid/forms';
import { PidScreen } from '@/features/pid/views';
import type { ProjectRow } from '@/server/dal/projects';
import { disciplineImports, importToolsOf } from '@/server/dal/imports';
import { StageListImportForm } from '@/features/imports/forms';
import { ListImports } from '@/features/imports/views';
import { getI18n, getViewer } from '@/server/session';
import { writesBom } from '@/domain/bom';
import { AddBomLineForm } from '@/features/bom/forms';
import { BomScreen } from '@/features/bom/views';
import { projectBom } from '@/server/dal/bom';
import { partsCatalogue } from '@/server/dal/parts';
import { WorkloadView } from '@/features/bom/workload';
import { workloadOf } from '@/server/integrations/keystone/workload';
import { businessToday } from '@/server/clock';

export default async function ProjectScreenPage({ params }: { params: Promise<{ code: string; screen: string }> }) {
  const { code, screen } = await params;
  const def = SCREENS.find((x) => x.section === 'project' && x.path === `/projects/[code]/${screen}`);
  if (!def) notFound();
  const p = await projectOrNotFound(code);
  if (def.id === 'pid') return <PidPage code={p.code} project={p} path={`/${screen}`} />;
  if (def.id === 'bom') return <BomPage code={p.code} project={p} path={`/${screen}`} />;
  if (def.id === 'workload') return <WorkloadPage code={p.code} project={p} path={`/${screen}`} />;
  // Delivery 4: engineering pack, interfaces, CE technical file, design reviews.
  if (def.id === 'pack') return <PackPage project={p} path={`/${screen}`} />;
  if (def.id === 'interfaces') return <InterfacesPage project={p} path={`/${screen}`} />;
  if (def.id === 'ceFile') return <CePage project={p} path={`/${screen}`} />;
  if (def.id === 'reviews') return <ReviewsPage project={p} path={`/${screen}`} />;
  if (!isDiscipline(def.id))
    return (
      <>
        <ProjectHeader project={p} screen={def.id} path={`/${screen}`} />
        <Placeholder delivery={def.delivery} lot={def.lot} items={SCREEN_CONTENT[def.id] ?? []} />
      </>
    );
  const discipline = def.id;
  const [{ t, lang }, viewer, reg] = await Promise.all([getI18n(), getViewer(), projectRegister(p.code)]);
  const actor = { roles: viewer.roles, disciplines: p.myDisciplines };
  const writes = reg.held && writesDiscipline(actor, discipline);
  const documents = reg.deliverables.map((d) => d.number);
  const codexMode = getConfig().connectors.codex;
  const db = await getDb();
  const [codex, tools, imports] = await Promise.all([
    codexDocuments(db, reg.deliverables.filter((d) => d.discipline === discipline).map((d) => d.number), codexMode),
    importToolsOf(db, { discipline }), disciplineImports(db, p.code, discipline),
  ]);
  const own = reg.deliverables.filter((d) => d.discipline === discipline && d.status !== 'obsolete');
  const imports$ = writes && tools.length > 0 && own.length > 0;
  return (
    <>
      <ProjectHeader
        project={p} screen={def.id} path={`/${screen}`}
        primary={writes ? <AddDeliverableForm t={t} project={p.code} disciplines={[discipline]} variant="primary" /> : undefined}
        actions={writes || (reg.held && mayTake(actor, 'lead', discipline)) ? (
          <>
            {imports$ && <StageListImportForm t={t} project={p.code} discipline={discipline} tools={tools} deliverables={own} />}
            {writes && codexMode !== 'off' && <DepositDeliverableForm t={t} project={p.code} disciplines={[discipline]} simulated={codexMode === 'simulation'} />}
            <AddInputForm t={t} project={p.code} disciplines={[discipline]} documents={documents} />
            <AddOutputForm t={t} project={p.code} disciplines={[discipline]} documents={documents.filter((n) => reg.deliverables.find((d) => d.number === n)?.discipline === discipline)} />
            <RaiseCheckForm t={t} project={p.code} rules={reg.rules} />
          </>
        ) : undefined}
      />
      <ListImports t={t} lang={lang} imports={imports} code={p.code} writes={writes} drafts={new Set(own.filter((d) => d.status === 'draft').map((d) => d.number))} />
      <DisciplineRegister t={t} lang={lang} reg={reg} code={p.code} discipline={discipline} actor={actor} codex={codex} />
    </>
  );
}

/** The P&ID validation of the project (lot 2b). */
async function PidPage({ code, project, path }: { code: string; project: ProjectRow; path: string }) {
  const [{ t, lang }, viewer, pid] = await Promise.all([getI18n(), getViewer(), projectPid(code)]);
  const actor = { roles: viewer.roles, disciplines: project.myDisciplines };
  const live = pid.sheets.filter((s) => s.status !== 'obsolete').map((s) => ({ id: s.id, number: s.number, revision: s.revision, latest: s.latestRevision }));
  const maps = pid.held && mapsTags(actor) && live.length > 0;
  return (
    <>
      <ProjectHeader
        project={project} screen="pid" path={path}
        primary={maps ? <ImportListForm t={t} project={code} sheets={live} variant="primary" /> : undefined}
        actions={pid.held && (maps || mayTakePidStep(actor, 'writer')) ? (
          <>
            {maps && <AddTagForm t={t} project={code} sheets={live} />}
            {mayTakePidStep(actor, 'writer') && <AddSheetForm t={t} project={code} />}
          </>
        ) : undefined}
      />
      <PidScreen t={t} lang={lang} pid={pid} code={code} actor={actor} />
    </>
  );
}

/** The engineering BOM of the project, one per equipment (delivery 3). */
async function BomPage({ code, project, path }: { code: string; project: ProjectRow; path: string }) {
  const [{ t, lang }, viewer, bom, catalogue] = await Promise.all([getI18n(), getViewer(), projectBom(code), partsCatalogue()]);
  const actor = { roles: viewer.roles, disciplines: project.myDisciplines };
  const writes = bom.held && writesBom(actor);
  return (
    <>
      <ProjectHeader
        project={project} screen="bom" path={path}
        primary={writes ? (
          <AddBomLineForm
            t={t} project={code} variant="primary" equipments={bom.equipments.some((e) => e.ref === null) ? bom.equipments : [...bom.equipments, { ref: null, label: null }]}
            parts={catalogue.parts.filter((x) => x.status !== 'obsolete').map((x) => ({ ref: x.ref, name: x.name }))}
          />
        ) : undefined}
      />
      <BomScreen t={t} lang={lang} bom={bom} code={code} actor={actor} />
    </>
  );
}

/** The workload of the project by discipline, read in Keystone (delivery 3, ING-17: read only). */
async function WorkloadPage({ code, project, path }: { code: string; project: ProjectRow; path: string }) {
  const [{ t, lang }, today] = await Promise.all([getI18n(), businessToday()]);
  const w = await workloadOf(await getDb(), code, getConfig().connectors.keystone, today);
  return (
    <>
      <ProjectHeader project={project} screen="workload" path={path} />
      <WorkloadView t={t} lang={lang} rows={w.rows} source={w.source} />
    </>
  );
}
