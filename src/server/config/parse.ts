// Ingenium configuration: every environment variable the server reads, validated with zod in ONE place. Pure module (no I/O
// besides the `env` object it is given): src/server/config/index.ts applies it to process.env, the start-up check
// (src/server/startup.ts) and `npm run db:migrate` fail fast on its errors in production, and the tests feed it plain objects.
// .env.example documents every variable. Platform copied from Keystone (docs/SOCLE.md), Keystone's business variables removed.
//
// Rules
// - An empty value counts as unset (a blank line in a .env file must not switch a setting on).
// - A value that is set but invalid is an error. In production (NODE_ENV=production) errors stop the server at start-up; in
//   development and tests they are logged once and the variable falls back to its default.
// - Messages name the variable, never its value (values may be secrets).
// - NEXT_PUBLIC_* URLs are inlined in the bundles at build time (`next build`); they are only validated here.
import path from 'node:path';
import { z } from 'zod';
import { parseClockSetting, type ClockSetting } from '@/domain/clock';
import { BACKUP_DEFAULTS } from '@/domain/backup';
import { CONNECTOR_MODES, type ConnectorMode } from '@/domain/vocab';
import { PDM_MODES, type PdmMode } from '@/domain/drawings';

export const SEED_MODES = ['demo', 'production'] as const;
/** What a NEW database is seeded with (INGENIUM_SEED): the demonstration data set, or reference data only. */
export type SeedMode = (typeof SEED_MODES)[number];

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export const LOG_FORMATS = ['json', 'pretty'] as const;
export type LogFormat = (typeof LOG_FORMATS)[number];
export type RuntimeEnv = 'development' | 'production' | 'test';

export const DEFAULT_POOL_MAX = 10;

export const MAIL_TRANSPORTS = ['none', 'file'] as const;
export type MailTransport = (typeof MAIL_TRANSPORTS)[number];
export const DEFAULT_MAIL_FROM = 'ingenium@groupe.example';

/** The PostgreSQL database (Ingenium runs on PostgreSQL only), through a node-postgres pool, migrated and seeded by `npm run db:migrate`. */
export interface DatabaseConfig {
  url: string;
  poolMax: number;
}

