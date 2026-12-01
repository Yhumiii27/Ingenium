// Ingenium's publications (docs/spec/05 § 2). Matrix defines and applies the `pub_` views (decision M-18): these are the
// reference queries given to Matrix (request DI-M3), executed as they are by ./definitions.test.ts. No migration creates a
// `pub_` view. A column is never removed or renamed; a new one goes at the end; an incompatible change is a `_v2`.
// Delivery 1 publishes the journal; lot 2a adds pub_taches (contract taches-v1) and pub_avancement_ingenierie; lot 2b pub_couverture_pid;
// lot 2c pub_plans; delivery 3 pub_articles, pub_structures_articles and pub_nomenclatures; delivery 4 pub_pack_ingenierie
// (contract K-08) and pub_dossiers_ce — Keystone's contracts kept column for column.
import { PG_FORMATS } from '@/domain/vocab';

/** Columns of the journal contract D18 (matrix.journal_unifie), in order. */
export const D18_COLUMNS = ['ref_source', 'nature', 'quand', 'qui', 'qui_ref', 'qui_role', 'action', 'objet', 'detail', 'projet', 'qui_matricule'] as const;

/**
 * ingenium.pub_journal — contract D18 v1: Ingenium's audit trail with the common columns, read by matrix_app for the unified
 * journal of the suite. `projet` is the Keystone code when the object is a project; `qui_matricule` stays null (Ingenium keeps
 * no employee number of its users). The entries of a project confidential in Keystone are never published (ING-29: such a
 * project is seen by its team only).
 */
export const PUB_JOURNAL = `SELECT 'audit_entries:' || a.id::text AS ref_source,
       'audit'::text                                       AS nature,
       a.occurred_at                                       AS quand,
       a.actor_name                                        AS qui,
       a.actor_user_id::text                               AS qui_ref,
       a.actor_role                                        AS qui_role,
       a.area                                              AS action,
       a.object_ref                                        AS objet,
       a.change                                            AS detail,
       CASE WHEN a.object_ref ~ '${PG_FORMATS.projectCode}' THEN a.object_ref END AS projet,
       NULL::text                                          AS qui_matricule
FROM ingenium.audit_entries a
WHERE NOT EXISTS (SELECT 1 FROM ingenium.project_mirror p WHERE p.confidential AND p.code = a.object_ref)`;

/**
 * ingenium.pub_taches — contract norma/contrats/taches-v1.md § 2 (Norma 2.4): Ingenium's open tasks and approvals and those
 * closed in the last 30 days, one row per recipient, from the projection `published_tasks` (rewritten by
 * src/server/tasks/projection.ts). Only the recipients known to Clavis are published (`personne_id` = their `oid`, set once they
 * have signed in to Ingenium). No decision from another tool yet (phase 1): `decision_a_distance` is false.
 */
export const PUB_TACHES = `SELECT 'ingenium'::text           AS outil,
       t.task_id                  AS tache_id,
       t.nature                   AS nature,
       t.type                     AS type,
       t.type_label               AS type_libelle,
       t.type_label_en            AS type_libelle_en,
       t.object_ref               AS objet_ref,
       t.title                    AS titre,
       t.person_id                AS personne_id,
       NULL::uuid                 AS pour_le_compte_de,
       t.state                    AS etat,
       NULL::text                 AS resultat,
       t.due_on                   AS echeance,
       t.priority                 AS priorite,
       t.actions                  AS actions,
       false                      AS decision_a_distance,
       t.sensitive                AS sensible,
       t.project_code             AS projet,
       NULL::text                 AS site,
       NULL::text                 AS filiale,
       t.link                     AS lien,
       t.version                  AS version,
       t.created_at               AS cree_le,
       t.updated_at               AS maj_le
FROM ingenium.published_tasks t
WHERE t.person_id IS NOT NULL`;

