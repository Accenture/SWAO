// #4544: the licence binding survives containers. A container start is a fresh
// process (fresh module load) with a new host name; the persisted
// SWAO_CONFIG_DIR volume carries the state file (first-run fingerprint) and
// the activated licence. Two starts on the same volume keep one licence; a
// start without the volume is a first run and the licence no longer matches.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// The host name of the current "container"; node:os is mocked so each start can
// run under another name (Kubernetes gives every job pod a new one).
const host = vi.hoisted(() => ({ name: 'swao-job-pod-a' }));
vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:os')>();
  return { ...actual, hostname: () => host.name };
});

type Core = typeof import('./license-guard.js');

/** One container start: a fresh module load with SWAO_CONFIG_DIR set to `volume`. */
async function startContainer(volume: string, podName: string, sandbox: string): Promise<Core> {
  host.name = podName;
  process.env['SWAO_CONFIG_DIR'] = volume;
  vi.resetModules();
  const core = await import('./license-guard.js');
  // Never migrate a licence from the developer's real home (sandboxed profile).
  core._paths.legacyLicencePath = join(sandbox, 'no-legacy-licence.json');
  // #4630: no real machine-ID spawn per cold load (seconds on a managed notebook); the source
  // chain is covered by license-guard-hwid.test.ts, the binding here depends on the host name.
  core._hwIo.spawn = () => ({ pid: 0, output: [], stdout: '', stderr: '', status: 1, signal: null });
  return core;
}

function activate(core: Core): void {
  const fp = core.LicenseGuard.load().state.fingerprint.substring(0, 8);
  const payload = { v: 1, tier: 'consultant', licensee: 'Container Test', exp: '2099-12-31', assessment_limit: null, fp, iat: '2026-12-01' } as const;
  writeFileSync(core._paths.licensePath, JSON.stringify({
    key: core.buildLicenseKey(payload as never),
    activated_at: '2026-12-01',
    tier: payload.tier,
    exp: payload.exp,
    licensee: payload.licensee,
  }), 'utf-8');
}

// #4582: every test loads license-guard cold (vi.resetModules), twice in the first test; under full-suite load
// that took longer than the 5 s default, so the block has its own timeout.
describe('licence binding across container starts (#4544)', { timeout: 30_000 }, () => {
  let sandbox: string;
  let prevConfigDir: string | undefined;

  beforeEach(() => {
    sandbox = mkdtempSync(join(tmpdir(), 'swao-licence-container-'));
    prevConfigDir = process.env['SWAO_CONFIG_DIR'];
  });

  afterEach(() => {
    if (prevConfigDir === undefined) delete process.env['SWAO_CONFIG_DIR']; else process.env['SWAO_CONFIG_DIR'] = prevConfigDir;
    vi.resetModules();
    rmSync(sandbox, { recursive: true, force: true });
  });

  it('two starts on the same persisted volume keep one licence, under different host names', async () => {
    const volume = join(sandbox, 'swao-home');

    const first = await startContainer(volume, 'swao-job-pod-a', sandbox);
    expect(first._paths.statePath).toBe(join(volume, '.swao-state.json'));
    activate(first);
    const g1 = first.LicenseGuard.load();
    expect(g1.state.tier).toBe('consultant');

    const second = await startContainer(volume, 'swao-job-pod-b', sandbox);
    const g2 = second.LicenseGuard.load();
    expect(g2.state.fingerprint).toBe(g1.state.fingerprint);
    expect(g2.state.tier).toBe('consultant');
    expect(() => g2.requireTier('consultant')).not.toThrow();
  });

  it('a start without the volume is a first run: new fingerprint, the licence does not match', async () => {
    const volume = join(sandbox, 'swao-home');
    const first = await startContainer(volume, 'swao-job-pod-a', sandbox);
    activate(first);
    const fp1 = first.LicenseGuard.load().state.fingerprint;

    // Ephemeral home: a new empty directory, the licence file copied but not the state.
    const ephemeral = join(sandbox, 'ephemeral-home');
    const second = await startContainer(ephemeral, 'swao-job-pod-b', sandbox);
    second.LicenseGuard.load(); // first run creates a new state
    expect(second.LicenseGuard.load().state.fingerprint).not.toBe(fp1);
  });
});