export interface IngeniumConfig {
  env: RuntimeEnv;
  production: boolean;
  /** Absolute data directory (local files of this instance). */
  dataDir: string;
  /** null when DATABASE_URL is unset: an error at start-up (Ingenium has no embedded database). */
  database: DatabaseConfig | null;
  /** Seed of a new database. An existing database keeps the seed it was created with (app_settings `ingenium.seed`). */
  seed: SeedMode;
  /** INGENIUM_SEED was set explicitly (seeding an empty PostgreSQL database requires it). */
  seedExplicit: boolean;
  /** Business clock (INGENIUM_CLOCK): null = the real clock; else the real clock or a pinned date (demonstrations, tests). */
  clock: ClockSetting | null;
  log: { level: LogLevel; format: LogFormat };
  /** Backups of the schema (INGENIUM_BACKUP_DIR): off when null; every `everyMin` minutes, kept `retentionDays` days. */
  backup: { dir: string | null; everyMin: number; retentionDays: number };
  /**
   * E-mails Ingenium sends (notices; none in delivery 1). `none` (default): nothing is sent, the message is shown to copy;
   * `file`: each message is written as an .eml file in `dir` (tests and sandbox only). The real transport (Microsoft Graph
   * `Mail.Send` or SMTP) is to be chosen with the IT department and is not built yet.
   */
  mail: { transport: MailTransport; dir: string | null; from: string };
  /**
   * Connectors (src/server/integrations/): `off`, `simulation` (the fictitious rows of the demonstration, never with the
   * production data set) or `views` (the `pub_` views of the shared server, once Matrix grants them). Default: simulation
   * on a demonstration database, off otherwise.
   */
  connectors: {
    /** keystone.pub_projets and pub_affectations: projects and engineering teams (INGENIUM_KEYSTONE). */
    keystone: ConnectorMode;
    /** matrix.pub_taches: tasks and approvals of the whole suite (INGENIUM_SUITE_TASKS). */
    suiteTasks: ConnectorMode;
    /** codex.pub_documents: state and revisions of the deliverables and P&ID sheets; the deposits' mode (INGENIUM_CODEX). */
    codex: ConnectorMode;
    /** The PDM / 3DEXPERIENCE vault (INGENIUM_PDM): off, or the simulated vault until the IT department validates the connector (ING-09). */
    pdm: PdmMode;
    /** modulus.pub_bom_configurations_vendues: the BOM frozen at the sale, start of an equipment's BOM (INGENIUM_MODULUS, ING-08). */
    modulus: ConnectorMode;
    /**
     * Vigie (INGENIUM_VIGIE): vigie.pub_creer_demande_modification, change requests (ECR) asked from a part (ING-13), and
     * vigie.pub_etudes_securite, process safety studies shown on the project and its CE file (delivery 4, ING-14), and
     * vigie.pub_ordres_modification, the ECO a part is marked outdated or obsolete on (`off`: its number's format only).
     */
    vigie: ConnectorMode;
  };
  /** The XML numbering file of the parts (INGENIUM_NUMBERING_FILE, absolute path), null = none set. */
  numberingFile: string | null;
  /**
   * Deposit of a document in Codex (POST /api/documents, request DI-X1): Codex's address for server calls (CODEX_API_URL, else
   * NEXT_PUBLIC_CODEX_URL), its bearer token and HMAC secret (both ≥ 32 characters; Codex demands every proof it has set) and the
   * department code that owns the deposited documents (INGENIUM_CODEX_DEPARTMENT, default ING: question ING-36). With
   * INGENIUM_CODEX=simulation a deposit is simulated (nothing sent); with `views` it is sent once a URL and a proof are set.
   */
  codex: { apiUrl: string | null; token: string | null; secret: string | null; department: string; depositConfigured: boolean };
  /**
   * Public address of Ingenium (INGENIUM_PUBLIC_URL, default http://localhost:4000): the absolute deep links of the tasks it
   * publishes in ingenium.pub_taches (contract taches-v1 § 2, `lien`).
   */
  publicUrl: string;
  /** Secret values present in the environment: the logger masks them wherever they appear. */
  secrets: string[];
}

export interface ConfigIssue {
  variable: string;
  message: string;
}

export interface ConfigResult {
  config: IngeniumConfig;
  errors: ConfigIssue[];
  warnings: ConfigIssue[];
}

const trimSlash = (u: string) => u.replace(/\/+$/, '');

const isUrlWith = (v: string, protocols: string[]) => {
  try {
    return protocols.includes(new URL(v).protocol);
  } catch {
    return false;
  }
};

const httpUrl = z.string().refine((v) => isUrlWith(v, ['http:', 'https:']), 'must be an http:// or https:// URL').transform(trimSlash);

