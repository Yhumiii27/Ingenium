// French dictionaries, one file per area of the application (English source string → French). One French translation per
// key across the files (src/i18n/completeness.test.ts checks it). The strings of Norma's common block, « My tasks » and « My
// approvals » come with their French from the charter (TACHES_FR of norma/charte/ds/taches-fr.ts, COQUE.md § 2 bis.1), and so
// do the strings of the common shell and of the sidebar's behaviour setting (COQUE_FR of norma/charte/ds/coque-fr.ts, § 2 ter).
import { COQUE_FR } from '@norma/charte/ds/coque-fr';
import { TACHES_FR } from '@norma/charte/ds/taches-fr';
import auth from './auth.json';
import shell from './shell.json';
import ingenium from './ingenium.json';
import register from './register.json';
import pid from './pid.json';
import imports from './imports.json';
import drawings from './drawings.json';
import delivery4 from './delivery4.json';
import reference from './reference.json';
import reprise from './reprise.json';

const FILES: Record<string, Record<string, string>> = { auth, shell, ingenium, register, pid, imports, drawings, reference, delivery4, reprise };

export const FR_FILES = FILES;
/** The charter's French entries that differ from their English (a word that reads the same is left to the identity). */
export const FR_CHARTER: Record<string, string> = Object.fromEntries(Object.entries({ ...TACHES_FR, ...COQUE_FR }).filter(([en, fr]) => en !== fr));
export const FR_DICT: Record<string, string> = Object.assign({}, FR_CHARTER, ...Object.values(FILES));
