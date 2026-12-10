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
// #4614: `swao health-check --workspace <empty folder> --format json` must end
// within a fixed bound with parseable JSON. Before the fix it ran for more than
// five minutes: the SWAO-MCP probe started the SWAO binary registered in Claude
// Desktop with spawnSync, and a binary that endpoint protection holds at start
// never returned. The relay that bounds that check is covered in
// @swao/module-health-check (claude-desktop.test.ts, "#4614"); this test runs
// the real CLI (dist) on a sandboxed profile, so neither the developer's
// licence nor their Claude Desktop config is read (#4278).

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const CLI = join(HERE, '..', '..', 'dist', 'index.js');

/** Upper bound for the whole run; a slow notebook measured about 25 s without a registered binary. */
const BOUND_MS = 120_000;

describe.skipIf(!existsSync(CLI))('#4614: health-check on an empty folder ends within a fixed bound (dist-backed)', () => {
  let root: string;
  let result: { code: number | null; stdout: string; stderr: string; elapsedMs: number; timedOut: boolean };

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'swao-4614-'));
    const home = join(root, 'home');
    const ws = join(root, 'empty-ws');
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: home, USERPROFILE: home,
      XDG_CONFIG_HOME: join(home, '.config'),
      LOCALAPPDATA: join(home, 'AppData', 'Local'), APPDATA: join(home, 'AppData', 'Roaming'),
      TEMP: join(root, 'tmp'), TMP: join(root, 'tmp'), TMPDIR: join(root, 'tmp'),
      SWAO_LICENSE_TIER_OVERRIDE: 'community',
    };
    for (const d of [ws, home, join(home, '.config'), join(home, 'AppData', 'Local'), join(home, 'AppData', 'Roaming'), join(root, 'tmp')]) mkdirSync(d, { recursive: true });

    // Async spawn with an own deadline: a hang fails the test instead of blocking the worker.
    result = await new Promise((resolveRun) => {
      const t0 = Date.now();
      const child = spawn(process.execPath, [CLI, 'health-check', '--workspace', ws, '--format', 'json'], { env, windowsHide: true });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString('utf-8'); });
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString('utf-8'); });
      const timer = setTimeout(() => {
        child.kill();
        resolveRun({ code: null, stdout, stderr, elapsedMs: Date.now() - t0, timedOut: true });
      }, BOUND_MS);
      child.once('close', (code) => {
        clearTimeout(timer);
        resolveRun({ code, stdout, stderr, elapsedMs: Date.now() - t0, timedOut: false });
      });
    });
  }, BOUND_MS + 30_000);

  afterAll(() => {
    if (root) rmSync(root, { recursive: true, force: true });
  });

  // Exit 1 is a failed probe, not a hang: the sandboxed LOCALAPPDATA hides the Playwright
  // browser cache, so the Playwright probe reports FAIL there (same rule as cli-smoke).
  it(`ends within ${BOUND_MS / 1000} s with exit 0 or 1`, () => {
    expect(result.timedOut, `still running after ${result.elapsedMs} ms; stderr: ${result.stderr.slice(-500)}`).toBe(false);
    expect([0, 1]).toContain(result.code);
  });

  it('prints parseable JSON with the MCP probe answered (no Claude Desktop config in the sandbox)', () => {
    const payload = JSON.parse(result.stdout) as { mcp?: { status?: string }; license?: unknown };
    expect(payload.license).toBeDefined();
    expect(payload.mcp?.status).toBe('not_installed');
  });
});
