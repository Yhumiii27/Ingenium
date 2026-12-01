// The project screens of delivery 4 (engineering pack, interfaces, CE technical file, design reviews): the project is read in the
// viewer's scope by the caller (404 outside it); each screen reads its object, its holder (Keystone's mirror until the
// switch-over, read only) and shows its main action in the page header. Server components.
import { can } from '@/domain/rights';
import { assessesCe, leadsCe } from '@/domain/ce';
import { INTERFACE_SIDES, addsInterface, writesInterface } from '@/domain/interfaces';
import { leadsReviews } from '@/domain/reviews';
import { CeScreen, OpenCeFileForm, SafetyStudiesCard } from '@/features/ce/views';
import { AddInterfaceForm, InterfacesScreen } from '@/features/interfaces/views';
import { HeldD4Banner, PackScreen, SetEquipmentTypeForm } from '@/features/pack/views';
import { PlanReviewForm, ReviewsScreen } from '@/features/reviews/views';
import { businessToday } from '@/server/clock';
import { getConfig } from '@/server/config';
import { projectCe, projectInterfaces, projectPack, reviewsOf } from '@/server/dal/delivery4';
import type { ProjectRow } from '@/server/dal/projects';
import { getDb } from '@/server/db/client';
import { teamOf } from '@/server/d4/team';
import { codexDocuments } from '@/server/integrations/codex/documents';
import { vigieStudies } from '@/server/integrations/vigie/studies';
import { getI18n, getViewer } from '@/server/session';
import { ProjectHeader } from './project';

const SWITCH = 'The administrator switches it over from « Activity and integrations » (dry run first).';

export async function PackPage({ project, path }: { project: ProjectRow; path: string }) {
  const [{ t, lang }, viewer, db] = await Promise.all([getI18n(), getViewer(), getDb()]);
  const pack = await projectPack(db, project.code);
  const codex = await codexDocuments(db, pack.pieces.map((x) => x.number), getConfig().connectors.codex);
  const lead = pack.held && can(viewer.roles, 'validate_parts');
  return (
    <>
      <ProjectHeader project={project} screen="pack" path={path}
        primary={lead && pack.templates.length ? <SetEquipmentTypeForm t={t} project={project.code} types={pack.templates.map((x) => x.machineType)} variant="primary" /> : undefined} />
      <HeldD4Banner t={t} lang={lang} held={pack.held} switchedAt={pack.switchedAt} object={SWITCH} />
      <PackScreen t={t} code={project.code} pack={pack} codex={codex.docs} lead={lead} />
    </>
  );
}

export async function InterfacesPage({ project, path }: { project: ProjectRow; path: string }) {
  const [{ t, lang }, viewer, db, today] = await Promise.all([getI18n(), getViewer(), getDb(), businessToday()]);
  const [data, team] = await Promise.all([projectInterfaces(db, project.code), teamOf(db, project.code)]);
  const actor = { roles: viewer.roles, disciplines: project.myDisciplines };
  const sides = INTERFACE_SIDES.filter((s) => writesInterface(actor, s));
  return (
    <>
      <ProjectHeader project={project} screen="interfaces" path={path}
        primary={data.held && addsInterface(actor) && sides.length ? <AddInterfaceForm t={t} project={project.code} team={team} sides={sides} variant="primary" /> : undefined} />
      <HeldD4Banner t={t} lang={lang} held={data.held} switchedAt={data.switchedAt} object={SWITCH} />
      <InterfacesScreen t={t} lang={lang} rows={data.rows} code={project.code} actor={actor} team={team} held={data.held} today={today} />
    </>
  );
}

export async function CePage({ project, path }: { project: ProjectRow; path: string }) {
  const [{ t, lang }, viewer, db, today] = await Promise.all([getI18n(), getViewer(), getDb(), businessToday()]);
  const [ce, pack, studies] = await Promise.all([projectCe(db, project.code), projectPack(db, project.code), vigieStudies(db, [project.code], getConfig().connectors.vigie, today)]);
  const actor = { roles: viewer.roles, disciplines: project.myDisciplines };
  const lead = ce.held && leadsCe(actor);
  const free = pack.equipments.map((e) => e.equipmentRef).filter((e) => !ce.files.some((f) => f.equipmentRef === e));
  return (
    <>
      <ProjectHeader project={project} screen="ceFile" path={path} primary={lead ? <OpenCeFileForm t={t} project={project.code} equipments={free} variant="primary" /> : undefined} />
      {!ce.held
        ? <HeldD4Banner t={t} lang={lang} held={false} switchedAt={null} object="ING-11: the CE file leaves Keystone once Ingenium’s is ready, without delaying anything before 20 Jan 2027." />
        : <HeldD4Banner t={t} lang={lang} held switchedAt={ce.switchedAt} object="" />}
      <CeScreen t={t} lang={lang} files={ce.files} requirements={ce.requirements} code={project.code} held={ce.held} lead={lead} assesses={assessesCe(actor)} />
      <SafetyStudiesCard t={t} lang={lang} source={studies.source} studies={studies.studies} />
    </>
  );
}

export async function ReviewsPage({ project, path }: { project: ProjectRow; path: string }) {
  const [{ t, lang }, viewer, db, today] = await Promise.all([getI18n(), getViewer(), getDb(), businessToday()]);
  const [reviews, team] = await Promise.all([reviewsOf(db, [project.code]), teamOf(db, project.code)]);
  const actor = { roles: viewer.roles, disciplines: project.myDisciplines, email: viewer.email };
  return (
    <>
      <ProjectHeader project={project} screen="reviews" path={path}
        primary={leadsReviews(actor) && team.length ? <PlanReviewForm t={t} project={project.code} team={team} today={today} variant="primary" /> : undefined} />
      <ReviewsScreen t={t} lang={lang} reviews={reviews.get(project.code) ?? []} code={project.code} actor={actor} team={team} today={today} />
    </>
  );
}
