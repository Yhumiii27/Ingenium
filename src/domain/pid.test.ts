// Pure rules of the P&ID validation (lot 2b), tested by value.
import { describe, expect, it } from 'vitest';
import {
  parseTagList, pidCoverage, pidStepRefusal, pidTagStatusOf, planTagImport, sheetGap, sheetStatusOf, splitLine, stepStatesAfter, mapsTags, mayTakePidStep,
  latestSheetRevision, PID_REFUSALS, type CurrentTag, type PidStepKind, type PidStepState,
} from './pid';

const steps = (...states: PidStepState[]) => (['extracted', 'mapping', 'overlay', 'review', 'release'] as PidStepKind[]).map((kind, i) => ({ kind, state: states[i] ?? 'todo' }));
const full = { inScope: 3, linked: 3, mapped: 3, share: 100 };
const partial = { inScope: 3, linked: 2, mapped: 3, share: 66 };

describe('tag status and coverage', () => {
  it('derives the status of a tag (client, not mapped, unknown part, part not validated, linked)', () => {
    expect(pidTagStatusOf('client', 'EL-PLC-S7', { status: 'validated' })).toBe('client');
    expect(pidTagStatusOf('engineering', null, null)).toBe('unmapped');
    expect(pidTagStatusOf('overlay', 'XX-000', null)).toBe('unknown_ref');
    expect(pidTagStatusOf('engineering', 'CTL-WIND-SN', { status: 'not_validated' })).toBe('part_not_validated');
    expect(pidTagStatusOf('engineering', 'FD-DET-OPT', { status: 'outdated' })).toBe('part_outdated');
    expect(pidTagStatusOf('engineering', 'EL-PLC-S7', { status: 'validated' })).toBe('linked');
  });
  it('counts the coverage on the tags of our scope only', () => {
    expect(pidCoverage(['linked', 'client', 'unmapped', 'part_outdated'])).toEqual({ inScope: 3, linked: 1, mapped: 2, share: 33 });
    expect(pidCoverage(['client']).share).toBeNull();
  });
  it('flags a revision gap with Codex, else with the register', () => {
    expect(latestSheetRevision('D', 'C')).toBe('D');
    expect(latestSheetRevision(null, 'D')).toBe('D');
    expect(sheetGap('C', 'D')).toBe(true);
    expect(sheetGap('D', 'D')).toBe(false);
    expect(sheetGap('C', null)).toBe(false);
  });
});

describe('validation steps', () => {
  it('follow one another', () => {
    expect(pidStepRefusal('mapping', 'complete', { steps: steps(), coverage: full, gap: false, sheetStatus: 'wip' })).toBe(PID_REFUSALS.order);
    expect(pidStepRefusal('extracted', 'complete', { steps: steps(), coverage: full, gap: false, sheetStatus: 'wip' })).toBeNull();
    expect(pidStepRefusal('extracted', 'start', { steps: steps('doing'), coverage: full, gap: false, sheetStatus: 'wip' })).toBe(PID_REFUSALS.state);
  });
  it('need the coverage for the mapping and the release, no gap for the review and the release', () => {
    expect(pidStepRefusal('mapping', 'complete', { steps: steps('done', 'doing'), coverage: partial, gap: false, sheetStatus: 'under_review' })).toBe(PID_REFUSALS.coverage);
    expect(pidStepRefusal('mapping', 'start', { steps: steps('done'), coverage: partial, gap: false, sheetStatus: 'under_review' })).toBeNull();
    expect(pidStepRefusal('review', 'complete', { steps: steps('done', 'done', 'done'), coverage: full, gap: true, sheetStatus: 'under_review' })).toBe(PID_REFUSALS.gap);
    expect(pidStepRefusal('release', 'complete', { steps: steps('done', 'done', 'done', 'done'), coverage: full, gap: false, sheetStatus: 'under_review' })).toBeNull();
    expect(pidStepRefusal('release', 'complete', { steps: steps('done', 'done', 'done', 'done'), coverage: full, gap: false, sheetStatus: 'obsolete' })).toBe(PID_REFUSALS.obsolete);
  });
  it('a reopening sends the step and the following ones back; the sheet follows its steps', () => {
    const after = stepStatesAfter('overlay', 'reopen', steps('done', 'done', 'done', 'done', 'done'));
    expect([...after.values()]).toEqual(['done', 'done', 'todo', 'todo', 'todo']);
    expect(sheetStatusOf(after, 'released')).toBe('under_review');
    expect(sheetStatusOf(stepStatesAfter('release', 'complete', steps('done', 'done', 'done', 'done')), 'under_review')).toBe('released');
    expect(sheetStatusOf(new Map(), 'wip')).toBe('wip');
    expect(pidStepRefusal('extracted', 'reopen', { steps: steps('todo'), coverage: full, gap: false, sheetStatus: 'wip' })).toBe(PID_REFUSALS.state);
  });
  it('rights: an engineer of the team maps; a process engineer records the first steps; the lead the review and the release', () => {
    expect(mapsTags({ roles: ['engineer'], disciplines: ['electrical'] })).toBe(true);
    expect(mapsTags({ roles: ['engineer'], disciplines: [] })).toBe(false);
    expect(mapsTags({ roles: ['reader'], disciplines: ['process'] })).toBe(false);
    expect(mayTakePidStep({ roles: ['engineer'], disciplines: ['process'] }, 'writer')).toBe(true);
    expect(mayTakePidStep({ roles: ['engineer'], disciplines: ['electrical'] }, 'writer')).toBe(false);
    expect(mayTakePidStep({ roles: ['engineer'], disciplines: ['process'] }, 'lead')).toBe(false);
    expect(mayTakePidStep({ roles: ['engineering_lead'], disciplines: [] }, 'lead')).toBe(true);
  });
});

