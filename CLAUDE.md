@norma/REGLES.md

The line above imports the suite's common rules (Norma, versioned copy in `norma/`, `norma/VERSION`): they change in the
`Yhumiii27/Norma` repository only, never here (`node norma/outils/norma.mjs verifier` refuses a modified copy). The rules
below are Ingenium's own.

# Ingenium — instructions for Claude sessions

Ingenium is the tool of the **engineering teams** (process, mechanical, electrical, automation): what each discipline
expects from the others and at which revision, what it produces up to release, the consistency checks between
disciplines, the P&ID and its tags, the technical reference of parts and their structures, the engineering bill of
materials of each project, the drawings of the PDM vault, the completeness of the engineering pack and the machine
technical file. It is built by taking the engineering elements out of Keystone (owner, 27 Nov 2026).

## Where the project stands

- **Delivery 0 (framing) is done** (27 Nov 2026): `docs/spec/00`–`06`, `docs/DECISIONS.md` (decisions taken and open
  questions with their default answer), `docs/PLAN.md`, `docs/DEMANDES.md` (drafts to the other tools: nothing is sent
  without the owner's « validé »), `docs/DONNEES.md` (data expected, ING-D1 to ING-D5), `docs/ANALYSE-KEYSTONE.md`.
- **Delivery 1 (platform) is built** (27 Nov 2026, owner: « oui lance 1 »; `docs/DELIVERY-1.md`, `docs/SOCLE.md`): platform
  from Modulus (`0204c68` + `61048a8`), PostgreSQL only, schema `ingenium` (`src/server/db/schema/`: platform tables,
  `disciplines`, mirrors `project_mirror` / `team_mirror` written only by the Keystone connector, `sync_runs`), migrations
  `drizzle/` (audit trail append-only by trigger), sign-in through Clavis and roles read in `clavis.pub_acces`
  (`INGENIUM_ACCESS_FROM_CLAVIS`, fail closed; demo « View as »), roles `src/config/roles.ts` (Clavis keys
  `Ingenium.EngineeringLead`, `Engineer`, `Designer`, `DocumentController`, `Reader`, `Admin`), rights and project scope
  `src/domain/rights.ts` + `src/server/dal/projects.ts` (outside the scope = 404; ING-29 / ING-30: every role reads the projects
  in progress, « My projects » = the team Keystone publishes, a project confidential in Keystone is seen by its team only —
  rule `src/domain/confidential.ts`, applied in SQL by `projectVisibility`; Ingenium keeps no confidentiality flag nor member
  list of its own, request DI-K5; ING-29 ter, owner 30 Nov 2026, Keystone's CF-1: Keystone's portfolio director — Keystone role
  `director` in force in `clavis.pub_acces`, `isKeystoneDirector`, `Viewer.keystoneDirector` — sees every confidential project, without
  becoming a member), common shell of Norma 3.4 (glass sidebar fixed on the left, setting in the `atrium-nav` cookie read by the
  app layout; one-level bar, COQUE.md § 2 quater) with the common block `BaseNav` (Home « Ma discipline », My tasks, My
  approvals, My projects, Technical reference), then the « Project » entry (summary of the current project) and the
  Administration section (`RailSection`), the person alone in the footer (beta mark in its menu); a project's 12 pages are
  `ObjectTabs` (groups Disciplines, Data, Deliverables, Workload, `PROJECT_TAB_GROUPS`) under the header with the project
  switcher right of the title, and the technical reference's pages are tabs of `/reference` (`REFERENCE_TABS`); 8 rows at most
  (`railProblem` tested in `nav-model.test.ts`); screen registry `src/config/screens.ts` (screens of later
  deliveries are navigable placeholders, `src/config/screen-content.ts`); My tasks / My approvals with the charter's
  `MyTasks` / `MyApprovals` on `matrix.pub_taches` (`INGENIUM_SUITE_TASKS` off | simulation | views,
  `src/server/integrations/matrix/tasks.ts`); Keystone connector (`INGENIUM_KEYSTONE`, `src/server/integrations/keystone/`,
  job `keystone-sync`, « Read Keystone now » on `/admin/activity`); API skeleton `/api/v1/` (`src/domain/api.ts`); reference
  query `ingenium.pub_journal` (`src/server/publications/definitions.ts`, no `pub_` view in a migration); demo data set
  `INGENIUM_SEED=demo` (IN-S07, `docs/DELIVERY-4.md` § 8: Keystone's own demo data set — the simulation serves exactly its published projects and teams, `src/server/integrations/keystone/demo-snapshot.ts`, so `simulation` ↔ `views` changes nothing essential; the confidential R&D project FTU-052; the personas are people of Keystone's demo, same names and `@atrium.example` addresses); `npm run db:demo-topup` (IN-S09) adds to an existing demo database what the data set gained, never changing nor deleting a row.
- **Delivery 2, lot 2a (engineering register and tasks) is built** (27 Nov 2026, owner: « lance tous les dev qui sont en attente
  sans action de ma part »; `docs/DELIVERY-2.md`, defaults of ING-04, ING-20, ING-26 applied, ING-31 to ING-35): pure rules
  `src/domain/register.ts` (deliverable steps, reference revision of an input, computed list state, check steps, rights by
  discipline, « who waits for what »), tables `src/server/db/schema/register.ts` / `transfer.ts` / `tasks.ts` (migrations
  0003–0004: frozen revision immutable, revision history / changes / transfer runs append-only, no deletion of a row held by
  Ingenium), reads `src/server/dal/register.ts`, Server Functions `src/features/register/actions.ts`, screens
  `src/features/register/` (Summary, the four discipline screens, `/admin/rules`). **One source per object**: until the
  register's switch-over its rows are Keystone's mirror (keystone.pub_reprise_registre_ingenierie, DI-K2; simulation in demo),
  every write refuses; the switch-over is a transfer run, dry run then applied once (`src/domain/transfer.ts`,
  `src/server/integrations/keystone/register.ts`, `/admin/activity`; table `object_switchovers`). The demo seed applies it.
  Own tasks (`src/domain/own-tasks.ts`) and free tasks, projection `published_tasks` rewritten in every write transaction and by
  the job `tasks-projection` (`src/server/tasks/projection.ts`), merged into My tasks / My approvals (`allTasksOf`); reference
  queries `pub_taches` and `pub_avancement_ingenierie`; `INGENIUM_PUBLIC_URL` for the tasks' deep links.
- **Delivery 2, lot 2b (P&ID validation and Codex connector) is built** (30 Nov 2026, owner: « reprends tous les dev qui
  n'attendent pas après des décisions »; `docs/DELIVERY-2.md` § 6–9, defaults of ING-36 to ING-41): pure rules `src/domain/pid.ts`
  (tag status, coverage on a **validated** part, revision gap with Codex R-109, five steps up to the release for construction,
  reading of a pasted tag list and its plan before write) and `src/domain/codex.ts`; tables `src/server/db/schema/pid.ts`
  (`pid_sheets`, `pid_tags`, `pid_validation_steps`, `pid_imports`), `part_mirror` (keystone.pub_articles, written by the
  Keystone connector only), `codex_deposits` (append-only); migrations 0005–0006. The P&ID follows the register's rule: Keystone's
  mirror (keystone.pub_reprise_pid, DI-K2) until its own switch-over (`src/server/integrations/keystone/pid.ts`, applied by the demo
  seed). Codex connector `src/server/integrations/codex/`: `codex.pub_documents` read at display time (`INGENIUM_CODEX` off |
  simulation | views), deposit of a new deliverable through `POST /api/documents` before the write transaction (no file kept,
  `CODEX_API_URL`, `CODEX_DOCUMENTS_TOKEN` / `_SECRET`, `INGENIUM_CODEX_DEPARTMENT`); Server Functions `src/features/pid/actions.ts`,
  `src/features/register/codex-actions.ts`; reference query `pub_couverture_pid`.
- **Fictitious data, lots 2b-bis and 2c are built** (30 Nov 2026, owner: « lance le dev de tout ce que tu peux »; ING-03…ING-35
  « défaut » except ING-21; ING-21 and ING-D1…D5: **the beta has fictitious data only**, decision P-10): the fictitious company
  « Orvane Industries » `src/server/db/seed/fictitious/` (design offices, tools, parts `ART-…`, native exports copied to
  `tests/fixtures/native-exports/` by `npm run fixtures:exports`; formats in `docs/DONNEES.md`). Import assistant of the
  discipline lists (`src/domain/list-import.ts`: CSV / XML readers, column mapping, differences, checks detected against the P&ID
  and the other lists; tables `import_tools`, `column_mappings`, `eng_imports`; `src/features/imports/`, `/admin/import-tools`).
  Drawings mirror (`src/domain/drawings.ts`, tables `drawings`, `drawing_revisions`, `pdm_syncs`; Keystone's
  `keystone.pub_reprise_plans` until the switch-over, then the PDM connector `src/server/integrations/pdm/`, `INGENIUM_PDM` off |
  simulation, job `pdm-sync`; page `/reference/drawings`, a confidential project's drawings seen by its team and Keystone's portfolio director; reference query `pub_plans`). Migrations 0007–0008. New questions
  ING-42 to ING-47 (`docs/DELIVERY-2.md` § 12).
- **Delivery 3 (technical reference and engineering BOM) is built** (1 Dec 2026, owner: « priorise le dev et rapatriement vers
  Ingenium, que l'outil soit représentatif et fonctionnel rapidement »; `docs/DELIVERY-3.md`, defaults of ING-06, ING-07, ING-08,
  ING-13, ING-17 applied, new questions ING-48 to ING-53): pure rules `src/domain/parts.ts` (validation gaps, statuses — outdated /
  obsolete only on an ECO of Vigie —, revisions, structures without cycle, XML numbering file ING-D5 and next free number) and
  `src/domain/bom.ts` (one BOM per equipment of the project, R-185; revisions, a released one frozen; quantities per unit; gap with
  the BOM sold in Modulus and comparison of revisions computed, never stored); tables `src/server/db/schema/parts.ts` (`parts`,
  `part_revisions`, `part_equivalents`, `assembly_links`, `ecr_requests`, `equipment_mirror`) and `bom.ts` (`bom_revisions`,
  `bom_lines`), migrations 0009–0010 (triggers: held part never deleted, reference stable, history append-only, released BOM
  frozen). Same transfer pattern: Keystone's mirror (keystone.pub_reprise_articles, else pub_articles; pub_reprise_nomenclatures;
  equipments keystone.pub_equipements_projet, DI-K3) until each switch-over (parts first, then BOMs), then Ingenium writes; the
  demo seed applies both (ING-48). The P&ID, the drawings and `pub_couverture_pid` read `parts` (`part_mirror` is no longer read).
  Modulus connector `src/server/integrations/modulus/sold-bom.ts` (`INGENIUM_MODULUS`, DI-O1), Vigie outbox
  `src/server/integrations/vigie/ecr.ts` (`INGENIUM_VIGIE`, DI-V1, job `vigie-outbox`), workload read in keystone.pub_affectations
  (ING-17, project screen « Workload »); screens `/reference/parts` (+ sheet `/reference/parts/[ref]`), `/structures`, `/spares`,
  `/changes`, `/projects/[code]/bom`; tasks « Article à valider » / « Article à compléter »; reference queries `pub_articles`,
  `pub_structures_articles`, `pub_nomenclatures` (Keystone's columns first, same order).
- **Delivery 4 (engineering pack, interfaces, CE technical file, design reviews) is built** (1 Dec 2026, owner: « priorise le dev
  et rapatriement vers Ingenium »; `docs/DELIVERY-4.md`, defaults of ING-10, ING-11, ING-12, ING-14, ING-15 applied, new questions
  ING-60 to ING-69): pure rules `src/domain/pack.ts` (families of contract K-08, standard list per machine type, completeness from
  the register's deliverables), `interfaces.ts` (`IF-nn`, due state, steps), `ce.ts` (one file per equipment, Annex III / IV
  headings, readiness, switch-over not before 21 Jan 2027 in production, ING-62), `reviews.ts`, `safety-studies.ts`; tables
  `src/server/db/schema/delivery4.ts` (migrations 0011–0012); pack, interfaces and CE files follow « one source per object »
  (Keystone's mirror of `keystone.pub_reprise_pack` / `pub_reprise_interfaces` / `pub_reprise_ce` until each switch-over,
  `src/server/integrations/keystone/delivery4.ts`; the demo seed applies them, ING-63); design reviews are Ingenium's only; Vigie's
  studies read in `vigie.pub_etudes_securite` (`INGENIUM_VIGIE`, `src/server/integrations/vigie/studies.ts`); Server Functions
  `src/features/pack|interfaces|ce|reviews/actions.ts` (frame `src/server/d4/write.ts`); screens Pack, Interfaces, CE technical
  file, Design reviews, Pack templates, CE lists; tasks (interfaces due, findings, reviews to close, CE files); reference queries
  `pub_pack_ingenierie` (exactly Keystone's K-08 columns) and `pub_dossiers_ce`.
- Decided (27 Nov 2026): name **Ingenium** (ING-01), repository `Yhumiii27/Ingenium` created by the owner (ING-02),
  registered in Norma 3.1.0 (code `ingenium`, schema `ingenium`, role `ingenium_app`, ports 4000 / 4010, address
  `ingenium.projectdirection.fr`, logo `ToolLogo code="ingenium"`). Web only at first; local apps later.
- **Owner's questions**: Ingenium has **no questionnaire page of its own**. Its questions are in Norma's
  `decisions/ingenium.json`, shown on the suite's single tracking page « Suivi Atrium »
  (https://claude.ai/artifact/Rs7kooJdowShdYUqNS8jQf, tab « À décider »; answers in the page's database, collection
  `answers`). Before each delivery read the answers, apply them to `docs/DECISIONS.md` and to `decisions/ingenium.json`.
- **Remaining work**: Norma's `reste-a-faire/ingenium.json` (same page); Ingenium keeps no list of its own. After every
  development, update it in Norma (items' state, a `history` line, `updated`), run `npm run suivi` there, open Norma's PR
  and republish the page.

## Rules specific to Ingenium

- **Keystone keeps the execution of the project**: costs, budget, schedule, hours, purchasing (prices, last price,
  shortages, spare orders, BOM valuation), stock, client deliverables and acceptance, ITP and punch list, commissioning,
  installed base and after-sales, machine types as project templates. Ingenium never writes in Keystone; Keystone reads
  Ingenium through its `pub_` views and asks through Ingenium's API (`/api/v1/`).
- **Ingenium owns the engineering registers** (once each object is switched over, `docs/spec/06-transition.md`): engineering
  register by discipline, P&ID validation, technical reference of parts, engineering BOM, drawings mirror and PDM / 3DX
  connector, engineering pack, interface register, CE technical file, design reviews if retained.
- **One source per object at any time**: Keystone until the object's switch-over, Ingenium afterwards; never two writers.
- **Published contracts are kept**: `ingenium.pub_articles`, `pub_nomenclatures` and `pub_pack_ingenierie` take exactly the
  columns of Keystone's views, in the same order, new columns at the end. Ingenium only writes reference queries
  (`src/server/publications/definitions.ts`); Matrix defines and applies the views.
- **Business identifiers never change**: part references `ART-…`, drawing numbers, P&ID tags, `IF-nn`, Codex document
  numbers, Keystone project codes.
- **ECR / ECO stay in Vigie** (CV-06): Ingenium gives the engineering lead's key and opens a request only through Vigie's
  `pub_` functions. **Codex hosts every document**: Ingenium stores no file, only Codex references, and deposits through
  `POST /api/documents`. **Modulus owns the machine catalogue**, options, standard BOM and sale prices: Ingenium reads them.
- **Every engineering line is tied to an equipment of the project** from the start (Keystone R-185, multi-equipment
  projects).
- External systems (PDM, 3DEXPERIENCE, EPLAN, TIA Portal, SolidWorks) are simulations, shown as such, until the IT
  department validates them; no data leaves the internal server.
- Demo data are fictitious and aligned on Keystone's demo set (same project codes); never a real person, company or project.
- Platform (delivery 1): copied from Modulus `main` (origin commit recorded in `docs/SOCLE.md`), never business modules;
  charte from `norma/charte` (`@norma/charte/...`), never a local copy. Next.js 16 (read `node_modules/next/dist/docs/` before
  writing code), Drizzle, PostgreSQL only, Vitest.
- The suite is called **Atrium**: never write a former name of the suite or the company's name in any file.
- Ports on the owner's Mac: **4000** (Ingenium) and **4010** (tests). Never use or kill another tool's port of Norma's
  registry.
- Commit messages in English.

## Setup and checks

```bash
npm ci && npm run db:local && npm run db:migrate   # .env.local: see .env.example (PostgreSQL only)
npx next typegen && npm run typecheck && npm run lint && npm test && npm run norma:check
npm run build && npm run test:smoke                 # against `next start --port 4010`
npm run dev                                         # http://localhost:4000 (demo: "View as")
```

- Tests get a fresh database per file (`src/test/db.ts`, `INGENIUM_TEST_ADMIN_URL`) and never drop it: never run `DROP DATABASE`.
- UI strings are English source strings translated through `src/i18n` (French by default; `completeness.test.ts`,
  `registries.test.ts`); typed text and data are shown as typed, never through `t()`.
- Every Server Function validates its input and the viewer's rights server-side; a project outside the viewer's scope is a 404.

Refresh the Norma copy from a clone of Norma: `node <Norma clone>/outils/norma.mjs copier` (records the version in
`norma/MANIFEST.json`).