/** Columns of ingenium.pub_avancement_ingenierie v1, in order (read by Keystone on the project sheet, docs/spec/05 § 2). */
export const AVANCEMENT_COLUMNS = [
  'projet_code', 'discipline', 'livrables', 'livrables_figes', 'livrables_diffuses', 'entrees', 'entrees_a_confirmer', 'controles_ouverts',
  'controles_bloquants', 'maj_le',
] as const;

/**
 * ingenium.pub_avancement_ingenierie — progress of the engineering register by project and discipline (counts only; the
 * shares are computed by the reader). Published only once Ingenium holds the register (switch-over): before it, Keystone is
 * the source. A project confidential in Keystone is never published (ING-29). `entrees_a_confirmer` counts the inputs not yet
 * confirmed by the discipline (the « outdated » state is computed by Ingenium on read and not published here).
 */
export const PUB_AVANCEMENT_INGENIERIE = `WITH held AS (SELECT 1 FROM ingenium.object_switchovers WHERE object = 'register'),
pd AS (
  SELECT p.code AS projet_code, d.code AS discipline
  FROM ingenium.project_mirror p CROSS JOIN ingenium.disciplines d
  WHERE NOT p.confidential AND d.active AND EXISTS (SELECT 1 FROM held)
)
SELECT pd.projet_code,
       pd.discipline,
       (SELECT count(*) FROM ingenium.register_deliverables x WHERE x.project_code = pd.projet_code AND x.discipline = pd.discipline AND x.status <> 'obsolete')::int AS livrables,
       (SELECT count(*) FROM ingenium.register_deliverables x WHERE x.project_code = pd.projet_code AND x.discipline = pd.discipline AND x.status IN ('frozen', 'release_proposed'))::int AS livrables_figes,
       (SELECT count(*) FROM ingenium.register_deliverables x WHERE x.project_code = pd.projet_code AND x.discipline = pd.discipline AND x.status = 'released')::int AS livrables_diffuses,
       (SELECT count(*) FROM ingenium.register_inputs x WHERE x.project_code = pd.projet_code AND x.consumer = pd.discipline)::int AS entrees,
       (SELECT count(*) FROM ingenium.register_inputs x WHERE x.project_code = pd.projet_code AND x.consumer = pd.discipline AND x.acknowledged_at IS NULL)::int AS entrees_a_confirmer,
       (SELECT count(*) FROM ingenium.register_checks x WHERE x.project_code = pd.projet_code AND x.owner = pd.discipline AND x.status IN ('open', 'in_progress', 'sent_back'))::int AS controles_ouverts,
       (SELECT count(*) FROM ingenium.register_checks x WHERE x.project_code = pd.projet_code AND x.owner = pd.discipline AND x.status IN ('open', 'in_progress', 'sent_back') AND x.severity = 'blocking')::int AS controles_bloquants,
       greatest(
         (SELECT max(x.updated_at) FROM ingenium.register_deliverables x WHERE x.project_code = pd.projet_code AND x.discipline = pd.discipline),
         (SELECT max(x.updated_at) FROM ingenium.register_inputs x WHERE x.project_code = pd.projet_code AND x.consumer = pd.discipline),
         (SELECT max(x.updated_at) FROM ingenium.register_checks x WHERE x.project_code = pd.projet_code AND x.owner = pd.discipline)
       ) AS maj_le
FROM pd`;

/** Columns of ingenium.pub_couverture_pid v1, in order (lot 2b; read by Keystone on the project sheet, docs/spec/05 § 2). */
export const COUVERTURE_PID_COLUMNS = [
  'projet_code', 'feuille', 'revision', 'etat', 'reperes', 'reperes_perimetre', 'reperes_rattaches', 'bon_pour_construction_le', 'maj_le',
] as const;

