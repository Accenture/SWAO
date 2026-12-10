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

// #4616: no unit test may start a packaged SWAO binary.
//
// On the development notebook endpoint protection holds every self-built SWAO
// exe at start (#4609): the start never returns, the process cannot be stopped,
// and the vitest worker that started it waits for ever. Only the seven binary
// tests (ALLOWED_TEST_FILES) may start a binary, and they run on the
// binary-test workflow runner, never locally.
//
// The guard wraps child_process.spawn / spawnSync / execFile / execFileSync /
// exec / execSync. A call whose command (or the #4614 cmd.exe relay target in
// env.SWAO_PROBE_BIN, or a shell command string) names a SWAO release binary
// throws BEFORE the process is created, so a held binary is never started. The
// violation is also recorded with the caller stack: production code often
// catches a spawn error (the health-check MCP probe reports spawn_error_*), so
// the setup file (setup.ts) fails the test from the recorded violations.
//
// Plain CommonJS so the same file also works as a `node --require` preload in
// CLI children (CI diagnosis, SWAO_EXE_SPAWN_GUARD_CHILDREN=1): loaded that way
// it installs itself when SWAO_EXE_SPAWN_GUARD_AUTO=1 and appends each
// violation to the file named by SWAO_EXE_SPAWN_GUARD_LOG.

'use strict';

const childProcess = require('node:child_process');
const nodeModule = require('node:module');
const fs = require('node:fs');

/** The test files that start a packaged binary on purpose (binary-test workflow only). */
const ALLOWED_TEST_FILES = [
  'src/__tests__/binary-distribution.test.ts',
  'src/__tests__/binary-e2e.test.ts',
  'src/__tests__/cli-smoke.test.ts',
  'src/__tests__/mcp-assess-e2e.test.ts',
  'src/__tests__/mcp-http-smoke.test.ts',
  'src/__tests__/pass-smoke.test.ts',
  'src/__tests__/private-distribution.test.ts',
];

// A SWAO binary file name: any swao*.exe (release, dev and legacy names), or a
// tiered Linux / macOS release binary (SWAO_BIN_RE in @swao/core).
const EXE_NAME_RE = /^swao[^\\/]*\.exe$/i;
const UNIX_BIN_RE = /^swao-(?:(?:enterprise|consultant|community)-)?(?:linux|darwin|macos)-(?:x64|arm64)$/;
// The same inside a shell command line.
const SHELL_RE = /(?:^|[\\/\s"'])swao[^\\/\s"']*\.exe(?=$|[\s"'])/i;

function baseName(p) {
  const parts = String(p).split(/[\\/]/);
  return parts[parts.length - 1] || '';
}

function isSwaoBinaryPath(p) {
  if (typeof p !== 'string' || p === '') return false;
  const name = baseName(p.trim().replace(/^"|"$/g, ''));
  return EXE_NAME_RE.test(name) || UNIX_BIN_RE.test(name);
}

/**
 * The SWAO binary a child_process call would start, or null.
 * kind: 'file' (spawn, spawnSync, execFile, execFileSync) or 'shell' (exec, execSync).
 */
function swaoBinaryTarget(kind, command, args, options) {
  if (kind === 'shell') {
    if (typeof command === 'string' && SHELL_RE.test(command)) return command;
  } else {
    if (isSwaoBinaryPath(command)) return command;
    const opts = Array.isArray(args) ? options : args;
    const shell = opts && typeof opts === 'object' ? opts.shell : undefined;
    if (shell && typeof command === 'string' && SHELL_RE.test(command)) return command;
    if (shell && Array.isArray(args) && args.some((a) => typeof a === 'string' && SHELL_RE.test(a))) return args.join(' ');
  }
  // #4614: the cmd.exe relay of the health-check MCP probe carries the binary in the environment.
  const opts = kind === 'shell' ? args : (Array.isArray(args) ? options : args);
  const env = opts && typeof opts === 'object' ? opts.env : undefined;
  if (env && isSwaoBinaryPath(env.SWAO_PROBE_BIN)) return env.SWAO_PROBE_BIN;
  return null;
}

function normalise(p) {
  return String(p).replace(/\\/g, '/');
}

