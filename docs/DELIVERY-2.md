# Livraison 2 — Registre d'ingénierie, P&ID, plans (lot 2a : registre et tâches, 27 novembre 2026 ; lots 2b, 2b-bis et 2c : P&ID et Codex, assistant d'import, plans, 30 novembre 2026)

Consigne du propriétaire : « lance tous les dev qui sont en attente sans action de ma part » (27 novembre 2026). Périmètre :
`docs/PLAN.md`, ligne « 2 ». Les questions ouvertes gardent leur réponse par défaut (ING-04, ING-05, ING-09, ING-20, ING-21,
ING-26), appliquée tant que le propriétaire n'a pas répondu.

La livraison 2 est trop large pour une seule PR cohérente ; elle est découpée en lots :

| Lot | Contenu | État |
| --- | --- | --- |
| **2a** | registre d'ingénierie (entrées, livrables jusqu'à la diffusion, listes générées, règles et contrôles de cohérence, modifications récentes), synthèse et écrans de discipline, reprise du registre depuis Keystone (à blanc puis appliquée), tâches propres d'Ingenium et tâches libres (ING-25, ING-31), publications `pub_taches` et `pub_avancement_ingenierie` | **construit** (ce document) |
| **2b** | validation P&ID (feuilles, repères, rattachement à un article, étapes jusqu'au bon pour construction, import d'une liste de repères avec plan avant écriture, écart de révision avec Codex), reprise du P&ID depuis Keystone, articles lus dans `keystone.pub_articles`, connecteur Codex (lecture de `codex.pub_documents`, dépôt par `POST /api/documents`, DI-X1), publication `pub_couverture_pid` | **construit** (§ 6 à 9) |
| 2b-bis | assistant d'import des listes des disciplines (outils, correspondances de colonnes, écarts, « figer cette révision comme entrée », détection des contrôles à l'import) et lecture des exports natifs EPLAN, TIA Portal, SolidWorks, AutoCAD P&ID — formats des exports **fictifs** de la bêta (ING-04, ING-D3, P-10) | **construit** (§ 10) |
| 2c | miroir des plans et connecteur PDM / 3DEXPERIENCE (simulé jusqu'à l'accord de la DSI, ING-09), bascule des plans, `pub_plans` | **construit** (§ 11) |

## 1. Ce que construit le lot 2a

