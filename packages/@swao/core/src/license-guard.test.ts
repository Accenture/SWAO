// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Core library
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// Unit and integration tests for license-guard.ts.
//
// Covers three areas:
//   1. normalizeTier -- pure string mapping (ADR-0049)
//   2. Crypto / verification round-trips using the ephemeral keypair set by
//      src/__tests__/setup.ts (SWAO_LICENSE_SECRET + SWAO_LICENSE_PUBLIC_KEY_HEX_TEST).
//      Exercises verifyKey(), buildLicenseKey(), LicenseGuard.load(), and
//      LicenseGuard.activate() against temp-dir state and licence files.
//   3. Feature gate enforcement (requireFeature / requireTier / FEATURE_GATES).

import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir, hostname, platform } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  _paths,
  LicenseGuard,
  buildLicenseKey,
  LicenseInvalidError,
  LicenseTierError,
  FEATURE_GATES,
  normalizeTier,
  _resetLicenseFileWarning,
  _hwIo,
} from './license-guard.js';

// --- helpers ---

// Mirror computeFingerprint() in license-guard.ts.
const FIRST_RUN = '2020-01-01';
const fp16 = createHash('sha256').update(hostname() + platform() + FIRST_RUN).digest('hex').substring(0, 16);
const fp8  = fp16.substring(0, 8); // goes into key payload.fp

// Build a minimal valid LicensePayload object. Callers can override fields.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function makePayload(overrides: Record<string, any> = {}): Parameters<typeof buildLicenseKey>[0] {
  return {
    v: 1,
    tier: 'enterprise',
    licensee: 'Test Licensee',
    exp: '2099-12-31',
    assessment_limit: null,
    fp: fp8,
    iat: FIRST_RUN,
    ...overrides,
  } as Parameters<typeof buildLicenseKey>[0];
}

function writeStateFile(tmpDir: string): void {
  writeFileSync(_paths.statePath, JSON.stringify({
    first_run: FIRST_RUN,
    assessment_count: 0,
    fingerprint: fp16,
  }, null, 2), 'utf-8');
}

function writeLicenceFile(rawKey: string): void {
  // _paths.licensePath is set in beforeEach; create the directory first.
  mkdirSync(join(_paths.licensePath, '..'), { recursive: true });
  const payload = JSON.parse(
    Buffer.from(rawKey.split('.')[0], 'base64url').toString('utf-8'),
  );
  writeFileSync(_paths.licensePath, JSON.stringify({
    key: rawKey,
    activated_at: FIRST_RUN,
    tier: payload.tier,
    exp: payload.exp,
    licensee: payload.licensee,
  }, null, 2), 'utf-8');
}

// --- test lifecycle ---

let tmpDir: string;
const savedPaths = { ...{ statePath: _paths.statePath, licensePath: _paths.licensePath, legacyLicencePath: _paths.legacyLicencePath } };
const savedHwSpawn = _hwIo.spawn;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'swao-lic-test-'));
  _paths.statePath        = join(tmpDir, '.swao-state.json');
  _paths.licensePath      = join(tmpDir, 'licence', 'licence.json');
  _paths.legacyLicencePath = join(tmpDir, 'nonexistent-legacy.json');
  writeStateFile(tmpDir);
  // #4630: no real machine-ID spawn (reg.exe / powershell.exe take seconds on a managed notebook);
  // the source chain itself is covered by license-guard-hwid.test.ts.
  _hwIo.spawn = () => ({ pid: 0, output: [], stdout: '', stderr: '', status: 1, signal: null });
  // Ensure SWAO_BINARY_TIER is unset so tests see the licence tier directly.
  delete process.env['SWAO_BINARY_TIER'];
});

afterEach(() => {
  _paths.statePath         = savedPaths.statePath;
  _paths.licensePath       = savedPaths.licensePath;
  _paths.legacyLicencePath = savedPaths.legacyLicencePath;
  _hwIo.spawn = savedHwSpawn;
  rmSync(tmpDir, { recursive: true, force: true });
});

