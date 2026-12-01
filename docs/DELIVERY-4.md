# Livraison 4 — Pack ingénierie, interfaces, dossier technique CE, revues de conception (1er décembre 2026)

Consigne du propriétaire (1er décembre 2026) : « priorise le dev et rapatriement vers Ingenium, que l'outil soit représentatif
et fonctionnel rapidement ». Périmètre : `docs/PLAN.md`, ligne « 4 ». Réponses par défaut appliquées (décidées par P-10 ; P-12) :
ING-10 (interfaces dans Ingenium), ING-11 (dossier CE sans rien retarder avant le 20 janvier 2027), ING-12 (pack sous le contrat
K-08), ING-14 (études de Vigie lues et montrées), ING-15 (revues de conception ajoutées). Nouvelles questions : ING-60 à ING-69
(§ 5). Bêta sur les données fictives d'« Orvane Industries » (P-10), sur les codes projet du jeu de Keystone (HLT-026, NDC-031 et
le projet R&D confidentiel RDP-072).

## 1. Ce que construit la livraison

| Sujet | Où |
| --- | --- |
| **Pack ingénierie** — règles pures, testées par valeur : cinq familles du contrat K-08 (`pid`, `bom`, `layout`, `electrique`, `analyse_fonctionnelle`, noms français de la liste ING-D4 acceptés), liste type par type de machine (poids entiers totalisant 100 %, minimum), liste d'un projet à plusieurs équipements (R-185 : poids du premier équipement, minimum le plus haut), pièces = livrables du registre dont le type Codex (préfixe du numéro) relève d'une famille, complétude pondérée (même formule que Keystone : attendus = max(minimum, documents), obsolètes exclus, validés = diffusés), lecture de la liste type en fichier, plan de reprise | `src/domain/pack.ts` |
| **Interfaces** — `IF-nn` jamais changé ni réutilisé ; côté de l'ingénierie (quatre disciplines, site), autre partie, donnée attendue, date de besoin, reçue le, état (ouverte → figée → reçue ; annulée avec motif), responsable de l'équipe, équipement, livrables alimentés, points ouverts et leurs réponses ; échéance calculée (en retard, proche à 14 jours, ING-60) ; droits (ING-67) ; plan de reprise (codes et libellés de Keystone acceptés) | `src/domain/interfaces.ts` |
| **Dossier technique CE** — un dossier par équipement : régime, catégorie de l'annexe I, procédure (listes de choix seulement, aucun conseil juridique), évaluation des exigences de l'annexe III et rubriques de l'annexe IV (numéros et titres courts, jamais le texte du règlement), référence Codex de chaque document (Codex héberge les fichiers), déclaration UE et marquage ; état « prêt » calculé ; date d'application du règlement (UE) 2023/1230 ; bascule pas avant le 21 janvier 2027 (ING-62) ; plan de reprise | `src/domain/ce.ts` |
| **Revues de conception** (ING-15, ajout) — préliminaire, détaillée, P&ID ; planifiée → tenue → close (conclusion, aucun constat majeur ouvert, ING-68) ou annulée avec motif ; participants de l'équipe ou extérieurs ; constats numérotés `F-nn` (majeur, mineur, remarque) avec responsable, échéance, livrable : une tâche du responsable | `src/domain/reviews.ts` |
| **Études de sécurité de Vigie** (ING-14) — lecture de `vigie.pub_etudes_securite` (contrat de Vigie, `docs/specs/etudes-securite.md` § 6) à l'affichage, `INGENIUM_VIGIE` off / simulation / views ; source illisible = état affiché ; lien profond `NEXT_PUBLIC_VIGIE_URL` + `lien` | `src/domain/safety-studies.ts`, `src/server/integrations/vigie/studies.ts` |
| Tables (chaque colonne contrainte) : `pack_templates`, `pack_equipments`, `pack_document_types`, `interfaces`, `interface_points`, `ce_requirements`, `ce_files`, `ce_file_items`, `design_reviews`, `review_participants`, `review_findings` | `src/server/db/schema/delivery4.ts` ; migration `drizzle/0011_delivery4.sql` |
| Déclencheurs : une ligne tenue par Ingenium (source `ingenium`, ou reprise) n'est jamais supprimée (pack, interfaces, dossiers CE et leurs évaluations, listes CE) ; une revue, un participant, un constat jamais supprimés ; numéro d'une interface et d'une revue stables ; un constat garde son numéro et son texte et ne change plus une fois clos ; un point ouvert garde son texte et ne change plus une fois clos ; listes CE par défaut posées dans toute base (neuve ou déjà remplie) | `drizzle/0012_delivery4_triggers.sql` |
| **Une seule source par objet** : jusqu'à la bascule de chaque objet (pack, interfaces, dossiers CE), ses lignes sont un miroir des vues de reprise `keystone.pub_reprise_pack`, `pub_reprise_interfaces`, `pub_reprise_ce` (forme demandée en DI-K2, § 4) réécrit à chaque lecture de Keystone, et toute Server Function refuse (« Tenu dans Keystone ») ; la bascule est une reprise à blanc puis appliquée une fois, journalisée ; ensuite le connecteur ne touche plus l'objet. Les revues sont propres à Ingenium. | `src/server/integrations/keystone/delivery4.ts`, `delivery4-demo.ts` ; « Activité et intégrations » (essais à blanc et bascules) |
| Lectures (projet du périmètre seulement : hors périmètre = 404 avant toute lecture) | `src/server/dal/delivery4.ts`, `src/server/d4/team.ts` |
| Server Functions (entrée validée, projet du périmètre, objet tenu par Ingenium, droit, objet relu dans la transaction, verrou optimiste, journal d'audit, projection des tâches réécrite dans la même transaction) : type de machine d'un équipement, liste type, rattachement d'un type Codex ; ajouter / modifier une interface, figer, marquer reçue, rouvrir, annuler, soulever et clore un point ; ouvrir / modifier un dossier CE, évaluer une exigence ou une rubrique, entrée des listes CE ; planifier une revue, enregistrer sa tenue, enregistrer / clore un constat, clore / annuler une revue ; essais à blanc et bascules (administrateur) | `src/features/pack/`, `interfaces/`, `ce/`, `reviews/`, `src/features/admin/actions.ts`, `src/server/d4/write.ts` |
| Écrans (les emplacements réservés deviennent réels ; formulaires en panneau latéral, action principale dans l'en-tête) : Pack ingénierie, Interfaces, Dossier technique CE (avec les études de Vigie), **Revues de conception** (nouvel écran de la section Projet), Listes types du pack, Listes CE ; Synthèse du projet (carte « Pack, interfaces et revues », études de Vigie) ; Accueil (interfaces en retard ou attendues sous 14 jours, pack sur chaque carte de projet) | `src/features/pages/delivery4-pages.tsx`, `src/app/(app)/admin/pack-templates/`, `admin/ce-lists/`, `src/config/screens.ts` |
| Mes tâches et Mes approbations (ING-25) : interface attendue (ING-60), constat de revue (son responsable ; majeur = priorité haute), revue tenue à clore (approbation des responsables ingénierie), revue passée à enregistrer (son animateur), dossier CE à compléter avant la mise sur le marché (approbation, ING-61) | `src/domain/own-tasks.ts`, `src/server/tasks/projection.ts` |
| Publications (requêtes de référence testées ; aucune vue dans une migration) : **`ingenium.pub_pack_ingenierie`** — exactement les colonnes de `keystone.pub_pack_ingenierie`, dans le même ordre (`projet_code`, `famille`, `attendues`, `validees`, `poids`, `pct_pondere`, `maj_le`), une fois le pack basculé, sans projet confidentiel ; **`ingenium.pub_dossiers_ce`** (ajout, ING-66) — par dossier : régime, catégorie, procédure, exigences (à évaluer, à démontrer), rubriques (à faire), dossier complet, déclaration, marquage, mise sur le marché, une fois les dossiers basculés, sans projet confidentiel | `src/server/publications/definitions.ts` |
| Configuration : `INGENIUM_VIGIE` (off / simulation / views ; simulation par défaut avec `INGENIUM_SEED=demo`, refusée avec `production`) | `src/server/config/parse.ts`, `.env.example` |
| Démonstration : listes types UPR (fictive, ING-D4) et TRL, LTE, BES (provisoire de Keystone), les quatre équipements de `keystone.pub_equipements_projet` simulé (livraison 3 : HLT-026 EQ-01 et EQ-02 ; NDC-031 EQ-01 ; RDP-072 EQ-01) → pack de HLT-026 à 45 % ; 10 interfaces (une en retard, cinq attendues sous 14 jours) et des points ouverts ; trois dossiers CE ; reprises **appliquées** par le jeu de démonstration (ING-63) ; quatre revues (une close, une tenue avec un constat majeur, une planifiée, une du projet confidentiel) ; trois études simulées de Vigie | `src/server/db/seed/fictitious/delivery4.ts`, `src/server/integrations/keystone/delivery4-demo.ts`, `src/server/integrations/vigie/studies.ts` |
| i18n : `src/i18n/fr/delivery4.json`, registres contrôlés (`registries.test.ts`) | `src/i18n/` |
| Essais : règles pures (pack, interfaces, CE, revues, tâches, études) ; Server Functions sur une base de démonstration (droits, verrou, suppression refusée, points et constats figés une fois clos, projection, bascule CE refusée avant le 21 janvier 2027) et bascule sur une base de production (miroir réécrit, écritures refusées, essai à blanc, application unique, miroir arrêté ensuite) ; publications ; test de fumée étendu | `src/domain/delivery4.test.ts`, `src/features/delivery4.test.ts`, `src/server/publications/definitions.test.ts`, `tests/smoke/run.ts` |

Vérifications : `npx next typegen && npm run typecheck && npm run lint && npm test && npm run norma:check`, `npm run build`, puis
`npm run test:smoke` contre `next start` (base de démonstration).

## 2. Écarts et choix

- **Pièces du pack (ING-64)** : Ingenium compte les livrables de son registre d'ingénierie (les documents qu'il tient), pas tout
  l'index Codex du projet comme Keystone ; « validée » = diffusée dans le registre. Le contrat K-08 (colonnes, formule, cible) est
  inchangé ; Arche bascule sa lecture avec DI-A1.
- **Projets confidentiels** : jamais publiés (ING-29, ING-65), comme dans les autres publications d'Ingenium.
- **Équipements** : depuis la livraison 3, Ingenium lit les équipements de chaque projet dans `keystone.pub_equipements_projet`
  (`equipment_mirror`) ; le pack garde son propre rattachement équipement → type de machine (`pack_equipments`), repris de Keystone à la
  bascule puis tenu par le responsable ingénierie (ING-69) ; la démonstration utilise les mêmes références (`EQ-01`, `EQ-02`) que la
  nomenclature, l'interface, le dossier CE et la revue.
- **Dossier CE** : la démonstration le montre basculé (ING-63) ; en production, la bascule n'est permise qu'à partir du 21 janvier
  2027 (ING-62), l'essai à blanc toujours. Les titres des listes par défaut sont des chaînes sources traduites ; une entrée ajoutée
  s'affiche telle que saisie. Aucun fichier n'est gardé : seules les références Codex.
- **Revues** : objet nouveau, propre à Ingenium (aucune reprise) ; constats = tâches d'Ingenium (ING-15 ; l'alternative « actions QSE
  de Vigie » n'est pas construite).
- **Études de Vigie** : lues à l'affichage, jamais copiées ; la simulation sert trois études fictives.
- **Base déjà en service** : la migration pose les listes CE par défaut ; les données de démonstration de la livraison 4 ne
  s'ajoutent qu'à une base de démonstration neuve.

## 3. Ce qu'attendent les autres outils

| Outil | Quoi | Demande |
| --- | --- | --- |
| Keystone | requêtes de référence de `keystone.pub_reprise_pack`, `pub_reprise_interfaces`, `pub_reprise_ce` (forme au § 4) | DI-K2 (précisée) |
| Keystone | lire `ingenium.pub_pack_ingenierie` (carte de la fiche projet) et `ingenium.pub_dossiers_ce` (mise en service), écrans Interfaces et CE en lecture seule puis retirés | DI-K4 |
| Keystone | `pub_equipements_projet` (équipements et type de machine) | DI-K3 |
| Matrix | application des vues de reprise (lecteur `ingenium_app`) ; publications `ingenium.pub_pack_ingenierie` et `ingenium.pub_dossiers_ce` (requêtes de référence) ; lien de lecture `ingenium_app` → `vigie.pub_etudes_securite` | DI-M2, DI-M3, DI-M1 |
| Arche | bascule de la lecture du pack vers `ingenium.pub_pack_ingenierie` (colonnes identiques) | DI-A1 |
| Coolify | `INGENIUM_VIGIE=views` (une fois le lien accordé), `NEXT_PUBLIC_VIGIE_URL` | mise en service |

## 4. Forme attendue des vues de reprise (ajoutée à DI-K2)

Mêmes colonnes que les autres vues de reprise (`nature`, `projet_code`, `keystone_id`, `donnees` jsonb) :

- **`keystone.pub_reprise_pack`** (`planPackTransfer`) : `liste_type` — `type_machine`, `famille` (codes K-08 ou libellés de
  Keystone), `poids`, `minimum` (`machine_type_pack_families`) ; `equipement` — `projet_code`, `equipement`, `type_machine`,
  `position` (`project_equipments`) ; `type_document` — `type`, `famille` (`document_types.pack_family`).
- **`keystone.pub_reprise_interfaces`** (`planInterfacesTransfer`) : `interface` — `numero`, `titre`, `cote` (`electrical`,
  `mechanical`, `site`, `process`, `automation` ou `elec`, `meca`, `auto`), `autre_partie`, `donnee_attendue`, `date_besoin`,
  `recue_le`, `etat` (`open`, `frozen`, `received` ou libellés), `responsable`, `email_responsable`, `equipement`, `livrables`
  (numéros Codex) ; `point` — `interface`, `texte`, `leve_le`, `leve_par`, `reponse`, `clos_le` (si Keystone en garde).
- **`keystone.pub_reprise_ce`** (`planCeTransfer`) : `dossier` — `equipement`, `regime`, `categorie`, `procedure`, `normes`,
  `analyse_risques`, `notice`, `declaration` (numéros Codex), `signataire`, `declaration_le`, `marquage_le`,
  `mise_sur_le_marche_le`, `exigences` ({ code : statut }), `rubriques` ({ clé : { statut, document_codex, livrable } }) ;
  `exigence` — `liste` (`ehsr` | `techfile`), `code`, `titre` (entrées ajoutées dans les réglages de Keystone).

Une ligne hors format, d'un projet non publié ou d'une interface inconnue est refusée avec son motif, jamais écrasée.

## 5. Questions ouvertes (à porter dans `decisions/ingenium.json` de Norma)

ING-60 (échéance d'une interface, 14 jours), ING-61 (dossier CE à 90 jours de la mise sur le marché), ING-62 (bascule CE pas
avant le 21 janvier 2027), ING-63 (démonstration basculée), ING-64 (pièces du pack = livrables du registre), ING-65 (pack d'un
projet confidentiel non publié), ING-66 (publication `pub_dossiers_ce`), ING-67 (qui écrit une interface), ING-68 (constats et
clôture d'une revue), ING-69 (type de machine d'un équipement) ; puis ING-70 (listes de rechange) et ING-71 (ligne sans équipement), § 7. Libellés, défauts et autres choix : `docs/DECISIONS.md`,
« Livraison 4 ». Numérotées à partir d'ING-60 (la livraison 3 a pris ING-48 à ING-53).

## 6. Reste

- Liste type réelle du pack (ING-D4) : remplace la liste fictive UPR par l'écran « Listes types du pack » ou un fichier
  (`parsePackTemplateCsv`) ; correspondance des types Codex à confirmer.
- Équipements lus dans `keystone.pub_equipements_projet` (DI-K3) ou dans la configuration vendue de Modulus (DI-O1).
- Liste des exigences et rubriques CE à valider par la QHSE contre le Journal officiel.
- Lien profond des études de Vigie : `NEXT_PUBLIC_VIGIE_URL` en service.

## 7. Reprise des vues telles que Keystone les publie (1er décembre 2026, Keystone#97)

Keystone a écrit les requêtes de référence des vues `keystone.pub_reprise_*` et de `keystone.pub_equipements_projet` (DI-K2,
DI-K3 ; note `docs/delivery-9/notes-di-k2-k3.md` de Keystone, § 3 « Écarts »). Les plans de reprise d'Ingenium les lisent
désormais **sans perdre de ligne** : ce qui a un équivalent est gardé, ce qui n'en a pas est **relevé comme écart** dans
l'exécution de reprise, jamais ignoré.

- **Écarts d'une exécution** : chaque plan rend `gaps` (nature, clé — avec le contenu de la ligne quand Ingenium ne la garde pas —,
  motif) à côté des refus ; enregistrés dans `transfer_runs.gaps` (migration `0013_keystone_reprise_fit`) et montrés dans
  « Activité et intégrations » (colonnes « Écarts », « Écarts relevés », liste complète dépliable). Le journal d'audit donne le
  nombre d'écarts.
