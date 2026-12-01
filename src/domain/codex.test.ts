// Codex as Ingenium reads it and the metadata of a deposit (lot 2b, DI-X1).
import { describe, expect, it } from 'vitest';
import { codexGapOf, depositMetaOf, depositOwnerOf, depositSourceRef, simulatedCodexNumber, type CodexDoc } from './codex';
import { REGISTER_FORMATS } from './register';

const doc = (revInForce: string | null, revWorking: string | null = null): CodexDoc => ({ id: 'PID-HLT-026', title: 'P&ID', status: revInForce ? 'in_force' : 'draft', revInForce, revWorking, projectCode: 'HLT-026' });

describe('Codex', () => {
  it('compares a deliverable with Codex', () => {
    expect(codexGapOf({ revision: 'A', status: 'draft' }, null)).toBe('absent');
    expect(codexGapOf({ revision: 'D', status: 'release_proposed' }, doc('D'))).toBe('to_record');
    expect(codexGapOf({ revision: 'D', status: 'released' }, doc('C'))).toBe('differs');
    expect(codexGapOf({ revision: 'B', status: 'frozen' }, doc('A', 'B'))).toBe('in_step');
  });
  it('builds a replayable source reference and the metadata of a project document', () => {
    const sha = 'a'.repeat(64);
    expect(depositSourceRef('HLT-026', 'electrical', sha)).toBe('ingenium:HLT-026/electrical/aaaaaaaaaaaaaaaa');
    expect(depositMetaOf({ sourceRef: 's', title: 'T', typeCode: 'SCH', department: 'ING', owner: { matricule: 'EMP-9001' }, projectCode: 'HLT-026', comment: 'c' }, sha))
      .toEqual({ sourceRef: 's', title: 'T', typeCode: 'SCH', department: 'ING', ownerMatricule: 'EMP-9001', attachment: 'project', projectCode: 'HLT-026', origin: 'interne', comment: 'c', sha256: sha });
  });
  it('sends the owner by the employee number common to the suite, else by professional e-mail (DI-X2)', () => {
    expect(depositOwnerOf({ clavisMatricule: 'EMP-0042', teamMatricule: 'EMP-9001', email: 'a@demo.example' })).toEqual({ matricule: 'EMP-0042' });
    expect(depositOwnerOf({ clavisMatricule: null, teamMatricule: ' EMP-9001 ', email: 'a@demo.example' })).toEqual({ matricule: 'EMP-9001' });
    expect(depositOwnerOf({ clavisMatricule: null, teamMatricule: null, email: ' A.Martin@Demo.Example ' })).toEqual({ email: 'a.martin@demo.example' });
    expect(depositOwnerOf({ clavisMatricule: '', teamMatricule: null, email: 'no address' })).toBeNull();
    expect(depositMetaOf({ sourceRef: 's', title: 'T', typeCode: 'SCH', department: 'ING', owner: { email: 'a@demo.example' }, projectCode: 'HLT-026', comment: 'c' }, 'b'.repeat(64)))
      .toMatchObject({ ownerEmail: 'a@demo.example' });
    expect(depositMetaOf({ sourceRef: 's', title: 'T', typeCode: 'SCH', department: 'ING', owner: { email: 'a@demo.example' }, projectCode: 'HLT-026', comment: 'c' }, 'b'.repeat(64)))
      .not.toHaveProperty('ownerMatricule');
  });
  it('numbers a simulated deposit in the shape of Codex, within the register’s format', () => {
    const n = simulatedCodexNumber('SCH', 'HLT-026', ['SCH-HLT-026-001', 'SCH-ELE-026', 'GA-HLT-026-007']);
    expect(n).toBe('SCH-HLT-026-002');
    expect(new RegExp(REGISTER_FORMATS.documentNumber).test(n)).toBe(true);
  });
});
