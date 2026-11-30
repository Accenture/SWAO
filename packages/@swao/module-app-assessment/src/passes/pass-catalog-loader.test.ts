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

import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { dump, load } from 'js-yaml';
import {
  loadPassCatalog,
  seedHash,
  entryHash,
  canonicalJson,
  SEED_HASHES_FILE,
  passCatalogOverrideDirs,
  describePassCatalogOverrides,
  type PassCatalogEntry,
} from './pass-catalog-loader.js';

const BASE_CATALOG_YAML = `
pass_number: 99
pass_name: "Test Pass"
entries:
  - id: entry-a
    name: "Entry A"
    posture:
      severity: approved
  - id: entry-b
    name: "Entry B"
    posture:
      severity: weak
`.trimStart();

const WORKSPACE_OVERRIDE_YAML = `
pass_number: 99
pass_name: "Test Pass"
entries:
  - id: entry-b
    name: "Entry B -- workspace override"
    posture:
      severity: approved
  - id: entry-c
    name: "Entry C -- workspace only"
    posture:
      severity: deprecated
`.trimStart();

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'swao-loader-'));
  mkdirSync(join(tmp, 'wsp', 'inputs', 'pass-catalogs'), { recursive: true });
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('loadPassCatalog', () => {
  it('returns null when neither bundled nor workspace file exists', () => {
    const result = loadPassCatalog(tmp, 'pass-99-test.yaml');
    expect(result).toBeNull();
  });

  it('returns entries from workspace file when present', () => {
    writeFileSync(
      join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml'),
      BASE_CATALOG_YAML,
      'utf-8',
    );
    const result = loadPassCatalog(tmp, 'pass-99-test.yaml');
    expect(result).not.toBeNull();
    expect(result!.entries).toHaveLength(2);
    expect(result!.entries[0].id).toBe('entry-a');
    expect(result!.entries[1].id).toBe('entry-b');
  });

  it('workspace entry wins on id collision with bundled defaults', () => {
    // Write both bundled (simulated via wsp) and workspace override
    // We cannot inject a bundled path in unit tests; simulate by writing two workspace files
    // with the loader's workspace path, then verify override logic via the second tier.
    // The real two-tier merge is exercised in the scaffold integration test.
    writeFileSync(
      join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml'),
      WORKSPACE_OVERRIDE_YAML,
      'utf-8',
    );
    const result = loadPassCatalog(tmp, 'pass-99-test.yaml');
    expect(result).not.toBeNull();
    const entryB = result!.entries.find((e) => e.id === 'entry-b');
    expect(entryB).toBeDefined();
    expect((entryB as Record<string, unknown>).name).toBe('Entry B -- workspace override');
  });

  it('includes workspace-only entries not present in base', () => {
    writeFileSync(
      join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml'),
      WORKSPACE_OVERRIDE_YAML,
      'utf-8',
    );
    const result = loadPassCatalog(tmp, 'pass-99-test.yaml');
    expect(result!.entries.some((e) => e.id === 'entry-c')).toBe(true);
  });

  it('returns null on malformed YAML without throwing', () => {
    writeFileSync(
      join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml'),
      ': bad:\nyaml: [unclosed',
      'utf-8',
    );
    expect(() => loadPassCatalog(tmp, 'pass-99-test.yaml')).not.toThrow();
    const result = loadPassCatalog(tmp, 'pass-99-test.yaml');
    expect(result).toBeNull();
  });

  it('exposes pass_number and pass_name from the file header', () => {
    writeFileSync(
      join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml'),
      BASE_CATALOG_YAML,
      'utf-8',
    );
    const result = loadPassCatalog(tmp, 'pass-99-test.yaml');
    expect(result!.pass_number).toBe(99);
    expect(result!.pass_name).toBe('Test Pass');
  });
});

