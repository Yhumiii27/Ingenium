// What each screen built in a later delivery will hold (docs/spec/03-menus-ecrans.md § 3–4), shown by its placeholder. EN
// source strings, translated through t(). Pure.
import type { ScreenId } from './screens';

export const SCREEN_CONTENT: Partial<Record<ScreenId, readonly string[]>> = {
  bom: ['Flat list, assembly tree, where-used, comparison of revisions', 'Each line tied to an equipment of the project', 'Gap with the sold BOM of Modulus (without prices: they stay in Keystone)'],
  parts: ['Part sheet: technical data, revision, status, equivalents, structure, linked drawings, ECO', 'Request a change (ECR in Vigie)', 'Validation by the engineering lead'],
  structures: ['Assemblies: parent, child, quantity, position'],
  spares: ['Wear and spare parts of each part'],
  changes: ['Change orders and requests of Vigie on the parts (read, deep link)'],
};