/**
 * ingenium.pub_couverture_pid — the P&ID coverage of each sheet (counts only, the share is the reader's): tags, tags of the
 * engineering's scope (group engineering and overlay), and among them those mapped to a part validated in the technical reference
 * (`parts`, delivery 3: Keystone's mirror until the parts' switch-over, Ingenium's afterwards); the state of the sheet and the day of its release for construction. Published only once Ingenium holds the P&ID
 * (switch-over): before it, Keystone is the source. A project confidential in Keystone is never published (ING-29).
 */
export const PUB_COUVERTURE_PID = `SELECT s.project_code AS projet_code,
       s.number       AS feuille,
       s.revision     AS revision,
       s.status       AS etat,
       (SELECT count(*) FROM ingenium.pid_tags g WHERE g.sheet_id = s.id)::int AS reperes,
       (SELECT count(*) FROM ingenium.pid_tags g WHERE g.sheet_id = s.id AND g.scope <> 'client')::int AS reperes_perimetre,
       (SELECT count(*) FROM ingenium.pid_tags g JOIN ingenium.parts a ON a.ref = g.part_ref AND a.status = 'validated'
         WHERE g.sheet_id = s.id AND g.scope <> 'client')::int AS reperes_rattaches,
       (SELECT v.done_on FROM ingenium.pid_validation_steps v WHERE v.sheet_id = s.id AND v.kind = 'release' AND v.state = 'done') AS bon_pour_construction_le,
       greatest(s.updated_at, (SELECT max(g.updated_at) FROM ingenium.pid_tags g WHERE g.sheet_id = s.id)) AS maj_le
FROM ingenium.pid_sheets s
WHERE EXISTS (SELECT 1 FROM ingenium.object_switchovers o WHERE o.object = 'pid')
  AND NOT EXISTS (SELECT 1 FROM ingenium.project_mirror p WHERE p.confidential AND p.code = s.project_code)`;

/** Columns of ingenium.pub_plans v1, in order (lot 2c; read by Keystone and Vigie, docs/spec/05 § 2). */
export const PLANS_COLUMNS = ['numero', 'titre', 'revision', 'etat', 'article', 'projet_code', 'lien_pdm', 'dans_le_coffre', 'depose_le', 'eco', 'maj_le'] as const;

/**
 * ingenium.pub_plans — the drawings of the PDM vault as Ingenium mirrors them: number, title, revision, state, linked part,
 * project (null: a standard drawing), deep link to the vault (null while the connector is simulated, ING-09), still in the vault,
 * last check-in, ECO. Published only once Ingenium holds the drawings (switch-over): before it, Keystone is the source. A drawing of
 * a project confidential in Keystone is never published (ING-29).
 */
export const PUB_PLANS = `SELECT d.number       AS numero,
       d.title        AS titre,
       d.revision     AS revision,
       d.state        AS etat,
       d.part_ref     AS article,
       d.project_code AS projet_code,
       NULL::text     AS lien_pdm,
       d.in_vault     AS dans_le_coffre,
       d.checked_in_on AS depose_le,
       d.eco_number   AS eco,
       d.updated_at   AS maj_le
FROM ingenium.drawings d
WHERE EXISTS (SELECT 1 FROM ingenium.object_switchovers o WHERE o.object = 'drawings')
  AND NOT EXISTS (SELECT 1 FROM ingenium.project_mirror p WHERE p.confidential AND p.code = d.project_code)`;

/** Columns of keystone.pub_articles (contract D12 v1), in order: ingenium.pub_articles starts with them (docs/spec/05 § 2). */
export const D12_ARTICLES_COLUMNS = ['ref', 'name', 'revision', 'status', 'part_type', 'make_buy'] as const;
/** Every column of ingenium.pub_articles v1, in order (Keystone's, then Ingenium's at the end). */
export const ARTICLES_COLUMNS = [...D12_ARTICLES_COLUMNS, 'hs_code', 'export_restriction', 'unit', 'wear_spare', 'lead_weeks', 'maj_le'] as const;