// ============================================================
// 1. normalizeTier (ADR-0049)
// ============================================================

describe('normalizeTier (ADR-0049)', () => {
  it('maps the legacy `standard` to `consultant`', () => {
    expect(normalizeTier('standard')).toBe('consultant');
  });

  it('maps the legacy `premium` to `enterprise`', () => {
    expect(normalizeTier('premium')).toBe('enterprise');
  });

  it('passes `community` through unchanged', () => {
    expect(normalizeTier('community')).toBe('community');
  });

  it('passes the canonical `consultant` through unchanged', () => {
    expect(normalizeTier('consultant')).toBe('consultant');
  });

  it('passes the canonical `enterprise` through unchanged', () => {
    expect(normalizeTier('enterprise')).toBe('enterprise');
  });

  it('defaults any unknown value to `community` (defensive: never grant more than free)', () => {
    expect(normalizeTier('platinum')).toBe('community');
    expect(normalizeTier('')).toBe('community');
    expect(normalizeTier('STANDARD')).toBe('community'); // case-sensitive by design
  });
});

// ============================================================
// 2. Crypto / verification round-trips
// ============================================================

describe('LicenseGuard.load() -- no licence file', () => {
  it('returns community tier when no licence.json exists', () => {
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('community');
    expect(guard.state.fingerprint).toBe(fp16);
  });
});

describe('LicenseGuard.load() -- valid licence', () => {
  it('returns enterprise tier for a valid enterprise licence', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'enterprise' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('enterprise');
    expect(guard.state.licensee).toBe('Test Licensee');
  });

  it('returns consultant tier for a valid consultant licence', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'consultant' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('consultant');
  });

  it('normalises legacy `premium` tier to `enterprise` after verification', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'premium' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('enterprise');
  });

  it('normalises legacy `standard` tier to `consultant` after verification', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'standard' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('consultant');
  });
});