- **Numéros de plan** : `DWG-MC-0031-2` (dernier segment d'un caractère) est admis : format propre aux plans
  `DRAWING_FORMATS.number` (jusqu'à quatre segments, d'un à huit caractères), contrainte `drawings_number_check` remplacée par la
  migration 0013. Le numéro n'est pas changé. Le format des numéros de documents du registre est inchangé.
- **Plans sans projet** : admis comme avant (plans standard du coffre) ; comptés `without_project`.
- **Articles, nature `rechange`** : lue ; chaque ligne relevée en écart avec son contenu, et un désaccord avec l'indicateur usure /
  rechange de l'article signalé (ING-70). Ligne hors format ou vers un article inconnu : refus motivé.
- **Nomenclature, nature `racine`** : une racine qui est une ligne sans parent du projet est gardée par cette ligne (comptée) ;
  sinon relevée en écart avec sa quantité. **Nature `comparaison`** : Ingenium calcule ses comparaisons de révisions, il ne les
  stocke pas ; chacune est relevée en écart avec ses lignes (chemin, quantités, type).
- **Dossier CE, `livrable_keystone`** : le livrable contractuel de Keystone d'une rubrique (« D-021 », pas un numéro Codex) est
  gardé dans `ce_file_items.keystone_deliverable` (format `KEYSTONE_DELIVERABLE_FORMAT`) et montré à côté de la rubrique ;
  `deliverable` reste réservé à un numéro du registre.
- **Équipement nul** (livrables, repères, interfaces, lignes de nomenclature) : règle `equipmentOf` (`src/domain/transfer.ts`),
  ING-71 — l'équipement unique du projet (miroir de `keystone.pub_equipements_projet`) quand il n'y en a qu'un (compté
  `equipment_attached`), sinon aucun et un écart « à rattacher » (`equipment_to_attach`). Pour la nomenclature, le rattachement
  n'a lieu que si la quantité du projet se divise en unités entières et sans doublonner une ligne que Keystone rattache déjà à cet
  équipement (lues en premier) ; sinon la ligne reste commune au projet, « à rattacher ».
