// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Doctor module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

import { basename, dirname, resolve } from 'path';
import { existsSync, readFileSync } from 'fs';
import { spawn, spawnSync, type ChildProcess } from 'child_process';
import {
  resolveClaudeDesktopConfigs,
  claudeDesktopConfigPath as resolveEffectiveConfigPath,
  SWAO_BIN_RE,
  findSwaoServerKey,
  selfSpawnEnv,
  type ClaudeDesktopConfigCandidate,
} from '@swao/core';
import type { McpHttpProbeResult } from './mcp-http.js';

/** The config Claude Desktop reads (MSIX when present). #3163: delegates to the shared @swao/core resolver. */
export function claudeDesktopConfigPath(): string {
  return resolveEffectiveConfigPath();
}

export type McpProbeStatus = 'ok' | 'missing_entry' | 'binary_not_found' | 'binary_unreachable' | 'binary_slow' | 'stale_entry' | 'not_installed';

/** #3163: a SWAO entry, in any Claude Desktop config, that will not launch the running SWAO. */
export interface McpStaleEntry {
  configPath: string;
  kind: ClaudeDesktopConfigCandidate['kind'];
  commandPath: string;
  reason: 'binary_not_found' | 'not_running_binary';
}

export interface McpProbeResult {
  status: McpProbeStatus;
  /** The effective config (the one Claude Desktop reads). */
  configPath: string;
  commandPath: string | null;
  /** #3163: every existing config that was checked (effective first). */
  configsChecked?: string[];
  /** #3163: stale SWAO entries across all configs; non-empty means the probe warns. */
  staleEntries?: McpStaleEntry[];
  /** #3163: operator-facing summary of staleEntries. */
  message?: string;
  /**
   * #4260: why the `--version` check of the configured binary did not answer
   * (binary_unreachable): `exit_code_<n>`, `spawn_error_<code>`, or
   * `not_reported` when an injected runner gives no detail.
   */
  reason?: string;
  /** #4392: the HTTP MCP endpoint (probes/mcp-http.ts); set when the host injects the probe. */
  http?: McpHttpProbeResult;
}

/**
 * #3333: outcome of `<binary> --version`. 'slow' means every attempt hit the
 * timeout (the binary exists but answers slowly, typically a cold start of a
 * large pkg binary under load); 'failed' means it exited non-zero or could not
 * be started.
 */
export type VersionCheckOutcome = 'ok' | 'slow' | 'failed';

/** #3333: was 5 s, which a cold 280 MB binary under load exceeded (6.3 s measured). */
export const VERSION_CHECK_TIMEOUT_MS = 20_000;

export interface VersionCheckOpts {
  /** Per-attempt timeout; defaults to VERSION_CHECK_TIMEOUT_MS. */
  timeoutMs?: number;
  /** Attempts in total; a retry happens only after a timeout (the second start is warm). Default 2. */
  attempts?: number;
  /** Arguments placed before `--version` (tests: run `node <script> --version`). */
  argsPrefix?: string[];
}

/**
 * Run `<binaryPath> --version` with PKG_EXECPATH cleared (#4241). Output is never read, so stdio is ignored (no
 * pipes for a grandchild to hold open on win32). A timeout is retried once;
 * any other failure is final.
 */
export function runVersionCheck(binaryPath: string, opts: VersionCheckOpts = {}): VersionCheckOutcome {
  return runVersionCheckDetail(binaryPath, opts).outcome;
}

/** #4260: outcome of the `--version` check plus the reason of a failure. */
export interface VersionCheckDetail {
  outcome: VersionCheckOutcome;
  /** Set when outcome is 'failed': `exit_code_<n>` or `spawn_error_<code>`. */
  reason?: string;
}

/** runVersionCheck with the failure reason (#4260), used by the MCP probe. */
export function runVersionCheckDetail(binaryPath: string, opts: VersionCheckOpts = {}): VersionCheckDetail {
  const timeout = opts.timeoutMs ?? VERSION_CHECK_TIMEOUT_MS;
  const attempts = Math.max(1, opts.attempts ?? 2);
  for (let i = 0; i < attempts; i++) {
    try {
      const result = spawnSync(binaryPath, [...(opts.argsPrefix ?? []), '--version'], {
        timeout,
        stdio: 'ignore',
        windowsHide: true,
        // #4241 / #4260: the checked binary is a pkg binary started without a
        // script path, so PKG_EXECPATH must be ''. Inherited from a running
        // binary it made the child load '--version' as a module (false WARN).
        env: selfSpawnEnv(),
      });
      const errCode = (result.error as NodeJS.ErrnoException | undefined)?.code;
      if (errCode === 'ETIMEDOUT') continue;
      if (result.error) return { outcome: 'failed', reason: `spawn_error_${errCode ?? 'unknown'}` };
      return result.status === 0 ? { outcome: 'ok' } : { outcome: 'failed', reason: `exit_code_${result.status ?? 'none'}` };
    } catch (e) {
      return { outcome: 'failed', reason: `spawn_error_${(e as NodeJS.ErrnoException).code ?? 'unknown'}` };
    }
  }
  return { outcome: 'slow' };
}