/**
 * ingenium.pub_articles — the technical reference (delivery 3), exactly the columns of keystone.pub_articles in the same order and
 * with Keystone's codes (status, part_type, make_buy), then the technical columns Keystone's readers need (customs code, export
 * restriction, unit, wear or spare, lead time) and `maj_le`. Never a price, a manufacturer or a stock (Keystone keeps them, joined
 * by the reference). Published only once Ingenium holds the parts (switch-over): before it, Keystone is the source.
 */
export const PUB_ARTICLES = `SELECT p.ref,
       p.name,
       p.revision,
       p.status,
       p.part_type,
       p.make_buy,
       p.hs_code,
       p.export_restriction,
       p.unit,
       p.wear_spare,
       p.lead_weeks,
       p.updated_at AS maj_le
FROM ingenium.parts p
WHERE EXISTS (SELECT 1 FROM ingenium.object_switchovers o WHERE o.object = 'parts')`;

/** Columns of ingenium.pub_structures_articles v1, in order (read by Keystone and Modulus). */
export const STRUCTURES_COLUMNS = ['parent', 'enfant', 'quantite', 'position', 'maj_le'] as const;

/** ingenium.pub_structures_articles — the structures of the assemblies (parent, component, quantity, position), once the parts are held. */
export const PUB_STRUCTURES_ARTICLES = `SELECT l.parent_ref AS parent,
       l.child_ref  AS enfant,
       l.quantity   AS quantite,
       l.position   AS position,
       l.updated_at AS maj_le
FROM ingenium.assembly_links l
WHERE EXISTS (SELECT 1 FROM ingenium.object_switchovers o WHERE o.object = 'parts')`;

/** Columns of keystone.pub_nomenclatures (contract D12 v1), in order: ingenium.pub_nomenclatures starts with them. */
export const D12_NOMENCLATURES_COLUMNS = ['project_code', 'stage', 'part_ref', 'quantity'] as const;
/** Every column of ingenium.pub_nomenclatures v1, in order. */
export const NOMENCLATURES_COLUMNS = [...D12_NOMENCLATURES_COLUMNS, 'equipment_ref', 'scope', 'revision', 'maj_le'] as const;

/**
 * ingenium.pub_nomenclatures — the engineering BOM (delivery 3), the columns of keystone.pub_nomenclatures in the same order
 * (project code, Keystone's stage code, part, quantity for the whole project), then the equipment (R-185; null = common to the
 * project), the scope (engineering, overlay, client), the revision and `maj_le`. One row per project, equipment, part, scope and
 * revision: the current revision of each equipment's BOM — the working one, else the last released — with the quantity per unit
 * multiplied by the equipment's quantity. Published only once Ingenium holds the BOMs; never a confidential project (ING-29).
 */
export const PUB_NOMENCLATURES = `WITH cur AS (
  SELECT DISTINCT ON (r.project_code, coalesce(r.equipment_ref, '')) r.*
  FROM ingenium.bom_revisions r
  WHERE r.state IN ('working', 'released')
  ORDER BY r.project_code, coalesce(r.equipment_ref, ''), (r.state = 'working') DESC, r.created_at DESC
)
SELECT c.project_code,
       p.stage,
       l.part_ref,
       sum(l.quantity * coalesce(e.quantity, 1)) AS quantity,
       c.equipment_ref,
       l.scope,
       c.revision,
       max(greatest(l.updated_at, c.updated_at)) AS maj_le
FROM cur c
JOIN ingenium.bom_lines l ON l.revision_id = c.id
JOIN ingenium.project_mirror p ON p.code = c.project_code
LEFT JOIN ingenium.equipment_mirror e ON e.project_code = c.project_code AND e.ref = c.equipment_ref
WHERE EXISTS (SELECT 1 FROM ingenium.object_switchovers o WHERE o.object = 'bom')
  AND NOT p.confidential
GROUP BY c.project_code, p.stage, l.part_ref, c.equipment_ref, l.scope, c.revision`;