/** One schema per variable (input: the trimmed string, undefined when unset or blank). */
const VARS = {
  NODE_ENV: z.enum(['development', 'production', 'test']).optional(),
  INGENIUM_DATA_DIR: z.string().optional(),
  DATABASE_URL: z
    .string()
    .refine((v) => isUrlWith(v, ['postgres:', 'postgresql:']), 'must be a postgres:// or postgresql:// URL')
    .optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1, 'must be at least 1').max(200, 'must be at most 200').optional(),
  INGENIUM_SEED: z.enum(SEED_MODES, { message: 'must be "demo" or "production"' }).optional(),
  // "real", or a pinned business date YYYY-MM-DD; unset = the real clock.
  INGENIUM_CLOCK: z
    .string()
    .transform((v, ctx) => parseClockSetting(v) ?? (ctx.addIssue({ code: 'custom', message: 'must be "real" or a date YYYY-MM-DD' }), z.NEVER))
    .optional(),
  LOG_LEVEL: z.enum(LOG_LEVELS, { message: `must be one of ${LOG_LEVELS.join(', ')}` }).optional(),
  LOG_FORMAT: z.enum(LOG_FORMATS, { message: 'must be "json" or "pretty"' }).optional(),
  NEXT_PUBLIC_KEYSTONE_URL: httpUrl.optional(),
  NEXT_PUBLIC_CODEX_URL: httpUrl.optional(),
  NEXT_PUBLIC_VIGIE_URL: httpUrl.optional(),
  // Public address of Ingenium: the deep links of the tasks published in ingenium.pub_taches.
  INGENIUM_PUBLIC_URL: httpUrl.optional(),
  // Sign-in: src/server/auth/config.ts reads them at call time; validated here too so a production start fails on a bad value
  // instead of every sign-in, and the secrets are masked in the logs.
  INGENIUM_AUTH: z
    .string()
    .transform((v) => v.toLowerCase())
    .pipe(z.enum(['demo', 'entra'], { message: 'must be "demo" or "entra"' }))
    .optional(),
  // Sign-in through Clavis (OpenID Connect shaped like Entra ID): ENTRA_ISSUER = Clavis's address.
  ENTRA_ISSUER: httpUrl.optional(),
  ENTRA_TENANT_ID: z.string().regex(/^[0-9a-f-]{36}$/i, 'must be a GUID').optional(),
  ENTRA_CLIENT_ID: z.string().optional(),
  ENTRA_CLIENT_SECRET: z.string().optional(),
  ENTRA_REDIRECT_URI: httpUrl.optional(),
  ENTRA_POST_LOGOUT_REDIRECT_URI: httpUrl.optional(),
  // on: the roles Ingenium.* granted by Clavis are read in clavis.pub_acces at sign-in and on every request (Norma § 6).
  INGENIUM_ACCESS_FROM_CLAVIS: z.enum(['on', 'off'], { message: 'must be "on" or "off"' }).optional(),
  NEXT_PUBLIC_MATRIX_URL: httpUrl.optional(),
  INGENIUM_SESSION_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
  INGENIUM_SESSION_HOURS: z.coerce.number().int().min(1, 'must be at least 1').max(168, 'must be at most 168').optional(),
  // Schema declaration to Matrix, the data catalogue (read by src/server/integrations/matrix after migrations and at start-up).
  MATRIX_URL: httpUrl.optional(),
  // Backups of the schema by the job worker (npm run worker): off unless the folder is set.
  INGENIUM_BACKUP_DIR: z.string().optional(),
  INGENIUM_BACKUP_EVERY_MIN: z.coerce.number().int().min(BACKUP_DEFAULTS.minEveryMin, `must be at least ${BACKUP_DEFAULTS.minEveryMin}`).max(10080, 'must be at most 10080').optional(),
  INGENIUM_BACKUP_RETENTION_DAYS: z.coerce.number().int().min(1, 'must be at least 1').max(3650, 'must be at most 3650').optional(),
  MATRIX_TOKEN: z.string().optional(),
  MATRIX_DECLARATIONS_DIR: z.string().optional(),
  // E-mails (notices): none (default) or file. Microsoft Graph or SMTP: to be chosen with the IT department.
  INGENIUM_MAIL_TRANSPORT: z
    .string()
    .transform((v) => v.toLowerCase())
    .pipe(z.enum(MAIL_TRANSPORTS, { message: 'must be "none" or "file" (Microsoft Graph or SMTP: to be chosen with the IT department)' }))
    .optional(),
  INGENIUM_MAIL_DIR: z.string().optional(),
  INGENIUM_MAIL_FROM: z.string().email('must be an e-mail address').optional(),
  // Connectors: off | simulation | views (docs/spec/05 § 1).
  INGENIUM_KEYSTONE: z.enum(CONNECTOR_MODES, { message: 'must be "off", "simulation" or "views"' }).optional(),
  INGENIUM_SUITE_TASKS: z.enum(CONNECTOR_MODES, { message: 'must be "off", "simulation" or "views"' }).optional(),
  INGENIUM_CODEX: z.enum(CONNECTOR_MODES, { message: 'must be "off", "simulation" or "views"' }).optional(),
  INGENIUM_PDM: z.enum(PDM_MODES, { message: 'must be "off" or "simulation" (the real connector waits for the IT department, ING-09)' }).optional(),
  // Deposit in Codex (POST /api/documents, DI-X1): server address (credentials allowed in it: HTTP authentication of the host),
  // bearer token and HMAC secret of the endpoint (Codex refuses a value shorter than 32 characters at its start-up).
  CODEX_API_URL: httpUrl.optional(),
  CODEX_DOCUMENTS_TOKEN: z.string().min(32, 'must be at least 32 characters').optional(),
  CODEX_DOCUMENTS_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
  INGENIUM_CODEX_DEPARTMENT: z.string().regex(/^[A-Z]{3}$/, 'must be a department code of Codex (three capitals)').optional(),
  // Delivery 3: the BOM sold in Modulus (modulus.pub_bom_configurations_vendues, DI-O1) and the change requests sent to Vigie
  // (vigie.pub_creer_demande_modification, DI-V1): off | simulation | views.
  INGENIUM_MODULUS: z.enum(CONNECTOR_MODES, { message: 'must be "off", "simulation" or "views"' }).optional(),
  INGENIUM_VIGIE: z.enum(CONNECTOR_MODES, { message: 'must be "off", "simulation" or "views"' }).optional(),
  // The XML numbering file of the parts (ING-D5, D9-18 of Keystone), read when a part is created; unset = the fictitious file of
  // the beta on a demonstration database, none otherwise (the reference is then typed).
  INGENIUM_NUMBERING_FILE: z.string().optional(),
} as const;

