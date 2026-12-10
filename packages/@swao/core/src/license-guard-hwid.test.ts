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

// #4630: machine-ID source order on Windows (registry MachineGuid, then wmic where it
// still exists, then the CIM product UUID, then the MAC address), exercised through the
// _hwIo seam. An existing state file keeps its stored fingerprint and is never rewritten.

import { mkdtempSync, rmSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { tmpdir, hostname, platform } from 'node:os';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import type { SpawnSyncReturns } from 'node:child_process';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { _paths, _hwIo, _stateMigration, _resetHardwareIdCache, LicenseGuard } from './license-guard.js';
import { setWorkspaceRoot } from './log.js';

const GUID = '6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b';
const SMBIOS = '4C4C4544-0042-3510-8051-B4C04F4B3633';
const MAC = 'aa:bb:cc:dd:ee:01';

let dir = '';
let ws = '';
const savedPaths = { ..._paths };
const savedHw = { ..._hwIo };
let calls: string[] = [];

function result(status: number | null, stdout: string, error?: NodeJS.ErrnoException): SpawnSyncReturns<string> {
  return { pid: 0, output: [null, stdout, ''], stdout, stderr: '', status, signal: null, ...(error ? { error } : {}) };
}

function enoent(): SpawnSyncReturns<string> {
  return result(null, '', Object.assign(new Error('spawnSync ENOENT'), { code: 'ENOENT' }));
}

type Responder = (exe: string, args: string[]) => SpawnSyncReturns<string>;

function stubWindows(respond: Responder): void {
  _hwIo.platform = () => 'win32';
  _hwIo.spawn = (command, args) => {
    const exe = basename(command.replace(/\\/g, '/')).toLowerCase();
    calls.push(exe);
    return respond(exe, args);
  };
  _hwIo.exists = () => false;
  _hwIo.readText = () => { throw new Error('no file reads expected on win32'); };
  _hwIo.networkInterfaces = () => ({
    lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: null }],
    eth0: [{ address: '10.0.0.2', netmask: '255.255.255.0', family: 'IPv4', mac: MAC, internal: false, cidr: null }],
  });
}

const regOk = result(0, `\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography\r\n    MachineGuid    REG_SZ    ${GUID}\r\n\r\n`);
const regFail = result(1, '');
const cimOk = result(0, `${SMBIOS}\r\n`);

function expectedFingerprint(firstRun: string, hwId: string): string {
  return createHash('sha256').update('fp_v2|' + hostname() + platform() + firstRun + hwId).digest('hex').substring(0, 16);
}

function createdState(): { first_run: string; fingerprint: string; fp_version: number } {
  return JSON.parse(readFileSync(_paths.statePath, 'utf-8')) as { first_run: string; fingerprint: string; fp_version: number };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'swao-4630-hw-'));
  ws = mkdtempSync(join(tmpdir(), 'swao-4630-ws-'));
  _paths.statePath = join(dir, 'licence-state.json');
  _paths.licensePath = join(dir, 'licence', 'licence.json');
  _paths.legacyLicencePath = join(dir, 'nonexistent-legacy.json');
  setWorkspaceRoot(ws);
  calls = [];
  _resetHardwareIdCache();
});

afterEach(() => {
  Object.assign(_paths, savedPaths);
  Object.assign(_hwIo, savedHw);
  _resetHardwareIdCache();
  setWorkspaceRoot(null);
  rmSync(dir, { recursive: true, force: true });
  rmSync(ws, { recursive: true, force: true });
});

