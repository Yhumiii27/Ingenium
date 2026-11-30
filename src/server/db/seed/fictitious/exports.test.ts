import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FICTITIOUS_FILES } from './exports';
import { FICTITIOUS_COMPANY, FICTITIOUS_PARTS, TOOL_SEEDS } from './company';
import { isPartRef } from '@/domain/pid';
import { isToolCode, LIST_KIND_DISCIPLINE, LIST_SHAPE } from '@/domain/list-import';

describe('fictitious data of the beta', () => {
  it('the copies in tests/fixtures/native-exports match the module (npm run fixtures:exports)', () => {
    const dir = path.join(process.cwd(), 'tests', 'fixtures', 'native-exports');
    for (const [name, text] of Object.entries(FICTITIOUS_FILES)) expect(fs.readFileSync(path.join(dir, name), 'utf8'), name).toBe(text);
    expect(fs.readdirSync(dir).sort()).toEqual(Object.keys(FICTITIOUS_FILES).sort());
  });
  it('the tools are coherent with their list kind and the parts follow the numbering', () => {
    for (const t of TOOL_SEEDS) {
      expect(isToolCode(t.code)).toBe(true);
      expect(LIST_KIND_DISCIPLINE[t.listKind]).toBe(t.discipline);
      expect(t.mappings.some(([, f]) => f === LIST_SHAPE[t.listKind].key)).toBe(true);
      expect((t.format === 'xml') === !!t.xmlElement).toBe(true);
    }
    for (const p of FICTITIOUS_PARTS) expect(isPartRef(p.ref) && /^ART-[0-9]{6}$/.test(p.ref)).toBe(true);
    expect(FICTITIOUS_COMPANY.name).toMatch(/Halvane/);
  });
});
