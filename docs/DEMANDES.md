# Ingenium — demandes aux autres outils (brouillons)

> **Brouillons seulement** (27 novembre 2026). Rien n'est envoyé : chaque demande est d'abord présentée au propriétaire
> (dépôt cible, demande, raison, conséquence d'un refus) et n'est écrite dans le `REQUESTS.md` du dépôt cible qu'après son
> « validé » explicite (Norma § 3 et § 10). Les demandes des phases 2 et 3 dépendent des réponses aux questions ING-nn
> (`docs/DECISIONS.md`).
>
> Forme reprise des `REQUESTS.md` existants : `## [date] Ingenium → <outil> — <titre>`, `- Statut : OUVERTE`, puis la
> demande, la raison, la conséquence d'un refus.

## Récapitulatif

| N° | Cible | Objet | Phase | Dépend de |
| --- | --- | --- | --- | --- |
| DI-N1 | Norma | inscrire l'outil (registre, REGLES § 1, logo, reste à faire) — **faite** (Norma 3.1.0, PR Norma#20) | 0 | ING-01, ING-02 |
| DI-C1 | Clavis | application, rôles, profils, client OpenID Connect | 0 | ING-01, ING-19 |
| DI-M1 | Matrix | rôle `ingenium_app`, schéma, liens de lecture de base, journal — **envoyée** (27 novembre 2026) | 0–1 | ING-01 |
| DI-K1 | Keystone | gel des fonctions d'ingénierie, points transférés | 0 | ING-03 |
| DI-K2 | Keystone | requêtes de référence des vues de reprise — **envoyée** (1er décembre 2026, Keystone#97) | 1 | ING-26 |
| DI-K3 | Keystone | vue durable `pub_equipements_projet` — **envoyée** (1er décembre 2026, Keystone#97) | 1 | R-185 |
| DI-K5 | Keystone (puis Matrix) | publier l'équipe complète des projets et leur niveau de confidentialité | 1 | ING-29, ING-30 |
| DI-K7 | Keystone | démonstration : activités d'ingénierie dans les équipes, référent d'ingénierie, équipements de FTU-052 et EWA-051 | 1 | IN-S07 |
| DI-M2 | Matrix | vues de reprise `keystone.pub_reprise_*` et `pub_equipements_projet` — **envoyée** (1er décembre 2026, Matrix#117) | 1 | DI-K2, DI-K3 |
| DI-X1 | Codex | client d'API de dépôt, lien de lecture | 2 | — |
| DI-X2 | Codex | propriétaire d'un dépôt désigné par son adresse professionnelle (`ownerEmail`) quand il n'a pas de matricule | 2 | — |
| DI-V1 | Vigie | Ingenium appelant des fonctions d'avancement et de demande | 2 | ING-13 |
| DI-M3 | Matrix | publications d'Ingenium | 2 | — |
| DI-K4 | Keystone | écrans en lecture seule, connecteur Ingenium, miroirs | 2–3 | ING-27 |
| DI-O1 | Modulus | vue de la BOM figée des configurations vendues ; bascule des lectures | 2–3 | ING-08 |
| DI-V2 | Vigie | bascule des lectures (articles, nomenclatures) | 3 | DI-M3 |
| DI-R1 | Vector | bascule des lectures | 3 | DI-M3 |
| DI-A1 | Arche | bascule de la lecture du pack | 3 | DI-M3 |
| DI-M4 | Matrix | retrait des vues de Keystone | 4 | phase 3 finie |

---

## DI-N1 · Norma — Inscrire Ingenium dans la suite (faite)

- **État** : faite le 27 novembre 2026 dans Norma 3.1.0 (PR Norma#20, le propriétaire ayant autorisé les changements dans Norma) ; dans `keystone.json`, les points transférés ne seront marqués qu'une fois ING-03 tranchée.

- **Dépôt** : `Yhumiii27/Norma`.
- **Demande** :
  1. `registre/outils.json` : une ligne `ingenium` (nom Ingenium ; `role_metier` « Ingénierie : registre des disciplines,
     P&ID, référentiel technique des articles, nomenclatures d'ingénierie, plans, pack et dossier technique » ; dépôt
     `Yhumiii27/Ingenium` ; schéma `ingenium` ; rôle `ingenium_app` ; ports `dev` 4000, `tests` 4010 ; Clavis
     `ENTRA_ISSUER`, `INGENIUM_ACCESS_FROM_CLAVIS=on` ; commits en anglais) ;
  2. `REGLES.md` § 1 : la ligne du tableau ;
  3. `charte/logos/ingenium.svg` et le code `ingenium` de `ToolLogo` ;
  4. `reste-a-faire/ingenium.json` (points repris de `reste-a-faire/keystone.json` : R-035, R-101, R-102, R-106, R-107,
     R-108, R-109, R-111, R-214, R-191, et R-160 selon ING-11), et dans `keystone.json` ces points marqués transférés ;
  5. version mineure de Norma, `CHANGELOG.md`.
- **Raison** : décision du 27 novembre 2026 ; tout outil de la suite est au registre (ports, rôle, connexion), et
  `norma:check` refuse un outil absent.
- **Sans elle** : pas de `norma:check` vert dans le nouveau dépôt, ports non réservés, pas de logo dans la coque.

## DI-C1 · Clavis — Enregistrer l'application Ingenium

- **Dépôt** : `Yhumiii27/Clavis`.
- **Demande** :
  1. application `ingenium` dans `KNOWN_APPS` et `ROLE_CATALOGUE` (`src/domain/app-roles.ts`) : rôles
     `Ingenium.EngineeringLead`, `Ingenium.Engineer`, `Ingenium.Designer`, `Ingenium.DocumentController`,
     `Ingenium.Reader`, `Ingenium.Admin`, avec la correspondance des sept niveaux communs ;
  2. profils standard : « ingénieur de discipline » et « projeteur / dessinateur » (Ingenium + lecture de Keystone et de
     Codex), « responsable ingénierie » (Ingenium + `englead` de Keystone) ; suggestion du profil d'après l'intitulé de poste ;
  3. client OpenID Connect : `npm run oidc:client -- ingenium <adresse de retour>` (adresse de retour sur `https://ingenium.projectdirection.fr`, donnée à la mise en service).
- **Raison** : connexion et droits par Clavis (Norma § 6) ; Ingenium lit ses rôles dans `clavis.pub_acces`.
- **Sans elle** : personne ne peut se connecter à Ingenium hors démonstration.

## DI-M1 · Matrix — Rôle, schéma et liens de lecture de base

- **État** : validée par le propriétaire le 27 novembre 2026 (« validé pour DI-M1 ») ; envoyée à Matrix le même jour (entrée
  DI-M1 de son `REQUESTS.md`, décision M-29 de Matrix). Côté dépôt de Matrix : rôle et schéma dans le socle et
  `infra/postgres/ajouts/ingenium.sql` pour le serveur en service ; 16 liens préparés (tous sauf les quatre ci-dessous) ;
  `ingenium.pub_journal` (contrat D18) au dépôt des publications. **En attente de leur publication** : `vigie.pub_etudes_securite`,
  `modulus.pub_catalogue_machines`, `matrix.pub_taches`, `matrix.pub_taches_sources`. Reste l'application sur le serveur
  en service (lignes 1.6 et 6.18 de `docs/mise-en-service.md` de Matrix).

- **Dépôt** : `Yhumiii27/Matrix`.
- **Demande** :
  1. rôle `ingenium_app` (NOLOGIN jusqu'à la pose du mot de passe), schéma `ingenium` dans la base commune (`atrium` après le renommage annoncé par Matrix), comme pour
     `modulus_app` et `vector_app` ;
  2. liens de lecture (lecteur `ingenium_app`, nature `lecture`) : `keystone.pub_projets`, `keystone.pub_affectations`,
     `keystone.pub_jalons_projets`, `keystone.pub_activites`, `keystone.pub_articles`, `keystone.pub_nomenclatures`,
     `keystone.pub_pack_ingenierie`, `codex.pub_documents`, `vigie.pub_ordres_modification`, `vigie.pub_eco_approbations`,
     `vigie.pub_eco_effectivite`, `vigie.pub_demandes_recues`, `vigie.pub_etudes_securite`,
     `modulus.pub_catalogue_machines`, `clavis.pub_acces`, `clavis.pub_personnes`, `matrix.pub_sites`, `matrix.pub_filiales`,
     `matrix.pub_taches`, `matrix.pub_taches_sources` (ajoutés à la livraison 1 : Mes tâches et Mes approbations de toute la
     suite) ; raison commune : affichage et contrôle des données d'ingénierie, jamais de copie durable hors des miroirs en lecture ;
  3. publication `ingenium.pub_journal` (contrat D18, lecteur `matrix_app`) d'après la requête de référence de
     `src/server/publications/definitions.ts` (livraison 1).
- **Raison** : Matrix décide de tout accès entre outils (M-17, M-18).
- **Sans elle** : Ingenium fonctionne seulement sur son jeu de démonstration (sources « indisponibles »).

## DI-K1 · Keystone — Geler les fonctions d'ingénierie et transférer les points (selon ING-03)

- **Dépôt** : `Yhumiii27/Keystone`.
- **Demande** : ne plus construire de fonction nouvelle sur les écrans Synthèse, disciplines, P&ID, Articles, Plans,
  Nomenclature (partie ingénierie), Interfaces, pack ingénierie (et CE selon ING-11) ; les points R-035, R-101, R-102, R-106,
  R-107, R-108, R-109, R-111, R-214, R-191 passent à Ingenium ; mention dans `CLAUDE.md` (« System boundaries » : une
  ligne pour Ingenium) ; corrections de défauts toujours admises.
- **Raison** : éviter de construire deux fois (ING-03).
- **Sans elle** : travail fait dans Keystone puis refait dans Ingenium, et données divergentes à la reprise.

## DI-K2 · Keystone — Requêtes de référence des vues de reprise

- **État** : validée par le propriétaire le 1er décembre 2026 (« validé pour DI-K2, DI-K3 et DI-M2 ») ; envoyée et traitée par
  Keystone le même jour (entrée DI-K2 de son `REQUESTS.md`, FAITE ; PR https://github.com/Yhumiii27/Keystone/pull/97) : requêtes de
  référence des huit vues `pub_reprise_*` dans `src/server/publications/definitions.ts` de Keystone, colonnes `nature`,
  `projet_code`, `keystone_id`, `donnees`, puis `confidentialite` ; écarts au § 3 de `docs/delivery-9/notes-di-k2-k3.md` de
  Keystone (équipement des livrables, repères et interfaces nul, plans sans projet, pas de points d’interface, livrable d’une
  rubrique CE publié en `livrable_keystone`, natures en plus `rechange`, `racine`, `comparaison`, numéro de plan `DWG-MC-0031-2`).

- **Dépôt** : `Yhumiii27/Keystone`.
- **Demande** : fournir à Matrix (aucune vue dans une migration de Keystone, M-18) les requêtes de référence, testées par
  Keystone, de vues **temporaires** à un seul lecteur (`ingenium_app`) :
  `pub_reprise_registre_ingenierie` (tables `eng_*` et livrables de `documents` par discipline), `pub_reprise_pid`
  (`pid_sheets`, `pid_tags`, `pid_validation_steps`), `pub_reprise_articles` (`parts` sans prix, `part_equivalents`,
  `assembly_links`, `spare_list_lines`), `pub_reprise_nomenclatures` (`project_bom_lines` avec périmètre, activité,
  équipement, note ; `project_assembly_roots` ; `revision_diffs`, `revision_diff_lines`), `pub_reprise_plans` (`drawings`,
  `drawing_revisions`), `pub_reprise_pack` (`machine_type_pack_families`, `document_types.pack_family`),
  `pub_reprise_interfaces` (`project_interfaces`), `pub_reprise_ce` (`ce_checklist_items`, `ce_files`). Identifiants métier
  seulement (références, numéros, codes projet), aucun `id` technique publié sauf en colonne `keystone_id` pour le
  journal de reprise ; aucune donnée personnelle hors nom du responsable déjà visible dans Keystone.
- **Forme attendue de `pub_reprise_registre_ingenierie`** (lot 2a d'Ingenium, 27 novembre 2026 ; lue par `planRegisterTransfer`,
  `src/domain/transfer.ts`) : une ligne par objet, colonnes `nature` (`regle`, `entree`, `livrable`, `liste`, `controle`,
  `changement`), `projet_code` (nul pour une règle), `keystone_id`, `donnees` (jsonb). Clés de `donnees` : règle `code`, `libelle` ;
  entrée `consommateur`, `document`, `revision`, `confirmee`, `fournisseur` et `titre` (document hors registre) ; livrable `numero`,
  `titre`, `discipline`, `revision`, `etat`, `date`, `auteur`, `destinataires`, `equipement` ; liste `numero`, `discipline`, `nom`,
  `destinataires`, `source`, `document_source`, `genere_le`, `genere_par`, `revision_source` ; contrôle `numero`, `regle`,
  `gravite`, `titre`, `detail`, `discipline`, `etat`, `note`, `ferme_par`, `ferme_le` ; changement `date`, `texte`,
  `destinataires`. Les codes courts de Keystone (`meca`, `elec`, `auto`, `achats`) sont acceptés. Une ligne hors format est
  refusée avec son motif à la reprise, jamais écrasée.
- **Forme attendue de `pub_reprise_pid`** (lot 2b d'Ingenium, 30 novembre 2026 ; lue par `planPidTransfer`, `src/domain/transfer.ts`) :
  mêmes colonnes (`nature`, `projet_code`, `keystone_id`, `donnees`), natures `feuille`, `repere`, `etape`. Clés de `donnees` :
  feuille `numero` (numéro Codex), `titre`, `revision`, `date`, `folios`, `auteur`, `verificateur`, `etat` (`wip`, `under_review`,
  `released`, `obsolete` ou les libellés de Keystone) ; repère `feuille`, `repere`, `description`, `type` (`Instrument`,
  `Equipment`), `perimetre` (`Keystone` = ingénierie du groupe, `Overlay`, `Client`), `article`, `note`, `activite`, `automate`
  (`P`, `S`, `L`), `retour_etat`, `role` (`sensor`, `actuator`, `ctrl`, `passive`), `folio`, `equipement`, `rattache_par`,
  `rattache_le` ; étape `feuille`, `etape` (code) ou `position` (0 à 4, l'ordre de `pid_validation_steps`), `etat` (`todo`,
  `doing`, `done`), `date`, `qui`. Une ligne hors format, d'une feuille inconnue ou d'un projet non publié est refusée avec son
  motif, jamais écrasée.
- **Forme attendue de `pub_reprise_plans`** (lot 2c d'Ingenium, 30 novembre 2026 ; lue par `planDrawingsTransfer`,
  `src/domain/drawings.ts`) : mêmes colonnes, natures `plan` et `revision` ; `projet_code` nul pour un plan standard. Clés de
  `donnees` : plan `numero`, `titre`, `article`, `revision`, `etat` (`wip`, `under_review`, `released`, `obsolete` ou les libellés
  de Keystone), `chemin`, `depose_par`, `depose_le`, `eco`, `formats` (« SLDDRW · PDF »), `pdm_id` ; révision passée `plan`,
  `revision`, `etat`, `depose_le`, `eco`. Ligne hors format, d'un plan inconnu ou d'un projet non publié : refusée avec son motif.
- **Forme attendue de `pub_reprise_articles`** (livraison 3 d'Ingenium, 1er décembre 2026 ; lue par `planPartsTransfer`,
  `src/domain/parts.ts`) : colonnes `nature` (`article`, `equivalent`, `structure`), `keystone_id`, `donnees` (jsonb). Clés de
  `donnees` : article `ref`, `name`, `revision`, `status`, `part_type`, `make_buy` (codes ou libellés de Keystone), `unit`,
  `hs_code`, `hs_non_applicable`, `export_restriction`, `export_verifie`, `fabricant`, `ref_fabricant`, `delai_semaines`,
  `usure_rechange` (`PU`, `PR`), `famille`, `matiere`, `masse_kg`, `note_technique` — jamais un prix ; équivalent `article`,
  `equivalent`, `type` (`equivalent` ou `remplacement`), `note` ; structure `parent`, `enfant`, `quantite`, `position`, `note`. Une
  ligne hors format, en double, vers un article inconnu ou qui ferait un cycle est refusée avec son motif. Tant que la vue n'existe
  pas, Ingenium lit les articles dans `keystone.pub_articles` (six colonnes seulement).
- **Forme attendue de `pub_reprise_nomenclatures`** (livraison 3 ; lue par `planBomTransfer`, `src/domain/bom.ts`) : colonnes
  `nature` (`ligne`), `projet_code`, `keystone_id`, `donnees` avec `article`, `quantite` (pour tout le projet, comme
  `project_bom_lines`), `perimetre` (`Keystone`, `Overlay`, `Client`), `activite`, `equipement` (`EQ-01`, nul = commun au projet),
  `parent`, `note`. Ingenium en fait la révision A de la nomenclature de chaque équipement, quantités par unité de l'équipement.
- **Forme attendue de `pub_reprise_pack`, `pub_reprise_interfaces` et `pub_reprise_ce`** (livraison 4 d'Ingenium, 1er décembre
  2026 ; lues par `planPackTransfer`, `planInterfacesTransfer`, `planCeTransfer`) : mêmes colonnes ; natures et clés de `donnees`
  au § 4 de `docs/DELIVERY-4.md` (pack : `liste_type`, `equipement`, `type_document` ; interfaces : `interface`, `point` ; CE :
  `dossier`, `exigence`).
- **Raison** : Ingenium ne lit Keystone que par des vues `pub_` (ING-26).
- **Sans elle** : pas de reprise des projets en cours ; seuls les nouveaux projets passeraient par Ingenium.

## DI-K3 · Keystone — Vue durable des équipements d'un projet

- **État** : validée le 1er décembre 2026 ; envoyée et traitée par Keystone le même jour (entrée DI-K3 de son `REQUESTS.md`,
  FAITE ; PR https://github.com/Yhumiii27/Keystone/pull/97) : `projet_code`, `ref`, `type_machine`, `quantite`, `libelle`,
  `position`, `code_catalogue`, `maj_le`, puis `version_catalogue`, `besoin_ref`, `confidentialite` ; lecteur `ingenium_app`.

- **Dépôt** : `Yhumiii27/Keystone`.
- **Demande** : requête de référence de `keystone.pub_equipements_projet` (projet, référence d'équipement, type de machine,
  quantité, position, code catalogue Modulus si connu, `maj_le`), lecteur `ingenium_app` (et `vigie_app` si utile). Colonnes lues
  par Ingenium depuis la livraison 3 (`src/server/integrations/keystone/equipments.ts`) : `projet_code`, `ref` (`EQ-01`),
  `type_machine`, `quantite`, `libelle`, `position`, `code_catalogue` (code machine de Modulus : il relie l'équipement à la ligne
  de la BOM vendue, ING-53) — d'après `project_equipments` (R-185).
- **Raison** : R-185, chaque ligne de nomenclature, repère et livrable d'Ingenium se rattache à un équipement.
- **Sans elle** : Ingenium ne sait pas à quel équipement se rattache une ligne ; nomenclature multi-équipements
  impossible.

## DI-K5 · Keystone — Publier l'équipe complète des projets et leur confidentialité (ING-29, ING-30)

- **Dépôt** : `Yhumiii27/Keystone` (la publication elle-même est définie et appliquée par Matrix, M-18 : entrée dans son
  `REQUESTS.md` une fois la requête de référence prête).
- **Demande** :
  1. une colonne **en fin** de `keystone.pub_projets` : `confidentialite` (`'normal'` | `'confidentiel'`), le niveau que
     Keystone donne à chaque projet, industriel ou R&D (décision du propriétaire du 27 nov. 2026 : « c'est donc Keystone qui
     donnera le niveau de confidentialité à Ingenium et aux autres softs ») ;
  2. une vue `keystone.pub_equipes_projets` : une ligne par projet et par personne de l'équipe — `projet_code`, `matricule`,
     `personne_nom`, `email` (ou l'identifiant Clavis de la personne), `origine` (`'affectation'` : affectée à une tâche du
     planning | `'partie_prenante'` : ajoutée à la liste des parties prenantes), `activite` ; pour un projet confidentiel,
     exactement les personnes à qui le responsable du projet a ouvert l'accès ;
  3. lecteur `ingenium_app` (lien de lecture déclaré à Matrix ; d'autres outils peuvent s'en servir : Codex pour ses
     documents, Crucible…).
- **Raison** : ING-30 (« Keystone publie qui fait partie de l'équipe des projets et les autres outils peuvent s'en servir ») et
  ING-29 (un projet confidentiel n'apparaît qu'à son équipe). Ingenium ne garde ni indicateur de confidentialité ni liste de
  membres : il lit les deux dans Keystone (miroir du connecteur, `src/server/integrations/keystone/sync.ts`), qui lit déjà
  ces colonnes si elles existent (`select *`) et la vue si elle est accordée.
- **Sans elle** : l'équipe se limite aux affectations de `keystone.pub_affectations` (les parties prenantes ne voient pas
  leurs projets dans « Mes projets ») et **aucun projet n'est confidentiel** dans Ingenium : un projet R&D confidentiel de
  Keystone y serait visible de tous tant qu'il est en cours. À traiter avant de brancher Ingenium sur les vues réelles
  si un projet confidentiel existe.
- **État** : brouillon, rien n'est envoyé sans le « validé » du propriétaire.

## DI-K7 · Keystone — Une démonstration qui parle d'ingénierie (IN-S07)

- **Dépôt** : `Yhumiii27/Keystone` (jeu de démonstration seulement : aucune vue ni colonne nouvelle).
- **Contexte** : depuis IN-S07 (1er décembre 2026), la démonstration d'Ingenium est celle de Keystone : mêmes 18 projets, même
  projet confidentiel FTU-052 (une demande DI-K6 d'un projet confidentiel de démonstration n'est donc pas nécessaire), personas
  d'Ingenium = personnes de Keystone (même nom, même adresse `@atrium.example`). La discipline d'un membre d'équipe se déduit de
  l'activité publiée (`disciplineOfActivity`) ; les activités de Keystone étant des corps de métier (« Steel erection »,
  « Lighting & power distribution »…), Ingenium les reconnaît, mais il manque des ingénieurs par discipline.
- **Demande** (jeu de démonstration de Keystone) :
  1. des tâches d'ingénierie nommées par discipline sur HLT-026, NDC-031 et EWA-051 (« Ingénierie process — … »,
     « Ingénierie électrique — … », « Automatisme — … », « Ingénierie mécanique — … »), affectées à des personnes **avec une
     adresse** publiée (aujourd'hui seules les personnes qui se connectent à Keystone en ont une) — par exemple Julien Wagner
     (mécanique), Léa Marchand (process), une personne électricienne et une automaticienne ;
  2. un moyen de distinguer le référent d'ingénierie d'un projet des autres référents (aujourd'hui Gabriel Comte, référent
     qualité de HLT-026, et Antoine Girard ont tous deux le rôle `referent` ; Ingenium prend les deux pour responsables
     d'ingénierie) : par exemple une activité « Responsable ingénierie » ou un rôle `engineering_referent` ;
  3. Antoine Girard (responsable d'ingénierie de Keystone) dans l'équipe de NDC-031 ;
  4. un équipement pour FTU-052 (banc d'essai) et pour EWA-051 dans `project_equipments` (lu par `pub_equipements_projet`).
- **Raison** : en `INGENIUM_KEYSTONE=views`, « Mes projets » et les droits d'écriture par discipline viennent de l'équipe publiée
  par Keystone ; sans ingénieurs nommés, seuls le responsable d'ingénierie et quelques personnes ont un droit d'écriture, et la
  discipline process n'a personne sur HLT-026.
- **Sans elle** : la démonstration reste utilisable (le responsable d'ingénierie écrit dans toutes les disciplines ; le persona
  ingénieur écrit en mécanique sur HLT-026), mais les écarts du `docs/DELIVERY-4.md` § 8 demeurent.
- **État** : brouillon, rien n'est envoyé sans le « validé » du propriétaire.

## DI-M2 · Matrix — Appliquer les vues de reprise

- **État** : validée le 1er décembre 2026 ; envoyée à Matrix le même jour (entrée DI-M2 de son `REQUESTS.md`, OUVERTE ; PR
  https://github.com/Yhumiii27/Matrix/pull/117). En attente de l’application des neuf vues et des liens `ingenium_app`.

- **Dépôt** : `Yhumiii27/Matrix`.
- **Demande** : définir et appliquer `keystone.pub_reprise_*` (DI-K2) et `keystone.pub_equipements_projet` (DI-K3) d'après
  les requêtes de référence, avec les liens de lecture `ingenium_app` ; les vues de reprise sont marquées temporaires et
  retirées à la demande d'Ingenium après chaque import.
- **Raison / sans elle** : comme DI-K2.

## DI-X1 · Codex — Dépôt de documents par Ingenium

- **Dépôt** : `Yhumiii27/Codex`.
- **Demande** : un client d'API pour Ingenium sur `POST /api/documents` (dépôt d'un livrable ou d'une nouvelle révision,
  types de la famille `ingenierie_conception` : `PID`, `PFD`, `SCH`, `GA`, `LST`, `BOM`, `FDS`, `EXG`, `HMI`, `VAR`,
  `LDC`), « Ingenium » comme application d'origine ; et, quand elle existera, l'API de décision d'une étape de circuit
  (`POST /api/documents/:numéro/approvals`, aujourd'hui `TODO(codex)` côté Keystone) pour les étapes des livrables
  d'ingénierie.
- **Précisions du lot 2b** (30 novembre 2026 ; client construit : `src/server/integrations/codex/deposit.ts`) : Ingenium dépose
  un **nouveau** livrable (document de projet, `attachment: project`, `projectCode` = code Keystone, `origin: interne`,
  `ownerMatricule` = matricule de la personne, lu dans l'annuaire de la suite `clavis.pub_personnes` (par identifiant Clavis,
  puis par adresse ; correctif d'audit du 1er décembre 2026), à défaut dans l'équipe publiée par Keystone (voir DI-X2 sans
  matricule), `sourceRef` = `ingenium:<projet>/<discipline>/<empreinte>`) ;
  il demande un jeton et / ou un secret propres (`CODEX_DOCUMENTS_TOKEN`, `CODEX_DOCUMENTS_SECRET` côté Ingenium, ≥ 32 caractères)
  et le code du département propriétaire des dépôts (ING-36, défaut `ING`, à créer dans le référentiel de Codex s'il n'existe
  pas). Le dépôt d'une **nouvelle révision** d'un document existant et la décision d'une étape de circuit attendent une API de Codex.
- **Raison** : Codex héberge tous les documents ; Ingenium n'en garde que les références.
- **Sans elle** : les livrables se déposent à la main dans Codex ; Ingenium ne peut que les lire.

## DI-X2 · Codex — Propriétaire d'un dépôt désigné par son adresse professionnelle

- **État** : brouillon (audit du 1er décembre 2026), non envoyé ; à présenter au propriétaire avant tout « validé ».
- **Dépôt** : `Yhumiii27/Codex`.
- **Demande** : sur `POST /api/documents`, accepter `ownerEmail` (adresse professionnelle de l'annuaire, comparée sans
  casse aux utilisateurs de Codex) comme troisième façon de désigner le propriétaire, à côté de `ownerId` et
  `ownerMatricule` ; deux désignations données et différentes : refus `owner_ambiguous`, comme aujourd'hui ; adresse
  inconnue : `unknown_user`. (Variante acceptable : `ownerClavisId`, l'identifiant Clavis que Codex garde déjà dans
  `users.clavis_person_id`.)
- **Raison** : Ingenium désigne le déposant par le matricule commun à la suite, lu dans `clavis.pub_personnes` puis dans
  l'équipe publiée par Keystone. Une personne sans matricule (prestataire, compte d'essai, jeu de démonstration dont
  l'équipe Keystone ne publie pas les matricules) n'est connue que par son adresse : Ingenium l'envoie déjà en `ownerEmail`
  (`src/domain/codex.ts`, `depositOwnerOf`), que Codex ignore aujourd'hui (refus « ownerId requis », affiché tel que Codex
  le donne).
- **Sans elle** : le dépôt depuis Ingenium reste impossible pour une personne sans matricule ; elle dépose à la main dans
  Codex puis saisit le numéro dans le registre.

## DI-V1 · Vigie — Ingenium appelant des fonctions de modification technique

- **Dépôt** : `Yhumiii27/Vigie`.
- **Demande** :
  1. ajouter `ingenium_app` à `inbound_callers` pour `vigie.pub_signaler_avancement_eco` (clé `englead` seulement ; la clé
     `pm` reste à `keystone_app`) ;
  2. permettre à Ingenium d'ouvrir une demande de modification (ECR) depuis un article, un plan ou une nomenclature : soit
     `ingenium_app` appelant de `vigie.pub_creer_demande_modification` (aujourd'hui pour Codex), avec `source = 'ingenium'`
     et `part_ref` / `keystone_project_code`, soit une nouvelle fonction `vigie.pub_demander_modification` ;
  3. lien profond « Ouvrir dans Ingenium » depuis un article d'ECO (adresse `INGENIUM_URL/reference/parts/<ref>`).
  Depuis la livraison 3, Ingenium appelle `vigie.pub_creer_demande_modification(p_id_externe, 'modification', <référence
  ART-…>, motif, description, <identifiant de la personne>, <nom>, NULL, NULL, horodatage)` (mode `INGENIUM_VIGIE=views`,
  `src/server/integrations/vigie/ecr.ts`) : la fonction n'admet aujourd'hui que `codex_app` et un document de Codex ; il faut
  admettre `ingenium_app` (outil `ingenium`) et une référence d'article en `p_document` (ou une fonction dédiée de même forme).
  En attendant, la demande reste « en attente d'envoi » et la tâche `vigie-outbox` la renvoie.
- **Raison** : ING-13 — Vigie garde les ECO ; la clé du responsable ingénierie se donne dans son outil.
- **Sans elle** : la clé « englead » reste dans Keystone, et les ingénieurs ouvrent Vigie pour toute demande.

## DI-M3 · Matrix — Publications d'Ingenium

- **Dépôt** : `Yhumiii27/Matrix`.
- **Demande** : définir et appliquer, d'après les requêtes de référence d'Ingenium (`src/server/publications/definitions.ts`),
  `ingenium.pub_articles` et `ingenium.pub_nomenclatures` (**mêmes colonnes, même ordre** que les vues de Keystone,
  colonnes nouvelles en fin), `ingenium.pub_pack_ingenierie` (contrat K-08 d'Arche), `ingenium.pub_structures_articles`,
  `ingenium.pub_plans`, `ingenium.pub_avancement_ingenierie`, `ingenium.pub_journal` (journal unifié) et
  `ingenium.pub_taches` (contrat `norma/contrats/taches-v1.md`, réuni dans `matrix.pub_taches`) — les requêtes de référence de
  `pub_journal`, `pub_taches` et `pub_avancement_ingenierie` sont prêtes depuis le lot 2a, celle de `ingenium.pub_couverture_pid`
  (couverture P&ID par feuille, lue par Keystone sur la fiche projet) depuis le lot 2b, celle de `ingenium.pub_plans` (miroir des
  plans du coffre, lue par Keystone et Vigie) depuis le lot 2c, celles de `ingenium.pub_articles`, `pub_structures_articles` et
  `pub_nomenclatures` depuis la livraison 3 (colonnes de Keystone d'abord, même ordre, puis les nouvelles en fin), celles de `ingenium.pub_pack_ingenierie` (exactement les
  colonnes de `keystone.pub_pack_ingenierie`, contrat K-08, lecteur `arche_app`) et de `ingenium.pub_dossiers_ce` (dossiers CE par
  équipement, lecteur `keystone_app`, ING-66) depuis la livraison 4 ; liens de lecture : `keystone_app`, `vigie_app`, `modulus_app`,
  `vector_app`, `arche_app` selon la vue (`PERIMETRE.md` § 5.1) ; lien d'exécution `ingenium_app` →
  `vigie.pub_signaler_avancement_eco` (et la fonction de demande, DI-V1).
- **Raison** : Matrix possède les vues `pub_` (M-18).
- **Sans elle** : aucun lecteur ne peut basculer ; Keystone reste la source.

## DI-K4 · Keystone — Lecture d'Ingenium et écrans en lecture seule

- **Dépôt** : `Yhumiii27/Keystone`.
- **Précision de la livraison 4** (1er décembre 2026) : pack, interfaces et dossiers CE — carte du pack lue dans
  `ingenium.pub_pack_ingenierie`, état « dossier complet » de la mise en service lu dans `ingenium.pub_dossiers_ce` (ING-66), écrans
  Interfaces et CE en lecture seule puis retirés ; le dossier CE ne bascule pas avant le 21 janvier 2027 (ING-62).
- **Demande** (objet par objet, à la bascule) : écran en lecture seule avec bandeau « Tenu dans Ingenium depuis le … » et lien
  profond, Server Functions d'écriture refusées ; connecteur `src/server/integrations/ingenium/` (miroirs en lecture des
  articles, de la nomenclature, de l'avancement, du pack ; « source indisponible » affichée) ; nomenclature : miroir de même
  forme que `project_bom_lines` pour `dal/purchasing.ts`, `dal/budget.ts`, `dal/fleet.ts` et l'écran Expéditions, tests dorés
  inchangés ; retrait de la clé « englead » de « Mes approbations » ; « Nouvel article » → « Demander un article » (API
  d'Ingenium) ; liens de lecture `keystone_app` → vues d'Ingenium (à déclarer à Matrix) ; en phase 4, retrait de la
  navigation et nouvelle migration de suppression ou d'archivage (ING-27) après le retrait des vues par Matrix.
- **Raison** : une seule source par objet.
- **Sans elle** : double saisie et données divergentes.

## DI-O1 · Modulus — BOM vendue et lecture des articles

- **Dépôt** : `Yhumiii27/modulus`.
- **Demande** :
  1. (ING-08 décidée par défaut) une vue `modulus.pub_bom_configurations_vendues` **sans budget ni prix** (BOM figée de la
     configuration vendue), lecteur `ingenium_app`, une ligne par article d'une ligne vendue : `configuration_ref`, `version`,
     `en_vigueur`, `projet_code`, `ligne`, `machine_code`, `quantite_machines`, `article`, `designation`, `quantite` (pour la
     ligne, toutes machines comprises), `unite`, `origine` (code de l'option, nul pour la BOM de base), `maj_le` — d'après le
     `bom` de chaque ligne de `sold_configurations.content` (requête proche de `PUB_BUDGETS_CONFIGURATIONS`, sans ses colonnes de
     budget et de prix). Lue par Ingenium depuis la livraison 3 (`src/server/integrations/modulus/sold-bom.ts`, mode
     `INGENIUM_MODULUS`) pour amorcer la nomenclature d'un équipement et calculer l'écart ;
  2. en phase 3, bascule de `keystone.pub_articles` vers `ingenium.pub_articles` (D-5 : « un article manquant se crée dans
     Keystone » devient « … dans Ingenium ») et lecture des structures par `ingenium.pub_structures_articles`.
- **Raison** : la nomenclature d'un projet part de ce qui a été vendu ; le référentiel technique change de propriétaire.
- **Sans elle** : nomenclature saisie depuis rien ; Modulus lit une vue de Keystone qui finira retirée.

## DI-V2 · Vigie — Bascule des lectures d'articles et de nomenclatures

- **Dépôt** : `Yhumiii27/Vigie`.
- **Demande** : lire `ingenium.pub_articles` et `ingenium.pub_nomenclatures` à la place des vues de Keystone pour la
  proposition d'effectivité des ECO (`proposeEffectivity`, `src/server/integrations/keystone/views.ts` → dossier
  `ingenium/`, contrats `test/fixtures/contracts/`, `src/db/foreign.ts`) ; colonnes identiques.
- **Raison / sans elle** : la vue de Keystone sera retirée ; l'effectivité serait calculée sur une nomenclature figée.

## DI-R1 · Vector — Bascule des lectures

- **Dépôt** : `Yhumiii27/vector`.
- **Demande** : `keystone.pub_nomenclatures` et `keystone.pub_articles` → vues d'Ingenium pour le contrôle du colisage
  (`src/server/integrations/connectors.ts`) ; colonnes identiques.
- **Raison / sans elle** : comme DI-V2.

## DI-A1 · Arche — Bascule de la lecture du pack ingénierie

- **Dépôt** : `Yhumiii27/Arche`.
- **Précision de la livraison 4** (1er décembre 2026) : la requête de référence est prête (`src/server/publications/definitions.ts`,
  colonnes et formule de Keystone) ; écarts : les pièces sont les livrables du registre d'Ingenium (ING-64) et un projet confidentiel
  n'est pas publié (ING-65).
- **Demande** : `keystone.pub_pack_ingenierie` → `ingenium.pub_pack_ingenierie` (contrat K-08 inchangé) dans
  `src/server/integrations/keystone/` (ou un dossier `ingenium/`), `src/domain/pack.ts`, simulation de démonstration ;
  `docs/CONTRATS.md` mis à jour.
- **Raison / sans elle** : critère G2 « pack ingénierie > 80 % » calculé sur une vue retirée.

## DI-M4 · Matrix — Retrait des vues de Keystone

- **Dépôt** : `Yhumiii27/Matrix`.
- **Demande** : quand plus aucun lien de lecture n'en dépend, retirer `keystone.pub_articles`, `keystone.pub_nomenclatures`,
  `keystone.pub_pack_ingenierie` ; retirer chaque `keystone.pub_reprise_*` dès la fin de son import.
- **Raison** : Keystone ne peut supprimer ses tables d'ingénierie (nouvelle migration) qu'une fois les vues qui les lisent
  retirées.
- **Sans elle** : les tables restent dans Keystone (archive de fait) ; aucun effet pour les utilisateurs.