export type ConfigVariable = keyof typeof VARS;
/** Every variable the configuration reads (the cache key of src/server/config/index.ts). */
export const CONFIG_VARIABLES = Object.keys(VARS) as ConfigVariable[];
/** Variables whose value is a secret (masked in logs, never echoed in messages). */
const SECRET_VARIABLES: ConfigVariable[] = ['INGENIUM_SESSION_SECRET', 'MATRIX_TOKEN', 'ENTRA_CLIENT_SECRET', 'CODEX_DOCUMENTS_TOKEN', 'CODEX_DOCUMENTS_SECRET'];

type Values = { [K in ConfigVariable]: z.output<(typeof VARS)[K]> };

const blank = (v: string | undefined) => {
  const s = v?.trim();
  return s ? s : undefined;
};

/** Password of a postgres:// URL (masked in logs). */
function urlPassword(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const p = new URL(url).password;
    return p ? decodeURIComponent(p) : null;
  } catch {
    return null;
  }
}

/** postgres://user:***@host:5432/db — a database URL safe to print. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.password) u.password = '***';
    return u.toString();
  } catch {
    return '[invalid URL]';
  }
}

/**
 * Validates `env` and builds the configuration. Never throws: errors (invalid values, production requirements) and warnings
 * come back with a configuration where every invalid variable has its default.
 */