describe('LicenseGuard.load() -- expired licence', () => {
  it('silently downgrades to community when licence is expired (exp in the past)', () => {
    const rawKey = buildLicenseKey(makePayload({ exp: '2020-01-02' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('community');
    // exp is preserved on the guard so status screen can still display it
    expect(guard.state.exp).toBe('2020-01-02');
  });

  it('does NOT throw on expired licence -- downgrade is silent', () => {
    const rawKey = buildLicenseKey(makePayload({ exp: '2020-06-15' }));
    writeLicenceFile(rawKey);
    expect(() => LicenseGuard.load()).not.toThrow();
  });
});

describe('LicenseGuard.load() -- fingerprint mismatch', () => {
  it('throws LicenseInvalidError when the key fp does not match the machine', () => {
    const rawKey = buildLicenseKey(makePayload({ fp: 'deadbeef' }));
    writeLicenceFile(rawKey);
    expect(() => LicenseGuard.load()).toThrow(LicenseInvalidError);
  });

  it('includes fingerprint_mismatch code in the thrown error', () => {
    const rawKey = buildLicenseKey(makePayload({ fp: 'ffffffff' }));
    writeLicenceFile(rawKey);
    try {
      LicenseGuard.load();
      expect.fail('should have thrown');
    } catch (err) {
      expect((err as LicenseInvalidError).code).toBe('fingerprint_mismatch');
    }
  });
});

describe('LicenseGuard.load() -- corrupted / malformed key', () => {
  it('throws LicenseInvalidError when the signature bytes are corrupted', () => {
    const rawKey = buildLicenseKey(makePayload());
    const dotIdx = rawKey.indexOf('.');
    // Flip the first character of the signature part.
    const corrupted = rawKey.slice(0, dotIdx + 1) + (rawKey[dotIdx + 1] === 'A' ? 'B' : 'A') + rawKey.slice(dotIdx + 2);
    writeLicenceFile(corrupted);
    expect(() => LicenseGuard.load()).toThrow(LicenseInvalidError);
  });

  it('throws LicenseInvalidError with signature_invalid code for a corrupted key', () => {
    const rawKey = buildLicenseKey(makePayload());
    const dotIdx = rawKey.indexOf('.');
    const corrupted = rawKey.slice(0, dotIdx + 1) + (rawKey[dotIdx + 1] === 'A' ? 'B' : 'A') + rawKey.slice(dotIdx + 2);
    writeLicenceFile(corrupted);
    try {
      LicenseGuard.load();
      expect.fail('should have thrown');
    } catch (err) {
      expect((err as LicenseInvalidError).code).toBe('signature_invalid');
    }
  });

  it('throws LicenseInvalidError for a key with no dot separator', () => {
    // Write the licence file directly; writeLicenceFile requires a valid payload.sig form.
    mkdirSync(join(_paths.licensePath, '..'), { recursive: true });
    writeFileSync(_paths.licensePath, JSON.stringify({
      key: 'nodotbase64urlpayload',
      activated_at: FIRST_RUN,
      tier: 'enterprise',
      exp: '2099-12-31',
      licensee: 'Test',
    }, null, 2), 'utf-8');
    expect(() => LicenseGuard.load()).toThrow(LicenseInvalidError);
  });
});

// #3536: a licence file without a usable key (legacy `{}` copied forward by
// the #2588 migration, `{"key": null}`, hand-edited invalid JSON) crashed every
// command with "Cannot read properties of undefined (reading 'startsWith')".
// It must degrade to Community with a warning and leave the file in place.
describe('LicenseGuard.load() -- licence file without a usable key (#3536)', () => {
  const cases: Array<[string, string]> = [
    ['empty object {}', '{}'],
    ['key null', '{"key": null}'],
    ['key empty string', '{"key": ""}'],
    ['key not a string', '{"key": 42, "tier": "enterprise"}'],
    ['invalid JSON', '{"key": "SWAO-'],
    ['not an object', '[]'],
  ];
  for (const [label, body] of cases) {
    it(`falls back to Community for ${label}, warns once and keeps the file`, () => {
      _resetLicenseFileWarning();
      mkdirSync(join(_paths.licensePath, '..'), { recursive: true });
      writeFileSync(_paths.licensePath, body, 'utf-8');
      const writes: string[] = [];
      const orig = process.stderr.write.bind(process.stderr);
      (process.stderr as { write: unknown }).write = (chunk: unknown) => { writes.push(String(chunk)); return true; };
      try {
        const g1 = LicenseGuard.load();
        const g2 = LicenseGuard.load();
        expect(g1.state.tier).toBe('community');
        expect(g1.state.licenseFileProblem).toMatch(/invalid JSON|no licence key/);
        expect(g2.state.tier).toBe('community');
      } finally {
        (process.stderr as { write: unknown }).write = orig;
      }
      const warnings = writes.filter((w) => w.includes('[warn] The licence file'));
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('running as Community');
      expect(readFileSync(_paths.licensePath, 'utf-8')).toBe(body);
    });
  }

  it('a legacy {} file copied forward by the #2588 migration no longer crashes', () => {
    _resetLicenseFileWarning();
    _paths.legacyLicencePath = join(tmpDir, '.swao-license.json');
    writeFileSync(_paths.legacyLicencePath, '{}', 'utf-8');
    const orig = process.stderr.write.bind(process.stderr);
    (process.stderr as { write: unknown }).write = () => true;
    try {
      expect(LicenseGuard.load().state.tier).toBe('community');
    } finally {
      (process.stderr as { write: unknown }).write = orig;
    }
    expect(existsSync(_paths.licensePath)).toBe(true); // migration still copies; load tolerates it
  });

  it('a licence file with a key string but a bad signature still throws (no silent downgrade)', () => {
    mkdirSync(join(_paths.licensePath, '..'), { recursive: true });
    writeFileSync(_paths.licensePath, JSON.stringify({ key: 'payload.signature' }), 'utf-8');
    expect(() => LicenseGuard.load()).toThrow(LicenseInvalidError);
  });
});

describe('LicenseGuard.activate()', () => {
  it('writes licence.json and returns the payload for a valid key', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'enterprise' }));
    const result = LicenseGuard.activate(rawKey);
    expect(result.tier).toBe('enterprise');
    expect(result.licensee).toBe('Test Licensee');
    expect(existsSync(_paths.licensePath)).toBe(true);
    const written = JSON.parse(readFileSync(_paths.licensePath, 'utf-8'));
    expect(written.key).toBe(rawKey);
    expect(written.tier).toBe('enterprise');
  });

  it('throws LicenseInvalidError with code "expired" for an expired key', () => {
    const rawKey = buildLicenseKey(makePayload({ exp: '2020-01-01' }));
    try {
      LicenseGuard.activate(rawKey);
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(LicenseInvalidError);
      expect((err as LicenseInvalidError).code).toBe('expired');
    }
  });

  it('throws LicenseInvalidError with code "fingerprint_mismatch" for a wrong-fp key', () => {
    const rawKey = buildLicenseKey(makePayload({ fp: 'cafecafe' }));
    try {
      LicenseGuard.activate(rawKey);
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(LicenseInvalidError);
      expect((err as LicenseInvalidError).code).toBe('fingerprint_mismatch');
    }
  });

  it('throws LicenseInvalidError with code "signature_invalid" for a corrupted key', () => {
    const rawKey = buildLicenseKey(makePayload());
    const dotIdx = rawKey.indexOf('.');
    const corrupted = rawKey.slice(0, dotIdx + 1) + (rawKey[dotIdx + 1] === 'A' ? 'B' : 'A') + rawKey.slice(dotIdx + 2);
    try {
      LicenseGuard.activate(corrupted);
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(LicenseInvalidError);
      expect((err as LicenseInvalidError).code).toBe('signature_invalid');
    }
  });
});