/** #4614: how the async check starts the binary; 'cmd' is the win32 default, 'direct' elsewhere. */
export type VersionCheckLaunch = 'direct' | 'cmd';

export interface VersionCheckAsyncOpts extends VersionCheckOpts {
  /** Defaults to 'cmd' on win32 and 'direct' elsewhere. */
  launch?: VersionCheckLaunch;
}

/**
 * #4614: the `cmd.exe` relay that starts `<binary> [argsPrefix] --version` on win32. The command
 * line is constant; the binary path and the prefix arguments travel in environment variables, so
 * no value from a Claude Desktop config is ever parsed as a command. `cmd /c` returns the exit
 * code of the binary.
 */
export function cmdRelayLaunch(binaryPath: string, argsPrefix: ReadonlyArray<string> = [], base: NodeJS.ProcessEnv = process.env): { command: string; args: string[]; env: NodeJS.ProcessEnv } {
  const env: NodeJS.ProcessEnv = { ...selfSpawnEnv(base), SWAO_PROBE_BIN: binaryPath };
  const quoted = ['"%SWAO_PROBE_BIN%"'];
  argsPrefix.forEach((a, i) => { env[`SWAO_PROBE_A${i}`] = a; quoted.push(`"%SWAO_PROBE_A${i}%"`); });
  return { command: base['ComSpec'] ?? 'cmd.exe', args: [`/d /v:off /s /c "${quoted.join(' ')} --version"`], env };
}

/**
 * #4614: runVersionCheckDetail without blocking the health check on a binary that does not start.
 *
 * On a Windows notebook whose endpoint protection holds the SWAO exe at start (#4609), the
 * CreateProcess call for that exe does not return: spawnSync never ends, an async spawn blocks the
 * event loop so no timer fires, and a worker thread does not help because process exit waits for
 * the blocked worker. What works is a relay: on win32 the check starts `cmd.exe`, which starts the
 * binary. The relay starts at once, and at the timeout it is stopped and released (unref), so the
 * outcome is 'slow' within the timeout whatever the binary does. On other platforms the binary is
 * started directly (spawn does not block there). When a stop is refused the retry is skipped.
 */
export async function runVersionCheckDetailAsync(binaryPath: string, opts: VersionCheckAsyncOpts = {}): Promise<VersionCheckDetail> {
  const timeout = opts.timeoutMs ?? VERSION_CHECK_TIMEOUT_MS;
  const attempts = Math.max(1, opts.attempts ?? 2);
  const launch: VersionCheckLaunch = opts.launch ?? (process.platform === 'win32' ? 'cmd' : 'direct');
  type Attempt = VersionCheckDetail | { timedOut: true; stopped: boolean };
  const once = (): Promise<Attempt> => new Promise((resolveAttempt) => {
    let settled = false;
    const settle = (a: Attempt): void => { if (!settled) { settled = true; clearTimeout(timer); resolveAttempt(a); } };
    let child: ChildProcess;
    try {
      if (launch === 'cmd') {
        const relay = cmdRelayLaunch(binaryPath, opts.argsPrefix ?? []);
        child = spawn(relay.command, relay.args, { stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true, env: relay.env });
      } else {
        child = spawn(binaryPath, [...(opts.argsPrefix ?? []), '--version'], { stdio: 'ignore', windowsHide: true, env: selfSpawnEnv() });
      }
    } catch (e) {
      resolveAttempt({ outcome: 'failed', reason: `spawn_error_${(e as NodeJS.ErrnoException).code ?? 'unknown'}` });
      return;
    }
    const timer = setTimeout(() => {
      let stopped = false;
      try { stopped = child.kill(); } catch { stopped = false; }
      child.unref();
      settle({ timedOut: true, stopped });
    }, timeout);
    child.once('error', (err: NodeJS.ErrnoException) => settle({ outcome: 'failed', reason: `spawn_error_${err.code ?? 'unknown'}` }));
    child.once('exit', (code) => settle(code === 0 ? { outcome: 'ok' } : { outcome: 'failed', reason: `exit_code_${code ?? 'none'}` }));
  });
  for (let i = 0; i < attempts; i++) {
    const a = await once();
    if (!('timedOut' in a)) return a;
    if (!a.stopped) break;
  }
  return { outcome: 'slow' };
}