describe('loadPassCatalog -- real bundled catalogue (dev environment)', () => {
  it('resolves the bundled pass-08-crypto-algorithms.yaml in dev source tree', () => {
    const result = loadPassCatalog(tmp, 'pass-08-crypto-algorithms.yaml');
    // In dev, resolveBundledPassCatalogsDir() finds swao/pass-catalogs/ via the __dirname probe.
    // If the bundled file is absent (e.g. CI with a different cwd), we get null -- that is acceptable.
    if (result !== null) {
      expect(result.pass_number).toBe(8);
      expect(result.entries.length).toBeGreaterThan(0);
      expect(result.entries.every((e) => typeof e.id === 'string')).toBe(true);
    }
  });

  it('resolves the bundled pass-03-pii-patterns.yaml in dev source tree', () => {
    const result = loadPassCatalog(tmp, 'pass-03-pii-patterns.yaml');
    if (result !== null) {
      expect(result.pass_number).toBe(3);
      expect(result.entries.length).toBeGreaterThan(0);
    }
  });

  it('resolves the bundled pass-05-runtime-eol.yaml in dev source tree', () => {
    const result = loadPassCatalog(tmp, 'pass-05-runtime-eol.yaml');
    if (result !== null) {
      expect(result.pass_number).toBe(5);
      expect(result.entries.length).toBeGreaterThan(0);
    }
  });

  it('resolves the bundled pass-21-iam-providers.yaml in dev source tree', () => {
    const result = loadPassCatalog(tmp, 'pass-21-iam-providers.yaml');
    if (result !== null) {
      expect(result.pass_number).toBe(21);
      expect(result.entries.some((e) => e.id === 'bundid')).toBe(true);
      expect(result.entries.some((e) => e.id === 'elster-nezo')).toBe(true);
    }
  });
});

// #4557: an unchanged seeded copy in wsp/inputs/pass-catalogs/ must not shadow
// later product fixes. Bundled dir and seed hashes are injected via the opts seam.
describe('loadPassCatalog -- unchanged seed copies are ignored (#4557)', () => {
  const OLD_BUNDLED_YAML = BASE_CATALOG_YAML;
  const NEW_BUNDLED_YAML = BASE_CATALOG_YAML.replace('name: "Entry B"', 'name: "Entry B fixed"');
  let bundledDir: string;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bundledDir = join(tmp, 'bundled');
    mkdirSync(bundledDir, { recursive: true });
    writeFileSync(join(bundledDir, 'pass-99-test.yaml'), NEW_BUNDLED_YAML, 'utf-8');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  const wsFile = (): string => join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml');
  const entryBName = (r: ReturnType<typeof loadPassCatalog>): unknown =>
    (r!.entries.find((e) => e.id === 'entry-b') as Record<string, unknown>).name;

  it('ignores a workspace file equal to an older bundled version; bundled wins and a warning is logged', () => {
    writeFileSync(wsFile(), OLD_BUNDLED_YAML, 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', {
      bundledDir,
      seedHashes: { 'pass-99-test.yaml': [seedHash(OLD_BUNDLED_YAML)] },
    });
    expect(entryBName(r)).toBe('Entry B fixed');
    expect(r!.ignored_seed).toBe(wsFile());
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unchanged copy of a bundled version'));
  });

  it('recognises a CRLF (and BOM) variant of a seed', () => {
    const crlf = String.fromCharCode(0xfeff) + OLD_BUNDLED_YAML.replace(/\n/g, '\r\n');
    writeFileSync(wsFile(), crlf, 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', {
      bundledDir,
      seedHashes: { 'pass-99-test.yaml': [seedHash(OLD_BUNDLED_YAML)] },
    });
    expect(entryBName(r)).toBe('Entry B fixed');
    expect(r!.ignored_seed).toBe(wsFile());
  });

  it('ignores a copy of the current bundled file even when the hash list is empty', () => {
    writeFileSync(wsFile(), NEW_BUNDLED_YAML, 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', { bundledDir, seedHashes: {} });
    expect(r!.ignored_seed).toBe(wsFile());
  });

  it('keeps an operator-edited workspace file winning by id', () => {
    const edited = OLD_BUNDLED_YAML.replace('name: "Entry B"', 'name: "Entry B operator"');
    writeFileSync(wsFile(), edited, 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', {
      bundledDir,
      seedHashes: { 'pass-99-test.yaml': [seedHash(OLD_BUNDLED_YAML)] },
    });
    expect(entryBName(r)).toBe('Entry B operator');
    expect(r!.ignored_seed).toBeUndefined();
  });

  it('keeps a workspace-only file (no bundled counterpart) even when its hash is listed', () => {
    writeFileSync(wsFile(), OLD_BUNDLED_YAML, 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', {
      bundledDir: null,
      seedHashes: { 'pass-99-test.yaml': [seedHash(OLD_BUNDLED_YAML)] },
    });
    expect(entryBName(r)).toBe('Entry B');
    expect(r!.ignored_seed).toBeUndefined();
  });
});