// ============================================================
// 3. Feature gate enforcement
// ============================================================

describe('FEATURE_GATES registry', () => {
  it('contains only valid tier values for every key', () => {
    const validTiers = new Set(['community', 'consultant', 'enterprise']);
    for (const [key, tier] of Object.entries(FEATURE_GATES)) {
      expect(validTiers.has(tier), `FEATURE_GATES['${key}'] = '${tier}' is not a valid LicenseTier`).toBe(true);
    }
  });

  it('bi-export is enterprise-gated', () => {
    expect(FEATURE_GATES['bi-export']).toBe('enterprise');
  });

  it('pdf-report is consultant-gated', () => {
    expect(FEATURE_GATES['pdf-report']).toBe('consultant');
  });

  it('llm-assessment is ungated (community)', () => {
    expect(FEATURE_GATES['llm-assessment']).toBe('community');
  });

  it('service-assessment is ungated (community) per Design 103 §19.6', () => {
    expect(FEATURE_GATES['service-assessment']).toBe('community');
  });
});

describe('service-assessment feature gate (#3074)', () => {
  it('passes for a community guard (no licence file)', () => {
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('community');
    expect(() => guard.requireFeature('service-assessment')).not.toThrow();
  });

  it.each(['consultant', 'enterprise'] as const)('passes for a %s guard', (tier) => {
    writeLicenceFile(buildLicenseKey(makePayload({ tier })));
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe(tier);
    expect(() => guard.requireFeature('service-assessment')).not.toThrow();
  });

  it('does not unlock output tiers: a community guard still fails pdf-report and bi-export', () => {
    const guard = LicenseGuard.load();
    expect(() => guard.requireFeature('service-assessment')).not.toThrow();
    expect(() => guard.requireFeature('pdf-report')).toThrow(LicenseTierError);
    expect(() => guard.requireFeature('bi-export')).toThrow(LicenseTierError);
  });

  it('service-excel (portfolio workbook, Design 103 §8.3) is Enterprise only (#3117)', () => {
    expect(FEATURE_GATES['service-excel']).toBe('enterprise');
    expect(() => LicenseGuard.load().requireFeature('service-excel')).toThrow(LicenseTierError);
    writeLicenceFile(buildLicenseKey(makePayload({ tier: 'consultant' })));
    expect(() => LicenseGuard.load().requireFeature('service-excel')).toThrow(LicenseTierError);
    writeLicenceFile(buildLicenseKey(makePayload({ tier: 'enterprise' })));
    expect(() => LicenseGuard.load().requireFeature('service-excel')).not.toThrow();
  });
});

