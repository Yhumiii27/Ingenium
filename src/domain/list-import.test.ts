import { describe, expect, it } from 'vitest';
import { TOOL_SEEDS } from '@/server/db/seed/fictitious/company';
import { EPLAN_DEVICE_LIST, INSTRUMENT_LIST_REV_C, INSTRUMENT_LIST_REV_D, SOLIDWORKS_BOM, TIA_PLC_TAGS } from '@/server/db/seed/fictitious/exports';
import { detectChecks, diffList, LIST_REASONS, parseNativeExport, readXmlElements, tagOf, type DetectionContext, type ImportTool } from './list-import';

const tool = (code: string): ImportTool => {
  const t = TOOL_SEEDS.find((x) => x.code === code)!;
  return { ...t, mappings: t.mappings.map(([column, field]) => ({ column, field })) };
};

// The P&ID of HLT-026 (Keystone's demonstration, rev C), reduced to what the detections read.
const pid = (tag: string, kind: 'instrument' | 'equipment', role: 'sensor' | 'actuator' | 'control' | 'passive', plc: 'P' | 'S' | 'L' | null, scope: 'engineering' | 'overlay' | 'client' = 'engineering') =>
  ({ tag, kind, role, plcType: plc, scope, sheetRevision: 'C' });
const PID = [
  pid('LT-101', 'instrument', 'sensor', 'P', 'overlay'), pid('LSH-101', 'instrument', 'sensor', 'S', 'overlay'), pid('TT-102', 'instrument', 'sensor', 'P', 'overlay'),
  pid('T-101', 'equipment', 'passive', null, 'client'), pid('LT-201', 'instrument', 'sensor', 'P', 'overlay'), pid('PT-201', 'instrument', 'sensor', 'P', 'overlay'),
  pid('P-110', 'equipment', 'actuator', 'P'), pid('M-110', 'equipment', 'actuator', 'P'), pid('VFD-110', 'equipment', 'actuator', 'P'), pid('FT-110', 'instrument', 'sensor', 'P'),
  pid('XV-111', 'instrument', 'actuator', 'P'), pid('M-310', 'equipment', 'actuator', 'P'), pid('VFD-310', 'equipment', 'actuator', 'P'), pid('ZS-310', 'instrument', 'sensor', 'S'),
  pid('SIS-001', 'equipment', 'control', 'P'), pid('ESD-001', 'instrument', 'sensor', 'S'), pid('WS-001', 'instrument', 'sensor', 'S'), pid('LIDAR-001', 'instrument', 'sensor', 'S'),
  pid('CAM-001', 'instrument', 'sensor', 'L'), pid('HMI-001', 'equipment', 'control', 'P'), pid('FD-001', 'instrument', 'sensor', 'S'), pid('SW-001', 'equipment', 'actuator', 'P'),
  pid('TR-001', 'equipment', 'passive', 'P'),
];
const RULES = new Set(['process-mechanical', 'process-electrical', 'electrical-automation', 'process-automation', 'revision']);
const ctx = (latest: DetectionContext['latest'] = {}): DetectionContext => ({ pidTags: PID, latest, activeRules: RULES });