- **Registre, entrée** : la date de confirmation `confirmee_le` de Keystone est reprise (avant : l'heure de la lecture).
- Essais : `src/domain/keystone-reprise.test.ts` (lignes au format exact des requêtes de Keystone),
  `src/server/integrations/keystone/reprise-fit.test.ts` (écarts enregistrés, numéro de plan accepté par la base).

## 8. Démonstration alignée sur celle de Keystone (IN-S07) et complément d'une base existante (IN-S09), 1er décembre 2026

**But** : passer `INGENIUM_KEYSTONE=views` sur le serveur sans que la démonstration d'Ingenium se vide (en mode `views`, la
lecture de `keystone.pub_projets` et `keystone.pub_equipes_projets` remplaçait les 6 projets simulés par les 18 de Keystone,
faisait disparaître le projet confidentiel RDP-072, inconnu de Keystone, et les personas `demo.example` n'étaient dans aucune
équipe : « Mes projets » et les droits d'écriture par discipline se vidaient).

**Ce qui change**
- **Simulation = publications de Keystone** : `src/server/integrations/keystone/demo-snapshot.ts` reprend exactement les lignes
  de `pub_projets` et `pub_equipes_projets` de la démonstration de Keystone (`main` 2673af5 : ses requêtes de référence exécutées
  sur sa base de démonstration) — 18 projets, leurs phases, l'équipe nommée, les affectations et les parties prenantes, adresses
  comprises. `demo.ts` les sert tels quels ; l'essai « simulation ≡ views » (`sync.test.ts`) charge ces lignes dans de fausses
  vues `keystone.*`, lit en `views` et compare le miroir à celui de la simulation : identiques.
- **Projet confidentiel** : FTU-052 (Fleet Telematics Upgrade, R&D, confidentiel dans Keystone ; équipe A. Naveau, Antoine
  Girard, Marie Lefebvre) remplace RDP-072 dans tout le jeu d'Ingenium (registre, P&ID, plans, BOM, interfaces, dossier CE, revue,
  Codex et Vigie simulés), devenu un banc d'essai climatique des boîtiers télématiques. Aucune demande DI-K6 n'est nécessaire.
