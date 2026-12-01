// The simulated PDM / 3DEXPERIENCE vault of the beta (INGENIUM_PDM=simulation; ING-09: simulated until the IT department validates
// the real connector, Norma § 9). It serves the fictitious company's drawings (Keystone's demonstration mirror,
// ../keystone/drawings-demo.ts) as the vault holds them today: the pump layout PLA-HLT-0110 checked in at rev D under review (ECO),
// a new drawing of the suction piping support, the cover of the drum released, and the obsolete walkway drawing purged from the
// vault. Deterministic for a business day. Never served on the shared server; nothing leaves the internal server.
import { addDays } from '@norma/charte/ds/task-rules';
import type { VaultDrawing } from '@/domain/drawings';
import { formatsOf } from '@/domain/drawings';
import { DEMO_DRAWINGS } from '../keystone/drawings-demo';

export function simulatedVault(today: string): VaultDrawing[] {
  const out: VaultDrawing[] = DEMO_DRAWINGS
    .filter(([number]) => number !== 'PLA-HLT-0140')
    .map(([number, title, projectCode, partRef, revision, state, vaultPath, by, ago, eco, formats]) => ({
      number, title, projectCode, partRef, revision, state: state as VaultDrawing['state'], vaultPath, checkedInByName: by, checkedInOn: addDays(today, -ago),
      ecoNumber: eco, formats: formatsOf(formats) ?? [], pdmId: `VAULT-${number}`,
    }));
  const at = (n: string) => out.find((d) => d.number === n)!;
  Object.assign(at('PLA-HLT-0110'), { revision: 'D', state: 'under_review', checkedInOn: addDays(today, -1), ecoNumber: 'ECO-2026-021' });
  Object.assign(at('PLA-HLT-0132'), { state: 'released', checkedInOn: addDays(today, -2) });
  out.push({
    number: 'PLA-HLT-0121', title: 'Support de la tuyauterie d’aspiration', projectCode: 'HLT-026', partRef: null, revision: 'A', state: 'wip',
    vaultPath: 'Projets/HLT-026/Tuyauterie/', checkedInByName: 'Julien Wagner', checkedInOn: addDays(today, -1), ecoNumber: null, formats: ['SLDDRW', 'SLDPRT'], pdmId: 'VAULT-PLA-HLT-0121',
  });
  return out;
}
