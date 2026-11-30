// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { basename, join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { load } from 'js-yaml';
import {
  CatalogueDetectionSchema,
  MatchDefaultsSchema,
  type CatalogueDetection,
  type MatchDefaults,
} from './catalogue-matcher.js';

// #3410: the shared catalogue matcher lives in catalogue-matcher.ts; every
// pass that scans catalogue tokens imports it from there or from here.
export * from './catalogue-matcher.js';

const _dir = dirname(fileURLToPath(import.meta.url));

export interface PassCatalogEntry {
  id: string;
  name: string;
  [key: string]: unknown;
}

export interface PassCatalog {
  pass_number: number;
  pass_name: string;
  entries: PassCatalogEntry[];
  /**
   * #3410: catalogue-level default match mode / case rule for token lists.
   * The workspace file's block wins when it declares one.
   */
  match_defaults?: MatchDefaults;
  /**
   * #4557: set when the workspace file was an unchanged copy of a released or
   * committed bundled version and was ignored (bundled wins). Holds the
   * workspace file path so the caller can surface it.
   */
  ignored_seed?: string;
  /**
   * #4557 follow-up: every ignored unchanged-seed file, in merge order (workspace
   * root first, then the app folder). `ignored_seed` keeps the first one.
   */
  ignored_seeds?: string[];
  /**
   * #4557 follow-up: traceability of the override layers. Maps the id of every
   * entry that came from an override file to the folder scope and file it was
   * read from (the last layer that defined the id wins).
   */
  entry_sources?: Record<string, { scope: PassCatalogOverrideScope; file: string }>;
  /**
   * #4557 entry level: per override file, the ids of entries that are
   * unchanged copies of a committed bundled version of the same id. They are
   * ignored (the bundled entry applies); the other entries of the file win.
   */
  ignored_seed_entries?: PassCatalogIgnoredSeedEntries[];
}

/** #4557 entry level: ignored unchanged seed entries of one override file. */
export interface PassCatalogIgnoredSeedEntries {
  scope: PassCatalogOverrideScope;
  file: string;
  ids: string[];
}

/**
 * #3410: Zod-validated `detection` block of a token catalogue entry. Returns
 * the parsed block, or `{ error }` naming the entry so the pass can report a
 * malformed workspace override instead of silently matching nothing.
 */
export function parseCatalogueDetection(
  entry: PassCatalogEntry,
): { detection: CatalogueDetection } | { error: string } {
  const r = CatalogueDetectionSchema.safeParse(entry.detection ?? {});
  if (r.success) return { detection: r.data };
  const issue = r.error.issues[0];
  return { error: `${String(entry.id)}: detection.${(issue?.path ?? []).join('.')} ${issue?.message ?? 'invalid'}` };
}

function readMatchDefaults(raw: unknown): MatchDefaults | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = MatchDefaultsSchema.safeParse((raw as Record<string, unknown>).match_defaults);
  return r.success ? r.data : undefined;
}

// ADR-0063 §3: probe candidate paths for the bundled pass-catalogs directory.
// Mirrors resolveBundledPassCatalogsDir() in init.ts but relative to this module's dist/.
export function resolveBundledPassCatalogsDir(): string | null {
  const candidates = [
    // pkg binary / CJS bundle: the loader is inlined into dist/bundle*.cjs, so
    // import.meta.url points at dist/ itself and the catalogues sit in
    // dist/_pass-catalogs (build-lib.mjs). Missing before v1.4.0 smoke on the
    // CI binaries: Pass 03/05/08/21 reported "catalogue not found".
    resolve(_dir, '_pass-catalogs'),
    // pkg binary: dist/_pass-catalogs/ (module at dist/passes/ level -- up two to dist, then _pass-catalogs)
    resolve(_dir, '../../_pass-catalogs'),
    // pkg binary alternative: dist/_pass-catalogs/ directly above passes/
    resolve(_dir, '../_pass-catalogs'),
    // dev source tree: dist/passes/ → up 5 → swao/ → pass-catalogs/
    resolve(_dir, '../../../../../pass-catalogs'),
    // repo-root cwd fallback (dev)
    resolve(process.cwd(), 'swao/pass-catalogs'),
  ];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return null;
}