describe('machine ID source order on Windows (#4630)', () => {
  it('uses the registry MachineGuid first and spawns nothing else', () => {
    stubWindows(exe => (exe === 'reg.exe' ? regOk : enoent()));
    const fp = LicenseGuard.fingerprint();
    const state = createdState();
    expect(state.fp_version).toBe(2);
    expect(fp).toBe(expectedFingerprint(state.first_run, GUID));
    expect(calls).toEqual(['reg.exe']);
  });

  it('queries MachineGuid by absolute path, without a shell, with a bounded timeout', () => {
    const seen: Array<{ command: string; args: string[]; timeoutMs: number }> = [];
    _hwIo.platform = () => 'win32';
    _hwIo.spawn = (command, args, timeoutMs) => { seen.push({ command, args, timeoutMs }); return regOk; };
    LicenseGuard.fingerprint();
    expect(seen).toHaveLength(1);
    const sep = String.fromCharCode(92);
    expect(seen[0]!.command.toLowerCase()).toMatch(/system32[\\/]reg\.exe$/);
    expect(seen[0]!.command).toMatch(/^[A-Za-z]:/);
    expect(seen[0]!.args).toEqual(['query', ['HKLM', 'SOFTWARE', 'Microsoft', 'Cryptography'].join(sep), '/v', 'MachineGuid']);
    expect(seen[0]!.timeoutMs).toBeGreaterThan(0);
    expect(seen[0]!.timeoutMs).toBeLessThanOrEqual(10000);
  });

  it('falls back to the CIM product UUID when reg fails and wmic is gone (ENOENT)', () => {
    stubWindows(exe => (exe === 'reg.exe' ? regFail : exe === 'wmic.exe' ? enoent() : exe === 'powershell.exe' ? cimOk : enoent()));
    const fp = LicenseGuard.fingerprint();
    expect(fp).toBe(expectedFingerprint(createdState().first_run, SMBIOS));
    expect(calls).toEqual(['reg.exe', 'wmic.exe', 'powershell.exe']);
  });

  it('uses wmic where it still exists, before PowerShell', () => {
    stubWindows(exe => (exe === 'wmic.exe' ? result(0, `\r\n\r\nUUID=${SMBIOS}\r\n\r\n`) : exe === 'reg.exe' ? regFail : cimOk));
    const fp = LicenseGuard.fingerprint();
    expect(fp).toBe(expectedFingerprint(createdState().first_run, SMBIOS));
    expect(calls).toEqual(['reg.exe', 'wmic.exe']);
  });

  it('ignores a placeholder firmware UUID (all F) and moves on', () => {
    stubWindows(exe => (exe === 'powershell.exe' ? result(0, 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF\r\n') : exe === 'reg.exe' ? regFail : enoent()));
    const fp = LicenseGuard.fingerprint();
    expect(fp).toBe(expectedFingerprint(createdState().first_run, MAC));
  });

  it('falls back to the MAC address when every spawned source fails (timeout, ENOENT, exit 1)', () => {
    stubWindows(exe => (exe === 'reg.exe'
      ? result(null, '', Object.assign(new Error('spawnSync ETIMEDOUT'), { code: 'ETIMEDOUT' }))
      : exe === 'powershell.exe' ? result(1, '') : enoent()));
    const fp = LicenseGuard.fingerprint();
    expect(fp).toBe(expectedFingerprint(createdState().first_run, MAC));
    expect(calls).toEqual(['reg.exe', 'wmic.exe', 'powershell.exe']);
  });

  it('a throwing spawn seam is treated as a failed source, not a crash', () => {
    stubWindows(() => { throw new Error('spawn blocked'); });
    expect(LicenseGuard.fingerprint()).toBe(expectedFingerprint(createdState().first_run, MAC));
  });

  it('caches the machine ID per process: a second state file creation spawns nothing', () => {
    stubWindows(exe => (exe === 'reg.exe' ? regOk : enoent()));
    LicenseGuard.fingerprint();
    rmSync(_paths.statePath);
    LicenseGuard.fingerprint();
    expect(calls).toEqual(['reg.exe']);
    expect(createdState().fingerprint).toBe(expectedFingerprint(createdState().first_run, GUID));
  });
});

describe('an existing state file keeps its stored fingerprint (#4630)', () => {
  it('is read, never re-fingerprinted or rewritten, and no machine ID source is queried', () => {
    const stored = { first_run: '2026-01-15', assessment_count: 3, fingerprint: '0123456789abcdef', fp_version: 2 };
    const bytes = JSON.stringify(stored, null, 2);
    writeFileSync(_paths.statePath, bytes, 'utf-8');
    const before = statSync(_paths.statePath).mtimeMs;
    stubWindows(exe => (exe === 'reg.exe' ? regOk : enoent()));
    expect(LicenseGuard.fingerprint()).toBe('0123456789abcdef');
    expect(LicenseGuard.load().state.fingerprint).toBe('0123456789abcdef');
    expect(readFileSync(_paths.statePath, 'utf-8')).toBe(bytes);
    expect(statSync(_paths.statePath).mtimeMs).toBe(before);
    expect(calls).toEqual([]);
  });
});

describe('Linux and macOS sources are unchanged (#4630)', () => {
  it('Linux reads DMI product_uuid and spawns nothing', () => {
    _hwIo.platform = () => 'linux';
    _hwIo.spawn = (command) => { calls.push(command); return enoent(); };
    _hwIo.exists = (p) => p === '/sys/class/dmi/id/product_uuid';
    _hwIo.readText = () => 'dmi-uuid-1\n';
    expect(LicenseGuard.fingerprint()).toBe(expectedFingerprint(createdState().first_run, 'dmi-uuid-1'));
    expect(calls).toEqual([]);
  });

  it('macOS reads IOPlatformUUID through ioreg', () => {
    _hwIo.platform = () => 'darwin';
    _hwIo.spawn = (command) => { calls.push(command); return result(0, '  "IOPlatformUUID" = "MAC-UUID-2"\n'); };
    _hwIo.exists = () => false;
    expect(LicenseGuard.fingerprint()).toBe(expectedFingerprint(createdState().first_run, 'MAC-UUID-2'));
    expect(calls).toEqual(['ioreg']);
  });
});

// #4633: the pre-v2 migration (#2633) is switched through the _stateMigration seam.
// The vitest setup turns it off; these tests turn it on for one case and restore it.
describe('pre-v2 state file migration seam (#4633)', () => {
  const legacy = { first_run: '2025-03-01', assessment_count: 4, fingerprint: 'fedcba9876543210' };
  let savedMigration = true;
  beforeEach(() => { savedMigration = _stateMigration.legacyFingerprint; });
  afterEach(() => { _stateMigration.legacyFingerprint = savedMigration; });

  it('seam on: a state file without fp_version is re-fingerprinted and rewritten as fp_v2', () => {
    _stateMigration.legacyFingerprint = true;
    writeFileSync(_paths.statePath, JSON.stringify(legacy, null, 2), 'utf-8');
    stubWindows(exe => (exe === 'reg.exe' ? regOk : enoent()));
    const expected = expectedFingerprint(legacy.first_run, GUID);
    expect(LicenseGuard.load().state.fingerprint).toBe(expected);
    const stored = createdState() as { first_run: string; fingerprint: string; fp_version: number; assessment_count?: number };
    expect(stored.fp_version).toBe(2);
    expect(stored.fingerprint).toBe(expected);
    expect(stored.first_run).toBe(legacy.first_run);
    expect(stored.assessment_count).toBe(legacy.assessment_count);
  });

  it('seam off: the stored fingerprint is kept and the file is not rewritten', () => {
    _stateMigration.legacyFingerprint = false;
    const bytes = JSON.stringify(legacy, null, 2);
    writeFileSync(_paths.statePath, bytes, 'utf-8');
    stubWindows(exe => (exe === 'reg.exe' ? regOk : enoent()));
    expect(LicenseGuard.load().state.fingerprint).toBe(legacy.fingerprint);
    expect(readFileSync(_paths.statePath, 'utf-8')).toBe(bytes);
    expect(calls).toEqual([]);
  });

  it('is on by default in the module source (shipped behaviour)', () => {
    const src = readFileSync(new URL('./license-state-migration.ts', import.meta.url), 'utf-8');
    expect(src).toMatch(/legacyFingerprint: true,/);
  });
});