export function parseConfig(env: Record<string, string | undefined>, opts: { cwd: string }): ConfigResult {
  const errors: ConfigIssue[] = [];
  const warnings: ConfigIssue[] = [];
  const values = {} as Record<ConfigVariable, unknown>;
  for (const name of CONFIG_VARIABLES) {
    const raw = blank(env[name]);
    const r = VARS[name].safeParse(raw);
    if (r.success) values[name] = r.data;
    else {
      values[name] = undefined;
      if (name === 'NODE_ENV') warnings.push({ variable: name, message: 'is not development, production or test; development is assumed' });
      else errors.push({ variable: name, message: r.error.issues[0]?.message ?? 'is invalid' });
    }
  }
  const v = values as Values;

  const runtime: RuntimeEnv = v.NODE_ENV ?? 'development';
  const production = runtime === 'production';
  const dataDir = v.INGENIUM_DATA_DIR ? path.resolve(opts.cwd, v.INGENIUM_DATA_DIR) : path.join(opts.cwd, '.data');
  const database: DatabaseConfig | null = v.DATABASE_URL ? { url: v.DATABASE_URL, poolMax: v.DATABASE_POOL_MAX ?? DEFAULT_POOL_MAX } : null;
  if (!v.DATABASE_URL && !errors.some((e) => e.variable === 'DATABASE_URL'))
    errors.push({ variable: 'DATABASE_URL', message: 'is required: Ingenium runs on PostgreSQL (on a developer machine, "npm run db:local" creates the database)' });

  if (production)
    for (const [name, app] of [['NEXT_PUBLIC_KEYSTONE_URL', 'Keystone'], ['NEXT_PUBLIC_CODEX_URL', 'Codex'], ['NEXT_PUBLIC_VIGIE_URL', 'Vigie']] as const)
      if (!v[name]) warnings.push({ variable: name, message: `is not set: links open ${app} on localhost` });

  // Demo mode in production: "View as" with no sign-in. Refused with the production data set (real people, no persona);
  // otherwise allowed (demonstrations behind HTTP authentication) with a warning when not chosen explicitly.
  if (production && v.INGENIUM_AUTH !== 'entra') {
    if (v.INGENIUM_SEED === 'production') errors.push({ variable: 'INGENIUM_AUTH', message: 'must be "entra" with INGENIUM_SEED=production (demo mode has no sign-in)' });
    else if (!v.INGENIUM_AUTH) warnings.push({ variable: 'INGENIUM_AUTH', message: 'is not set: demo mode ("View as", no sign-in) — set it to "entra" for real users, or "demo" explicitly' });
  }
  if (v.INGENIUM_AUTH === 'entra') {
    for (const [name, value] of [
      ['INGENIUM_SESSION_SECRET', v.INGENIUM_SESSION_SECRET], ['ENTRA_CLIENT_ID', v.ENTRA_CLIENT_ID], ['ENTRA_CLIENT_SECRET', v.ENTRA_CLIENT_SECRET],
      ['ENTRA_REDIRECT_URI', v.ENTRA_REDIRECT_URI],
    ] as const)
      if (!value && !errors.some((e) => e.variable === name)) errors.push({ variable: name, message: 'is required with INGENIUM_AUTH=entra' });
    if (!v.ENTRA_ISSUER && !v.ENTRA_TENANT_ID) errors.push({ variable: 'ENTRA_ISSUER', message: 'is required with INGENIUM_AUTH=entra (the address of Clavis)' });
    // Ingenium keeps no role of its own: with real sign-in, the rights come from Clavis (Norma § 6).
    if (v.INGENIUM_ACCESS_FROM_CLAVIS !== 'on') errors.push({ variable: 'INGENIUM_ACCESS_FROM_CLAVIS', message: 'must be "on" with INGENIUM_AUTH=entra (the rights are read in clavis.pub_acces)' });
  }

  if (v.INGENIUM_MAIL_TRANSPORT === 'file' && !v.INGENIUM_MAIL_DIR) errors.push({ variable: 'INGENIUM_MAIL_DIR', message: 'is required with INGENIUM_MAIL_TRANSPORT=file' });
  if (production && !v.INGENIUM_PUBLIC_URL)
    warnings.push({ variable: 'INGENIUM_PUBLIC_URL', message: 'is not set: the tasks Ingenium publishes link to http://localhost:4000' });
  if (production && v.INGENIUM_MAIL_TRANSPORT === 'file')
    warnings.push({ variable: 'INGENIUM_MAIL_TRANSPORT', message: 'is "file" in production: the messages (notices) are written to a folder, not sent' });
  if (production && v.INGENIUM_CLOCK?.kind === 'fixed')
    warnings.push({ variable: 'INGENIUM_CLOCK', message: 'pins the business date in production: lateness, due dates and dated writes ignore the real date' });
  const seed: SeedMode = v.INGENIUM_SEED ?? 'demo';
  const connectorMode = (name: 'INGENIUM_KEYSTONE' | 'INGENIUM_SUITE_TASKS' | 'INGENIUM_CODEX' | 'INGENIUM_MODULUS' | 'INGENIUM_VIGIE'): ConnectorMode => {
    const m = v[name] ?? (seed === 'demo' ? 'simulation' : 'off');
    if (m === 'simulation' && seed === 'production') {
      errors.push({ variable: name, message: 'must not be "simulation" with INGENIUM_SEED=production (the simulation serves fictitious rows)' });
      return 'off';
    }
    return m;
  };
  const pdm: PdmMode = v.INGENIUM_PDM ?? (seed === 'demo' ? 'simulation' : 'off');
  if (pdm === 'simulation' && seed === 'production') errors.push({ variable: 'INGENIUM_PDM', message: 'must not be "simulation" with INGENIUM_SEED=production (the simulation serves fictitious rows)' });
  const connectors = { keystone: connectorMode('INGENIUM_KEYSTONE'), suiteTasks: connectorMode('INGENIUM_SUITE_TASKS'), codex: connectorMode('INGENIUM_CODEX'), pdm: seed === 'production' && pdm === 'simulation' ? 'off' as const : pdm,
    modulus: connectorMode('INGENIUM_MODULUS'), vigie: connectorMode('INGENIUM_VIGIE') };
  const codexUrl = v.CODEX_API_URL ?? v.NEXT_PUBLIC_CODEX_URL ?? null;
  if (v.CODEX_DOCUMENTS_TOKEN && v.CODEX_API_URL && new URL(v.CODEX_API_URL).username)
    errors.push({ variable: 'CODEX_DOCUMENTS_TOKEN', message: 'cannot go with credentials in CODEX_API_URL (both use the Authorization header): use CODEX_DOCUMENTS_SECRET' });
  const codex = {
    apiUrl: codexUrl, token: v.CODEX_DOCUMENTS_TOKEN ?? null, secret: v.CODEX_DOCUMENTS_SECRET ?? null, department: v.INGENIUM_CODEX_DEPARTMENT ?? 'ING',
    depositConfigured: !!codexUrl && !!(v.CODEX_DOCUMENTS_TOKEN || v.CODEX_DOCUMENTS_SECRET),
  };
  if (connectors.codex === 'views' && !codex.depositConfigured)
    warnings.push({ variable: 'CODEX_DOCUMENTS_TOKEN', message: 'nor CODEX_DOCUMENTS_SECRET is set (or no Codex address): deposits in Codex are off, Codex is only read' });
  const secrets = [...SECRET_VARIABLES.map((n) => v[n] as string | undefined), urlPassword(v.DATABASE_URL), urlPassword(v.MATRIX_URL), urlPassword(v.CODEX_API_URL)].filter((s): s is string => !!s && s.length >= 4);

  return {
    errors,
    warnings,
    config: {
      env: runtime,
      production,
      dataDir,
      database,
      backup: {
        dir: v.INGENIUM_BACKUP_DIR ? path.resolve(opts.cwd, v.INGENIUM_BACKUP_DIR) : null,
        everyMin: v.INGENIUM_BACKUP_EVERY_MIN ?? BACKUP_DEFAULTS.everyMin,
        retentionDays: v.INGENIUM_BACKUP_RETENTION_DAYS ?? BACKUP_DEFAULTS.retentionDays,
      },
      mail: {
        transport: v.INGENIUM_MAIL_TRANSPORT === 'file' && v.INGENIUM_MAIL_DIR ? 'file' : 'none',
        dir: v.INGENIUM_MAIL_DIR ? path.resolve(opts.cwd, v.INGENIUM_MAIL_DIR) : null,
        from: v.INGENIUM_MAIL_FROM ?? DEFAULT_MAIL_FROM,
      },
      seed,
      connectors,
      numberingFile: v.INGENIUM_NUMBERING_FILE ? path.resolve(opts.cwd, v.INGENIUM_NUMBERING_FILE) : null,
      codex,
      seedExplicit: v.INGENIUM_SEED != null,
      clock: v.INGENIUM_CLOCK ?? null,
      publicUrl: v.INGENIUM_PUBLIC_URL ?? 'http://localhost:4000',
      log: { level: v.LOG_LEVEL ?? 'info', format: v.LOG_FORMAT ?? (production ? 'json' : 'pretty') },
      secrets: [...new Set(secrets)],
    },
  };
}

/** "DATABASE_URL must be a postgres:// URL; …" — one line per issue. */
export const formatIssues = (issues: ConfigIssue[]) => issues.map((i) => `${i.variable} ${i.message}`);
