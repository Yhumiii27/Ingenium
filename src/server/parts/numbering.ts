import 'server-only';
// The numbering file of the parts (ING-D5; D9-18 of Keystone: the design offices number their parts from an XML file kept on a
// local server). Read when a part is created: INGENIUM_NUMBERING_FILE, else — on a demonstration database — the fictitious file of
// the beta (src/server/db/seed/fictitious/company.ts). No file: the designer types the reference (checked against its format).
// A number is allocated in the transaction that creates the part, above every reference already held (the reference is the
// primary key: two people can never get the same one).
import fs from 'node:fs/promises';
import { parseNumberingFile, type Numbering } from '@/domain/parts';
import { getConfig } from '@/server/config';
import { FICTITIOUS_NUMBERING_XML } from '@/server/db/seed/fictitious/company';
import { log } from '@/server/log';

export type NumberingSource = 'file' | 'fictitious' | 'none' | 'unreadable';

export async function readNumbering(): Promise<{ numbering: Numbering | null; source: NumberingSource }> {
  const cfg = getConfig();
  if (cfg.numberingFile) {
    try {
      const n = parseNumberingFile(await fs.readFile(cfg.numberingFile, 'utf8'));
      return n ? { numbering: n, source: 'file' } : { numbering: null, source: 'unreadable' };
    } catch (e) {
      log.warn('Numbering file not read', { component: 'parts', error: e instanceof Error ? e.message : String(e) });
      return { numbering: null, source: 'unreadable' };
    }
  }
  if (cfg.seed === 'demo') return { numbering: parseNumberingFile(FICTITIOUS_NUMBERING_XML), source: 'fictitious' };
  return { numbering: null, source: 'none' };
}