describe('LicenseGuard.requireFeature()', () => {
  it('does not throw when the guard tier meets the feature requirement', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'enterprise' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(() => guard.requireFeature('bi-export')).not.toThrow();
    expect(() => guard.requireFeature('pdf-report')).not.toThrow();
    expect(() => guard.requireFeature('llm-assessment')).not.toThrow();
  });

  it('throws LicenseTierError for a community guard accessing a consultant feature', () => {
    const guard = LicenseGuard.load(); // no licence file -> community
    expect(() => guard.requireFeature('pdf-report')).toThrow(LicenseTierError);
  });

  it('throws LicenseTierError for a consultant guard accessing an enterprise feature', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'consultant' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(() => guard.requireFeature('bi-export')).toThrow(LicenseTierError);
  });

  it('throws LicenseTierError for an expired guard (downgraded to community) accessing a paid feature', () => {
    const rawKey = buildLicenseKey(makePayload({ tier: 'enterprise', exp: '2020-01-02' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('community');
    expect(() => guard.requireFeature('pdf-report')).toThrow(LicenseTierError);
  });
});

describe('LicenseGuard binary tier cap', () => {
  it('caps an enterprise licence to consultant when SWAO_BINARY_TIER=consultant', () => {
    process.env['SWAO_BINARY_TIER'] = 'consultant';
    const rawKey = buildLicenseKey(makePayload({ tier: 'enterprise' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('consultant');
    delete process.env['SWAO_BINARY_TIER'];
  });

  it('does not cap when the licence tier is already at or below the binary tier', () => {
    process.env['SWAO_BINARY_TIER'] = 'enterprise';
    const rawKey = buildLicenseKey(makePayload({ tier: 'consultant' }));
    writeLicenceFile(rawKey);
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('consultant');
    delete process.env['SWAO_BINARY_TIER'];
  });
});

// #4598: the per-run test public key (SWAO_LICENSE_PUBLIC_KEY_HEX_TEST, set by
// src/__tests__/setup.ts) verifies a key only on unbundled code with
// NODE_ENV === 'test'. Production mode and bundled builds use the baked-in key,
// so a key signed with the test seed is refused there.
describe('licence public key selection (#4598)', () => {
  const g = globalThis as { __SWAO_RELEASE_BUILD__?: boolean };
  let savedNodeEnv: string | undefined;

  beforeEach(() => { savedNodeEnv = process.env['NODE_ENV']; });
  afterEach(() => {
    if (savedNodeEnv === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = savedNodeEnv;
    delete g.__SWAO_RELEASE_BUILD__;
  });

  function activateCode(): string | null {
    try {
      LicenseGuard.activate(buildLicenseKey(makePayload({ tier: 'enterprise', fp: fp16 })));
      return null;
    } catch (err) {
      expect(err).toBeInstanceOf(LicenseInvalidError);
      return (err as LicenseInvalidError).code;
    }
  }

  it('honours the test public key when NODE_ENV is test on unbundled code', () => {
    process.env['NODE_ENV'] = 'test';
    expect(activateCode()).toBeNull();
  });

  it('ignores the test public key when NODE_ENV is production', () => {
    process.env['NODE_ENV'] = 'production';
    expect(activateCode()).toBe('signature_invalid');
  });

  it('ignores the test public key when NODE_ENV is unset', () => {
    delete process.env['NODE_ENV'];
    expect(activateCode()).toBe('signature_invalid');
  });

  it('ignores the test public key in a bundled build even when NODE_ENV is test', () => {
    process.env['NODE_ENV'] = 'test';
    g.__SWAO_RELEASE_BUILD__ = true;
    expect(activateCode()).toBe('signature_invalid');
  });

  it('a malformed test key (not 64 hex chars) falls back to the baked-in key', () => {
    process.env['NODE_ENV'] = 'test';
    const saved = process.env['SWAO_LICENSE_PUBLIC_KEY_HEX_TEST'];
    process.env['SWAO_LICENSE_PUBLIC_KEY_HEX_TEST'] = (saved ?? '').slice(0, 63);
    try {
      expect(activateCode()).toBe('signature_invalid');
    } finally {
      if (saved === undefined) delete process.env['SWAO_LICENSE_PUBLIC_KEY_HEX_TEST'];
      else process.env['SWAO_LICENSE_PUBLIC_KEY_HEX_TEST'] = saved;
    }
  });
});

// #2652 / #4598: a key fingerprint matches the machine exactly (16 chars) or
// as a legacy prefix of at least 8 chars; a shorter or missing fp matches none.
describe('licence key fingerprint binding (#4598)', () => {
  function activateWithFp(fp: unknown): string | null {
    try {
      LicenseGuard.activate(buildLicenseKey(makePayload({ fp })));
      return null;
    } catch (err) {
      expect(err).toBeInstanceOf(LicenseInvalidError);
      return (err as LicenseInvalidError).code;
    }
  }

  it('accepts the exact 16-char fingerprint', () => {
    expect(activateWithFp(fp16)).toBeNull();
  });

  it('accepts a legacy 8-char fingerprint prefix', () => {
    expect(activateWithFp(fp8)).toBeNull();
  });

  it.each([
    ['empty', ''],
    ['1 char', fp16.slice(0, 1)],
    ['7 chars', fp16.slice(0, 7)],
  ])('refuses a %s fingerprint prefix', (_label, fp) => {
    expect(activateWithFp(fp)).toBe('fingerprint_mismatch');
  });

  it('refuses a key without an fp field', () => {
    expect(activateWithFp(undefined)).toBe('fingerprint_mismatch');
  });
});

describe('Landing Zone Live Assessment gates (#3590, Design 120 section 15)', () => {
  it('pins the tiers of the three live keys', () => {
    expect(FEATURE_GATES['lz-live-connect']).toBe('community');
    expect(FEATURE_GATES['lz-live-assess']).toBe('consultant');
    expect(FEATURE_GATES['lz-live-portfolio']).toBe('enterprise');
  });

  it('Community: connect and probe allowed; live assessment and portfolio blocked', () => {
    const guard = LicenseGuard.load();
    expect(guard.state.tier).toBe('community');
    expect(() => guard.requireFeature('lz-live-connect')).not.toThrow();
    expect(() => guard.requireFeature('lz-live-assess')).toThrow(LicenseTierError);
    expect(() => guard.requireFeature('lz-live-portfolio')).toThrow(LicenseTierError);
  });

  it('Consultant: live assessment allowed; portfolio blocked', () => {
    writeLicenceFile(buildLicenseKey(makePayload({ tier: 'consultant' })));
    const guard = LicenseGuard.load();
    expect(() => guard.requireFeature('lz-live-connect')).not.toThrow();
    expect(() => guard.requireFeature('lz-live-assess')).not.toThrow();
    expect(() => guard.requireFeature('lz-live-portfolio')).toThrow(LicenseTierError);
  });

  it('Enterprise: everything allowed', () => {
    writeLicenceFile(buildLicenseKey(makePayload({ tier: 'enterprise' })));
    const guard = LicenseGuard.load();
    for (const key of ['lz-live-connect', 'lz-live-assess', 'lz-live-portfolio'] as const) {
      expect(() => guard.requireFeature(key)).not.toThrow();
    }
  });

  it('the binary tier caps an Enterprise licence (Community binary blocks the live assessment)', () => {
    writeLicenceFile(buildLicenseKey(makePayload({ tier: 'enterprise' })));
    process.env['SWAO_BINARY_TIER'] = 'community';
    try {
      const guard = LicenseGuard.load();
      expect(() => guard.requireFeature('lz-live-connect')).not.toThrow();
      expect(() => guard.requireFeature('lz-live-assess')).toThrow(LicenseTierError);
    } finally {
      delete process.env['SWAO_BINARY_TIER'];
    }
  });
});
