import { describe, expect, it } from 'vitest';
import { FICTITIOUS_NUMBERING_XML } from '@/server/db/seed/fictitious/company';
import {
  compareRevisions, ecoCheckRefusal, filterParts, makeBuyOf, nextPartRef, nextRevision, parseNumberingFile, partFromRow, partMoveRefusal, partStatusOf, partTypeOf,
  planPartsTransfer, structureTree, validationGaps, wouldCycle, PART_REFUSALS,
} from './parts';

const complete = { name: 'Pompe', revision: 'A', makeBuy: 'purchased' as const, hsCode: '8413.70', hsNotApplicable: false, exportReviewed: true, leadWeeks: 6, manufacturerRef: 'PV-1' };

describe('technical reference', () => {
  it('a part is validated only with nothing missing (spec 02: HS code, export review, lead time, manufacturer reference)', () => {
    expect(validationGaps(complete)).toEqual([]);
    expect(validationGaps({ ...complete, hsCode: null, exportReviewed: false, leadWeeks: null, manufacturerRef: ' ' })).toEqual(['hsCode', 'export', 'leadTime', 'manufacturerRef']);
    // « Not applicable » stands for the customs code; a manufactured part needs no lead time nor manufacturer reference.
    expect(validationGaps({ ...complete, hsCode: null, hsNotApplicable: true, makeBuy: 'manufactured', leadWeeks: null, manufacturerRef: null })).toEqual([]);
    expect(validationGaps({ ...complete, revision: null })).toEqual(['revision']);
  });
  it('outdated and obsolete only on an ECO released in Vigie; validate only a part not validated with nothing missing', () => {
    expect(partMoveRefusal('validate', 'not_validated', [], null)).toBeNull();
    expect(partMoveRefusal('validate', 'not_validated', ['hsCode'], null)).toBe(PART_REFUSALS.gaps);
    expect(partMoveRefusal('validate', 'validated', [], null)).toBe(PART_REFUSALS.notFromState);
    expect(partMoveRefusal('outdate', 'validated', [], null)).toBe(PART_REFUSALS.eco);
    expect(partMoveRefusal('outdate', 'validated', [], 'ECO-2026-014')).toBeNull();
    expect(partMoveRefusal('obsolete', 'outdated', [], 'ECO-2026-014')).toBeNull();
    expect(partMoveRefusal('obsolete', 'not_validated', [], 'ECO-2026-014')).toBe(PART_REFUSALS.notFromState);
  });
  it('the ECO must exist and be released in Vigie; off = its format only; a source unavailable refuses', () => {
    expect(ecoCheckRefusal({ source: 'off', eco: null })).toBeNull();
    expect(ecoCheckRefusal({ source: 'unavailable', eco: null })).toBe(PART_REFUSALS.ecoUnavailable);
    expect(ecoCheckRefusal({ source: 'vigie', eco: null })).toBe(PART_REFUSALS.ecoUnknown);
    expect(ecoCheckRefusal({ source: 'vigie', eco: { number: 'ECO-2026-031', status: 'in_approval' } })).toBe(PART_REFUSALS.ecoNotReleased);
    expect(ecoCheckRefusal({ source: 'simulation', eco: { number: 'ECO-2026-014', status: 'released' } })).toBeNull();
  });
  it('revisions follow each other', () => {
    expect(nextRevision('A')).toBe('B');
    expect(nextRevision('Z')).toBe('AA');
    expect(nextRevision('AZ')).toBe('BA');
    expect(nextRevision('3')).toBe('4');
    expect(nextRevision(null)).toBe('A');
    expect(compareRevisions('B', 'A')).toBeGreaterThan(0);
    expect(compareRevisions('AA', 'Z')).toBeGreaterThan(0);
    expect(compareRevisions('10', '9')).toBeGreaterThan(0);
  });
  it('a structure never makes a part a component of itself', () => {
    const links = [{ parentRef: 'A-1', childRef: 'B-1' }, { parentRef: 'B-1', childRef: 'C-1' }];
    expect(wouldCycle(links, 'C-1', 'A-1')).toBe(true);
    expect(wouldCycle(links, 'A-1', 'A-1')).toBe(true);
    expect(wouldCycle(links, 'A-1', 'C-1')).toBe(false);
    const tree = structureTree([{ parentRef: 'A-1', childRef: 'B-1', quantity: 2, position: 1 }, { parentRef: 'B-1', childRef: 'C-1', quantity: 4, position: 1 }], 'A-1');
    expect(tree.map((n) => [n.ref, n.depth])).toEqual([['B-1', 1], ['C-1', 2]]);
  });
  it('the numbering file of the fictitious company gives the next free number of a family (ING-D5)', () => {
    const n = parseNumberingFile(FICTITIOUS_NUMBERING_XML)!;
    expect(n).toMatchObject({ prefix: 'ART-', digits: 6, next: 100321 });
    expect(n.ranges.map((r) => r.family)).toEqual(['mecanique', 'electrique', 'quincaillerie']);
    expect(nextPartRef(n, 'mecanique', ['ART-100214', 'ART-100320'])).toBe('ART-100321');
    expect(nextPartRef(n, 'mecanique', ['ART-100321', 'ART-100400'])).toBe('ART-100401');
    // The file's « prochain » only counts in its own range.
    expect(nextPartRef(n, 'electrique', ['ART-200110', 'ART-200140'])).toBe('ART-200141');
    expect(nextPartRef(n, 'quincaillerie', [])).toBe('ART-300000');
    expect(nextPartRef(n, 'inconnue', [])).toBeNull();
    expect(nextPartRef({ ...n, ranges: [{ family: 'x', start: 1, end: 2 }] }, 'x', ['ART-000002'])).toBeNull();
    expect(parseNumberingFile('<racine/>')).toBeNull();
  });
  it('Keystone’s labels are read as codes', () => {
    expect(partTypeOf('Fire & safety')).toBe('fire_safety');
    expect(partTypeOf('Electronics')).toBe('electronics');
    expect(makeBuyOf('Made')).toBe('manufactured');
    expect(makeBuyOf('Purchased')).toBe('purchased');
    expect(partStatusOf('Not validated')).toBe('not_validated');
    expect(partFromRow({ ref: 'art 1', name: 'x', status: 'validated', part_type: 'Mechanical', make_buy: 'Made' })).toBe('A value is outside its format');
    expect(partFromRow({ ref: 'ART-100214', name: 'Pompe', status: 'validated', part_type: 'Mechanical', make_buy: 'Purchased', hs_code: '8413.70', delai_semaines: 9 }))
      .toMatchObject({ partType: 'mechanical', makeBuy: 'purchased', hsCode: '8413.70', leadWeeks: 9, unit: 'pc' });
  });
  it('the transfer of the parts refuses with a reason, never overwrites', () => {
    const part = (ref: string) => ({ nature: 'article', keystone_id: ref, donnees: { ref, name: ref, status: 'validated', part_type: 'mechanical', make_buy: 'purchased' } });
    const plan = planPartsTransfer([
      part('ART-100001'), part('ART-100002'), part('ART-100001'), { nature: 'other', keystone_id: 'x' },
      { nature: 'structure', keystone_id: 's1', donnees: { parent: 'ART-100001', enfant: 'ART-100002', quantite: 2 } },
      { nature: 'structure', keystone_id: 's2', donnees: { parent: 'ART-100002', enfant: 'ART-100001', quantite: 1 } },
      { nature: 'structure', keystone_id: 's3', donnees: { parent: 'ART-100001', enfant: 'ART-999999', quantite: 1 } },
      { nature: 'equivalent', keystone_id: 'e1', donnees: { article: 'ART-100001', equivalent: 'ART-100002', type: 'replacement' } },
    ]);
    expect(plan.counts).toMatchObject({ read: 8, article: 2, structure: 1, equivalent: 1, refused: 4 });
    expect(plan.refusals.map((r) => r.reason)).toEqual(['Unknown nature', 'Duplicate', 'This link would make the part a component of itself', 'Unknown part reference']);
    expect(plan.records.equivalents[0]).toMatchObject({ kind: 'replacement' });
  });
  it('the list filters by status, type, wear or spare and text', () => {
    const rows = [
      { ref: 'ART-1', name: 'Pompe', status: 'validated' as const, partType: 'mechanical' as const, wearSpare: null, manufacturerRef: 'PV', family: null },
      { ref: 'EL-2', name: 'Variateur', status: 'not_validated' as const, partType: 'electrical' as const, wearSpare: 'PR' as const, manufacturerRef: null, family: null },
    ];
    expect(filterParts(rows, { status: 'validated' }).map((p) => p.ref)).toEqual(['ART-1']);
    expect(filterParts(rows, { spare: true }).map((p) => p.ref)).toEqual(['EL-2']);
    expect(filterParts(rows, { q: 'pv' }).map((p) => p.ref)).toEqual(['ART-1']);
  });
});