/** File next to the bundled catalogues listing the hashes of every known bundled version (#4557). */
export const SEED_HASHES_FILE = '_seed-hashes.json';

/**
 * #4557: sha256 over catalogue content with a leading BOM removed and CRLF
 * normalised to LF. Same rule as scripts/pass-catalogs/gen-seed-hashes.mjs.
 */
export function seedHash(content: string): string {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  return createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf-8').digest('hex');
}

/** #4557 entry level: known entry hashes, keyed by filename, then entry id. */
export type SeedEntryHashes = Record<string, Record<string, string[]>>;

const seedHashCache = new Map<string, { files: Record<string, string[]>; entries: SeedEntryHashes }>();

function readSeedHashData(bundledDir: string): { files: Record<string, string[]>; entries: SeedEntryHashes } {
  const cached = seedHashCache.get(bundledDir);
  if (cached) return cached;
  let files: Record<string, string[]> = {};
  let entries: SeedEntryHashes = {};
  try {
    const raw = JSON.parse(readFileSync(join(bundledDir, SEED_HASHES_FILE), 'utf-8')) as { files?: unknown; entries?: unknown };
    if (raw.files && typeof raw.files === 'object') files = raw.files as Record<string, string[]>;
    if (raw.entries && typeof raw.entries === 'object') entries = raw.entries as SeedEntryHashes;
  } catch { /* missing or malformed: only the runtime hashes of the bundled file apply */ }
  const data = { files, entries };
  seedHashCache.set(bundledDir, data);
  return data;
}

/** #4557: known seed hashes of the bundled catalogues, keyed by filename (cached per dir). */
export function readSeedHashes(bundledDir: string): Record<string, string[]> {
  return readSeedHashData(bundledDir).files;
}

/**
 * #4557 entry level: known hashes of every committed version of each bundled
 * entry, keyed by filename and entry id (the `entries` block of
 * _seed-hashes.json; cached per dir). Empty when the block is missing.
 */
export function readSeedEntryHashes(bundledDir: string): SeedEntryHashes {
  return readSeedHashData(bundledDir).entries;
}

/**
 * #4557 entry level: canonical JSON of a parsed YAML value. Object keys are
 * sorted, so YAML key order does not count as a difference; a Date value (a
 * YAML timestamp under a schema that parses them) is written as its ISO
 * string. Array order counts. Same rule as
 * scripts/pass-catalogs/gen-seed-hashes.mjs.
 */