- **Personas** (`src/server/db/seed/personas.ts`) = personnes de la démonstration de Keystone, même nom et même adresse
  `@atrium.example` : responsable d'ingénierie Antoine Girard (référent de HLT-026 et FTU-052), ingénieur Julien Wagner
  (HLT-026, MSR-012, RCF-019 ; mécanique), dessinateur Fabien Bertrand (HLT-026, NDC-031, WSA-044, MSR-012, RCF-019),
  gestionnaire documentaire Gabriel Comte, lecteur Romain Aubert (chef de projet de HLT-026 et PRS-038), administratrice Marie
  Lefebvre (directrice de portefeuille de Keystone : voit tout projet confidentiel, CF-1). Les autres noms du jeu d'Ingenium
  (auteurs, responsables, participants) sont aussi des personnes des équipes de Keystone : Léa Marchand (process), Pauline Noguès
  (électricité), Hélène Sauvage (automatisme).
- **Lecture des équipes** (`src/domain/keystone.ts`) : une ligne sans matricule ni adresse (la démonstration de Keystone n'en
  publie que pour les personnes qui s'y connectent) est gardée par son nom ; chaque activité d'une personne est une ligne (chacune
  peut donner une discipline) ; les activités par corps de métier de Keystone donnent une discipline (« Lighting & power
  distribution », « HV switchgear », « cabling » → électricité ; « Steel erection », « Crane », « Roof decking », « Tracker &
  mounting structure » → mécanique ; « Fire detection » → automatisme ; « Cooling — CRAC » → process) ; le rôle `referent` de
  l'équipe nommée vaut « Responsable ingénierie », `pm` « Chef de projet ». L'équipe affichée a une ligne par personne et
  discipline.
- **Essais** : les essais des droits par discipline déclarent les ingénieurs qu'ils utilisent (`src/test/team.ts`,
  `onKeystoneTeams`) ; essais de portée, de connecteur et de fumée suivent le jeu de Keystone.