function toDetail(v: boolean | VersionCheckOutcome | VersionCheckDetail): VersionCheckDetail {
  if (v === true) return { outcome: 'ok' };
  if (v === false) return { outcome: 'failed' };
  return typeof v === 'string' ? { outcome: v } : v;
}

export interface BuildMcpProbeOpts {
  /** Check exactly this one config (tests); disables the multi-config scan. */
  configPathOverride?: string;
  /** #3163: the configs to check; defaults to resolveClaudeDesktopConfigs(). */
  configCandidates?: ClaudeDesktopConfigCandidate[];
  /**
   * #3163: the running SWAO binary. Defaults to process.execPath when that is a
   * SWAO release binary (SWAO_BIN_RE); null disables the "not the running
   * binary" check (dev runs under node, tests).
   */
  runningBinary?: string | null;
  /** Defaults to runVersionCheckDetail. A boolean is read as ok (true) / failed (false). */
  versionRunner?: (cmd: string) => boolean | VersionCheckOutcome | VersionCheckDetail;
}

/**
 * The key name is user-chosen: the entry is the `swao` key, else the first
 * entry that launches SWAO (a release binary or, #3295, node with a SWAO entry
 * script as its first argument, via findSwaoServerKey), else any entry whose
 * command path contains 'swao'. For a node-registered entry `script` is that
 * first argument, so the probe can check the script exists.
 * `binCommand` is the command of the first SWAO release binary entry
 * (SWAO_BIN_RE). Only binCommand entries are checked for staleness (#3163):
 * the folder comparison with the running binary does not apply to a node
 * command, so flagging it would raise a warning the patcher cannot clear.
 */
function readSwaoEntry(configPath: string): { parsed: boolean; command: string | null; script: string | null; binCommand: string | null } {
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(readFileSync(configPath, 'utf-8')) as Record<string, unknown>;
  } catch {
    return { parsed: false, command: null, script: null, binCommand: null };
  }
  const raw = config['mcpServers'];
  const servers = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : undefined;
  const commandOf = (e: unknown): string | undefined => {
    const c = (e as { command?: unknown } | null)?.command;
    return typeof c === 'string' ? c : undefined;
  };
  let binCommand: string | null = null;
  let swaoEntry: unknown;
  if (servers) {
    binCommand = Object.values(servers).map(commandOf).find((c) => c !== undefined && SWAO_BIN_RE.test(c)) ?? null;
    const key = findSwaoServerKey(servers);
    swaoEntry = servers['swao']
      ?? (key !== undefined ? servers[key] : undefined)
      ?? Object.values(servers).find((e) => commandOf(e)?.toLowerCase().includes('swao'));
  }
  const command = commandOf(swaoEntry) ?? null;
  // A node-registered SWAO entry: findSwaoServerKey matches it and its command is not a binary.
  const nodeRegistered = command !== null && !SWAO_BIN_RE.test(command)
    && findSwaoServerKey({ entry: swaoEntry }) !== undefined;
  const script = nodeRegistered ? ((swaoEntry as { args: string[] }).args[0] ?? null) : null;
  return { parsed: true, command, script, binCommand };
}

function defaultRunningBinary(): string | null {
  return SWAO_BIN_RE.test(basename(process.execPath)) ? process.execPath : null;
}

/**
 * A command is "the running SWAO" when it lives in the running binary's
 * folder: the wizard writes the stable sibling name (swao-enterprise-win-x64.exe)
 * next to the running binary (#2908), so an exact-path match would warn
 * straight after a correct patch.
 */
function isRunningBinary(commandPath: string, runningBinary: string): boolean {
  const folder = (p: string): string => {
    const d = dirname(resolve(p));
    return process.platform === 'win32' ? d.toLowerCase() : d;
  };
  return folder(commandPath) === folder(runningBinary);
}

/** "<kind> config <path> points at <command> (binary not found | not the running SWAO binary)". */
export function formatStaleEntry(e: McpStaleEntry): string {
  const why = e.reason === 'binary_not_found' ? 'binary not found' : 'not the running SWAO binary';
  return `${e.kind} config ${e.configPath} points at ${e.commandPath} (${why})`;
}

/**
 * #4614: the MCP probe up to the `--version` check of the registered binary: either a final
 * result (nothing to start), or the command to check and how the check outcome finishes it.
 */
type McpProbePlan =
  | { done: McpProbeResult }
  | { commandPath: string; finish: (detail: VersionCheckDetail) => McpProbeResult };

/** Synchronous form (tests inject `versionRunner`); production uses buildMcpProbeAsync (#4614). */
export function buildMcpProbe(opts?: BuildMcpProbeOpts): McpProbeResult {
  const plan = planMcpProbe(opts);
  if ('done' in plan) return plan.done;
  const checkVersion = opts?.versionRunner ?? ((cmd: string) => runVersionCheckDetail(cmd));
  return plan.finish(toDetail(checkVersion(plan.commandPath)));
}

