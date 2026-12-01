import { describe, expect, it } from 'vitest';
import { confidentialOf, disciplineOfActivity, memberFromKeystone, originOf, projectFromKeystone, uniqueMembers } from './keystone';
import { projectLabel } from './vocab';

describe('Keystone rows in the mirror', () => {
  it('a project keeps Keystone’s code and the design offices’ number (ING-22)', () => {
    const p = projectFromKeystone({ code: 'HLT-026', numero: '#026', nom: 'Harbor Line', client: 'Port', phase: 'Études', phase_code: 'etudes', imputable: true });
    expect(p).toEqual({ code: 'HLT-026', designOfficeNumber: '#026', name: 'Harbor Line', client: 'Port', phase: 'Études', open: true, confidential: false, stage: 'etudes' });
    expect(projectLabel(p!)).toBe('#026 · HLT-026');
    expect(projectFromKeystone({ code: 'HLT-026', numero: '26', nom: 'X', imputable: false })).toMatchObject({ designOfficeNumber: null, open: false });
    expect(projectLabel({ code: 'HLT-026', designOfficeNumber: null })).toBe('HLT-026');
  });
  it('confidentiality comes from Keystone (`confidentialite`): only « confidentiel » hides a project (ING-29)', () => {
    expect(projectFromKeystone({ code: 'FTU-052', nom: 'X', confidentialite: 'confidentiel' })!.confidential).toBe(true);
    expect(projectFromKeystone({ code: 'FTU-052', nom: 'X', confidentialite: 'normal' })!.confidential).toBe(false);
    expect(projectFromKeystone({ code: 'FTU-052', nom: 'X' })!.confidential).toBe(false);
    expect(confidentialOf(' Confidentiel ')).toBe(true);
    expect(confidentialOf(true)).toBe(false);
  });
  it('a team row of pub_equipes_projets: assignment or stakeholder, keyed by its origin and person (ING-30)', () => {
    const codes = new Set(['FTU-052']);
    expect(originOf('partie_prenante')).toBe('stakeholder');
    expect(originOf('affectation')).toBe('assignment');
    expect(originOf(undefined)).toBe('assignment');
    const m = memberFromKeystone({ projet_code: 'FTU-052', matricule: 'EMP-3', personne_nom: 'C D', email: 'C.D@demo.example', origine: 'partie_prenante', activite: 'Chef de projet' }, codes);
    expect(m).toEqual({ projectCode: 'FTU-052', assignment: 'stakeholder:EMP-3|Chef de projet', employeeNumber: 'EMP-3', personName: 'C D', email: 'c.d@demo.example', discipline: null, activity: 'Chef de projet', origin: 'stakeholder' });
    expect(memberFromKeystone({ projet_code: 'FTU-052', origine: 'affectation' }, codes)).toBeNull();
  });
  it('Keystone’s demonstration: a person without employee number nor e-mail is kept by name; each activity is a row; the named team’s role (IN-S07)', () => {
    const codes = new Set(['HLT-026']);
    const a = memberFromKeystone({ projet_code: 'HLT-026', personne_nom: 'Pauline Noguès', email: null, origine: 'affectation', activite: 'HV connection & switchgear' }, codes)!;
    expect(a).toMatchObject({ assignment: 'assignment:nom:Pauline Noguès|HV connection & switchgear', email: null, discipline: 'electrical' });
    const b = memberFromKeystone({ projet_code: 'HLT-026', personne_nom: 'Pauline Noguès', origine: 'affectation', activite: 'Fire detection & suppression' }, codes)!;
    expect(uniqueMembers([a, b])).toHaveLength(2);
    const ref = memberFromKeystone({ projet_code: 'HLT-026', personne_nom: 'Antoine Girard', email: 'antoine.girard@atrium.example', origine: 'equipe', activite: null, role: 'referent' }, codes)!;
    expect(ref).toMatchObject({ assignment: 'equipe:antoine.girard@atrium.example|referent', activity: 'Responsable ingénierie', origin: 'assignment', discipline: null });
  });
  it('a row of another shape is left out', () => {
    expect(projectFromKeystone({ code: 'hlt-26', nom: 'X' })).toBeNull();
    expect(projectFromKeystone({ code: 'HLT-026', nom: ' ' })).toBeNull();
  });
  it('the discipline of an assignment comes from its activity', () => {
    expect(disciplineOfActivity('Ingénierie électrique')).toBe('electrical');
    expect(disciplineOfActivity('Ingénierie mécanique')).toBe('mechanical');
    expect(disciplineOfActivity('Automatisme')).toBe('automation');
    expect(disciplineOfActivity('Ingénierie process')).toBe('process');
    expect(disciplineOfActivity('Responsable ingénierie')).toBeNull();
    // Keystone's demonstration names trades (IN-S07).
    expect(disciplineOfActivity('Lighting & power distribution')).toBe('electrical');
    expect(disciplineOfActivity('Rack & cabling migration — Procurement')).toBe('electrical');
    expect(disciplineOfActivity('Steel erection — Bays 1–2')).toBe('mechanical');
    expect(disciplineOfActivity('Crane commissioning & load tests')).toBe('mechanical');
    expect(disciplineOfActivity('Fire suppression & detection — Installation')).toBe('automation');
    expect(disciplineOfActivity('Cooling — CRAC replacement — Installation')).toBe('process');
    expect(disciplineOfActivity('Civil & access roads — Construction')).toBeNull();
    expect(disciplineOfActivity(null)).toBeNull();
  });
  it('a team member: known project only, e-mail from the directory, duplicates dropped', () => {
    const codes = new Set(['HLT-026']);
    const emails = new Map([['EMP-1', 'A.B@Demo.Example']]);
    const row = { source: 'planning', affectation_id: 7, matricule: 'EMP-1', personne_nom: 'A B', projet_code: 'HLT-026', activite: 'Automatisme' };
    const m = memberFromKeystone(row, codes, emails);
    expect(m).toEqual({ projectCode: 'HLT-026', assignment: 'planning:7', employeeNumber: 'EMP-1', personName: 'A B', email: 'a.b@demo.example', discipline: 'automation', activity: 'Automatisme', origin: 'assignment' });
    expect(memberFromKeystone({ ...row, projet_code: 'NDC-031' }, codes, emails)).toBeNull();
    expect(memberFromKeystone({ ...row, matricule: 'EMP-2' }, codes, emails)!.email).toBeNull();
    expect(uniqueMembers([m!, m!])).toHaveLength(1);
  });
});