/** Columns of ingenium.pub_pack_ingenierie v1: exactly those of keystone.pub_pack_ingenierie (contract K-08 of Arche), same order. */
export const PACK_COLUMNS = ['projet_code', 'famille', 'attendues', 'validees', 'poids', 'pct_pondere', 'maj_le'] as const;

/**
 * ingenium.pub_pack_ingenierie — contract K-08 v1 (Arche's G2 criterion « engineering pack > 80 % »), the columns of Keystone's
 * view in the same order (delivery 4, ING-12): one row per project and family; the families of the project are those weighed by
 * the machine types of its equipments (weight of the first equipment by position, highest minimum); `attendues` = the project's
 * deliverables of the engineering register whose Codex type maps to the family (obsolete ones excluded), at least the minimum;
 * `validees` = those released; `pct_pondere` = Σ poids × validees / attendues ÷ Σ poids over the families with something
 * expected, rounded to 0.1, the same on every row of the project. Deviation from Keystone: the pieces are the deliverables of the
 * engineering register (the documents Ingenium holds), not the whole Codex index of the project. Published only once Ingenium
 * holds the pack (switch-over); a project confidential in Keystone is never published (ING-29).
 */
export const PUB_PACK_INGENIERIE = `WITH eq AS (
  SELECT e.project_code, e.machine_type, e.position, e.equipment_ref, e.updated_at
  FROM ingenium.pack_equipments e
  WHERE EXISTS (SELECT 1 FROM ingenium.object_switchovers o WHERE o.object = 'pack')
    AND NOT EXISTS (SELECT 1 FROM ingenium.project_mirror p WHERE p.confidential AND p.code = e.project_code)
),
weighed AS (
  SELECT e.project_code, t.family, t.weight, t.min_expected, greatest(t.updated_at, e.updated_at) AS updated_at,
         row_number() OVER (PARTITION BY e.project_code, t.family ORDER BY e.position, e.equipment_ref) AS rank_in_project
  FROM eq e
  JOIN ingenium.pack_templates t ON t.machine_type = e.machine_type AND t.weight > 0
),
standard AS (
  SELECT project_code, family, max(weight) FILTER (WHERE rank_in_project = 1) AS weight, max(min_expected) AS min_expected, max(updated_at) AS updated_at
  FROM weighed
  GROUP BY project_code, family
),
docs AS (
  SELECT d.project_code, m.family,
         count(*) FILTER (WHERE d.status <> 'obsolete') AS indexed,
         count(*) FILTER (WHERE d.status = 'released') AS released,
         max(d.updated_at) AS updated_at
  FROM ingenium.register_deliverables d
  JOIN ingenium.pack_document_types m ON m.codex_type = split_part(d.number, '-', 1)
  GROUP BY d.project_code, m.family
),
fam AS (
  SELECT s.project_code, s.family, s.weight,
         greatest(s.min_expected, coalesce(dc.indexed, 0))::int AS expected,
         coalesce(dc.released, 0)::int AS validated,
         greatest(s.updated_at, dc.updated_at) AS updated_at
  FROM standard s
  LEFT JOIN docs dc ON dc.project_code = s.project_code AND dc.family = s.family
)
SELECT r.project_code                        AS projet_code,
       r.family                              AS famille,
       r.expected                            AS attendues,
       r.validated                           AS validees,
       r.weight::numeric                     AS poids,
       coalesce(round(100 * sum(CASE WHEN r.expected > 0 THEN r.weight * r.validated::numeric / r.expected END) OVER w
                      / nullif(sum(CASE WHEN r.expected > 0 THEN r.weight END) OVER w, 0), 1), 0)::numeric AS pct_pondere,
       max(r.updated_at) OVER w              AS maj_le
FROM fam r
WINDOW w AS (PARTITION BY r.project_code)`;