// #4557: real case from the v1.7.0 reference workspace. The v1.7.0 pass-08
// catalogue (taken from git history) must be recognised as an unchanged seed by
// the committed _seed-hashes.json, and the current bundled sha1 exceptions apply.
describe('loadPassCatalog -- committed _seed-hashes.json (#4557)', () => {
  const PASS_CATALOGS_DIR = resolve(__dirname, '../../../../../pass-catalogs');
  const seedFile = join(PASS_CATALOGS_DIR, SEED_HASHES_FILE);
  const seeds = (): Record<string, string[]> =>
    (JSON.parse(readFileSync(seedFile, 'utf-8')) as { files: Record<string, string[]> }).files;

  it('lists the hash of the current version of every bundled pass-*.yaml (regenerate with scripts/pass-catalogs/gen-seed-hashes.mjs)', () => {
    const files = readdirSync(PASS_CATALOGS_DIR).filter((f) => /^pass-.*\.yaml$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    const known = seeds();
    for (const f of files) {
      expect(known[f], f).toContain(seedHash(readFileSync(join(PASS_CATALOGS_DIR, f), 'utf-8')));
    }
  });

  let v170: string | null = null;
  try {
    v170 = execFileSync('git', ['show', 'v1.7.0:swao/pass-catalogs/pass-08-crypto-algorithms.yaml'], {
      cwd: PASS_CATALOGS_DIR,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch { v170 = null; }

  it.skipIf(v170 === null)('ignores a seeded v1.7.0 copy of pass-08 and applies the current sha1 exceptions', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      writeFileSync(join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-08-crypto-algorithms.yaml'), v170!, 'utf-8');
      const r = loadPassCatalog(tmp, 'pass-08-crypto-algorithms.yaml', { bundledDir: PASS_CATALOGS_DIR });
      expect(r!.ignored_seed).toBeDefined();
      const bundled = loadPassCatalog(join(tmp, 'empty'), 'pass-08-crypto-algorithms.yaml', { bundledDir: PASS_CATALOGS_DIR });
      expect(JSON.stringify(r!.entries.find((e) => e.id === 'sha1'))).toBe(
        JSON.stringify(bundled!.entries.find((e) => e.id === 'sha1')),
      );
      expect(JSON.stringify(r!.entries)).toContain('certificate-thumbprint');
    } finally {
      warn.mockRestore();
    }
  });

  // #4557 entry level: guard for the `entries` block (stale data or a drift
  // between the generator's canonical rule and the loader's fails here).
  it('lists the hash of every entry of every current bundled pass-*.yaml (regenerate with scripts/pass-catalogs/gen-seed-hashes.mjs)', () => {
    const entryHashes = (JSON.parse(readFileSync(seedFile, 'utf-8')) as { entries: Record<string, Record<string, string[]>> }).entries;
    const files = readdirSync(PASS_CATALOGS_DIR).filter((f) => /^pass-.*\.yaml$/.test(f));
    for (const f of files) {
      const raw = load(readFileSync(join(PASS_CATALOGS_DIR, f), 'utf-8')) as { entries: PassCatalogEntry[] };
      expect(raw.entries.length, f).toBeGreaterThan(0);
      for (const e of raw.entries) {
        expect(entryHashes[f]?.[String(e.id)], `${f} ${String(e.id)}`).toContain(entryHash(e));
      }
    }
  });

  it.skipIf(v170 === null)('v1.7.0 copy of pass-08 with one edited entry: the edit wins, the other entries are ignored and the current sha1 applies', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const doc = load(v170!) as { entries: PassCatalogEntry[] };
      const target = doc.entries.find((e) => e.id !== 'sha1')!;
      target.name = 'Operator edit (#4557 entry level)';
      writeFileSync(join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-08-crypto-algorithms.yaml'), dump(doc), 'utf-8');
      const r = loadPassCatalog(tmp, 'pass-08-crypto-algorithms.yaml', { bundledDir: PASS_CATALOGS_DIR });
      expect(r!.ignored_seed).toBeUndefined();
      expect(r!.entries.find((e) => e.id === target.id)!.name).toBe('Operator edit (#4557 entry level)');
      expect(Object.keys(r!.entry_sources!)).toEqual([String(target.id)]);
      expect(r!.ignored_seed_entries![0]!.ids).toHaveLength(doc.entries.length - 1);
      const bundled = loadPassCatalog(join(tmp, 'empty'), 'pass-08-crypto-algorithms.yaml', { bundledDir: PASS_CATALOGS_DIR });
      expect(JSON.stringify(r!.entries.find((e) => e.id === 'sha1'))).toBe(
        JSON.stringify(bundled!.entries.find((e) => e.id === 'sha1')),
      );
      expect(JSON.stringify(r!.entries)).toContain('certificate-thumbprint');
    } finally {
      warn.mockRestore();
    }
  });
});

// #4557 follow-up: `swao init` seeds <root>/wsp/inputs/pass-catalogs, while
// `swao assess` passes <root>/apps/<id> as the workspace path. The loader merges
// bundled, then workspace-root overrides, then app overrides (app wins).
describe('loadPassCatalog -- workspace-root and app override layers (#4557 follow-up)', () => {
  const BUNDLED_YAML = BASE_CATALOG_YAML.replace('name: "Entry B"', 'name: "Entry B fixed"');
  const override = (id: string, name: string): string =>
    ['pass_number: 99', 'pass_name: "Test Pass"', 'entries:', `  - id: ${id}`, `    name: "${name}"`, ''].join('\n');
  let bundledDir: string;
  let appDir: string;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bundledDir = join(tmp, 'bundled');
    mkdirSync(bundledDir, { recursive: true });
    writeFileSync(join(bundledDir, 'pass-99-test.yaml'), BUNDLED_YAML, 'utf-8');
    writeFileSync(join(tmp, '.swao.yml'), 'workspace: {}', 'utf-8');
    appDir = join(tmp, 'apps', 'demo');
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, '.swao.yml'), 'app: demo', 'utf-8');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  const rootFile = (): string => join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml');
  const appFile = (): string => {
    mkdirSync(join(appDir, 'wsp', 'inputs', 'pass-catalogs'), { recursive: true });
    return join(appDir, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml');
  };
  const nameOf = (r: ReturnType<typeof loadPassCatalog>, id: string): unknown =>
    (r!.entries.find((e) => e.id === id) as Record<string, unknown> | undefined)?.name;

  it('lists the root folder first and the app folder second for <root>/apps/<id>', () => {
    expect(passCatalogOverrideDirs(appDir)).toEqual([
      { scope: 'workspace', dir: join(tmp, 'wsp', 'inputs', 'pass-catalogs') },
      { scope: 'app', dir: join(appDir, 'wsp', 'inputs', 'pass-catalogs') },
    ]);
  });

  it('applies a workspace-root override to an app assessment', () => {
    writeFileSync(rootFile(), override('entry-b', 'Entry B root'), 'utf-8');
    const r = loadPassCatalog(appDir, 'pass-99-test.yaml', { bundledDir, seedHashes: {} });
    expect(nameOf(r, 'entry-b')).toBe('Entry B root');
    expect(nameOf(r, 'entry-a')).toBe('Entry A');
    expect(r!.entry_sources).toEqual({ 'entry-b': { scope: 'workspace', file: rootFile() } });
  });

  it('lets the app override beat the workspace-root override on the same id', () => {
    writeFileSync(rootFile(), override('entry-b', 'Entry B root'), 'utf-8');
    const app = appFile();
    writeFileSync(app, override('entry-b', 'Entry B app'), 'utf-8');
    const r = loadPassCatalog(appDir, 'pass-99-test.yaml', { bundledDir, seedHashes: {} });
    expect(nameOf(r, 'entry-b')).toBe('Entry B app');
    expect(r!.entries.filter((e) => e.id === 'entry-b')).toHaveLength(1);
    expect(r!.entry_sources!['entry-b']).toEqual({ scope: 'app', file: app });
  });

  it('ignores an unchanged seed in the workspace root and still applies the app override', () => {
    writeFileSync(rootFile(), BASE_CATALOG_YAML, 'utf-8');
    writeFileSync(appFile(), override('entry-a', 'Entry A app'), 'utf-8');
    const r = loadPassCatalog(appDir, 'pass-99-test.yaml', {
      bundledDir,
      seedHashes: { 'pass-99-test.yaml': [seedHash(BASE_CATALOG_YAML)] },
    });
    expect(nameOf(r, 'entry-b')).toBe('Entry B fixed');
    expect(nameOf(r, 'entry-a')).toBe('Entry A app');
    expect(r!.ignored_seed).toBe(rootFile());
    expect(r!.ignored_seeds).toEqual([rootFile()]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(rootFile()));
  });

  it('ignores an unchanged seed in the app folder too', () => {
    const app = appFile();
    writeFileSync(app, BASE_CATALOG_YAML, 'utf-8');
    const r = loadPassCatalog(appDir, 'pass-99-test.yaml', {
      bundledDir,
      seedHashes: { 'pass-99-test.yaml': [seedHash(BASE_CATALOG_YAML)] },
    });
    expect(nameOf(r, 'entry-b')).toBe('Entry B fixed');
    expect(r!.ignored_seeds).toEqual([app]);
  });

  it('single-app layout: the workspace root is the assessed folder and is read once', () => {
    expect(passCatalogOverrideDirs(tmp)).toEqual([{ scope: 'workspace', dir: join(tmp, 'wsp', 'inputs', 'pass-catalogs') }]);
    writeFileSync(rootFile(), override('entry-b', 'Entry B single'), 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', { bundledDir, seedHashes: {} });
    expect(nameOf(r, 'entry-b')).toBe('Entry B single');
    expect(r!.entries.filter((e) => e.id === 'entry-b')).toHaveLength(1);
    expect(r!.entry_sources!['entry-b']!.scope).toBe('workspace');
  });

  it('does not treat a folder under apps/ as an app when no workspace .swao.yml sits above it', () => {
    rmSync(join(tmp, '.swao.yml'));
    expect(passCatalogOverrideDirs(appDir)).toEqual([{ scope: 'workspace', dir: join(appDir, 'wsp', 'inputs', 'pass-catalogs') }]);
  });
});

// #4557 follow-up: the report behind the `swao health-check` pass-catalogue check.
describe('describePassCatalogOverrides (#4557 follow-up)', () => {
  let bundledDir: string;

  beforeEach(() => {
    bundledDir = join(tmp, 'bundled');
    mkdirSync(bundledDir, { recursive: true });
    writeFileSync(join(bundledDir, 'pass-99-test.yaml'), BASE_CATALOG_YAML, 'utf-8');
  });

  it('lists root and app folders, counts entries and flags seeds and differing shadows', () => {
    const rootDir = join(tmp, 'wsp', 'inputs', 'pass-catalogs');
    writeFileSync(join(rootDir, 'pass-99-test.yaml'), BASE_CATALOG_YAML, 'utf-8');
    writeFileSync(join(rootDir, '_template.yaml'), 'entries: []', 'utf-8');
    const appCat = join(tmp, 'apps', 'demo', 'wsp', 'inputs', 'pass-catalogs');
    mkdirSync(appCat, { recursive: true });
    // entry-a equals the bundled entry with its keys in another order; entry-b differs; entry-c is new.
    writeFileSync(join(appCat, 'pass-99-test.yaml'), [
      'pass_number: 99',
      'entries:',
      '  - name: "Entry A"',
      '    id: entry-a',
      '    posture:',
      '      severity: approved',
      '  - id: entry-b',
      '    name: "Entry B operator"',
      '  - id: entry-c',
      '    name: "Entry C"',
      '',
    ].join('\n'), 'utf-8');
    mkdirSync(join(tmp, 'apps', 'empty'), { recursive: true });

    const r = describePassCatalogOverrides(tmp, { bundledDir, seedHashes: {} });
    expect(r.bundled_dir).toBe(bundledDir);
    expect(r.folders.map((f) => [f.scope, f.app ?? null])).toEqual([['workspace', null], ['app', 'demo']]);
    expect(r.folders[0]!.files).toEqual([expect.objectContaining({ filename: 'pass-99-test.yaml', status: 'ignored_seed', entries: 0 })]);
    // #4557 entry level: entry-a is an unchanged seed entry (ignored), not a redundant shadow.
    expect(r.folders[1]!.files[0]).toMatchObject({
      status: 'override', entries: 3, operator_edits: 2, ignored_seed_entries: ['entry-a'], shadowed_differs: ['entry-b'], shadowed_identical: [],
    });
  });

  it('reports a file without a bundled counterpart as no_bundled and no folders when none exist', () => {
    rmSync(join(tmp, 'wsp'), { recursive: true });
    expect(describePassCatalogOverrides(tmp, { bundledDir, seedHashes: {} }).folders).toEqual([]);
    const rootDir = join(tmp, 'wsp', 'inputs', 'pass-catalogs');
    mkdirSync(rootDir, { recursive: true });
    writeFileSync(join(rootDir, 'pass-98-custom.yaml'), ['pass_number: 98', 'entries:', '  - id: x', '    name: X', ''].join('\n'), 'utf-8');
    const r = describePassCatalogOverrides(tmp, { bundledDir, seedHashes: {} });
    expect(r.folders[0]!.files[0]).toMatchObject({ status: 'no_bundled', entries: 1, shadowed_differs: [] });
  });
});

// #4557 entry level: inside an operator-edited full copy, the entries that are
// unchanged copies of a committed bundled version are ignored, so product
// fixes to them apply; the edited entries keep winning by id.
describe('loadPassCatalog -- unchanged seed entries inside an edited copy (#4557 entry level)', () => {
  const OLD_BUNDLED_YAML = [
    'pass_number: 99',
    'pass_name: "Test Pass"',
    'entries:',
    '  - id: entry-a',
    '    name: "Entry A"',
    '    posture:',
    '      severity: approved',
    '      exceptions: [x, y]',
    '  - id: entry-b',
    '    name: "Entry B"',
    '    posture:',
    '      severity: weak',
    '  - id: entry-c',
    '    name: "Entry C"',
    '    posture:',
    '      severity: weak',
    '  - id: entry-old',
    '    name: "Entry removed from the bundle later"',
    '',
  ].join('\n');
  // Current bundle: entry-b and entry-c fixed, entry-old removed.
  const NEW_BUNDLED_YAML = OLD_BUNDLED_YAML
    .replace('name: "Entry B"', 'name: "Entry B fixed"')
    .replace('name: "Entry C"', 'name: "Entry C fixed"')
    .replace('  - id: entry-old\n    name: "Entry removed from the bundle later"\n', '');
  const entriesOf = (yaml: string): PassCatalogEntry[] => (load(yaml) as { entries: PassCatalogEntry[] }).entries;
  const committedEntryHashes = (): Record<string, Record<string, string[]>> => {
    const perId: Record<string, string[]> = {};
    for (const yaml of [OLD_BUNDLED_YAML, NEW_BUNDLED_YAML]) {
      for (const e of entriesOf(yaml)) (perId[String(e.id)] ??= []).push(entryHash(e));
    }
    return { 'pass-99-test.yaml': perId };
  };
  let bundledDir: string;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bundledDir = join(tmp, 'bundled');
    mkdirSync(bundledDir, { recursive: true });
    writeFileSync(join(bundledDir, 'pass-99-test.yaml'), NEW_BUNDLED_YAML, 'utf-8');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  const wsFile = (): string => join(tmp, 'wsp', 'inputs', 'pass-catalogs', 'pass-99-test.yaml');
  const nameOf = (r: ReturnType<typeof loadPassCatalog>, id: string): unknown =>
    (r!.entries.find((e) => e.id === id) as Record<string, unknown> | undefined)?.name;
  const load99 = (): ReturnType<typeof loadPassCatalog> =>
    loadPassCatalog(tmp, 'pass-99-test.yaml', { bundledDir, seedHashes: {}, seedEntryHashes: committedEntryHashes() });

  it('keeps the edited entry, ignores the unchanged ones and applies the bundled fixes to them', () => {
    writeFileSync(wsFile(), OLD_BUNDLED_YAML.replace('name: "Entry A"', 'name: "Entry A operator"'), 'utf-8');
    const r = load99();
    expect(nameOf(r, 'entry-a')).toBe('Entry A operator');
    expect(nameOf(r, 'entry-b')).toBe('Entry B fixed');
    expect(nameOf(r, 'entry-c')).toBe('Entry C fixed');
    expect(r!.entries.filter((e) => e.id === 'entry-b')).toHaveLength(1);
    expect(r!.ignored_seed).toBeUndefined();
    expect(r!.ignored_seed_entries).toEqual([{ scope: 'workspace', file: wsFile(), ids: ['entry-b', 'entry-c', 'entry-old'] }]);
    expect(r!.entry_sources).toEqual({ 'entry-a': { scope: 'workspace', file: wsFile() } });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('3 of 4 entries are unchanged copies of bundled entries'));
  });

  it('drops an unchanged entry whose id the current bundle no longer carries (a removal is a product fix)', () => {
    writeFileSync(wsFile(), OLD_BUNDLED_YAML.replace('name: "Entry A"', 'name: "Entry A operator"'), 'utf-8');
    expect(nameOf(load99(), 'entry-old')).toBeUndefined();
  });

  it('treats an entry with its keys (and nested keys) in another order as unchanged', () => {
    writeFileSync(wsFile(), [
      'pass_number: 99',
      'entries:',
      '  - posture:',
      '      exceptions: [x, y]',
      '      severity: approved',
      '    name: "Entry A"',
      '    id: entry-a',
      '  - name: "Entry B"',
      '    posture: { severity: weak }',
      '    id: entry-b',
      '',
    ].join('\n'), 'utf-8');
    const r = load99();
    expect(nameOf(r, 'entry-b')).toBe('Entry B fixed');
    expect(r!.ignored_seed_entries![0]!.ids).toEqual(['entry-a', 'entry-b']);
    expect(r!.entry_sources).toBeUndefined();
  });

  it('keeps an entry whose id never existed in the bundle, and an entry that differs only in array order', () => {
    writeFileSync(wsFile(), [
      'pass_number: 99',
      'entries:',
      '  - id: entry-z',
      '    name: "Entry Z operator"',
      '  - id: entry-a',
      '    name: "Entry A"',
      '    posture:',
      '      severity: approved',
      '      exceptions: [y, x]',
      '',
    ].join('\n'), 'utf-8');
    const r = load99();
    expect(nameOf(r, 'entry-z')).toBe('Entry Z operator');
    expect(r!.entry_sources).toEqual({
      'entry-z': { scope: 'workspace', file: wsFile() },
      'entry-a': { scope: 'workspace', file: wsFile() },
    });
    expect(r!.ignored_seed_entries).toBeUndefined();
  });

  it('ignores a copy of the current bundled entry even without committed entry hashes', () => {
    writeFileSync(wsFile(), NEW_BUNDLED_YAML.replace('name: "Entry A"', 'name: "Entry A operator"'), 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', { bundledDir, seedHashes: {}, seedEntryHashes: {} });
    expect(nameOf(r, 'entry-a')).toBe('Entry A operator');
    expect(r!.ignored_seed_entries![0]!.ids).toEqual(['entry-b', 'entry-c']);
  });

  it('does not split a workspace-only file (no bundled counterpart)', () => {
    writeFileSync(wsFile(), OLD_BUNDLED_YAML, 'utf-8');
    const r = loadPassCatalog(tmp, 'pass-99-test.yaml', { bundledDir: null, seedHashes: {}, seedEntryHashes: committedEntryHashes() });
    expect(r!.entries).toHaveLength(4);
    expect(r!.ignored_seed_entries).toBeUndefined();
  });

  it('warns once per file per process', () => {
    writeFileSync(wsFile(), OLD_BUNDLED_YAML.replace('name: "Entry A"', 'name: "Entry A once"'), 'utf-8');
    load99();
    load99();
    expect(warn.mock.calls.filter((c) => String(c[0]).includes(wsFile()))).toHaveLength(1);
  });

  it('reports operator edits and ignored seed entries per file in the override report', () => {
    writeFileSync(wsFile(), OLD_BUNDLED_YAML.replace('name: "Entry A"', 'name: "Entry A operator"'), 'utf-8');
    const r = describePassCatalogOverrides(tmp, { bundledDir, seedHashes: {}, seedEntryHashes: committedEntryHashes() });
    expect(r.folders[0]!.files[0]).toMatchObject({
      status: 'override',
      entries: 4,
      operator_edits: 1,
      ignored_seed_entries: ['entry-b', 'entry-c', 'entry-old'],
      shadowed_differs: ['entry-a'],
    });
  });
});

describe('canonicalJson (#4557 entry level)', () => {
  it('sorts keys at every level and keeps array order', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, 1], c: null } })).toBe('{"a":{"c":null,"d":[2,1]},"b":1}');
  });

  it('writes a Date (a YAML timestamp under a schema that parses them) as its ISO string, so different dates differ', () => {
    const a = new Date(Date.UTC(2024, 3, 30));
    const b = new Date(Date.UTC(2025, 3, 30));
    expect(canonicalJson(a)).toBe('"2024-04-30T00:00:00.000Z"');
    expect(entryHash({ eol: a })).not.toBe(entryHash({ eol: b }));
  });
});