describe('reading the native exports', () => {
  it('tags of EPLAN device tags and PLC variables', () => {
    expect(tagOf('=TRANSFERT+LE01-M-110')).toBe('M-110');
    expect(tagOf('LT_101_PV')).toBe('LT-101');
    expect(tagOf('lt-101')).toBe('LT-101');
    expect(tagOf('HLT026')).toBeNull();
  });
  it('the instrument list (CSV, quoted values)', () => {
    const p = parseNativeExport(INSTRUMENT_LIST_REV_C, tool('autocad-pid'));
    expect(p.refusals).toEqual([]);
    expect(p.rows).toHaveLength(13);
    expect(p.rows.find((r) => r.key === 'LT-201')?.values.description).toBe('Transmetteur de niveau — bac PF T-201, 0–5 m');
  });
  it('EPLAN skips the heading lines and reads the device tags', () => {
    const p = parseNativeExport(EPLAN_DEVICE_LIST, tool('eplan-devices'));
    expect(p.refusals).toEqual([]);
    expect(p.rows.map((r) => r.key)).toContain('VFD-310');
    expect(p.rows.find((r) => r.key === 'M-310')?.values).toMatchObject({ power: '132', address: '%Q1.0', part: 'HST-MOT-160' });
    expect(p.unmapped).toEqual(['Fabricant']);
  });
  it('TIA Portal XML: one variable per element, the tag read from the name', () => {
    expect(readXmlElements(TIA_PLC_TAGS, 'PlcTag')?.headers).toEqual(['Name', 'DataType', 'LogicalAddress', 'Comment']);
    const p = parseNativeExport(TIA_PLC_TAGS, tool('tia-tags'));
    expect(p.rows).toHaveLength(20);
    expect(p.rows.find((r) => r.key === 'TR_001_ALM')?.values).toMatchObject({ tag: 'TR-001', description: 'TR-001 alarme température & Buchholz' });
  });
  it('SolidWorks BOM: items, part references, decimal quantity', () => {
    const p = parseNativeExport(SOLIDWORKS_BOM, tool('solidworks-bom'));
    expect(p.refusals).toEqual([]);
    expect(p.rows.find((r) => r.key === '8')?.values.quantity).toBe('2.5');
    expect(p.rows.find((r) => r.key === '6.3')?.values.part).toBe('HST-MOT-160');
  });
  it('refusals are motivated, never guessed', () => {
    const p = parseNativeExport('Tag,Description\nLT-101,a\nLT-101,b\n??,c\n,d\n', tool('autocad-pid'));
    expect(p.refusals.map((r) => r.reason)).toEqual([LIST_REASONS.duplicate, LIST_REASONS.key, LIST_REASONS.emptyKey]);
    expect(parseNativeExport('nothing here', tool('autocad-pid')).refusals[0].reason).toBe(LIST_REASONS.unreadable);
    expect(parseNativeExport('Foo;Bar\n1;2', { ...tool('autocad-pid'), mappings: [{ column: 'Foo', field: 'description' }] }).refusals[0].reason).toBe(LIST_REASONS.noKey);
    expect(parseNativeExport('<x/>', tool('tia-tags')).refusals[0].reason).toBe(LIST_REASONS.unreadable);
    expect(parseNativeExport('ITEM NO.,PART NUMBER,QTY.\n1,bad ref!,1\n2,ART-100214,0', tool('solidworks-bom')).refusals.map((r) => r.reason)).toEqual([LIST_REASONS.part, LIST_REASONS.quantity]);
  });
});

describe('differences and detections', () => {
  it('rev D against rev C: three new tags, LT-201 changed (Keystone’s deltas)', () => {
    const c = parseNativeExport(INSTRUMENT_LIST_REV_C, tool('autocad-pid')).rows;
    const d = parseNativeExport(INSTRUMENT_LIST_REV_D, tool('autocad-pid')).rows;
    const delta = diffList(c, d);
    expect(delta.counts).toEqual({ new: 3, changed: 1, unchanged: 12, removed: 0 });
    expect(delta.lines.find((l) => l.key === 'LT-201')?.changes).toEqual([{ field: 'description', before: 'Transmetteur de niveau — bac PF T-201, 0–5 m', after: 'Transmetteur de niveau — bac PF T-201, 0–6 m' }]);
    expect(diffList(null, c).counts.new).toBe(13);
    expect(diffList(d, c).removed.sort()).toEqual(['LSL-201', 'TT-201', 'XV-112']);
    const checks = detectChecks('instrument_list', 'D', d, ctx());
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ rule: 'revision', severity: 'warning', title: 'Repères de la liste des instruments rév. D absents du P&ID : LSL-201, TT-201, XV-112' });
    expect(detectChecks('instrument_list', 'C', c, ctx())).toEqual([]);
  });
  it('the PLC table misses ZS-310 and FD-001; the device list misses XV-111 and SW-001’s address', () => {
    const plc = parseNativeExport(TIA_PLC_TAGS, tool('tia-tags')).rows;
    const dev = parseNativeExport(EPLAN_DEVICE_LIST, tool('eplan-devices')).rows;
    const a = detectChecks('plc_tags', 'A', plc, ctx({ device_list: { revision: 'B', rows: dev } }));
    expect(a.map((x) => [x.rule, x.severity, x.title])).toEqual([
      ['process-automation', 'blocking', 'Repères du P&ID sans variable d’automate : FD-001, ZS-310'],
      ['electrical-automation', 'warning', 'Adresses de la liste des appareils rév. B sans variable dans la table des variables rév. A : %I4.3 (SW-001)'],
    ]);
    const e = detectChecks('device_list', 'B', dev, ctx({ plc_tags: { revision: 'A', rows: plc } }));
    expect(e.map((x) => x.title)).toEqual([
      'Appareils du P&ID absents de la liste des appareils rév. B : XV-111',
      'Adresses de la liste des appareils rév. B sans variable d’automate : %I4.3 (SW-001)',
    ]);
  });
  it('the BOM misses M-310; an inactive rule proposes nothing', () => {
    const bom = parseNativeExport(SOLIDWORKS_BOM, tool('solidworks-bom')).rows;
    expect(detectChecks('bom', 'D', bom, ctx()).map((x) => x.title)).toEqual(['Équipements du P&ID absents de la nomenclature rév. D : M-310']);
    expect(detectChecks('bom', 'D', bom, { ...ctx(), activeRules: new Set() })).toEqual([]);
  });
});
