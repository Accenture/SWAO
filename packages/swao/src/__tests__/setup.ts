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

// Vitest global setup (referenced from vitest.config.ts).
//
// As of M18 the licence scheme is Ed25519 (asymmetric). For test runs we
// generate a fresh keypair per process, set the private seed in
// SWAO_LICENSE_SECRET (base64url, 43 chars), and expose the public key to
// licence-guard via SWAO_LICENSE_PUBLIC_KEY_HEX_TEST. The licence-guard
// public-key getter honours that env override only when NODE_ENV === 'test'.
//
// Production builds never set NODE_ENV=test and verify against the public
// key baked into branding.ts. This file is excluded from `tsc --project
// tsconfig.json` -> dist/ via the `src/__tests__/` test-include pattern in
// tsconfig.json `exclude`.

import { generateKeyPairSync } from 'node:crypto';
import { _stateMigration } from '@swao/core/license-state-migration';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, expect } from 'vitest';

// #4278: every test process (and every CLI child it spawns, which inherits the
// environment) gets a fresh, empty home. Without it the tests read and wrote
// the developer's real ~/.swao-state.json (licence usage counter), vault and
// config, and a night of test runs used up the owner's licence budget.
// LOCALAPPDATA stays untouched (Playwright browsers live there). Set before any
// test module loads, because license-guard.ts resolves its paths at import.
// #4392: test runs (and every CLI child they spawn) never start or probe the
// HTTP MCP server on localhost:3737, where the operator's own server may run:
// no TUI auto-start (tui/mcp-server-slot.ts) and no health-check HTTP probe.
// A test that covers these paths injects the spawn, the probe and the port.
process.env['SWAO_MCP_AUTOSTART'] = '0';
process.env['SWAO_MCP_HTTP_PROBE'] = '0';
// #4475: no test reaches an LLM platform for the live model list (model pickers,
// swao llm models); a test that covers discovery mocks refreshConnectorModels or
// runs against a fake endpoint in module-llm-providers.
process.env['SWAO_LLM_DISCOVERY'] = 'off';
// #4500: nor a test call of a chosen model (Setup LLM step, checkConnectorModel).
process.env['SWAO_LLM_MODEL_CHECK'] = 'off';

// #4616: no test outside the seven binary tests may start a SWAO binary (the
// notebook's endpoint protection holds it for ever, #4609). The guard
// (exe-spawn-guard.cjs) throws before the process is created and records the
// caller; the hooks below fail the test, also when production code caught the
// spawn error. SWAO_EXE_SPAWN_GUARD_CHILDREN=1 (binary-test workflow
// diagnosis) also loads the guard into every node child through NODE_OPTIONS;
// children report through a log file.
interface ExeSpawnViolation { fn: string; target: string; testFile: string | null; pid: number; stack: string }
interface ExeSpawnGuard {
  install(opts: { currentTestFile: () => string | undefined; logFile?: string }): void;
  takeViolations(): ExeSpawnViolation[];
  isAllowedTestFile(testPath: string | undefined): boolean;
  nodeOptionsWithGuard(existing: string | undefined): string;
}
const guardPath = join(dirname(fileURLToPath(import.meta.url)), 'exe-spawn-guard.cjs');
const exeSpawnGuard = createRequire(import.meta.url)(guardPath) as ExeSpawnGuard;
const currentTestFile = (): string | undefined =>
  expect.getState().testPath ?? (globalThis as { __vitest_worker__?: { filepath?: string } }).__vitest_worker__?.filepath;
const childGuardLog = process.env['SWAO_EXE_SPAWN_GUARD_CHILDREN'] === '1'
  ? join(mkdtempSync(join(tmpdir(), 'swao-exe-guard-')), 'violations.ndjson')
  : undefined;