**Ce qui reste différent entre `simulation` et `views`** (rien d'essentiel pour la démonstration)
- La simulation est une **photographie** : si la démonstration de Keystone change, régénérer `demo-snapshot.ts` (la vue réelle,
  elle, suit Keystone). Les heures de mise à jour (`maj_le`) et l'identifiant Clavis ne sont pas repris.
- **Équipements** : la simulation garde ceux d'Ingenium (HLT-026 EQ-01 unité de transfert, EQ-02 treuils ×2 ; NDC-031 EQ-01 ;
  FTU-052 EQ-01 banc d'essai) ; Keystone publie HLT-026 EQ-01 (EMP), EQ-02 (MEMU ×3), NDC-031 EQ-01 et **aucun pour FTU-052 ni
  EWA-051** : en `views`, les lignes d'ingénierie de FTU-052 gardent leur `EQ-01` mais l'équipement n'est plus décrit (DI-K7 § 4).
- **Disciplines** : seules les personnes avec une adresse publiée peuvent se connecter et écrire ; personne n'a la discipline
  process sur HLT-026 (le responsable d'ingénierie écrit partout), et Gabriel Comte, référent qualité de HLT-026, reçoit comme
  Antoine Girard les approbations « Article à valider » (DI-K7 § 1 à 3). Les vues de reprise (`pub_reprise_*`) ne changent rien
  à la démonstration : tous les objets y sont déjà tenus par Ingenium.

**IN-S09 — `npm run db:demo-topup`** (`scripts/db-demo-topup.ts`, `src/server/db/seed/demo-topup.ts`) : sur une base de
démonstration existante, ajoute en une transaction, avec le code même du jeu (simulations de Keystone, `seedDesignReviews`,
`DEMO_FREE_TASKS`), ce qui manque par clé métier — personnes, livrables / entrées / listes / contrôles / notes du registre,
feuilles P&ID et leurs repères, articles, plans, BOM par équipement, pack, interfaces, dossiers CE, revues de conception,
tâches libres — pour les seuls objets déjà tenus par Ingenium ; les écritures passent par les mêmes fonctions que la reprise,
en mode « ajout seul » (`replace: false`), puis la projection des tâches est recalculée et une entrée de journal écrite. Jamais
une ligne modifiée ni supprimée ; une seconde exécution n'ajoute rien ; refusée sur une base `production`
(`demo-topup.test.ts`). Sur le serveur : `deploy/README.md`.