describe('import of a tag list', () => {
  it('splits a delimited line with quotes', () => {
    expect(splitLine('a;"b;c";"d ""e"""', ';')).toEqual(['a', 'b;c', 'd "e"']);
  });
  it('reads French or English headers, detects the separator, refuses a line outside its format', () => {
    const text = [
      'Repère;Désignation;Type;Périmètre;Article;Activité;Automate;Rôle;Folio',
      'lt-101;Transmetteur de niveau;Instrument;Surcouche;EL-PLC-S7;A1410;P;capteur;1',
      'T-101;Cuve client;Équipement;Client;;;;passif;2',
      'BAD TAG;x;;;;;;;',
      'PT-201;;Instrument;;;;;;',
      'XV-111;Vanne;Instrument;;bad ref;;;;',
      'LT-101;Doublon;;;;;;;',
      'FT-110;Débitmètre;Instrument;Martien;;;;;',
    ].join('\n');
    const p = parseTagList(text);
    expect(p.columns).toMatchObject({ tag: 'Repère', description: 'Désignation', scope: 'Périmètre', part: 'Article', role: 'Rôle', folio: 'Folio' });
    expect(p.rows.map((r) => r.tag)).toEqual(['LT-101', 'T-101']);
    expect(p.rows[0]).toMatchObject({ kind: 'instrument', scope: 'overlay', partRef: 'EL-PLC-S7', activityCode: 'A1410', plcType: 'P', role: 'sensor', folio: 1 });
    expect(p.rows[1]).toMatchObject({ kind: 'equipment', scope: 'client', partRef: null, role: 'passive', plcType: null });
    expect(p.refusals.map((r) => r.reason)).toEqual(['Tag outside its format', 'Description missing', 'Part reference outside its format', 'Tag twice in the list', 'A value is outside its format']);
  });
  it('takes the defaults of the optional columns and refuses a list without its headers', () => {
    expect(parseTagList('Tag,Description\nLT-1,Level').rows[0]).toMatchObject({ kind: 'instrument', scope: 'engineering', role: 'passive' });
    expect(parseTagList('foo\tbar\nLT-1\tx').refusals[0].reason).toBe('No column « Tag » and « Description » in the first line');
    expect(parseTagList('').rows).toEqual([]);
  });
  it('plans new, changed (an empty value keeps the current one) and unchanged tags; absent ones are kept', () => {
    const cur: CurrentTag[] = [
      { tag: 'LT-101', description: 'Level', kind: 'instrument', scope: 'overlay', partRef: 'EL-PLC-S7', activityCode: 'A1410', plcType: 'P', role: 'sensor', folio: 1, note: null, stateFeedback: null },
      { tag: 'TT-102', description: 'Temp', kind: 'instrument', scope: 'overlay', partRef: null, activityCode: null, plcType: null, role: 'sensor', folio: null, note: null, stateFeedback: null },
      { tag: 'M-110', description: 'Motor', kind: 'equipment', scope: 'engineering', partRef: 'CR-MOT-15K', activityCode: null, plcType: null, role: 'actuator', folio: null, note: null, stateFeedback: null },
    ];
    const rows = parseTagList('Tag;Description;Kind;Scope;Part;Role\nLT-101;Level;instrument;overlay;;sensor\nTT-102;Temperature;instrument;overlay;;sensor\nPT-9;New;instrument;;;sensor').rows;
    const plan = planTagImport(rows, cur);
    expect(plan.counts).toEqual({ new: 1, changed: 1, unchanged: 1, missing: 1 });
    expect(plan.lines.find((l) => l.tag === 'TT-102')?.changes).toEqual(['description']);
    expect(plan.missing).toEqual(['M-110']);
  });
});
