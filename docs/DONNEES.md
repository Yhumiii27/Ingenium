# Ingenium — données à fournir

Le propriétaire (ou les équipes qu'il désigne) fournira ces données. Elles sont aussi sur la page « Suivi Atrium »
(questions `ingenium:ING-D1` à `ING-D5`, réponse saisie en note). Les fichiers réels ne vont pas dans Git s'ils nomment des
personnes, des clients ou des projets réels : ils se déposent dans Codex et leur référence est notée ici. **Aucun nom de
personne** : un rôle (« responsable process ») suffit.

| # | Donnée | Contenu attendu | Exemple de forme | Qui la tient sans doute | Livraison |
| --- | --- | --- | --- | --- | --- |
| ING-D1 | Disciplines, référents et effectifs | Une ligne par discipline : code, libellé, rôle du référent (pas de nom ici), nombre d'ingénieurs et de projeteurs, outils utilisés. | process ; Process ; responsable process ; 4 ingénieurs ; 2 projeteurs ; AutoCAD P&ID, Excel / … | responsable ingénierie | L2 |
| ING-D2 | Règles de cohérence entre disciplines | Une ligne par règle : disciplines concernées, ce qui est comparé, gravité (bloquante ou non). Keystone en a 6 de démonstration. | process ↔ électrique ; puissance des moteurs de la liste process = bilan de puissance ; bloquante / … | ingénieurs de discipline | L2 |
| ING-D3 | Exemples d'exports natifs (EPLAN, TIA Portal, SolidWorks, AutoCAD P&ID) | Pour construire la lecture réelle des listes (R-107) : un fichier anonymisé par outil et par type de liste, et où ils sont déposés (Codex). | EPLAN ; liste des matériels ; .xlsx ; référence Codex … / TIA Portal ; table des variables API ; .xlsx ; … | ingénieurs de discipline, projeteurs | L2 |
| ING-D4 | Liste type réelle du pack ingénierie (C-9) | Par type de machine : familles, poids (total 100 %), nombre minimal de pièces attendues. La liste actuelle est provisoire (5 familles à 20 %). | EMP ; pid 25 % (1) ; bom 25 % (1) ; layout 20 % (1) ; electrique 20 % (2) ; analyse_fonctionnelle 10 % (1) / … | responsable ingénierie, direction de portefeuille | L4 |
| ING-D5 | Fichier XML de numérotation des articles (D9-18) et système maître (A-1b) | Le fichier XML (anonymisé) ou sa structure, son emplacement sur le serveur local, et la réponse de l'ingénierie : 3DEXPERIENCE ou SolidWorks PDM attribue-t-il les numéros ? | Système maître : … / Emplacement du fichier : … / Structure : <article ref=… /> | ingénierie, DSI | L3 |

## Comment les transmettre

1. Remplir un tableau (CSV `;` ou Excel) avec les colonnes de l'exemple, ou déposer les fichiers d'origine anonymisés.
2. Le déposer dans Codex (ou le transmettre dans la session) en indiquant le numéro ING-Dn.
3. Claude contrôle le fichier (colonnes, codes, doublons), signale les écarts, puis l'utilise dans la livraison concernée
   (import journalisé, rejouable).

## Données fictives de la bêta (propriétaire, 30 novembre 2026)

Réponse du propriétaire à ING-21 et à ING-D1…ING-D5 : « La beta ne doit avoir que des données fictives. Crée donc des données
pour une entreprise fictive. » La bêta d'Ingenium tourne donc sur les données d'une entreprise **qui n'existe pas**,
« Orvane Industries » (machines de manutention et unités de procédé ; nom commun au jeu de démonstration de tous les outils de la
suite, décision du propriétaire du 30 nov. 2026, comme Arche), posée sur les codes de projet du jeu de démonstration de
Keystone (HLT-026, NDC-031, le projet confidentiel FTU-052…) et sur les personnes de sa démonstration (`@atrium.example`, IN-S07). Source unique :
`src/server/db/seed/fictitious/` (`company.ts`, `exports.ts`, `seed.ts`) ; les fichiers sont recopiés dans
`tests/fixtures/native-exports/` par `npm run fixtures:exports` (le test `exports.test.ts` vérifie les copies). Aucune personne,
entreprise, client ou projet réel.

| Donnée | Ce qui en tient lieu dans la bêta | Où |
| --- | --- | --- |
| ING-D1 | Process : responsable process, 4 ingénieurs, 2 projeteurs, AutoCAD P&ID et tableur ; Mécanique : 6 / 5, SolidWorks et SolidWorks PDM ; Électrique : 4 / 3, EPLAN Electric P8 ; Automatisme : 5 / 0, TIA Portal (colonnes `lead_role`, `engineers`, `designers`, `tools` de `disciplines`, montrées dans « Disciplines et référents ») | `FICTITIOUS_DISCIPLINES` |
| ING-D2 | Les six règles de Keystone, rendues concrètes par les détections de l'assistant d'import : liste des instruments ↔ instruments du P&ID (`revision`) ; liste des appareils ↔ appareils électriques du P&ID, préfixes M, VFD, XV, SW, TR, SIS, HMI (`process-electrical`) ; table des variables ↔ repères du P&ID câblés à un automate (`process-automation`, bloquante) ; adresses de la liste des appareils ↔ adresses de la table des variables (`electrical-automation`) ; nomenclature (colonne Repère) ↔ équipements mécaniques du P&ID, préfixes P, M, T, V, AG, CV (`process-mechanical`) | `detectChecks`, `src/domain/list-import.ts` |
| ING-D3 | Cinq exports fictifs, formats ci-dessous ; outils et correspondances de colonnes posés dans toute base neuve, modifiables dans « Outils d'import et correspondances » | `exports.ts`, `TOOL_SEEDS` |
| ING-D4 | Liste type du pack d'une machine « UPR » (5 familles, poids 25 / 25 / 20 / 20 / 10 %), servie par `keystone.pub_reprise_pack` simulé et reprise par le jeu de démonstration (livraison 4) ; les autres types (LEV) gardent la liste provisoire de Keystone (5 × 20 %) ; modifiable dans « Listes types du pack » | `pack_liste-type_UPR.csv`, `src/server/integrations/keystone/delivery4-demo.ts` |
| ING-D5 | Fichier de numérotation des articles `ART-NNNNNN` (plages par famille, prochain numéro), système maître : le PDM simulé ; 12 articles `ART-…` servis par `keystone.pub_articles` simulé | `pdm_numerotation-articles.xml`, `FICTITIOUS_PARTS` |

### Formats des exports fictifs (lus par l'assistant d'import, lot 2b-bis)

| Fichier | Outil | Structure | Clé | Colonnes lues |
| --- | --- | --- | --- | --- |
| `autocad-pid_liste-instruments_LST-INS-026_rev-C.csv`, `…rev-D.csv` | AutoCAD P&ID (process) | CSV, virgule, valeurs entre guillemets si elles contiennent une virgule ; 1re ligne = en-têtes | `Tag` (repère du P&ID) | Description, Type, Line Number, Loop Number, Area |
| `eplan_liste-appareils_SCH-ELE-026_rev-B.csv` | EPLAN Electric P8 (électrique) | CSV, point-virgule ; lignes d'en-tête du rapport au-dessus du tableau (sautées : le tableau commence à la ligne qui nomme une colonne connue) | `Repère d’appareil` au format `=FONCTION+LIEU-REPÈRE` (le repère du P&ID est lu après le lieu) | Texte de fonction, Référence article, Puissance [kW], Adresse API, Page (Fabricant non lu) |
| `tia-portal_variables-api_VAR-PLC-026_rev-A.xml` | TIA Portal (automatisme) | XML, un élément `<PlcTag …/>` par variable, attributs = colonnes | `Name` (le repère est lu dans le nom : `LT_101_PV` → `LT-101`) | DataType, LogicalAddress, Comment |
| `solidworks_nomenclature_BOM-MEC-026_rev-D.csv` | SolidWorks (mécanique) | CSV, virgule ; quantité décimale entre guillemets (« 2,5 ») | `ITEM NO.` (1, 6.1…) | PART NUMBER (référence `ART-…`), DESCRIPTION, QTY., MATERIAL, REVISION, TAG (propriété personnalisée : repère du P&ID) |

Un export réel qui diffère se règle d'abord par la correspondance de son outil (administration) ; une structure différente
(classeur `.xlsx`, export Openness complet de TIA Portal) demandera d'adapter le lecteur (`readDelimited`, `readXmlElements`).