/** Columns of ingenium.pub_dossiers_ce v1, in order (delivery 4, ING-11; read by Keystone for the commissioning, DI-K4). */
export const DOSSIERS_CE_COLUMNS = [
  'projet_code', 'equipement', 'regime', 'categorie', 'procedure', 'exigences', 'exigences_a_evaluer', 'exigences_a_demontrer', 'rubriques', 'rubriques_a_faire',
  'dossier_complet', 'declaration_ref', 'declaration_le', 'marquage_ce_le', 'mise_sur_le_marche_le', 'maj_le',
] as const;

/**
 * ingenium.pub_dossiers_ce — the CE technical file of each equipment, counts only against the active lists: requirements of Annex
 * III (to assess, still to demonstrate) and headings of Annex IV (to do, or done without the Codex reference of their document),
 * `dossier_complet` when nothing is left, the EU declaration (Codex reference, date) and the CE marking. Published only once
 * Ingenium holds the CE files (switch-over, ING-11: not before 21 Jan 2027 in production); a project confidential in Keystone is
 * never published (ING-29).
 */
export const PUB_DOSSIERS_CE = `WITH counts AS (
  SELECT f.id,
         count(*) FILTER (WHERE q.kind = 'ehsr')::int AS ehsr,
         count(*) FILTER (WHERE q.kind = 'ehsr' AND coalesce(i.status, 'todo') = 'todo')::int AS ehsr_todo,
         count(*) FILTER (WHERE q.kind = 'ehsr' AND i.status = 'applies')::int AS ehsr_applies,
         count(*) FILTER (WHERE q.kind = 'techfile')::int AS tech,
         count(*) FILTER (WHERE q.kind = 'techfile' AND (coalesce(i.status, 'todo') = 'todo' OR (i.status = 'done' AND i.codex_ref IS NULL)))::int AS tech_todo,
         max(i.updated_at) AS items_at
  FROM ingenium.ce_files f
  CROSS JOIN ingenium.ce_requirements q
  LEFT JOIN ingenium.ce_file_items i ON i.file_id = f.id AND i.kind = q.kind AND i.code = q.code
  WHERE q.active
  GROUP BY f.id
)
SELECT f.project_code             AS projet_code,
       f.equipment_ref            AS equipement,
       f.regime                   AS regime,
       f.category                 AS categorie,
       f.route                    AS procedure,
       c.ehsr                     AS exigences,
       c.ehsr_todo                AS exigences_a_evaluer,
       c.ehsr_applies             AS exigences_a_demontrer,
       c.tech                     AS rubriques,
       c.tech_todo                AS rubriques_a_faire,
       (c.ehsr_todo = 0 AND c.ehsr_applies = 0 AND c.tech_todo = 0) AS dossier_complet,
       f.declaration_ref          AS declaration_ref,
       f.declaration_on           AS declaration_le,
       f.ce_marking_on            AS marquage_ce_le,
       f.placed_on_market_on      AS mise_sur_le_marche_le,
       greatest(f.updated_at, c.items_at) AS maj_le
FROM ingenium.ce_files f
JOIN counts c ON c.id = f.id
WHERE EXISTS (SELECT 1 FROM ingenium.object_switchovers o WHERE o.object = 'ce')
  AND NOT EXISTS (SELECT 1 FROM ingenium.project_mirror p WHERE p.confidential AND p.code = f.project_code)`;

export const PUBLICATIONS = {
  pub_journal: PUB_JOURNAL, pub_taches: PUB_TACHES, pub_avancement_ingenierie: PUB_AVANCEMENT_INGENIERIE, pub_couverture_pid: PUB_COUVERTURE_PID,
  pub_plans: PUB_PLANS, pub_articles: PUB_ARTICLES, pub_structures_articles: PUB_STRUCTURES_ARTICLES, pub_nomenclatures: PUB_NOMENCLATURES,
  pub_pack_ingenierie: PUB_PACK_INGENIERIE, pub_dossiers_ce: PUB_DOSSIERS_CE,
} as const;