/**
 * #4614: the health check's MCP probe. The `--version` check runs asynchronously and gives up at
 * its timeout without waiting for the child to exit, so a binary that hangs at start and cannot be
 * stopped (endpoint protection, #4609) yields `binary_slow` instead of blocking the health check.
 */
export async function buildMcpProbeAsync(opts?: BuildMcpProbeOpts): Promise<McpProbeResult> {
  const plan = planMcpProbe(opts);
  if ('done' in plan) return plan.done;
  const detail = opts?.versionRunner ? opts.versionRunner(plan.commandPath) : await runVersionCheckDetailAsync(plan.commandPath);
  return plan.finish(toDetail(detail));
}

function planMcpProbe(opts?: BuildMcpProbeOpts): McpProbePlan {
  const candidates: ClaudeDesktopConfigCandidate[] = opts?.configPathOverride
    ? [{ path: opts.configPathOverride, kind: 'conventional', effective: true }]
    : (opts?.configCandidates ?? resolveClaudeDesktopConfigs());
  const effective = candidates.find((c) => c.effective) ?? candidates[0]!;
  const configPath = effective.path;

  const runningBinary = opts && 'runningBinary' in opts ? (opts.runningBinary ?? null) : defaultRunningBinary();

  // #0154: when this probe runs inside a subprocess spawned by the SWAO
  // MCP server, MCP is demonstrably working (the request that triggered
  // the probe arrived via MCP). Skip the config-file inspection -- it's
  // vacuously true here and would otherwise produce false WARN results
  // when the Claude Desktop config has stale paths from a prior binary
  // location.
  if (process.env['SWAO_MCP_CONTEXT'] === '1') {
    return { done: { status: 'ok', configPath, commandPath: process.execPath } };
  }

  // #3163: check every config, not only the effective one, so a SWAO entry
  // left in the other config (classic vs MSIX install) is reported.
  const staleEntries: McpStaleEntry[] = [];
  const configsChecked: string[] = [];
  let effectiveExists = false;
  let effectiveEntry: { parsed: boolean; command: string | null; script: string | null } = { parsed: false, command: null, script: null };
  for (const c of candidates) {
    if (!existsSync(c.path)) continue;
    configsChecked.push(c.path);
    const entry = readSwaoEntry(c.path);
    if (c === effective) { effectiveExists = true; effectiveEntry = entry; }
    const cmd = entry.binCommand;
    if (!cmd) continue;
    if (!existsSync(cmd)) {
      // A missing binary in the effective config is reported by the main status.
      if (c !== effective) staleEntries.push({ configPath: c.path, kind: c.kind, commandPath: cmd, reason: 'binary_not_found' });
    } else if (runningBinary && !isRunningBinary(cmd, runningBinary)) {
      staleEntries.push({ configPath: c.path, kind: c.kind, commandPath: cmd, reason: 'not_running_binary' });
    }
  }

  const base = {
    configPath,
    configsChecked,
    staleEntries,
    ...(staleEntries.length > 0 ? { message: staleEntries.map(formatStaleEntry).join('; ') } : {}),
  };
  const stale = staleEntries.length > 0;

  if (!effectiveExists) {
    return { done: { ...base, status: stale ? 'stale_entry' : 'not_installed', commandPath: staleEntries[0]?.commandPath ?? null } };
  }
  if (!effectiveEntry.parsed || !effectiveEntry.command) {
    return { done: { ...base, status: 'missing_entry', commandPath: null } };
  }
  const commandPath = effectiveEntry.command;
  if (!existsSync(commandPath)) {
    return { done: { ...base, status: 'binary_not_found', commandPath } };
  }
  // #3295: a node-registered entry also needs its SWAO entry script.
  if (effectiveEntry.script !== null && !existsSync(effectiveEntry.script)) {
    return { done: { ...base, status: 'binary_not_found', commandPath: effectiveEntry.script } };
  }
  const finish = (detail: VersionCheckDetail): McpProbeResult => {
  const version = detail.outcome;
  if (version === 'failed') {
    return { ...base, status: 'binary_unreachable', commandPath, reason: detail.reason ?? 'not_reported' };
  }
  // #3333: a slow binary is still a working binary, so stale entries keep the
  // headline (the verdict no longer flips between runs with machine load);
  // otherwise report it as slow, not as unreachable.
  if (version === 'slow' && !stale) {
    return { ...base, status: 'binary_slow', commandPath };
  }
  return { ...base, status: stale ? 'stale_entry' : 'ok', commandPath };
  };
  return { commandPath, finish };
}