function isAllowedTestFile(testPath) {
  if (!testPath) return false;
  const p = normalise(testPath);
  return ALLOWED_TEST_FILES.some((f) => p.endsWith('/' + f) || p === f);
}

const STATE = Symbol.for('swao.exeSpawnGuard');

function state() {
  if (!globalThis[STATE]) globalThis[STATE] = { installed: false, originals: null, violations: [], currentTestFile: () => undefined, logFile: undefined };
  return globalThis[STATE];
}

function record(fn, target) {
  const s = state();
  const testFile = s.currentTestFile();
  const stack = (new Error('stack').stack || '').split('\n').slice(3).join('\n');
  const v = { fn, target: String(target), testFile: testFile || null, pid: process.pid, stack };
  s.violations.push(v);
  const line = `[exe-spawn-guard #4616] ${fn} would start a SWAO binary: ${v.target}` + (testFile ? ` (test file ${normalise(testFile)})` : '') + `\n${stack}\n`;
  try { process.stderr.write(line); } catch { /* ignore */ }
  if (s.logFile) {
    try { fs.appendFileSync(s.logFile, JSON.stringify(v) + '\n'); } catch { /* ignore */ }
  }
  const err = new Error(`[exe-spawn-guard #4616] a unit test must not start a SWAO binary (${v.target}); see src/__tests__/exe-spawn-guard.cjs`);
  err.code = 'ESWAOEXEGUARD';
  return err;
}

/**
 * Install the guard (idempotent).
 * opts.currentTestFile: () => absolute path of the running test file (allowlist check).
 * opts.logFile: append each violation as one JSON line (children report to the worker this way).
 */
function install(opts) {
  const s = state();
  if (opts && typeof opts.currentTestFile === 'function') s.currentTestFile = opts.currentTestFile;
  if (opts && typeof opts.logFile === 'string') s.logFile = opts.logFile;
  if (s.installed) return;
  s.originals = {
    spawn: childProcess.spawn,
    spawnSync: childProcess.spawnSync,
    execFile: childProcess.execFile,
    execFileSync: childProcess.execFileSync,
    exec: childProcess.exec,
    execSync: childProcess.execSync,
  };
  const wrap = (fn, kind) => {
    const original = s.originals[fn];
    return function guarded(command, args, options) {
      const target = swaoBinaryTarget(kind, command, args, options);
      if (target !== null && !isAllowedTestFile(s.currentTestFile())) throw record(fn, target);
      return original.apply(this, arguments);
    };
  };
  childProcess.spawn = wrap('spawn', 'file');
  childProcess.spawnSync = wrap('spawnSync', 'file');
  childProcess.execFile = wrap('execFile', 'file');
  childProcess.execFileSync = wrap('execFileSync', 'file');
  childProcess.exec = wrap('exec', 'shell');
  childProcess.execSync = wrap('execSync', 'shell');
  // ESM `import { spawn } from 'node:child_process'` binds to the builtin's
  // ESM exports; this re-syncs them with the patched CommonJS object.
  nodeModule.syncBuiltinESMExports();
  s.installed = true;
}

/** Returns and clears the violations recorded in this process. */
function takeViolations() {
  const s = state();
  return s.violations.splice(0);
}

/**
 * The NODE_OPTIONS value that loads this guard into a node child. NODE_OPTIONS
 * reads a backslash inside double quotes as an escape, so the Windows path is
 * written with forward slashes (node accepts them).
 */
function nodeOptionsWithGuard(existing) {
  const req = `--require "${normalise(__filename)}"`;
  const base = typeof existing === 'string' ? existing.trim() : '';
  return base.includes(req) ? base : `${base} ${req}`.trim();
}

module.exports = { install, takeViolations, swaoBinaryTarget, isSwaoBinaryPath, isAllowedTestFile, nodeOptionsWithGuard, ALLOWED_TEST_FILES };

// `node --require exe-spawn-guard.cjs` in a CLI child (CI diagnosis only).
if (process.env.SWAO_EXE_SPAWN_GUARD_AUTO === '1' && !state().installed) {
  install({ logFile: process.env.SWAO_EXE_SPAWN_GUARD_LOG });
}