export function canonicalJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(Number.isNaN(value.getTime()) ? null : value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** #4557 entry level: sha256 over the canonical JSON of one parsed catalogue entry. */
export function entryHash(entry: unknown): string {
  return createHash('sha256').update(canonicalJson(entry), 'utf-8').digest('hex');
}

// #4557: warn once per ignored workspace file per process; passes call the loader repeatedly.
const warnedSeeds = new Set<string>();
// #4557 entry level: warn once per override file with ignored seed entries per process.
const warnedSeedEntries = new Set<string>();

export interface LoadPassCatalogOptions {
  /** Test seam: bundled catalogue directory (default: resolveBundledPassCatalogsDir()). */
  bundledDir?: string | null;
  /** Test seam: known seed hashes keyed by filename (default: the bundled _seed-hashes.json). */
  seedHashes?: Record<string, string[]>;
  /** Test seam (#4557 entry level): known entry hashes keyed by filename and id (default: the bundled _seed-hashes.json). */
  seedEntryHashes?: SeedEntryHashes;
}

/** #4557 follow-up: where an override folder sits in the workspace. */
export type PassCatalogOverrideScope = 'workspace' | 'app';

export interface PassCatalogOverrideDir {
  scope: PassCatalogOverrideScope;
  /** Absolute path of the `wsp/inputs/pass-catalogs` folder (it may not exist). */
  dir: string;
}

/** Relative location of the override folder inside a workspace or app folder. */
export const PASS_CATALOG_OVERRIDE_SUBDIR = join('wsp', 'inputs', 'pass-catalogs');

/**
 * #4557 follow-up: the override folders for an assessment of `workspacePath`,
 * in merge order. `swao assess` passes the app folder `<root>/apps/<id>`
 * (assess.ts), while `swao init` seeds `<root>/wsp/inputs/pass-catalogs`
 * (init.ts). When `workspacePath` is `<root>/apps/<id>` and `<root>` holds a
 * `.swao.yml`, the workspace-root folder comes first and the app folder second
 * (app wins, the same order as `.swao.yml`). Otherwise the folder is the
 * workspace root itself (single-app layout) and is listed once.
 *
 * The root is derived from the path layout, not with findWorkspace(): an app
 * folder carries its own `.swao.yml`, so a walk up would stop at the app.
 */
export function passCatalogOverrideDirs(workspacePath: string): PassCatalogOverrideDir[] {
  const own = resolve(workspacePath);
  const parent = dirname(own);
  const root = dirname(parent);
  if (basename(parent) === 'apps' && root !== parent && existsSync(join(root, '.swao.yml'))) {
    return [
      { scope: 'workspace', dir: join(root, PASS_CATALOG_OVERRIDE_SUBDIR) },
      { scope: 'app', dir: join(own, PASS_CATALOG_OVERRIDE_SUBDIR) },
    ];
  }
  return [{ scope: 'workspace', dir: join(own, PASS_CATALOG_OVERRIDE_SUBDIR) }];
}

/**
 * #4557: true when `text` is an unchanged copy of a bundled version of
 * `filename` (the current bundled file or any hash in _seed-hashes.json).
 * Only a file with a bundled counterpart (`bundledHash` not null) can be a seed.
 */
function isUnchangedSeed(text: string, filename: string, bundledHash: string | null, known: Record<string, string[]>): boolean {
  if (bundledHash === null) return false;
  const h = seedHash(text);
  return h === bundledHash || (Array.isArray(known[filename]) && known[filename].includes(h));
}

/**
 * #4557 entry level: splits the entries of an override file (one that is not
 * an unchanged seed as a whole) into operator entries, which win by id, and
 * unchanged seed entries, which are ignored. An entry is an unchanged seed
 * when the file has a bundled counterpart and the canonical hash of the entry
 * equals the current bundled entry with that id or any committed version of
 * it (`known[filename][id]`). An id that never existed in the bundle is always
 * an operator entry.
 */
function splitSeedEntries(
  entries: PassCatalogEntry[],
  filename: string,
  bundledEntryHashes: Map<string, string> | null,
  known: SeedEntryHashes,
): { operator: PassCatalogEntry[]; ignored: string[] } {
  if (bundledEntryHashes === null) return { operator: entries, ignored: [] };
  const fileHashes = Object.prototype.hasOwnProperty.call(known, filename) ? known[filename] : undefined;
  const perId: Record<string, string[]> = fileHashes && typeof fileHashes === 'object' ? fileHashes : {};
  const operator: PassCatalogEntry[] = [];
  const ignored: string[] = [];
  for (const e of entries) {
    const id = String(e?.id);
    const listed = Object.prototype.hasOwnProperty.call(perId, id) && Array.isArray(perId[id]) ? perId[id] : [];
    const current = bundledEntryHashes.get(id);
    if (current === undefined && listed.length === 0) { operator.push(e); continue; }
    const h = entryHash(e);
    if (h === current || listed.includes(h)) ignored.push(id);
    else operator.push(e);
  }
  return { operator, ignored };
}

/** #4557 entry level: id to canonical hash of every entry of a parsed bundled catalogue. */
function bundledEntryHashMap(raw: PassCatalog): Map<string, string> {
  const m = new Map<string, string>();
  for (const e of Array.isArray(raw.entries) ? raw.entries : []) m.set(String(e?.id), entryHash(e));
  return m;
}

/**
 * Loads a pass-support catalogue file by filename (e.g. 'pass-08-crypto-algorithms.yaml').
 *
 * Merge strategy (ADR-0063 §3.2, #4557 follow-up):
 * 1. Load product defaults from the bundled pass-catalogs/
 * 2. Apply the workspace-root overrides from `<root>/wsp/inputs/pass-catalogs/`
 * 3. Apply the app overrides from `<app>/wsp/inputs/pass-catalogs/`
 * A later layer wins on a matching id, so the app entry beats the root entry,
 * which beats the bundled entry (passCatalogOverrideDirs). In a single-app
 * layout the folder is read once.
 *
 * #4557: an override file whose content equals a released or committed
 * bundled version of the same file (an unchanged seed from an earlier
 * `swao init`) is ignored in either folder, so product fixes reach existing
 * workspaces. The result carries `ignored_seed` / `ignored_seeds` and one
 * `[warn]` line is printed per file. `entry_sources` names the folder and
 * file of every overridden entry.
 *
 * #4557 entry level: inside an override file that is not an unchanged seed as
 * a whole, an entry whose canonical hash equals the current or any committed
 * bundled version of the same id is an unchanged seed entry: it is ignored
 * (the bundled entry applies), listed in `ignored_seed_entries`, and one
 * `[warn]` line per file names the count. Edited entries and ids that never
 * existed in the bundle keep winning by id.
 *
 * Returns null when no source is available (never throws).
 */
export function loadPassCatalog(
  workspacePath: string,
  filename: string,
  opts: LoadPassCatalogOptions = {},
): PassCatalog | null {
  const bundledDir = opts.bundledDir !== undefined ? opts.bundledDir : resolveBundledPassCatalogsDir();
  const bundledPath = bundledDir ? join(bundledDir, filename) : null;

  let baseEntries: PassCatalogEntry[] = [];
  let meta: { pass_number: number; pass_name: string } | null = null;
  let matchDefaults: MatchDefaults | undefined;
  let bundledHash: string | null = null;
  let bundledEntryHashes: Map<string, string> | null = null;
  const ignoredSeeds: string[] = [];
  const ignoredSeedEntries: PassCatalogIgnoredSeedEntries[] = [];
  const entrySources: Record<string, { scope: PassCatalogOverrideScope; file: string }> = {};

  if (bundledPath && existsSync(bundledPath)) {
    try {
      const text = readFileSync(bundledPath, 'utf-8');
      const raw = load(text) as PassCatalog;
      if (raw && typeof raw === 'object') {
        bundledHash = seedHash(text);
        bundledEntryHashes = bundledEntryHashMap(raw);
        meta = { pass_number: Number(raw.pass_number), pass_name: String(raw.pass_name) };
        matchDefaults = readMatchDefaults(raw);
        baseEntries = Array.isArray(raw.entries) ? (raw.entries as PassCatalogEntry[]) : [];
      }
    } catch { /* skip malformed bundled file */ }
  }

  let known: Record<string, string[]> | null = null;
  let knownEntries: SeedEntryHashes | null = null;
  for (const layer of passCatalogOverrideDirs(workspacePath)) {
    const wsPath = join(layer.dir, filename);
    if (!existsSync(wsPath)) continue;
    try {
      const text = readFileSync(wsPath, 'utf-8');
      known ??= opts.seedHashes ?? (bundledDir ? readSeedHashes(bundledDir) : {});
      if (isUnchangedSeed(text, filename, bundledHash, known)) {
        ignoredSeeds.push(wsPath);
        if (!warnedSeeds.has(wsPath)) {
          warnedSeeds.add(wsPath);
          console.warn(
            `[warn] pass catalogue ${wsPath} is an unchanged copy of a bundled version; ignored, the bundled ${filename} applies. ` +
              'Keep only the entries you want to override in that file, or delete it (#4557).',
          );
        }
        continue;
      }
      const raw = load(text) as PassCatalog;
      if (raw && typeof raw === 'object') {
        if (!meta) meta = { pass_number: Number(raw.pass_number), pass_name: String(raw.pass_name) };
        matchDefaults = readMatchDefaults(raw) ?? matchDefaults;
        const all = Array.isArray(raw.entries) ? (raw.entries as PassCatalogEntry[]) : [];
        knownEntries ??= opts.seedEntryHashes ?? (bundledDir ? readSeedEntryHashes(bundledDir) : {});
        const { operator: overrides, ignored } = splitSeedEntries(all, filename, bundledEntryHashes, knownEntries);
        if (ignored.length > 0) {
          ignoredSeedEntries.push({ scope: layer.scope, file: wsPath, ids: ignored });
          if (!warnedSeedEntries.has(wsPath)) {
            warnedSeedEntries.add(wsPath);
            console.warn(
              `[warn] pass catalogue ${wsPath}: ${ignored.length} of ${all.length} entries are unchanged copies of bundled entries; ` +
                `they are ignored and the bundled ${filename} entries apply, ${overrides.length} edited or new entries win. ` +
                'Keep only the entries you want to override in that file (#4557).',
            );
          }
        }
        const overrideIds = new Set(overrides.map((e) => String(e.id)));
        baseEntries = [...baseEntries.filter((e) => !overrideIds.has(String(e.id))), ...overrides];
        for (const id of overrideIds) entrySources[id] = { scope: layer.scope, file: wsPath };
      }
    } catch { /* skip malformed workspace file */ }
  }

  if (!meta) return null;
  return {
    ...meta,
    entries: baseEntries,
    ...(matchDefaults ? { match_defaults: matchDefaults } : {}),
    ...(ignoredSeeds.length > 0 ? { ignored_seed: ignoredSeeds[0], ignored_seeds: ignoredSeeds } : {}),
    ...(Object.keys(entrySources).length > 0 ? { entry_sources: entrySources } : {}),
    ...(ignoredSeedEntries.length > 0 ? { ignored_seed_entries: ignoredSeedEntries } : {}),
  };
}

// ----------------------------------------------------------------------------
// #4557 follow-up: override report for `swao health-check`.
// ----------------------------------------------------------------------------

/** One catalogue file in an override folder. */
export interface PassCatalogOverrideFileReport {
  filename: string;
  /** Absolute path of the override file. */
  file: string;
  /**
   * override: entries apply; ignored_seed: unchanged copy of a bundled
   * version, ignored by the loader; malformed: not parseable, skipped by the
   * loader; no_bundled: no bundled counterpart (its entries still apply).
   */
  status: 'override' | 'ignored_seed' | 'malformed' | 'no_bundled';
  /** Number of entries in the file (0 for ignored or malformed files). */
  entries: number;
  /**
   * #4557 entry level: entries that apply (edited bundled entries and ids that
   * never existed in the bundle); `entries` minus the ignored seed entries.
   */
  operator_edits: number;
  /** #4557 entry level: ids of unchanged seed entries the loader ignores (the bundled entry applies). */
  ignored_seed_entries: string[];
  /** Ids of operator entries that replace a bundled entry whose content differs (a product fix can be hidden). */
  shadowed_differs: string[];
  /**
   * Ids of operator entries identical to the current bundled entry. Since the
   * #4557 entry-level rule such an entry is an ignored seed entry, so this
   * list stays empty; kept for report compatibility.
   */
  shadowed_identical: string[];
}

/** One override folder (workspace root or one app). */
export interface PassCatalogOverrideFolderReport {
  scope: PassCatalogOverrideScope;
  /** App id for an app folder. */
  app?: string;
  /** Absolute path of the folder. */
  dir: string;
  files: PassCatalogOverrideFileReport[];
}

export interface PassCatalogOverridesReport {
  /** Resolved bundled catalogue folder; null when it could not be found. */
  bundled_dir: string | null;
  /** Existing override folders: the workspace root first, then each app in name order. */
  folders: PassCatalogOverrideFolderReport[];
}

function isCatalogueFile(name: string): boolean {
  return !name.startsWith('_') && (name.endsWith('.yaml') || name.endsWith('.yml'));
}

type BundledCatalogueDigest = { hash: string; entries: Map<string, string> };

/**
 * #4557 follow-up: lists the pass-catalogue override folders of a workspace
 * (`<root>/wsp/inputs/pass-catalogs` and `<root>/apps/<id>/wsp/inputs/pass-catalogs`),
 * with the entry count per file, the files the loader ignores as unchanged
 * seeds (same seed rule as loadPassCatalog) and the override entries that
 * shadow a bundled entry. Never throws; folders that do not exist are left out.
 */
export function describePassCatalogOverrides(
  workspaceRoot: string,
  opts: LoadPassCatalogOptions = {},
): PassCatalogOverridesReport {
  const bundledDir = opts.bundledDir !== undefined ? opts.bundledDir : resolveBundledPassCatalogsDir();
  const known = opts.seedHashes ?? (bundledDir ? readSeedHashes(bundledDir) : {});
  const knownEntries = opts.seedEntryHashes ?? (bundledDir ? readSeedEntryHashes(bundledDir) : {});
  const root = resolve(workspaceRoot);

  const candidates: Array<{ scope: PassCatalogOverrideScope; app?: string; dir: string }> = [
    { scope: 'workspace', dir: join(root, PASS_CATALOG_OVERRIDE_SUBDIR) },
  ];
  try {
    const appsDir = join(root, 'apps');
    const apps = readdirSync(appsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    for (const app of apps) candidates.push({ scope: 'app', app, dir: join(appsDir, app, PASS_CATALOG_OVERRIDE_SUBDIR) });
  } catch { /* no apps folder */ }

  const bundledCache = new Map<string, BundledCatalogueDigest | null>();
  const bundledFor = (filename: string): BundledCatalogueDigest | null => {
    if (bundledCache.has(filename)) return bundledCache.get(filename) ?? null;
    let out: BundledCatalogueDigest | null = null;
    const p = bundledDir ? join(bundledDir, filename) : null;
    if (p && existsSync(p)) {
      try {
        const text = readFileSync(p, 'utf-8');
        const raw = load(text) as PassCatalog;
        if (raw && typeof raw === 'object') {
          out = { hash: seedHash(text), entries: bundledEntryHashMap(raw) };
        }
      } catch { /* malformed bundled file: treated as absent */ }
    }
    bundledCache.set(filename, out);
    return out;
  };

  const folders: PassCatalogOverrideFolderReport[] = [];
  for (const c of candidates) {
    if (!existsSync(c.dir)) continue;
    let names: string[] = [];
    try { names = readdirSync(c.dir).filter(isCatalogueFile).sort(); } catch { /* unreadable folder */ }
    const files: PassCatalogOverrideFileReport[] = [];
    for (const filename of names) {
      const file = join(c.dir, filename);
      const bundled = bundledFor(filename);
      const report: PassCatalogOverrideFileReport = {
        filename,
        file,
        status: bundled ? 'override' : 'no_bundled',
        entries: 0,
        operator_edits: 0,
        ignored_seed_entries: [],
        shadowed_differs: [],
        shadowed_identical: [],
      };
      try {
        const text = readFileSync(file, 'utf-8');
        if (isUnchangedSeed(text, filename, bundled?.hash ?? null, known)) {
          report.status = 'ignored_seed';
        } else {
          const raw = load(text) as PassCatalog;
          const entries = raw && typeof raw === 'object' && Array.isArray(raw.entries) ? raw.entries : [];
          report.entries = entries.length;
          // #4557 entry level: same split as the loader; only operator entries can shadow.
          const { operator, ignored } = splitSeedEntries(entries, filename, bundled?.entries ?? null, knownEntries);
          report.operator_edits = operator.length;
          report.ignored_seed_entries = ignored;
          for (const e of operator) {
            const id = String(e.id);
            const b = bundled?.entries.get(id);
            if (b === undefined) continue;
            (b === entryHash(e) ? report.shadowed_identical : report.shadowed_differs).push(id);
          }
        }
      } catch {
        report.status = 'malformed';
      }
      files.push(report);
    }
    folders.push({ scope: c.scope, ...(c.app ? { app: c.app } : {}), dir: c.dir, files });
  }
  return { bundled_dir: bundledDir, folders };
}
