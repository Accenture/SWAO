// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  CLI orchestrator
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4616: the test guard that blocks any start of a SWAO binary outside the
// seven binary tests (exe-spawn-guard.cjs, installed by setup.ts). Every
// binary path here is a non-existent temp path: the guard throws before the
// process is created, so nothing is ever started. Each test consumes the
// violations it provokes, so the setup.ts afterEach hook stays green.

import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { spawnSync, spawn, execSync } from 'node:child_process';
import * as cp from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runVersionCheckDetailAsync } from '@swao/module-health-check';

interface Guard {
  takeViolations(): Array<{ fn: string; target: string; testFile: string | null; stack: string }>;
  swaoBinaryTarget(kind: 'file' | 'shell', command: unknown, args?: unknown, options?: unknown): string | null;
  isAllowedTestFile(p: string | undefined): boolean;
  nodeOptionsWithGuard(existing: string | undefined): string;
  ALLOWED_TEST_FILES: string[];
}
const guard = createRequire(import.meta.url)('./exe-spawn-guard.cjs') as Guard;

const FAKE_EXE = join(tmpdir(), 'swao-guard-no-such-dir-4616', 'swao-enterprise-win-x64.exe');

afterEach(() => { guard.takeViolations(); });

describe('#4616 exe spawn guard: what counts as a SWAO binary', () => {
  it('matches every SWAO exe name and the tiered Unix binaries, nothing else', () => {
    for (const p of [FAKE_EXE, 'C:\\swao\\swao-v1.7.0\\swao-enterprise-win-x64.exe', 'swao.exe', 'SWAO-Community-Win-X64.EXE', '/opt/swao/swao-enterprise-linux-x64', 'swao-consultant-macos-arm64']) {
      expect(guard.swaoBinaryTarget('file', p, []), p).toBe(p);
    }
    for (const p of [process.execPath, 'git', 'cmd.exe', 'C:\\swao\\swao-v1.7.0\\node.exe', 'swao', 'swao.cmd', '/usr/local/bin/swao', 'swao-enterprise-win-x64.exe.sha256']) {
      expect(guard.swaoBinaryTarget('file', p, []), p).toBeNull();
    }
  });

  it('sees the #4614 cmd.exe relay target and shell command lines', () => {
    expect(guard.swaoBinaryTarget('file', 'cmd.exe', ['/d /s /c "%SWAO_PROBE_BIN% --version"'], { env: { SWAO_PROBE_BIN: FAKE_EXE } })).toBe(FAKE_EXE);
    expect(guard.swaoBinaryTarget('shell', `"${FAKE_EXE}" --version`)).not.toBeNull();
    expect(guard.swaoBinaryTarget('file', `"${FAKE_EXE}" --version`, { shell: true })).not.toBeNull();
    expect(guard.swaoBinaryTarget('shell', 'git --version')).toBeNull();
  });

  it('allows exactly the seven binary tests', () => {
    expect(guard.ALLOWED_TEST_FILES).toHaveLength(7);
    expect(guard.isAllowedTestFile('C:\\repo\\swao\\packages\\swao\\src\\__tests__\\binary-e2e.test.ts')).toBe(true);
    expect(guard.isAllowedTestFile('/repo/swao/packages/swao/src/__tests__/cli-smoke.test.ts')).toBe(true);
    expect(guard.isAllowedTestFile('/repo/swao/packages/swao/src/__tests__/exe-spawn-guard.test.ts')).toBe(false);
    expect(guard.isAllowedTestFile(undefined)).toBe(false);
  });
});

describe('#4616 exe spawn guard: blocks before the start', () => {
  it('ESM named imports, the namespace and execSync are all guarded', () => {
    expect(() => spawnSync(FAKE_EXE, ['--version'])).toThrow(/must not start a SWAO binary/);
    expect(() => spawn(FAKE_EXE, ['--version'])).toThrow(/ESWAOEXEGUARD|must not start/);
    expect(() => cp.execFileSync(FAKE_EXE, ['--version'])).toThrow(/must not start/);
    expect(() => execSync(`"${FAKE_EXE}" --version`)).toThrow(/must not start/);
    const v = guard.takeViolations();
    expect(v.map((x) => x.fn)).toEqual(['spawnSync', 'spawn', 'execFileSync', 'execSync']);
    expect(v[0]!.testFile ?? '').toMatch(/exe-spawn-guard\.test\.ts$/);
    expect(v[0]!.stack).toMatch(/exe-spawn-guard\.test\.ts/);
  });

  it('a caught spawn error is still recorded (the health-check MCP version check)', async () => {
    const r = await runVersionCheckDetailAsync(FAKE_EXE, { timeoutMs: 2_000, attempts: 1 });
    expect(r.outcome).toBe('failed');
    const v = guard.takeViolations();
    expect(v).toHaveLength(1);
    expect(v[0]!.target).toBe(FAKE_EXE);
  });

  it('as a NODE_OPTIONS preload it blocks a node child and reports through the log file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swao-exe-guard-child-'));
    try {
      const log = join(dir, 'violations.ndjson');
      const script = `try { require('node:child_process').spawnSync(${JSON.stringify(FAKE_EXE)}, ['--version']); process.stdout.write('not blocked'); } catch (e) { process.stdout.write(e.code); }`;
      const r = spawnSync(process.execPath, ['-e', script], {
        encoding: 'utf-8',
        timeout: 30_000,
        env: { ...process.env, NODE_OPTIONS: guard.nodeOptionsWithGuard(undefined), SWAO_EXE_SPAWN_GUARD_AUTO: '1', SWAO_EXE_SPAWN_GUARD_LOG: log },
      });
      expect(r.stdout, r.stderr).toBe('ESWAOEXEGUARD');
      const lines = readFileSync(log, 'utf-8').trim().split(String.fromCharCode(10));
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0]!)).toMatchObject({ fn: 'spawnSync', target: FAKE_EXE, testFile: null });
      expect(guard.nodeOptionsWithGuard(undefined)).not.toContain(String.fromCharCode(92));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('other commands are untouched', () => {
    const r = spawnSync(process.execPath, ['-e', 'process.stdout.write("ok")'], { encoding: 'utf-8', timeout: 30_000 });
    expect(r.stdout).toBe('ok');
    expect(guard.takeViolations()).toEqual([]);
  });
});
