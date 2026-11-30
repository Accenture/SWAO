// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Health check module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4557 follow-up: formatting and status of the pass-catalogue override check.
// The report itself is built by describePassCatalogOverrides in
// @swao/module-app-assessment (tested there); here a fake report is injected.

import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect } from 'vitest';
import {
  buildPassCatalogueOverrideLines,
  formatPassCatalogueOverrideLines,
  type PassCatalogueOverridesReport,
} from './pass-catalogue-overrides-probe.js';
import { computeWarnedProbes } from '../commands/health-check.js';
import { isCheckInScope } from '../probe-scope.js';

const WS = resolve(tmpdir(), 'swao-hc-pass-catalogue-ws');
const ROOT_DIR = join(WS, 'wsp', 'inputs', 'pass-catalogs');
const APP_DIR = join(WS, 'apps', 'demo', 'wsp', 'inputs', 'pass-catalogs');

function report(over: Partial<PassCatalogueOverridesReport> = {}): PassCatalogueOverridesReport {
  return {
    bundled_dir: join(WS, 'bundled'),
    folders: [
      {
        scope: 'workspace',
        dir: ROOT_DIR,
        files: [
          { filename: 'pass-08-crypto-algorithms.yaml', file: join(ROOT_DIR, 'pass-08-crypto-algorithms.yaml'), status: 'ignored_seed', entries: 0, shadowed_differs: [], shadowed_identical: [] },
        ],
      },
      {
        scope: 'app',
        app: 'demo',
        dir: APP_DIR,
        files: [
          { filename: 'pass-21-iam-providers.yaml', file: join(APP_DIR, 'pass-21-iam-providers.yaml'), status: 'override', entries: 3, shadowed_differs: ['keycloak'], shadowed_identical: ['bundid'] },
          { filename: 'pass-03-pii-patterns.yaml', file: join(APP_DIR, 'pass-03-pii-patterns.yaml'), status: 'override', entries: 1, shadowed_differs: [], shadowed_identical: [] },
        ],
      },
    ],
    ...over,
  };
}