exeSpawnGuard.install({ currentTestFile, ...(childGuardLog !== undefined ? { logFile: childGuardLog } : {}) });
if (childGuardLog !== undefined && !exeSpawnGuard.isAllowedTestFile(currentTestFile())) {
  process.env['NODE_OPTIONS'] = exeSpawnGuard.nodeOptionsWithGuard(process.env['NODE_OPTIONS']);
  process.env['SWAO_EXE_SPAWN_GUARD_AUTO'] = '1';
  process.env['SWAO_EXE_SPAWN_GUARD_LOG'] = childGuardLog;
}
let childGuardOffset = 0;
function failOnExeSpawn(): void {
  const found = exeSpawnGuard.takeViolations();
  if (childGuardLog !== undefined && existsSync(childGuardLog)) {
    const text = readFileSync(childGuardLog, 'utf-8');
    for (const line of text.slice(childGuardOffset).split(String.fromCharCode(10)).filter(Boolean)) {
      // Only the children's entries: this process reports its own through takeViolations(), so a
      // test that provokes and clears an in-process violation is not counted twice (#4616).
      try { const v = JSON.parse(line) as ExeSpawnViolation; if (v.pid !== process.pid) found.push(v); } catch { /* partial line */ }
    }
    childGuardOffset = text.length;
  }
  if (found.length > 0) {
    const detail = found.map((v) => `${v.fn} ${v.target} (pid ${v.pid})${String.fromCharCode(10)}${v.stack}`).join(String.fromCharCode(10));
    throw new Error(`#4616: this test tried to start a SWAO binary (blocked before the start):${String.fromCharCode(10)}${detail}`);
  }
}
afterEach(failOnExeSpawn);
afterAll(failOnExeSpawn); // kept above the sandbox cleanup: test-sandbox-cleanup-hook.gate reads the last afterAll

if (!process.env['SWAO_TEST_KEEP_HOME']) {
  const sandboxHome = mkdtempSync(join(tmpdir(), 'swao-test-home-'));
  process.env['HOME'] = sandboxHome;
  process.env['USERPROFILE'] = sandboxHome;
  // The licence file lives under %APPDATA%\swao (license-guard.ts resolveAppDataDir);
  // a real key in a sandboxed home fails the machine fingerprint, so hide it too.
  process.env['APPDATA'] = join(sandboxHome, 'AppData', 'Roaming');
  process.env['XDG_CONFIG_HOME'] = join(sandboxHome, '.config');
  // The Windows licence file is %LOCALAPPDATA%\swao\licence.json, so LOCALAPPDATA
  // is sandboxed as well; the Playwright browser cache in the real
  // %LOCALAPPDATA%\ms-playwright stays reachable through a junction (no admin
  // rights needed), because playwright-detect.ts looks only there.
  const realLocal = process.env['LOCALAPPDATA'];
  const sandboxLocal = join(sandboxHome, 'AppData', 'Local');
  mkdirSync(sandboxLocal, { recursive: true });
  if (realLocal && existsSync(join(realLocal, 'ms-playwright'))) {
    try { symlinkSync(join(realLocal, 'ms-playwright'), join(sandboxLocal, 'ms-playwright'), 'junction'); } catch { /* browser tests skip without it */ }
  }
  process.env['LOCALAPPDATA'] = sandboxLocal;
  // #4375: remove the profile when the test file is done: the ms-playwright
  // junction is unlinked first (the link, never the real browser cache), then
  // the folder. Only a direct child of the temp folder named swao-test-home-*.
  // #4582: the helper comes from the `@swao/core/sandbox-cleanup` subpath
  // (node built-ins only), not the `@swao/core` barrel: a cold import of the
  // whole core per test file passed the 10 s hook timeout under a full parallel
  // run. The hook has its own timeout and never fails the file; a profile
  // left behind is harmless (temp folder).
  afterAll(async () => {
    try {
      const { removeSandboxProfile } = await import('@swao/core/sandbox-cleanup');
      removeSandboxProfile(sandboxHome);
    } catch { /* cleanup only; never fail the test file */ }
  }, 30_000);
}

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pubRaw  = publicKey.export({ type: 'spki', format: 'der' });
const privRaw = privateKey.export({ type: 'pkcs8', format: 'der' });

// SPKI public key DER carries a 12-byte header before the 32-byte point.
// PKCS8 private key DER carries a 16-byte header before the 32-byte seed.
const pubBytes = pubRaw.subarray(-32);
const privSeed = privRaw.subarray(-32);

process.env['SWAO_LICENSE_SECRET']                = privSeed.toString('base64url');
process.env['SWAO_LICENSE_PUBLIC_KEY_HEX_TEST']   = pubBytes.toString('hex');
process.env['NODE_ENV']                           = 'test';

// #4633: fixtures write pre-v2 state files with their own fingerprint; keep them.
_stateMigration.legacyFingerprint = false;