| Sujet | Où |
| --- | --- |
| Règles pures du registre, testées par valeur : états et étapes d'un livrable (Brouillon → Figé → Diffusion proposée → Diffusé ; nouvelle révision, obsolète), révision de référence d'une entrée (dernière révision figée ou diffusée, E-5 de Keystone) et son état (à jour, à confirmer, périmée), état calculé d'une liste générée (bloquée, à générer, périmée, à jour), étapes d'un contrôle, matrice « qui attend quoi », avancement par discipline, droits (un ingénieur écrit dans sa discipline et lit les autres ; le responsable ingénierie propose la diffusion et clôt les contrôles ; le gestionnaire documentaire enregistre la diffusion décidée dans Codex) | `src/domain/register.ts` |
| Tables (chaque colonne contrainte) : `consistency_rules` (référentiel de l'administration), `register_inputs`, `register_deliverables` (numéro Codex, équipement du projet, verrou optimiste), `deliverable_revisions` (historique, ajout seul), `register_outputs`, `register_checks`, `register_changes` (ajout seul pour les lignes d'Ingenium), `transfer_runs` (ajout seul), `object_switchovers`, `free_tasks`, `published_tasks` (projection des tâches) | `src/server/db/schema/register.ts`, `transfer.ts`, `tasks.ts` ; migrations `drizzle/0003_register.sql`, `0004_register_triggers.sql` |
| Déclencheurs : une révision figée ne change plus (numéro, titre, discipline ; une nouvelle révision repart en brouillon depuis une révision figée ou diffusée) ; pas de suppression physique d'une ligne tenue par Ingenium ; historique, reprises et modifications en ajout seul | `drizzle/0004_register_triggers.sql` |
| Une seule source par objet (`docs/spec/06`) : tant que Keystone tient le registre, ses lignes sont un miroir (source `keystone` ou `simulation`) réécrit à chaque lecture de Keystone et toute Server Function du registre refuse (« Tenu dans Keystone ») ; la **bascule** est une reprise appliquée une fois, après un essai à blanc, depuis la vue temporaire `keystone.pub_reprise_registre_ingenierie` (DI-K2, DI-M2) ; ensuite le connecteur ne touche plus le registre | `src/domain/transfer.ts` (`planRegisterTransfer` : refus motivés, jamais d'écrasement), `src/server/integrations/keystone/register.ts`, écran Activité et intégrations (« Registre à blanc », « Basculer le registre », journal des reprises) |
| Lectures : registre dérivé d'un projet du périmètre (hors périmètre = 404 avant toute lecture) | `src/server/dal/register.ts` |
| Server Functions (entrée validée, droit, projet dans le périmètre, objet relu dans la transaction, verrou optimiste, journal d'audit, historique, modification récente, projection des tâches réécrite dans la même transaction) : confirmer une entrée, ajouter une entrée, ajouter un livrable, étape d'un livrable, déclarer une liste, enregistrer une génération (refusée tant qu'un contrôle bloquant de la discipline est ouvert), ouvrir un contrôle, étape d'un contrôle, enregistrer une modification ; règles de cohérence (administration) ; reprise à blanc et appliquée (administrateur) ; tâches libres (créer, déplacer sur le tableau, annuler avec motif) | `src/features/register/actions.ts`, `src/features/admin/actions.ts`, `src/features/tasks/actions.ts` |
| Écrans : Synthèse du projet (indicateurs, qui attend quoi, avancement par discipline, contrôles ouverts, modifications récentes ; « Ouvrir un contrôle », « Enregistrer une modification ») ; Process, Mécanique, Électrique, Automatisme (entrées consommées, livrables et leurs étapes, listes générées, contrôles de la discipline ; « Ajouter un livrable » en action principale, puis entrées, listes, contrôles) ; Règles de cohérence ; formulaires en panneau latéral | `src/features/register/views.tsx`, `forms.tsx`, `src/app/(app)/projects/[code]/`, `src/app/(app)/admin/rules/page.tsx` |
| Accueil « Ma discipline » : entrées périmées, livrables figés à diffuser, contrôles ouverts (dont bloquants) calculés sur les projets montrés, dans les disciplines de la personne ; avancement des livrables par discipline sur chaque carte de projet ; P&ID (2b), articles et clés d'ECO (3) annoncés avec leur lot | `src/app/(app)/page.tsx` |
| Tâches propres d'Ingenium (ING-25), calculées seulement pour un objet tenu par Ingenium : entrée à confirmer (ingénieurs de la discipline consommatrice), contrôle à traiter (discipline responsable ; bloquant = priorité haute), liste à générer ou à régénérer, proposition de diffusion d'un livrable figé (approbation des responsables ingénierie de l'équipe du projet) ; tâches libres (ING-31) ; tâches d'un projet confidentiel marquées `sensible` | `src/domain/own-tasks.ts`, `src/server/tasks/projection.ts`, tâche planifiée `tasks-projection` (15 min) |
| Mes tâches et Mes approbations : tâches d'Ingenium et de toute la suite, chacune comptée une fois ; « Nouvelle tâche » ; une tâche libre se déplace sur le tableau (kanban) | `src/server/dal/tasks.ts` (`allTasksOf`), `src/features/tasks/` |
| Publications (requêtes de référence, testées ; aucune vue dans une migration) : `ingenium.pub_taches` (contrat `taches-v1`, seules les lignes dont le destinataire est connu de Clavis), `ingenium.pub_avancement_ingenierie` (comptes par projet et discipline, une fois le registre basculé, sans projet confidentiel) | `src/server/publications/definitions.ts` |
| Configuration : `INGENIUM_PUBLIC_URL` (liens profonds absolus des tâches publiées) | `src/server/config/parse.ts`, `.env.example` |
| Démonstration : registre simulé de Keystone (HLT-026 : 12 entrées, 13 livrables, 6 règles, 10 contrôles, 6 listes, 4 modifications ; quelques lignes de NDC-031 et du projet confidentiel RDP-072), dates comptées depuis le jour métier, **basculé vers Ingenium par le jeu de démonstration** (reprise appliquée et journalisée) ; trois tâches libres | `src/server/integrations/keystone/register-demo.ts`, `src/server/db/seed/demo.ts` |
| i18n : chaînes sources anglaises, français dans `src/i18n/fr/register.json`, registres contrôlés | `src/i18n/` |
| Essais : règles pures, reprise, tâches ; Server Functions sur une base de démonstration (droits par discipline, verrou optimiste, révision figée, historique en ajout seul, liste bloquée, tâches) et bascule sur une base de production (miroir en lecture, essai à blanc sans effet, application unique, connecteur arrêté ensuite) ; publications ; test de fumée étendu | `src/**/*.test.ts`, `tests/smoke/run.ts` |

Vérifications : `npx next typegen && npm run typecheck && npm run lint && npm test && npm run norma:check && npm run build`, puis
`npm run test:smoke` contre `next start`.

## 2. Écarts et choix

- **Diffusion (ING-20, réponse par défaut)** : le responsable ingénierie propose la diffusion dans Ingenium ; le circuit du type
  de document dans Codex fait foi. Tant que le connecteur Codex n'existe pas (lot 2b, DI-X1), la diffusion décidée dans Codex
  est **enregistrée** dans Ingenium par le responsable ingénierie ou le gestionnaire documentaire (ING-33).
- **Démonstration basculée** : le jeu de démonstration montre le registre tenu par Ingenium (phase 2 pour cet objet) ; une base
  de production démarre avec le registre tenu dans Keystone (ING-32).
- **Responsable ingénierie d'un projet** (destinataire des propositions de diffusion) : le membre de l'équipe publiée par
  Keystone dont l'activité est « Responsable ingénierie » (ING-34). Les rôles de Clavis ne sont lus que pour la personne connectée.
- **Personne destinataire d'une tâche publiée** : l'adresse de l'équipe publiée par Keystone ; `personne_id` (l'`oid` de Clavis)
  n'est connu qu'une fois la personne connectée à Ingenium : `pub_taches` ne publie que ces lignes. Une vue de Clavis donnant
  l'identifiant par adresse lèverait la limite (à demander avec DM-2 de Clavis, s'il le faut).
- **Clôture d'un contrôle** : réservée au responsable ingénierie (ING-19 : « ferme les contrôles ») ; les ingénieurs de la
  discipline le prennent en charge ou le renvoient à leur outil (ING-35).
- **Équipement** : `equipment_ref` est saisi tel quel tant que Keystone ne publie pas `pub_equipements_projet` (DI-K3).
- **Contrôles** : ouverts à la main dans le lot 2a ; leur détection à l'import vient avec l'assistant (lot 2b, ING-D2).
- **Pas de clé étrangère vers `project_mirror`** : le miroir est réécrit par le connecteur ; un projet retiré de la publication
  de Keystone ne supprime jamais de données d'ingénierie.
- **`pub_avancement_ingenierie`** : `entrees_a_confirmer` compte les entrées non confirmées ; l'état « périmée », calculé à la
  lecture, n'est pas publié.

## 3. Ce qu'attendent les autres outils

| Outil | Quoi | Demande |
| --- | --- | --- |
| Keystone | requête de référence de `keystone.pub_reprise_registre_ingenierie` : une ligne par objet, colonnes `nature` (`regle`, `entree`, `livrable`, `liste`, `controle`, `changement`), `projet_code`, `keystone_id`, `donnees` (jsonb ; clés lues par `planRegisterTransfer`, `src/domain/transfer.ts`) | DI-K2 (précisée) |
| Matrix | application de cette vue (lecteur `ingenium_app`) ; publications `ingenium.pub_taches` et `ingenium.pub_avancement_ingenierie` (requêtes de référence) ; `ingenium.pub_taches` dans la réunion `matrix.pub_taches` | DI-M2, DI-M3 |
| Coolify | variable `INGENIUM_PUBLIC_URL=https://ingenium.projectdirection.fr` | mise en service |

## 4. Questions ouvertes (à porter dans `decisions/ingenium.json` de Norma)

| Id | Question | Réponse par défaut appliquée | Autres choix |
| --- | --- | --- | --- |
| ING-32 | Le jeu de démonstration montre-t-il le registre déjà basculé vers Ingenium ? | oui (la reprise est appliquée par le jeu de démonstration ; une base de production démarre tenue dans Keystone) | non : la démonstration commence tenue dans Keystone, l'administrateur bascule |
| ING-33 | Qui enregistre dans Ingenium la diffusion décidée par le circuit de Codex, tant que le connecteur Codex n'existe pas ? | le responsable ingénierie ou le gestionnaire documentaire | le responsable ingénierie seul ; attendre le connecteur Codex (pas de diffusion enregistrée d'ici là) |
| ING-34 | Qui reçoit les propositions de diffusion d'un projet ? | les membres de l'équipe publiée par Keystone dont l'activité est « Responsable ingénierie » | toutes les personnes ayant le rôle `Ingenium.EngineeringLead` dans Clavis |
| ING-35 | Qui clôt un contrôle de cohérence ? | le responsable ingénierie (ING-19) ; les ingénieurs de la discipline le prennent en charge ou le renvoient à leur outil | aussi l'ingénieur de la discipline responsable |

ING-31 (tâches libres) est appliquée avec ce lot (réponse par défaut : avec les registres).

## 5. Lots suivants de la livraison 2

- **2b** : construit le 30 novembre 2026 (§ 6) ; l'assistant d'import des listes des disciplines et la lecture des exports
  natifs restent (2b-bis, § 9).
- **2c** : miroir des plans (`drawings`, `drawing_revisions`, `pdm_syncs`), connecteur PDM / 3DEXPERIENCE simulé, `pub_plans`,
  bascule de l'objet `drawings`.

## 6. Ce que construit le lot 2b (30 novembre 2026)

Consigne du propriétaire : « reprends tous les dev qui n'attendent pas après des décisions » (30 novembre 2026). Les questions
ouvertes gardent leur réponse par défaut ; les nouvelles (ING-36 à ING-41) sont au § 7.

| Sujet | Où |
| --- | --- |
| Règles pures du P&ID, testées par valeur : périmètre d'un repère (ingénierie du groupe, surcouche, client), état calculé d'un repère (rattaché, non rattaché, article inconnu, non validé, périmé, obsolète, périmètre client ; « hors nomenclature » de Keystone revient avec la nomenclature, livraison 3), couverture (repères de notre périmètre rattachés à un article **validé**), écart de révision (révision en vigueur dans Codex, à défaut révision de référence du registre, R-109), cinq étapes dans l'ordre (repères extraits → rattachement → surcouche convenue → revue de validation du process → bon pour construction : le rattachement et le bon pour construction exigent la couverture complète, la revue et le bon pour construction aucun écart avec Codex ; réouverture par le responsable ingénierie, avec motif, qui rouvre les étapes suivantes), état de la feuille suivant ses étapes, droits (ING-38) ; lecture d'une liste de repères collée ou exportée (tabulation, point-virgule ou virgule ; en-têtes en français ou en anglais ; ligne hors format refusée avec son motif, jamais devinée) et plan d'import (nouveaux, modifiés champ par champ, inchangés ; absents gardés, ING-40) | `src/domain/pid.ts` |
| Tables (chaque colonne contrainte) : `pid_sheets` (numéro Codex, révision dont viennent les repères, verrou optimiste), `pid_tags` (repère, périmètre, article, activité, automate, folio, équipement, verrou), `pid_validation_steps`, `pid_imports` (lignes lues et refus gardés, jamais le texte collé ; appliqué ou abandonné une fois), `part_mirror` (miroir de `keystone.pub_articles`, écrit par le connecteur seulement), `codex_deposits` (journal des dépôts, ajout seul) | `src/server/db/schema/pid.ts`, `mirror.ts`, `codex.ts` ; migrations `drizzle/0005_pid_codex.sql`, `0006_pid_codex_triggers.sql` |
| Déclencheurs : journal des dépôts en ajout seul ; un import clos ne change plus et aucun import n'est supprimé ; pas de suppression physique d'une ligne du P&ID tenue par Ingenium ; le repère et le numéro d'une feuille ne changent jamais | `drizzle/0006_pid_codex_triggers.sql` |
| Une seule source par objet : tant que Keystone tient le P&ID, ses lignes sont un miroir de `keystone.pub_reprise_pid` (forme demandée en DI-K2, précisée au § 8) réécrit à chaque lecture de Keystone et toute Server Function du P&ID refuse (« Tenu dans Keystone ») ; la bascule est une reprise à blanc puis appliquée une fois, journalisée ; ensuite le connecteur ne touche plus le P&ID | `src/domain/transfer.ts` (`planPidTransfer`), `src/server/integrations/keystone/pid.ts`, écran Activité et intégrations (« Essai à blanc du P&ID », « Basculer le P&ID ») |
| Articles : `keystone.pub_articles` (référence, nom, révision, état) lu à chaque lecture de Keystone ; jamais un prix | `src/server/integrations/keystone/pid.ts` (`refreshParts`) |
| Connecteur Codex, lecture : état des documents dont Ingenium tient le numéro (livrables, feuilles P&ID) lu dans `codex.pub_documents` à l'affichage (alias compris), mode `INGENIUM_CODEX` off / simulation / views ; source illisible = état affiché ; lien profond `/documents/{numéro}` de Codex | `src/server/integrations/codex/documents.ts`, `codex-demo.ts`, `src/domain/codex.ts` |
| Connecteur Codex, dépôt : un **nouveau livrable** déposé depuis l'écran de la discipline (fichier, type de la famille « Ingénierie & Conception », titre) est transmis à `POST /api/documents` **avant** la transaction d'écriture (jeton et / ou signature HMAC, identifiants de l'adresse en Basic, reprises espacées des échecs passagers, chaque essai signé à nouveau, `sourceRef` = `ingenium:<projet>/<discipline>/<empreinte>` qui rend le dépôt rejouable), puis enregistré dans le registre sous le numéro que Codex donne (brouillon, révision A) ; Ingenium ne garde aucun fichier ; chaque tentative est journalisée ; en simulation, rien n'est envoyé et le numéro a la forme de ceux de Codex | `src/server/integrations/codex/deposit.ts`, `src/features/register/codex-actions.ts` ; configuration `CODEX_API_URL`, `CODEX_DOCUMENTS_TOKEN`, `CODEX_DOCUMENTS_SECRET`, `INGENIUM_CODEX_DEPARTMENT` (`.env.example`) ; `next.config.ts` (`serverActions.bodySizeLimit` et `proxyClientMaxBodySize` à 51 Mo) |
| Registre : colonne « Codex » des livrables (absent de Codex, en vigueur dans Codex à enregistrer — ING-37, autre révision en vigueur, aligné ; état et révisions de Codex ; « Ouvrir dans Codex ») ; « Déposer un livrable dans Codex » dans les actions de la discipline | `src/features/register/views.tsx`, `forms.tsx`, `src/app/(app)/projects/[code]/[screen]/page.tsx` |
| Lectures du P&ID (projet du périmètre seulement : hors périmètre = 404 avant toute lecture), révision de Codex lue pour la page, comparée au registre pour l'Accueil et les tâches | `src/server/dal/pid.ts` |
| Server Functions (entrée validée, droit, projet dans le périmètre, objet relu dans la transaction, verrou optimiste, journal d'audit, projection des tâches réécrite dans la même transaction) : enregistrer une feuille, ajouter un repère, rattacher / changer / détacher un article (l'équipement reste), étape (démarrer, faire, rouvrir avec motif), préparer un import, l'appliquer (nouvelle révision : la feuille y passe et sa validation repart des repères extraits), l'abandonner | `src/features/pid/actions.ts` |
| Écran P&ID : par feuille, couverture, repères non rattachés, articles à vérifier, révision dans Codex, avertissement d'écart, étapes et leurs actions, repères et leurs articles ; plans d'import en attente (nouveaux, modifiés et champs, refus, absents) et historique ; « Importer une liste de repères » en action principale, puis « Ajouter un repère », « Enregistrer une feuille P&ID » | `src/features/pid/views.tsx`, `forms.tsx` |
| Accueil « Ma discipline » : repères P&ID non rattachés (au lieu de l'annonce du lot), couverture P&ID sur chaque carte de projet | `src/app/(app)/page.tsx` |
| Tâches propres d'Ingenium (ING-25), une fois le P&ID tenu par Ingenium : repères d'une feuille à rattacher (ingénieurs de l'équipe), liste de repères à réimporter après un écart (ingénieurs process, priorité haute), prochaine étape faisable (tâche des ingénieurs process ; **approbation** des responsables ingénierie pour la revue et le bon pour construction) | `src/domain/own-tasks.ts`, `src/server/tasks/projection.ts` |
| Publication (requête de référence testée ; aucune vue dans une migration) : `ingenium.pub_couverture_pid` (par feuille : révision, état, repères, repères de notre périmètre, rattachés à un article validé, jour du bon pour construction ; une fois le P&ID basculé ; sans projet confidentiel) | `src/server/publications/definitions.ts` |
| Démonstration : P&ID simulé de Keystone (HLT-026 : `PID-HLT-026` rév. C en revue, 24 repères, 5 étapes ; Codex simulé en vigueur à la rév. D : l'écart ; 3 repères du projet confidentiel RDP-072), 15 articles simulés de `keystone.pub_articles`, **P&ID basculé** par le jeu de démonstration (ING-41) ; Codex simulé (états des 13 documents du registre de HLT-026) | `src/server/integrations/keystone/pid-demo.ts`, `src/server/integrations/codex/codex-demo.ts`, `src/server/db/seed/demo.ts` |
| i18n : `src/i18n/fr/pid.json`, registres contrôlés | `src/i18n/` |
| Essais : règles pures (statuts, couverture, étapes, lecture et plan d'une liste), reprise du P&ID, Codex (écart, métadonnées, numéro simulé), client de dépôt (jeton, signature, Basic, refus, reprises) ; Server Functions sur une base de démonstration (droits, verrou, import planifié puis appliqué une fois, nouvelle révision, étapes jusqu'au bon pour construction, réouverture, projection, dépôt simulé, journaux en ajout seul) et bascule sur une base de production ; publication ; test de fumée étendu | `src/**/*.test.ts`, `tests/smoke/run.ts` |

## 7. Questions ouvertes du lot 2b (à porter dans `decisions/ingenium.json` de Norma)

ING-36 (département propriétaire des dépôts dans Codex, défaut `ING`), ING-37 (diffusion lue dans Codex : affichée, enregistrée
d'un clic par une personne), ING-38 (qui rattache les repères), ING-39 (l'écart de révision avec Codex bloque la revue et le bon
pour construction), ING-40 (repère absent d'une liste : gardé), ING-41 (démonstration : P&ID basculé). Libellés, défauts et
autres choix : `docs/DECISIONS.md`, « Livraison 2, lot 2b ».

## 8. Ce qu'attendent les autres outils (lot 2b)

| Outil | Quoi | Demande |
| --- | --- | --- |
| Keystone | requête de référence de `keystone.pub_reprise_pid` : une ligne par objet, `nature` (`feuille`, `repere`, `etape`), `projet_code`, `keystone_id`, `donnees` (jsonb ; clés lues par `planPidTransfer`) | DI-K2 (précisée) |
| Matrix | application de cette vue (lecteur `ingenium_app`) ; liens de lecture `keystone.pub_articles` et `codex.pub_documents` (déjà dans DI-M1) ; publication `ingenium.pub_couverture_pid` | DI-M2, DI-M3 (précisée) |
| Codex | jeton et / ou secret de `POST /api/documents` pour Ingenium, département propriétaire (ING-36), « Ingenium » comme application d'origine | DI-X1 (précisée) |
| Coolify | `INGENIUM_CODEX=views`, `CODEX_API_URL` (ou `NEXT_PUBLIC_CODEX_URL`), `CODEX_DOCUMENTS_TOKEN` / `CODEX_DOCUMENTS_SECRET` (secrets), `INGENIUM_CODEX_DEPARTMENT` | mise en service |

## 9. Reste de la livraison 2

- **2b-bis — assistant d'import des listes des disciplines** (`import_tools`, `column_mappings`, `eng_imports`, `eng_import_deltas` ;
  écran « Outils d'import et correspondances ») : outil source et correspondance des colonnes, écarts avec la révision précédente,
  « figer cette révision comme entrée », détection des contrôles de cohérence à l'import (règles de ING-D2), et **lecture des
  exports natifs** EPLAN, TIA Portal, SolidWorks, AutoCAD P&ID (ING-04) : elle attend les exemples anonymisés de la donnée ING-D3.
  La lecture d'une liste du lot 2b (`parseTagList`) en est la première brique (en-têtes reconnus, refus motivés, plan avant
  écriture).
- **Dépôt d'une nouvelle révision d'un livrable existant** et décision d'une étape de circuit depuis Ingenium : attendent une API
  de Codex (`POST /api/documents` ne crée qu'un document nouveau ; décision d'étape `TODO(codex)`, DI-X1).
- **Retrait d'un repère** (marqué retiré avec motif) si ING-40 répond ainsi ; rattachement à la nomenclature (« hors nomenclature »)
  avec la livraison 3 ; équipements lus dans `keystone.pub_equipements_projet` (DI-K3).
- **2c** : miroir des plans (`drawings`, `drawing_revisions`, `pdm_syncs`), connecteur PDM / 3DEXPERIENCE simulé (ING-09),
  `pub_plans`, bascule de l'objet `drawings`.

## 10. Données fictives et lot 2b-bis — assistant d'import des listes (30 novembre 2026)

Consigne du propriétaire (30 novembre 2026) : « lance le dev de tout ce que tu peux » ; réponses sur « Suivi Atrium » : ING-03 à
ING-35 « défaut », sauf ING-21 ; ING-21 et ING-D1 à ING-D5 : « La beta ne doit avoir que des données fictives. Crée donc des
données pour une entreprise fictive. » (décision P-10 de `docs/DECISIONS.md`).

| Sujet | Où |
| --- | --- |
| **Entreprise fictive « Halvane Industrie »** : profil des bureaux d'études (ING-D1), outils d'import et correspondances (ING-D3), 12 articles `ART-…` (servis par `keystone.pub_articles` simulé), liste type du pack (ING-D4) et fichier de numérotation (ING-D5) fictifs ; cinq exports natifs fictifs de HLT-026 (liste des instruments AutoCAD P&ID rév. C et D, liste des appareils EPLAN rév. B, table des variables TIA Portal rév. A en XML, nomenclature SolidWorks rév. D), recopiés dans `tests/fixtures/native-exports/` (`npm run fixtures:exports`, copies vérifiées par un test) ; formats : `docs/DONNEES.md` | `src/server/db/seed/fictitious/` |
| Règles pures, testées par valeur : lecture d'un export (texte délimité : séparateur détecté, lignes d'en-tête d'un rapport sautées ; XML : un élément par ligne, attributs en colonnes, sans dépendance), correspondance des colonnes d'un outil, clé de chaque type de liste (repère, nom de variable, repère de nomenclature), repère du P&ID lu dans un repère EPLAN `=FONCTION+LIEU-M-110` ou une variable `LT_101_PV`, refus motivés (jamais devinés), écarts avec la révision précédente (nouvelles, modifiées champ par champ, retirées), **contrôles détectés** contre le P&ID et les dernières listes des autres disciplines (règles de ING-D2 de l'entreprise fictive) | `src/domain/list-import.ts` |
| Tables (chaque colonne contrainte) : `import_tools` et `column_mappings` (référentiel de l'administration, posé dans toute base neuve avec les formats fictifs), `eng_imports` (lignes lues et refus gardés, jamais le fichier ; appliqué ou abandonné une fois) ; colonnes ING-D1 de `disciplines` ; type de changement `list_imported` | `src/server/db/schema/imports.ts`, `reference.ts` ; migrations `drizzle/0007_lists_drawings.sql`, `0008_lists_drawings_triggers.sql` (un import n'est jamais supprimé et ne change plus une fois clos) |
| Lectures : outils et correspondances, imports d'une discipline avec leur plan calculé à la lecture (écarts, détections) | `src/server/dal/imports.ts` |
| Server Functions (entrée validée, projet du périmètre, registre tenu par Ingenium, droit de la discipline, objet relu dans la transaction, journal, projection des tâches) : **préparer** un import (fichier ou contenu collé, lu une fois ; outil de la discipline ; livrable de la discipline à sa révision en cours ; un seul import en attente par liste), **appliquer** (« figer cette révision comme entrée » : le livrable brouillon est figé, la révision donnée en entrée à confirmer aux disciplines choisies ; contrôles détectés ouverts, jamais deux fois ; changement `list_imported` ; détections recalculées dans la transaction), **abandonner** ; outil et correspondance modifiés par l'administrateur ou le responsable ingénierie (clé obligatoire, outil désactivé, jamais supprimé) | `src/features/imports/actions.ts` |
| Écrans : sur chaque écran de discipline, « Importer une liste » (panneau latéral) et, par import en attente, son plan (colonnes lues et non lues, écarts, refus, contrôles qui seront ouverts) avec « Appliquer l'import » / « Abandonner », puis l'historique ; « Outils d'import et correspondances » (administration) ; « Disciplines et référents » montre référent, effectifs et outils | `src/features/imports/`, `src/app/(app)/admin/import-tools/page.tsx`, `admin/disciplines/page.tsx` |
| Démonstration : liste des instruments rév. C et liste des appareils rév. B appliquées ; liste des instruments rév. D (3 repères nouveaux, LT-201 modifié, 1 contrôle `revision`) et table des variables rév. A (contrôle bloquant ZS-310 et FD-001 sans variable, adresse %I4.3 de SW-001 sans variable) en attente ; la nomenclature SolidWorks est à importer depuis les fichiers fictifs | `src/server/db/seed/fictitious/seed.ts` |
| Essais : lecture des cinq exports, refus, écarts, détections ; Server Functions (droits par discipline, révision, import en attente unique, application unique, « figer », contrôle jamais rouvert, journal immuable, abandon, correspondance) | `src/domain/list-import.test.ts`, `src/features/imports/actions.test.ts`, `src/server/db/seed/fictitious/exports.test.ts` |

## 11. Lot 2c — miroir des plans et connecteur PDM / 3DEXPERIENCE (30 novembre 2026)

| Sujet | Où |
| --- | --- |
| Règles pures : états d'un plan, formats (numéro, ECO, identifiant du coffre, fichiers), plan d'une synchronisation (créés, révisés — leur historique gagne la révision —, sortis du coffre, revenus), plan de la reprise depuis Keystone (refus motivés), filtres et indicateurs | `src/domain/drawings.ts` |
| Tables : `drawings` (miroir, écrit par les seuls connecteurs ; un plan sorti du coffre est gardé et marqué), `drawing_revisions` (historique, jamais modifié, supprimé seulement avec une ligne du miroir de Keystone), `pdm_syncs` (journal en ajout seul) | `src/server/db/schema/drawings.ts` ; migrations 0007, 0008 |
| **Une seule source par objet** : jusqu'à la bascule des plans, miroir de `keystone.pub_reprise_plans` (forme demandée en DI-K2, `docs/DEMANDES.md`) réécrit à chaque lecture de Keystone ; la bascule est une reprise à blanc puis appliquée une fois (« Essai à blanc des plans », « Basculer les plans » sur « Activité et intégrations ») ; ensuite seul le connecteur PDM écrit | `src/server/integrations/keystone/drawings.ts`, `drawings-demo.ts` |
| Connecteur PDM / 3DX : `INGENIUM_PDM` off \| simulation (le connecteur réel attend la DSI, ING-09 ; aucune donnée ne sort du serveur) ; coffre simulé de l'entreprise fictive ; synchronisation par « Synchroniser le coffre » (projeteurs, responsable ingénierie, administrateur) et la tâche planifiée `pdm-sync` (toutes les heures), refusée tant que Keystone tient les plans | `src/server/integrations/pdm/`, `src/features/drawings/actions.ts`, `src/server/jobs/registry.ts` |
| Écran « Plans (PDM) » : indicateurs, filtre par état et recherche dans l'URL, plans et historique des révisions, article lié, projet, ECO, fichiers du coffre, mention « simulé » ; un plan d'un projet confidentiel n'est vu que de son équipe et du directeur de portefeuille de Keystone (ING-29 ter, `hiddenProjectCodes`) | `src/app/(app)/reference/drawings/page.tsx`, `src/server/dal/drawings.ts` |
| Publication (requête de référence testée, aucune vue dans une migration) : `ingenium.pub_plans` (numéro, titre, révision, état, article, projet, lien PDM — nul tant que le connecteur est simulé —, dans le coffre, déposé le, ECO, mis à jour le), une fois les plans basculés, sans projet confidentiel | `src/server/publications/definitions.ts` |
| Démonstration : 14 plans de l'entreprise fictive repris de Keystone simulé (essai à blanc puis bascule), puis une synchronisation du coffre simulé (1 nouveau plan, 2 révisés, 1 sorti du coffre) | `src/server/db/seed/fictitious/seed.ts` |

## 12. Questions ouvertes des lots 2b-bis et 2c

ING-42 (contrôles détectés ouverts à l'application), ING-43 (entrée donnée « à confirmer »), ING-44 (révision en cours du livrable
seulement), ING-45 (qui synchronise le coffre), ING-46 (démonstration : plans basculés), ING-47 (plan sorti du coffre gardé) :
`docs/DECISIONS.md`, « Livraison 2, lots 2b-bis et 2c ».

## 13. Reste de la livraison 2

- Exports **réels** (ING-D3 réelle) : nouvelle correspondance ou nouveau lecteur (classeur `.xlsx`, export Openness complet de TIA
  Portal) ; tâches propres « import à appliquer » (non construites : l'import en attente se voit sur l'écran de la discipline).
- Connecteur PDM / 3DEXPERIENCE **réel**, aperçu PDF et lien « Ouvrir dans le PDM » (ING-09, DSI) ; fichier XML de numérotation réel
  (livraison 3, ING-D5).
- Comme au § 9 : nouvelle révision d'un livrable existant dans Codex, retrait d'un repère, équipements de `pub_equipements_projet`.
