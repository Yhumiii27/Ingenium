# Livraison 3 — Référentiel technique et nomenclature d'ingénierie (1er décembre 2026)

Consigne du propriétaire : « priorise le dev et rapatriement vers Ingenium, que l'outil soit représentatif et fonctionnel
rapidement » (1er décembre 2026). Périmètre : `docs/PLAN.md`, ligne « 3 ». Les réponses par défaut d'ING-06, ING-07, ING-08,
ING-13 et ING-17 (décidées le 30 novembre, P-10) sont appliquées (P-11 de `docs/DECISIONS.md`). La bêta tourne sur les données
de l'entreprise fictive « Orvane Industries » (P-10), alignées sur les codes du jeu de démonstration de Keystone.

## 1. Ce que construit la livraison 3

| Sujet | Où |
| --- | --- |
| **Référentiel technique** — règles pures : vocabulaires repris de Keystone (types, fabriqué / acheté, unités, usure / rechange, codes de Keystone pour publier les mêmes valeurs), ce qui manque pour valider (code SH ou « sans objet », contrôle export, délai et référence fabricant d'un article acheté, spec 02), passages de statut (validé ; périmé et obsolète seulement sur un ECO libéré dans Vigie), révisions (A → B → … → AA), structures sans cycle et arbre, lecture du **fichier XML de numérotation** (ING-D5) et prochain numéro libre d'une famille, lecture des libellés de Keystone, plan de reprise, filtres et indicateurs | `src/domain/parts.ts` |
| Tables : `parts` (sans prix ni stock), `part_revisions` (historique en ajout seul), `part_equivalents` (équivalent ou remplacement), `assembly_links` (structures), `ecr_requests` (file d'envoi des demandes de modification vers Vigie) ; contraintes sur chaque colonne ; un article tenu par Ingenium n'est jamais supprimé et sa référence ne change jamais (déclencheurs) | `src/server/db/schema/parts.ts` ; migrations 0009, 0010 |
| **Une seule source par objet** : jusqu'à la bascule des articles, miroir de `keystone.pub_reprise_articles` (forme demandée en DI-K2 ; à défaut `keystone.pub_articles`) réécrit à chaque lecture de Keystone, toute écriture refusée ; bascule = reprise à blanc puis appliquée une fois (« Essai à blanc des articles », « Basculer les articles ») ; ensuite Ingenium est le seul écrivain | `src/server/integrations/keystone/parts.ts`, `parts-demo.ts` |
| Server Functions : créer un article (numéro de la famille choisie dans le fichier de numérotation, sinon référence saisie), modifier ses données techniques (non validé seulement), nouvelle révision (l'article repasse non validé), valider / marquer périmé / obsolète (responsable ingénierie ; ECO exigé pour les deux derniers), équivalents, composants (jamais de cycle ; ensemble validé figé), « Demander une modification » (ECR chez Vigie) ; droits, verrou optimiste, journal, projection des tâches dans la transaction | `src/features/parts/actions.ts`, `forms.tsx`, `views.tsx` |
| Écrans du référentiel technique (n'étaient que des emplacements) : **Articles** (filtres statut / type / recherche dans l'URL, indicateurs, ce qui manque pour valider), **fiche article** (données techniques, validation et historique, structure, équivalents, cas d'emploi dans les nomenclatures des projets du périmètre, plans liés, repères P&ID, demandes à Vigie), **Structures**, **Pièces d'usure et de rechange**, **Modifications techniques** (demandes envoyées à Vigie, lien profond) | `src/app/(app)/reference/parts/`, `structures/`, `spares/`, `changes/` |
| **Nomenclature d'ingénierie** — règles pures : une nomenclature par équipement du projet (R-185 ; nul = commun au projet), en révisions (une seule en cours, une diffusée figée), quantités par unité de l'équipement, arbre d'assemblage, **écart avec la BOM vendue** de Modulus (ING-08) et comparaison de révisions **calculés**, rattachement d'une ligne vendue à un équipement par le code catalogue (ING-53), plan de reprise de Keystone | `src/domain/bom.ts` |
| Tables : `bom_revisions`, `bom_lines` ; une révision diffusée est figée et ses lignes ne changent plus (déclencheurs), une révision tenue par Ingenium n'est jamais supprimée | `src/server/db/schema/bom.ts` ; migrations 0009, 0010 |
| Équipements des projets lus dans `keystone.pub_equipements_projet` (DI-K3 ; simulés dans la démonstration), miroir `equipment_mirror` écrit par le seul connecteur ; étape de stade (`phase_code`) ajoutée au miroir des projets pour `pub_nomenclatures` | `src/server/integrations/keystone/equipments.ts`, `src/server/db/schema/mirror.ts` |
| Reprise des nomenclatures depuis `keystone.pub_reprise_nomenclatures` (DI-K2) : chaque équipement devient sa révision A ; la bascule n'est appliquée qu'après celle des articles (ordre de `docs/spec/06` § 2) | `src/server/integrations/keystone/bom.ts`, `bom-demo.ts` |
| BOM vendue lue dans `modulus.pub_bom_configurations_vendues` (forme demandée en DI-O1 : jamais un budget ni un prix ; `INGENIUM_MODULUS` off \| simulation \| views), à l'affichage | `src/server/integrations/modulus/sold-bom.ts` |
| Server Functions : ajouter / modifier / retirer une ligne de la révision en cours (équipe du projet : ingénieurs et projeteurs ; jamais un article obsolète ; parent présent sur la nomenclature), **amorcer depuis la BOM vendue** (révision vide), **diffuser** (responsable ingénierie : la révision diffusée avant elle devient remplacée), **nouvelle révision** (recopie de la dernière diffusée) | `src/features/bom/actions.ts`, `forms.tsx`, `views.tsx` |
| Écran **Nomenclature** du projet : par équipement, arbre des lignes (par unité et pour le projet, périmètre, activité, origine, statut de l'article), écart avec la BOM vendue, révisions et changements depuis la précédente ; sans prix | `src/app/(app)/projects/[code]/[screen]/page.tsx` |
| **Charge** du projet par discipline en lecture (ING-17) : affectations en cours de `keystone.pub_affectations` (période, heures prévues), lues à l'affichage | `src/server/integrations/keystone/workload.ts`, `src/features/bom/workload.tsx` |
| **Demandes de modification vers Vigie** (ING-13) : file `ecr_requests`, envoi après la transaction par `vigie.pub_creer_demande_modification` (`INGENIUM_VIGIE=views`, une fois DI-V1 faite), numéro simulé dans la démonstration ; tâche `vigie-outbox` toutes les 15 minutes | `src/server/integrations/vigie/ecr.ts`, `src/server/jobs/registry.ts` |
| Tâches propres : **« Article à valider »** (approbation des responsables ingénierie des équipes, article non validé sans rien qui manque) et **« Article à compléter »** (tâche de la personne qui l'a créé) ; Accueil « Ma discipline » : articles à valider | `src/domain/own-tasks.ts`, `src/server/tasks/projection.ts`, `src/app/(app)/page.tsx` |
| Publications (requêtes de référence testées, aucune vue dans une migration) : **`ingenium.pub_articles`** (exactement les colonnes de `keystone.pub_articles`, même ordre, mêmes codes, puis `hs_code`, `export_restriction`, `unit`, `wear_spare`, `lead_weeks`, `maj_le`), **`pub_structures_articles`** (`parent`, `enfant`, `quantite`, `position`, `maj_le`), **`pub_nomenclatures`** (exactement `project_code`, `stage`, `part_ref`, `quantity` de Keystone, puis `equipment_ref`, `scope`, `revision`, `maj_le` ; jamais un projet confidentiel) — publiées une fois l'objet basculé ; `pub_couverture_pid` lit désormais le référentiel (`parts`) | `src/server/publications/definitions.ts` |
| Démonstration : équipements des projets, reprise des articles (28 articles, 11 liens de structure, 2 remplacements) puis des nomenclatures (21 lignes sur HLT-026, NDC-031 et le projet confidentiel RDP-072), rév. A des treuils de HLT-026 diffusée et rév. B commencée, un article créé par le projeteur depuis le fichier de numérotation (données à compléter), une demande de modification simulée | `src/server/db/seed/fictitious/seed.ts` |

## 2. Écarts et choix

- **Pas de listes de rechange séparées** (`spare_lists` de l'esquisse du modèle) : la pièce d'usure ou de rechange est l'indicateur
  `wear_spare` de l'article (celui que publie Keystone) et l'écran montre les ensembles dont elle est un composant ; les commandes
  de rechange et le stock restent dans Keystone.
- **Retrait d'une ligne de nomenclature en cours, d'un équivalent, d'un composant** : suppression journalisée (motif pour un
  équivalent) ; les révisions diffusées gardent leurs lignes (figées par la base). Un article tenu par Ingenium n'est jamais
  supprimé.
- **Périmé / obsolète** : sur un numéro d'ECO saisi par le responsable ingénierie, tant que l'effectivité des ECO de Vigie n'est pas
  lue (ING-52).
- **`part_mirror`** (lot 2b) reste écrit depuis `keystone.pub_articles` mais n'est plus lu : le P&ID, les plans et la couverture
  P&ID lisent le référentiel `parts` (miroir de Keystone avant la bascule, Ingenium ensuite).
- La clé « responsable ingénierie » des ECO (`vigie.pub_signaler_avancement_eco`) vient avec la livraison 4.

## 3. Ce qu'attendent les autres outils

| Outil | Demande | Sans elle |
| --- | --- | --- |
| Keystone | DI-K2 : `pub_reprise_articles`, `pub_reprise_nomenclatures` (formes ci-dessus et `docs/DEMANDES.md`) ; DI-K3 : `pub_equipements_projet` avec `code_catalogue` | articles lus dans `keystone.pub_articles` seulement ; nomenclatures non reprises ; une seule nomenclature « commune au projet » |
| Matrix | DI-M2 : appliquer ces vues et les liens de lecture `ingenium_app` ; DI-M3 : publier `ingenium.pub_articles`, `pub_structures_articles`, `pub_nomenclatures` d'après les requêtes de référence ; lien de lecture `ingenium_app` → `modulus.pub_bom_configurations_vendues` et d'exécution → `vigie.pub_creer_demande_modification` | lecteurs restés sur Keystone ; connecteurs en `simulation` ou `off` |
| Modulus | DI-O1 : `modulus.pub_bom_configurations_vendues` sans budget ni prix (forme dans `docs/DEMANDES.md`) | nomenclature amorcée à la main, écart non calculé |
| Vigie | DI-V1 : admettre `ingenium_app` (outil `ingenium`) dans `pub_creer_demande_modification` avec une référence d'article | les demandes restent « en attente d'envoi » ; ouvertes à la main dans Vigie |

## 4. Variables d'environnement nouvelles

`INGENIUM_MODULUS` et `INGENIUM_VIGIE` (off | simulation | views ; défaut : simulation sur une base de démonstration, off sinon ;
« simulation » refusée avec `INGENIUM_SEED=production`), `INGENIUM_NUMBERING_FILE` (chemin du fichier XML de numérotation ;
non posé : le fichier fictif de la bêta sur une base de démonstration, aucun sinon). Toutes décrites dans `.env.example`.

## 5. Questions ouvertes (à porter dans `decisions/ingenium.json` de Norma)

ING-48 à ING-53 (`docs/DECISIONS.md`) : démonstration basculée, révision publiée, quantités par unité, modification d'un article
validé, périmé / obsolète sans lecture de Vigie, rattachement d'une ligne vendue à un équipement. Leur réponse par défaut ★
s'applique.

## 6. Vérifications

`npx next typegen && npm run typecheck && npm run lint && npm test && npm run norma:check`, `npm run build`, `npm run test:smoke`
(serveur `next start --port 4010` sur la base de démonstration) — vertes le 1er décembre 2026.
