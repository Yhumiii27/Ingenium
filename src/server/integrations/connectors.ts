// The connectors of Ingenium and their state (docs/spec/05). Pure list: what each reads or writes, how, the mode variable and
// the request that opens it. EN source strings. Shown on « Activity and integrations ».
export interface ConnectorDef {
  tool: string;
  object: string;
  nature: 'read' | 'write';
  how: string;
  /** Variable of the mode (off | simulation | views), or null when the connector is not built yet. */
  variable: string | null;
  delivery: number;
  request: string;
}

export const CONNECTORS: readonly ConnectorDef[] = [
  { tool: 'Clavis', object: 'clavis.pub_acces', nature: 'read', how: 'Roles Ingenium.* at sign-in and on every request', variable: 'INGENIUM_ACCESS_FROM_CLAVIS', delivery: 1, request: 'DI-C1, DI-M1' },
  { tool: 'Keystone', object: 'keystone.pub_projets, pub_affectations', nature: 'read', how: 'Projects and engineering teams (project scope)', variable: 'INGENIUM_KEYSTONE', delivery: 1, request: 'DI-M1' },
  { tool: 'Keystone', object: 'keystone.pub_reprise_registre_ingenierie', nature: 'read', how: 'Engineering register until its switch-over (temporary transfer view, ING-26)', variable: 'INGENIUM_KEYSTONE', delivery: 2, request: 'DI-K2, DI-M2' },
  { tool: 'Keystone', object: 'keystone.pub_reprise_pid', nature: 'read', how: 'P&ID until its switch-over (temporary transfer view, ING-26)', variable: 'INGENIUM_KEYSTONE', delivery: 2, request: 'DI-K2, DI-M2' },
  { tool: 'Keystone', object: 'keystone.pub_articles', nature: 'read', how: 'Parts the P&ID tags map to (until the technical reference, delivery 3)', variable: 'INGENIUM_KEYSTONE', delivery: 2, request: 'DI-M1' },
  { tool: 'Keystone', object: 'keystone.pub_reprise_articles', nature: 'read', how: 'Technical reference (parts, equivalents, structures) until its switch-over (temporary transfer view, ING-26)', variable: 'INGENIUM_KEYSTONE', delivery: 3, request: 'DI-K2, DI-M2' },
  { tool: 'Keystone', object: 'keystone.pub_reprise_nomenclatures', nature: 'read', how: 'Project BOMs until their switch-over (temporary transfer view, ING-26)', variable: 'INGENIUM_KEYSTONE', delivery: 3, request: 'DI-K2, DI-M2' },
  { tool: 'Keystone', object: 'keystone.pub_equipements_projet', nature: 'read', how: 'Equipments of each project: one BOM per equipment (R-185)', variable: 'INGENIUM_KEYSTONE', delivery: 3, request: 'DI-K3, DI-M2' },
  { tool: 'Keystone', object: 'keystone.pub_reprise_plans', nature: 'read', how: 'Drawings until their switch-over (temporary transfer view, ING-26)', variable: 'INGENIUM_KEYSTONE', delivery: 2, request: 'DI-K2, DI-M2' },
  { tool: 'Keystone', object: 'keystone.pub_reprise_pack, pub_reprise_interfaces, pub_reprise_ce', nature: 'read', how: 'Engineering pack, interfaces and CE files until their switch-over (temporary transfer views, ING-26)', variable: 'INGENIUM_KEYSTONE', delivery: 4, request: 'DI-K2, DI-M2' },
  { tool: 'Vigie', object: 'vigie.pub_etudes_securite', nature: 'read', how: 'Process safety studies shown on the project and its CE file (ING-14)', variable: 'INGENIUM_VIGIE', delivery: 4, request: 'DI-M1' },
  { tool: 'PDM / 3DEXPERIENCE', object: 'Vault of the drawings', nature: 'read', how: 'Drawings mirror once switched over (simulated until the IT department validates the connector, ING-09)', variable: 'INGENIUM_PDM', delivery: 2, request: 'ING-09 (IT department)' },
  { tool: 'Clavis', object: 'clavis.pub_personnes', nature: 'read', how: 'E-mail of a team member by employee number', variable: 'INGENIUM_KEYSTONE', delivery: 1, request: 'DI-M1' },
  { tool: 'Clavis', object: 'clavis.pub_personnes', nature: 'read', how: 'Employee number of the person who deposits a deliverable in Codex (its owner there)', variable: 'INGENIUM_CODEX', delivery: 2, request: 'DI-M1' },
  { tool: 'Matrix', object: 'matrix.pub_taches, pub_taches_sources', nature: 'read', how: 'Tasks and approvals of the whole suite', variable: 'INGENIUM_SUITE_TASKS', delivery: 1, request: 'TA-1 (Matrix)' },
  { tool: 'Matrix', object: 'POST /api/declarations (matrix.schema/1)', nature: 'write', how: 'Declaration of Ingenium’s schema to the data catalogue', variable: 'MATRIX_URL', delivery: 1, request: 'DI-M1' },
  { tool: 'Codex', object: 'codex.pub_documents', nature: 'read', how: 'State and revision of the deliverables and P&ID sheets in Codex', variable: 'INGENIUM_CODEX', delivery: 2, request: 'DI-M1, DI-X1' },
  { tool: 'Codex', object: 'POST /api/documents', nature: 'write', how: 'Deposit of a new deliverable (the file is relayed, Ingenium keeps the number)', variable: 'CODEX_DOCUMENTS_TOKEN', delivery: 2, request: 'DI-X1' },
  { tool: 'Vigie', object: 'vigie.pub_creer_demande_modification', nature: 'write', how: 'Change requests (ECR) asked from a part (simulated until Vigie admits Ingenium as a caller)', variable: 'INGENIUM_VIGIE', delivery: 3, request: 'DI-V1' },
  { tool: 'Vigie', object: 'vigie.pub_ordres_modification', nature: 'read', how: 'ECO a part is marked outdated or obsolete on: it must exist and be released in Vigie', variable: 'INGENIUM_VIGIE', delivery: 3, request: 'DI-M1' },
  { tool: 'Vigie', object: 'vigie.pub_signaler_avancement_eco', nature: 'write', how: 'ECO key of the engineering lead', variable: null, delivery: 4, request: 'DI-V1' },
  { tool: 'Modulus', object: 'modulus.pub_bom_configurations_vendues', nature: 'read', how: 'BOM frozen at the sale: start of an equipment’s BOM and gap with the engineering BOM (ING-08)', variable: 'INGENIUM_MODULUS', delivery: 3, request: 'DI-O1' },
];