describe('formatPassCatalogueOverrideLines (#4557 follow-up)', () => {
  it('lists each folder with file and entry counts and warns on seeds and changed shadows', () => {
    const lines = formatPassCatalogueOverrideLines(WS, report());
    expect(lines[0]).toMatch(/^\[INFO\] Pass-catalogue overrides, workspace root \(wsp\/inputs\/pass-catalogs\): no active override file/);
    expect(lines[1]).toMatch(/^\[WARN\] Pass catalogue wsp\/inputs\/pass-catalogs\/pass-08-crypto-algorithms\.yaml is an unchanged copy/);
    expect(lines[2]).toBe(
      '[INFO] Pass-catalogue overrides, app demo (apps/demo/wsp/inputs/pass-catalogs): 2 files, 4 operator edits, 0 ignored seed entries ' +
        '(pass-21-iam-providers.yaml 3 operator edits; pass-03-pii-patterns.yaml 1 operator edit)',
    );
    expect(lines[3]).toMatch(/^\[WARN\] Pass catalogue apps\/demo\/wsp\/inputs\/pass-catalogs\/pass-21-iam-providers\.yaml replaces 1 bundled entry whose bundled content differs \(keycloak\)/);
    expect(lines).toHaveLength(4);
  });

  // #4557 entry level: operator edits and ignored seed entries per file.
  it('counts operator edits and ignored seed entries per file and warns on the ignored ones', () => {
    const lines = formatPassCatalogueOverrideLines(WS, {
      bundled_dir: 'x',
      folders: [{
        scope: 'workspace',
        dir: ROOT_DIR,
        files: [
          {
            filename: 'pass-08-crypto-algorithms.yaml', file: join(ROOT_DIR, 'pass-08-crypto-algorithms.yaml'), status: 'override',
            entries: 21, operator_edits: 1, ignored_seed_entries: ['sha1', 'md5', 'des', '3des', 'rc4', 'aes-128', 'aes-256'],
            shadowed_differs: ['rsa-1024'], shadowed_identical: [],
          },
          {
            filename: 'pass-21-iam-providers.yaml', file: join(ROOT_DIR, 'pass-21-iam-providers.yaml'), status: 'override',
            entries: 2, operator_edits: 1, ignored_seed_entries: ['bundid'], shadowed_differs: [], shadowed_identical: [],
          },
        ],
      }],
    });
    expect(lines[0]).toBe(
      '[INFO] Pass-catalogue overrides, workspace root (wsp/inputs/pass-catalogs): 2 files, 2 operator edits, 8 ignored seed entries ' +
        '(pass-08-crypto-algorithms.yaml 1 operator edit, 7 ignored seed entries; pass-21-iam-providers.yaml 1 operator edit, 1 ignored seed entry); ' +
        'applies to every app, an app folder wins on the same id',
    );
    expect(lines[1]).toBe(
      '[WARN] Pass catalogue wsp/inputs/pass-catalogs/pass-08-crypto-algorithms.yaml holds 7 unchanged copies of bundled entries ' +
        '(sha1, md5, des, 3des, rc4 and 2 more); they are ignored and the bundled entries apply, 1 operator edit wins. Keep only the entries you override (#4557).',
    );
    expect(lines[2]).toContain('pass-08-crypto-algorithms.yaml replaces 1 bundled entry whose bundled content differs (rsa-1024)');
    expect(lines[3]).toBe(
      '[WARN] Pass catalogue wsp/inputs/pass-catalogs/pass-21-iam-providers.yaml holds 1 unchanged copy of bundled entries ' +
        '(bundid); it is ignored and the bundled entry applies, 1 operator edit wins. Keep only the entries you override (#4557).',
    );
    expect(lines).toHaveLength(4);
  });

  it('prints nothing when no override folder exists', () => {
    expect(formatPassCatalogueOverrideLines(WS, { bundled_dir: null, folders: [] })).toEqual([]);
  });

  it('warns when the bundled catalogues were not found', () => {
    const lines = formatPassCatalogueOverrideLines(WS, report({ bundled_dir: null }));
    expect(lines[0]).toMatch(/^\[WARN\] Pass-catalogue overrides: the bundled pass catalogues were not found/);
  });

  it('shortens long id lists', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const lines = formatPassCatalogueOverrideLines(WS, {
      bundled_dir: 'x',
      folders: [{ scope: 'workspace', dir: ROOT_DIR, files: [{ filename: 'p.yaml', file: join(ROOT_DIR, 'p.yaml'), status: 'override', entries: 7, shadowed_differs: ids, shadowed_identical: [] }] }],
    });
    expect(lines[1]).toContain('7 bundled entries whose bundled content differs (a, b, c, d, e and 2 more)');
  });
});

describe('buildPassCatalogueOverrideLines (#4557 follow-up)', () => {
  it('prints nothing without a host builder', () => {
    expect(buildPassCatalogueOverrideLines(WS, undefined)).toEqual([]);
  });

  it('turns a builder error into one warning', () => {
    const lines = buildPassCatalogueOverrideLines(WS, () => { throw new Error('boom'); });
    expect(lines).toEqual(['[WARN] Pass-catalogue overrides could not be checked: boom']);
  });

  it('passes the workspace path to the builder', () => {
    let seen = '';
    buildPassCatalogueOverrideLines(WS, (p) => { seen = p; return { bundled_dir: null, folders: [] }; });
    expect(seen).toBe(WS);
  });
});

describe('pass-catalogue override check in the health-check verdict (#4557 follow-up)', () => {
  it('serves the application scope and the unscoped run', () => {
    expect(isCheckInScope('pass_catalog_override_warnings', undefined)).toBe(true);
    expect(isCheckInScope('pass_catalog_override_warnings', 'application')).toBe(true);
    expect(isCheckInScope('pass_catalog_override_warnings', 'lz-catalog')).toBe(false);
  });

  it('names the check among the warned probes when a line is a [WARN]', () => {
    const ctx = { probeLines: [], serviceProbes: [] } as unknown as Parameters<typeof computeWarnedProbes>[0];
    const warn = formatPassCatalogueOverrideLines(WS, report());
    expect(computeWarnedProbes(ctx, { pass_catalog_override_warnings: warn })).toContain('Pass-catalogue overrides');
    const info = warn.filter((l) => l.startsWith('[INFO]'));
    expect(computeWarnedProbes(ctx, { pass_catalog_override_warnings: info })).not.toContain('Pass-catalogue overrides');
    expect(computeWarnedProbes(ctx, { pass_catalog_override_warnings: warn }, 'lz-catalog')).not.toContain('Pass-catalogue overrides');
  });
});
