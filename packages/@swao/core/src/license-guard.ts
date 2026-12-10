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

import { swaoConfigDirOverride } from './config-dir.js';
import { createHash, sign as edSign, verify as edVerify, createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, renameSync } from 'node:fs';
import { homedir, hostname, platform, networkInterfaces } from 'node:os';
import { join, dirname, win32 } from 'node:path';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { z } from 'zod';
import { logPortfolio } from './log.js';
import { writeFileAtomicSync } from './atomic-write.js';
import { _stateMigration } from './license-state-migration.js';

// Build-time constants -- must match the values in @swao/swao's branding.ts.
// Rotated via `node scripts/license/generate-keypair.mjs`; both files updated atomically.
const SWAO_CONTACTS_INLINE = 'https://github.com/Accenture/SWAO/discussions';
const SWAO_LICENSE_PUBLIC_KEY_HEX = 'e2a608d9dc7b5b8fad9b68527f720dbe885da8b6b205f73e49e4355f55c2b8fe';

// M18 successor scheme (v2, Ed25519, 2026-05-17). Replaces the previous
// HMAC-SHA256 design (#0271). Verification uses a baked-in Ed25519 public
// key; only key issuance requires the operator's private seed in
// `SWAO_LICENSE_SECRET`. End users (no env var) can load and use an
// Enterprise licence verifiable against the baked-in public key alone.

// #2588: resolve a user-scoped, machine-global data dir for the licence file.
// No admin rights required; survives workspace deletion; one seat per machine.
function resolveAppDataDir(): string {
  const p = platform();
  if (p === 'win32') {
    // %LOCALAPPDATA%\swao  (e.g. C:\Users\<user>\AppData\Local\swao)
    return join(process.env['LOCALAPPDATA'] ?? join(homedir(), 'AppData', 'Local'), 'swao');
  }
  if (p === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'swao');
  }
  // Linux / other POSIX: ${XDG_CONFIG_HOME:-~/.config}/swao
  return join(process.env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config'), 'swao');
}

// #4544: SWAO_CONFIG_DIR moves the state file and the licence into one directory (a
// persisted volume in a container); unset, both keep their historic paths.
const CONFIG_DIR_OVERRIDE = swaoConfigDirOverride();

// Exported so tests can override paths without mocking node:os
export const _paths = {
  statePath: CONFIG_DIR_OVERRIDE ? join(CONFIG_DIR_OVERRIDE, '.swao-state.json') : join(homedir(), '.swao-state.json'),
  licensePath: join(CONFIG_DIR_OVERRIDE ?? resolveAppDataDir(), 'licence.json'),
  // Old per-user home path used before #2588; kept for one-time migration.
  // Exposed so tests can point it at a non-existent path to skip migration.
  legacyLicencePath: join(homedir(), '.swao-license.json'),
};

export type LicenseTier = 'community' | 'consultant' | 'enterprise';

const TIER_ORDER: Record<LicenseTier, number> = { community: 0, consultant: 1, enterprise: 2 };

/**
 * Authoritative feature-to-tier registry. Source of truth:
 * the SWAO licence tier matrix (owner decision 2026-10-18); every key
 * is cited there as FEATURE_GATES['<key>'] and tests/audit-gates/licence-matrix-parity.gate.mjs
 * fails when the two drift (#3325).
 * Use requireFeature(key) at call sites instead of inline requireTier strings to keep the tier
 * assignment in one place and make audits diff-readable.
 */
export const FEATURE_GATES = {
  'llm-assessment':       'community',  // DOCX: all tiers; ungated
  'service-assessment':   'community',  // Design 103 §19.6; output tiers gated separately
  'portfolio-assess':     'enterprise',
  'pdf-report':           'consultant',
  'html-report':          'consultant',
  'html-editor':          'enterprise', // D-06 (2026-07-26): upgraded from consultant
  'html-portal':          'enterprise',
  'challenge':            'enterprise',
  'lz-catalogue-update':  'consultant',
  'bi-export':            'enterprise', // service portfolio BI export (swao service export); not F-087 star schema, which is ungated
  'service-excel':        'enterprise', // Design 103 §8.3 portfolio workbook (#3117)
  'mcp-server':           'enterprise',
  'portfolio-report':     'enterprise',
  'chat':                 'enterprise', // F-112 SWAO Chat (#3318, #3324)
  'generate-tf':          'enterprise', // F-090 Terraform scaffold, Enterprise roadmap (#3321)
  'unipipe':              'enterprise', // meshcloud integration, Enterprise roadmap (licence tier matrix D-04, #3324)
  'bi-templates':         'consultant', // F-088 Power BI .pbit templates (#3324)
  // #3590 (Design 120 section 15, owner decision Q-07): Landing Zone Live Assessment.
  // The lz-live publication reuses 'html-report' and Update LZ Catalogue with
  // source live reuses 'lz-catalogue-update' (same tiers by design).
  'lz-live-connect':      'community',  // F-135 swao lz connect / probe; no assessment output
  'lz-live-assess':       'consultant', // F-136 single-LZ live assessment
  'lz-live-portfolio':    'enterprise', // F-139 portfolio live merge, lz-live-portfolio, hub tile
} as const satisfies Record<string, LicenseTier>;

export type FeatureKey = keyof typeof FEATURE_GATES;

// #1560: binary tier cap -- caps the effective licence tier to the binary's
// own tier. Each tier entry (community.ts, consultant.ts, src/index.ts) sets
// the SWAO_BINARY_TIER env var before any command runs. Without this cap a
// Community or Consultant binary granted an Enterprise licence will accept all
// Enterprise feature gates, which defeats the purpose of separate tier binaries.
function binaryTierCap(licenceTier: LicenseTier): LicenseTier {
  const cap = process.env['SWAO_BINARY_TIER'];
  if (!cap || !(cap in TIER_ORDER)) return licenceTier;
  return TIER_ORDER[cap as LicenseTier] < TIER_ORDER[licenceTier]
    ? (cap as LicenseTier)
    : licenceTier;
}

/**
 * Normalise a raw tier string into the canonical vocabulary (ADR-0049).
 * Maps the legacy names (`standard` -> `consultant`, `premium` ->
 * `enterprise`) so a licence signed before the rename still surfaces under
 * the new tier; passes `community | consultant | enterprise` through
 * unchanged; defaults anything unknown to `community` (defensive -- an
 * unrecognised tier must never grant more than the free tier).
 *
 * NB: this is applied AFTER signature verification. The bytes that get
 * signed / verified are untouched; only the loaded `LicenseState.tier`
 * is normalised.
 */
export function normalizeTier(raw: string): LicenseTier {
  switch (raw) {
    case 'standard':
      return 'consultant';
    case 'premium':
      return 'enterprise';
    case 'community':
    case 'consultant':
    case 'enterprise':
      return raw;
    default:
      return 'community';
  }
}

export interface LicenseState {
  tier: LicenseTier;
  fingerprint: string;
  firstRun: string;
  /** Lifetime counter. Increments on every successful `swao assess`.
   *  Informational on Community; gate input on Consultant/Enterprise when
   *  `assessmentLimit` is a positive integer. */
  assessmentCount: number;
  /** Days since first run. Informational. The Community cap was dropped
   *  in M18 (decision D-05 revised 2026-05-17); this field is no longer
   *  used for any enforcement. */
  daysElapsed: number;
  /** Assessment-count budget from the active licence payload. `null` or
   *  `undefined` means no count limit (Community always; Enterprise when
   *  the payload sets it to `null`). */
  assessmentLimit?: number | null;
  exp?: string;
  /** ISO-8601 date the licence was issued (from payload `iat`). Used to
   *  calculate the elapsed fraction of the licence's validity window in the
   *  TUI status panel -- fixes the progress bar that previously used `firstRun`
   *  (machine first-use date) as the period start. Absent for Community. */
  issuedAt?: string;
  licensee?: string;
  email?: string;
  /** Organisation name from the licence payload, when supplied at
   *  issuance time. Drives branded report headers (M18 #0276). */
  organisation?: string;
  /** When set, a paid licence expired and the session was silently
   *  downgraded to Community. The value is the original tier (e.g.
   *  'enterprise'). Used by the TUI to show an expiry banner. */
  expiredTier?: LicenseTier;
  /** #3536: set when a licence file exists but is unreadable (invalid JSON or
   *  no string `key`); the session runs as Community and this says why. */
  licenseFileProblem?: string;
}

export class LicenseTierError extends Error {
  constructor(
    readonly required: LicenseTier,
    readonly current: LicenseTier,
    readonly feature?: string,
    readonly hint?: string,
  ) {
    super(
      `${feature ? `Feature "${feature}" requires` : 'This feature requires'} a ${required} license (current: ${current}).`,
    );
    this.name = 'LicenseTierError';
  }
}

/**
 * Raised when a licensed user has hit the assessment-count budget
 * carried in their licence payload (M18 issue #0273). Community users
 * are never blocked by this error -- they have no budget to exhaust.
 */
export class LicenseLimitError extends Error {
  constructor(
    readonly used: number,
    readonly limit: number,
  ) {
    super(
      `License assessment budget reached: ${used}/${limit}. ` +
      `Renew your license to continue: contact ${SWAO_CONTACTS_INLINE}.`,
    );
    this.name = 'LicenseLimitError';
  }
}

export class LicenseInvalidError extends Error {
  constructor(
    message: string,
    // #3440: 'state_corrupt' = the licence state file is unreadable (truncated / not the expected shape).
    readonly code: 'fingerprint_mismatch' | 'signature_invalid' | 'expired' | 'state_corrupt',
  ) {
    super(message);
    this.name = 'LicenseInvalidError';
  }
}

// ---- internal state file helpers ----

interface StateFile {
  first_run: string;
  assessment_count: number;
  fingerprint: string;
  fp_version?: number;
}

// #3440: shape check at the file boundary. Passthrough keeps unknown keys a
// newer binary may have written.
const StateFileSchema = z.object({
  first_run: z.string(),
  assessment_count: z.number().int().nonnegative(),
  fingerprint: z.string(),
  fp_version: z.number().optional(),
}).passthrough();

// #4633: pre-v2 state migration switch; lives in a dependency-free module.
export { _stateMigration };

// #3440: filesystem seams for the atomic state write; tests swap them to
// simulate a locked target (Windows EPERM / EBUSY) without touching ACLs.
export const _stateIo = {
  rename: (from: string, to: string): void => renameSync(from, to),
  sleep: (ms: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); },
  isWindows: (): boolean => process.platform === 'win32',
};

/** Rename attempts on Windows when the target is briefly locked (antivirus, indexer, a second SWAO process). */
const STATE_RENAME_ATTEMPTS = 5;
const STATE_RENAME_RETRY_MS = 50;

/**
 * #3440: write the licence state file atomically. The JSON goes to a temp
 * file in the same directory (same volume, so the rename is atomic), which
 * is then renamed over the target: a crash or a full disk mid-write leaves
 * the previous file intact instead of a truncated one. On Windows a rename
 * over a file another process holds open fails with EPERM / EBUSY / EACCES;
 * only the rename is retried (#3820: through the shared
 * writeFileAtomicSync of atomic-write.ts), a few times with a doubling
 * pause, so the read-increment is never repeated and a run cannot be
 * counted twice. The temp file is removed on failure and the error is
 * re-thrown, so a counter write that still fails surfaces as
 * assess.post_run.assessment_counter.failed.
 */
function writeStateFileAtomic(state: StateFile): void {
  // #4544: SWAO_CONFIG_DIR may name a directory that does not exist yet (a new volume path);
  // the first run creates it instead of failing with ENOENT on the temp file.
  mkdirSync(dirname(_paths.statePath), { recursive: true });
  // The seams are read per call so tests can swap them after import.
  writeFileAtomicSync(_paths.statePath, JSON.stringify(state, null, 2), {
    platform: _stateIo.isWindows() ? 'win32' : 'linux',
    attempts: STATE_RENAME_ATTEMPTS,
    baseDelayMs: STATE_RENAME_RETRY_MS,
    rename: _stateIo.rename,
    sleep: _stateIo.sleep,
  });
}

/**
 * #3440: a state file that is not valid JSON or not the expected shape is
 * never silently replaced: a fresh file would reset the assessment count to
 * 0 (bypassing a licence assessment_limit) and change the machine
 * fingerprint (derived from first_run), which invalidates an activated
 * licence. Instead the bytes are preserved next to the file
 * (`<state>.corrupt-<hash>`, one copy per distinct content), an error event
 * `licence.state.corrupt` is logged, and LicenseInvalidError('state_corrupt')
 * tells the operator how to recover.
 */
function failCorruptStateFile(raw: string, reason: string): never {
  const target = _paths.statePath;
  const backup = `${target}.corrupt-${createHash('sha256').update(raw).digest('hex').slice(0, 12)}`;
  let backupSaved = existsSync(backup);
  if (!backupSaved) {
    try { writeFileSync(backup, raw, 'utf-8'); backupSaved = true; } catch { /* reported below */ }
  }
  try {
    logPortfolio('error', 'licence.state.corrupt', 'Licence state file is unreadable; it was not reset', {
      context: { state_path: target, backup_path: backupSaved ? backup : null, reason: reason.slice(0, 300), bytes: Buffer.byteLength(raw, 'utf-8') },
    });
  } catch { /* logging best-effort */ }
  throw new LicenseInvalidError(
    [
      `The licence state file ${target} is unreadable (${reason.slice(0, 200)}).`,
      backupSaved ? `Its contents were preserved as ${backup}.` : 'A backup copy could not be written.',
      'SWAO did not reset it: that would restart the assessment count and change the machine fingerprint.',
      'Restore the file from a backup if you have one. Otherwise delete it; SWAO creates a fresh one on the next run',
      `(assessment count restarts at 0, an activated licence must be re-issued for the new fingerprint: ${SWAO_CONTACTS_INLINE}).`,
    ].join('\n'),
    'state_corrupt',
  );
}

// #2633: layered hardware-ID fallback chain (ADR-0051).
// Returns the most stable hardware identifier available on the current platform,
// or an empty string when no hardware source is accessible (containers/sandboxes).
// Uses only spawnSync (not async) because computeFingerprint is called
// from readStateFile which is synchronous. reg/wmic/powershell/ioreg are direct
// commands and do not spawn grandchildren, so spawnSync timeout is a reliable deadline.
// The hardware ID is read only when a state file is created (and for the one-time
// pre-fp_v2 migration); an existing fp_version 2 state file keeps its stored fingerprint.
// #3067: cached per-process -- the hardware ID is invariant within a process lifetime;
// caching prevents repeated spawns during test runs (one per process, not one per test).
let _cachedHardwareId: string | undefined;
function readHardwareId(): string {
  if (_cachedHardwareId === undefined) _cachedHardwareId = _computeHardwareId();
  return _cachedHardwareId;
}

/** Test seam: forget the per-process hardware ID so a test can exercise the source chain again. */
export function _resetHardwareIdCache(): void { _cachedHardwareId = undefined; }

// #4630: I/O seams of the hardware-ID chain; tests swap them (read per call, like _stateIo)
// instead of relying on the host's platform, registry or network adapters.
export const _hwIo = {
  platform: (): NodeJS.Platform => platform(),
  spawn: (command: string, args: string[], timeoutMs: number): SpawnSyncReturns<string> =>
    spawnSync(command, args, { encoding: 'utf-8', timeout: timeoutMs, windowsHide: true }),
  exists: (path: string): boolean => existsSync(path),
  readText: (path: string): string => readFileSync(path, 'utf-8'),
  networkInterfaces: (): ReturnType<typeof networkInterfaces> => networkInterfaces(),
};

// #4630: bounds measured on a managed Windows 11 notebook with endpoint protection
// (reg.exe 1.3 to 2.9 s, powershell.exe 3.9 to 5.1 s). Paid once, when a state file is created.
const HW_REG_TIMEOUT_MS = 5000;
const HW_WMIC_TIMEOUT_MS = 2000;
const HW_CIM_TIMEOUT_MS = 10000;

const UUID_RE = /([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})/i;

/** A UUID that firmware reports when it has none (all zeros or all F) identifies nothing. */
function usableUuid(text: string | undefined, prefix: RegExp): string | undefined {
  if (!text) return undefined;
  const at = prefix.exec(text);
  if (!at) return undefined;
  const m = UUID_RE.exec(text.slice(at.index + at[0].length));
  if (!m) return undefined;
  const id = m[1]!;
  return /^[0-]+$/.test(id) || /^[F-]+$/i.test(id) ? undefined : id;
}

/**
 * #4630: Windows machine ID. wmic is removed from current Windows 11 builds, so the
 * registry MachineGuid (set at Windows setup) is the first source. wmic stays as a
 * fallback where it still exists; the CIM product UUID through Windows PowerShell is
 * the last spawned source. Every command is spawned by absolute path under SystemRoot
 * (never through a shell, never resolved against the working directory).
 */
function windowsMachineId(): string | undefined {
  const system32 = win32.join(process.env['SystemRoot'] ?? win32.join('C:/', 'Windows'), 'System32');
  const tryCommand = (command: string, args: string[], timeoutMs: number, prefix: RegExp): string | undefined => {
    try {
      const r = _hwIo.spawn(command, args, timeoutMs);
      if (r.error || r.status !== 0) return undefined;
      return usableUuid(r.stdout, prefix);
    } catch { return undefined; }
  };
  return (
    tryCommand(win32.join(system32, 'reg.exe'),
      ['query', win32.join('HKLM', 'SOFTWARE', 'Microsoft', 'Cryptography'), '/v', 'MachineGuid'],
      HW_REG_TIMEOUT_MS, /MachineGuid\s+REG_SZ\s+/i)
    ?? tryCommand(win32.join(system32, 'wbem', 'WMIC.exe'),
      ['csproduct', 'get', 'UUID', '/value'], HW_WMIC_TIMEOUT_MS, /UUID=/i)
    ?? tryCommand(win32.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance -ClassName Win32_ComputerSystemProduct).UUID'],
      HW_CIM_TIMEOUT_MS, /^\s*/)
  );
}

function _computeHardwareId(): string {
  const p = _hwIo.platform();
  try {
    if (p === 'win32') {
      const id = windowsMachineId();
      if (id) return id;
    } else if (p === 'darwin') {
      const r = _hwIo.spawn('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], 2000);
      if (r.status === 0 && r.stdout) {
        const m = /"IOPlatformUUID"\s*=\s*"([^"]+)"/i.exec(r.stdout);
        if (m) return m[1]!;
      }
    } else {
      // Linux: try DMI product_uuid (requires root on some distros but readable in most VMs)
      const dmi = '/sys/class/dmi/id/product_uuid';
      if (_hwIo.exists(dmi)) {
        const id = _hwIo.readText(dmi).trim();
        if (id) return id;
      }
    }
  } catch { /* fallthrough to next level */ }

  // Level 2: /etc/machine-id (Linux, WSL, some containers)
  try {
    const machineId = '/etc/machine-id';
    if (_hwIo.exists(machineId)) {
      const id = _hwIo.readText(machineId).trim();
      if (id) return id;
    }
  } catch { /* fallthrough */ }

  // Level 3: primary NIC MAC address (cross-platform; skips loopback + virtual)
  try {
    const ifaces = _hwIo.networkInterfaces();
    for (const iface of Object.values(ifaces)) {
      if (!iface) continue;
      for (const addr of iface) {
        if (!addr.internal && addr.mac && addr.mac !== '00:00:00:00:00:00') {
          return addr.mac;
        }
      }
    }
  } catch { /* fallthrough */ }

  // Level 4: no hardware source available (pure-container / unit-test sandbox)
  return '';
}

function computeFingerprint(firstRun: string): string {
  // #2633 (ADR-0051): fp_v2 includes a hardware component so the fingerprint
  // cannot be transferred to another machine by copying the state file alone.
  // Derivation: SHA256('fp_v2|' + hostname + platform + firstRun + hwId)[0..16]
  const hwId = readHardwareId();
  return createHash('sha256')
    .update('fp_v2|' + hostname() + platform() + firstRun + hwId)
    .digest('hex')
    .substring(0, 16);
}

function daysBetween(a: string, b: string): number {
  return Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000);
}

function readStateFile(): StateFile {
  if (!existsSync(_paths.statePath)) {
    const firstRun = new Date().toISOString().slice(0, 10);
    const fingerprint = computeFingerprint(firstRun);
    const state: StateFile = { first_run: firstRun, assessment_count: 0, fingerprint, fp_version: 2 };
    writeStateFileAtomic(state);
    return state;
  }
  // #3440: a truncated or malformed file is preserved and reported, never reset.
  const raw = readFileSync(_paths.statePath, 'utf-8');
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    failCorruptStateFile(raw, `invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const parsed = StateFileSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    failCorruptStateFile(raw, `unexpected shape: ${issue ? `${issue.path.join('.') || '(root)'} ${issue.message}` : 'invalid'}`);
  }
  const state: StateFile = parsed.data;
  // #2633: migrate existing state files to the hardware-bound fp_v2 fingerprint
  // on first run of a binary that includes ADR-0051. #4633: the vitest setup turns
  // the _stateMigration seam off so fixtures keep their own fingerprint.
  if (!state.fp_version && _stateMigration.legacyFingerprint) {
    state.fingerprint = computeFingerprint(state.first_run);
    state.fp_version = 2;
    writeStateFileAtomic(state);
  }
  return state;
}

function writeStateFile(state: StateFile): void {
  writeStateFileAtomic(state);
}

// ---- license file helpers ----

// #3536: shape check at the licence-file boundary. Only `key` is load-bearing
// (everything else is re-derived from the verified payload); passthrough keeps
// the informational fields and anything a newer binary wrote.
const LicenseFileSchema = z.object({ key: z.string().min(1) }).passthrough();

/**
 * Reads the licence file. Returns the key, or a problem description when the
 * file is not valid JSON or has no non-empty string `key` (e.g. a legacy `{}`
 * copied forward by the #2588 migration). Before #3536 such a file crashed
 * every command with "Cannot read properties of undefined (reading 'startsWith')".
 */
function readLicenseFileKey(path: string): { key: string } | { problem: string } {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, 'utf-8'));
  } catch (e) {
    return { problem: `invalid JSON (${e instanceof Error ? e.message.slice(0, 120) : String(e)})` };
  }
  const parsed = LicenseFileSchema.safeParse(json);
  if (!parsed.success) return { problem: 'no licence key in the file' };
  return { key: parsed.data.key };
}

let warnedLicenseFileProblem = false;
/** Test hook: re-arm the once-per-process warning. */
export function _resetLicenseFileWarning(): void { warnedLicenseFileProblem = false; }

function reportLicenseFileProblem(path: string, problem: string): void {
  if (warnedLicenseFileProblem) return;
  warnedLicenseFileProblem = true;
  try {
    logPortfolio('warn', 'licence.file.invalid', 'Licence file is unreadable; running as Community', {
      context: { licence_path: path, reason: problem },
    });
  } catch { /* logging best-effort */ }
  process.stderr.write(
    `[warn] The licence file ${path} is unreadable (${problem}); running as Community. ` +
    'Re-activate with: swao license activate <signed-key>\n',
  );
}

interface LicensePayload {
  v: number;
  tier: LicenseTier;
  licensee: string;
  email?: string;
  /** Organisation name from the issuing operator. Optional; when set, used
   *  by `swao report` to brand Consultant / Enterprise report headers (M18
   *  issue #0276). */
  organisation?: string;
  exp: string;
  /** Per-licence assessment-count budget. `null` means unlimited. */
  assessment_limit: number | null;
  fp: string;
  iat: string;
}

function stripDisplayHyphens(key: string): string {
  // Display key format: SWAO-XXXXXXXX-XXXXXXXX.YYYYYYYY-YYYYYYYY
  // Only strip cosmetic hyphens when the SWAO- prefix is present.
  // Raw keys (no prefix) must pass through unchanged -- base64url uses '-' legitimately.
  if (!key.startsWith('SWAO-')) return key;
  const withoutPrefix = key.slice(5);
  const dotIdx = withoutPrefix.indexOf('.');
  if (dotIdx < 0) return key;
  // Position-based deChunk: only remove '-' at chunk-boundary positions (i % 9 === 8).
  // Chunk separator hyphens land at positions 8, 17, 26, ... in the chunked segment.
  // Base64url '-' chars within 8-char chunks land at positions where i % 9 !== 8 -- kept.
  const deChunk = (seg: string): string =>
    Array.from(seg).filter((ch, i) => !(ch === '-' && i % 9 === 8)).join('');
  return `${deChunk(withoutPrefix.slice(0, dotIdx))}.${deChunk(withoutPrefix.slice(dotIdx + 1))}`;
}

// Ed25519 DER prefixes for converting raw 32-byte seed / 32-byte point
// to PKCS8 / SPKI formats that node:crypto.createPrivateKey / createPublicKey
// accept. These are RFC 8032 / RFC 8410 constants -- not secrets.
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex'); // private-key DER prefix (16 bytes)
const ED25519_SPKI_PREFIX  = Buffer.from('302a300506032b6570032100', 'hex');         // public-key DER prefix  (12 bytes)

function signingPrivateSeed(): Buffer {
  // The Ed25519 signing seed is base64url-encoded in `SWAO_LICENSE_SECRET`
  // (32 bytes -> 43 chars). Operators set this when issuing keys; end
  // users do not need it. Missing or malformed env -> fatal at issuance
  // time only.
  const fromEnv = process.env['SWAO_LICENSE_SECRET'];
  if (!fromEnv || fromEnv.length === 0) {
    throw new Error(
      'SWAO_LICENSE_SECRET is not set. ' +
      'Issuing licences requires the Ed25519 private seed (base64url, 43 chars) ' +
      'held by the licence issuer (see the private licence tooling documentation). ' +
      'End users do not need this env var -- verification uses the public key baked into the binary.',
    );
  }
  const seed = Buffer.from(fromEnv, 'base64url');
  if (seed.length !== 32) {
    throw new Error(
      `SWAO_LICENSE_SECRET must decode to 32 bytes (Ed25519 seed). Got ${seed.length} bytes. ` +
      'Verify the configured issuer seed.',
    );
  }
  return seed;
}

// #4598: build-time constant. buildBundle() in packages/swao/scripts/build-lib.mjs
// defines it as `true` (esbuild `define`) for every bundle, so release and
// binary bundles fold isReleaseBuild() to a literal `true`. Unbundled code
// (vitest on source, tsc dist) leaves the identifier undeclared at runtime,
// which the typeof check below treats as "not a release build".
declare const __SWAO_RELEASE_BUILD__: boolean | undefined;

/** Shortest key fingerprint accepted for the legacy prefix match (#2652, #4598). */
const MIN_KEY_FP_LENGTH = 8;

function isReleaseBuild(): boolean {
  return typeof __SWAO_RELEASE_BUILD__ !== 'undefined' && __SWAO_RELEASE_BUILD__ === true;
}

function publicKeyHex(): string {
  // Production: use the baked-in constant. Tests: allow an override so
  // setup.ts can generate a fresh keypair per run without re-signing all
  // fixtures. The override is honoured only when NODE_ENV === 'test' and
  // never in a bundled build (#4598); every entry point also sets
  // NODE_ENV = 'production' at start-up.
  if (!isReleaseBuild() && process.env['NODE_ENV'] === 'test') {
    const override = process.env['SWAO_LICENSE_PUBLIC_KEY_HEX_TEST'];
    if (override && override.length === 64) return override;
  }
  return SWAO_LICENSE_PUBLIC_KEY_HEX;
}

function publicKey(): ReturnType<typeof createPublicKey> {
  const pubBytes = Buffer.from(publicKeyHex(), 'hex');
  if (pubBytes.length !== 32) {
    throw new Error(
      `Licence public key must be exactly 32 bytes (64 hex chars). Got ${pubBytes.length}.`,
    );
  }
  const der = Buffer.concat([ED25519_SPKI_PREFIX, pubBytes]);
  return createPublicKey({ key: der, format: 'der', type: 'spki' });
}

function privateKeyFromSeed(seed: Buffer): ReturnType<typeof createPrivateKey> {
  const der = Buffer.concat([ED25519_PKCS8_PREFIX, seed]);
  return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
}

function verifyKey(rawKey: string, localFp: string): LicensePayload {
  const normalized = stripDisplayHyphens(rawKey);
  const dotIdx = normalized.indexOf('.');
  if (dotIdx < 0) throw new LicenseInvalidError(
    'Malformed license key: missing dot separator.\n\n' +
    'A signed license key has the form <payload>.<signature> (two dot-separated parts).\n' +
    'If you pasted a request token (base64url string starting with "eyJ", no dots),\n' +
    'that is what you send to the SWAO operator -- not the activation key.\n' +
    'Wait for the operator to return the signed key by email, then run:\n' +
    '  swao license activate <signed-key>',
    'signature_invalid',
  );

  const payloadB64 = normalized.slice(0, dotIdx);
  const sigB64 = normalized.slice(dotIdx + 1);

  const message   = Buffer.from(payloadB64, 'utf-8');
  const signature = Buffer.from(sigB64, 'base64url');

  let valid: boolean;
  try {
    // Ed25519 verify: null algorithm, raw message, public key, raw signature.
    valid = edVerify(null, message, publicKey(), signature);
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new LicenseInvalidError(
      `License key signature is invalid. Contact ${SWAO_CONTACTS_INLINE}.`,
      'signature_invalid',
    );
  }

  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as LicensePayload;

  // #2652/#2665: accept exact match (16-char) or legacy prefix match (8-char)
  // so keys issued before the sprint-132 fp-length fix continue to work.
  // #4598: the prefix form needs at least the 8 characters every legacy key
  // carries; a shorter or missing fp matches no machine.
  const keyFp = typeof payload.fp === 'string' ? payload.fp : '';
  const prefixMatch = keyFp.length >= MIN_KEY_FP_LENGTH && localFp.startsWith(keyFp);
  if (localFp !== keyFp && !prefixMatch) {
    throw new LicenseInvalidError(
      [
        'This license key was issued for a different machine.',
        `Your machine fingerprint: ${localFp}`,
        `Key fingerprint:          ${payload.fp}`,
        `Contact ${SWAO_CONTACTS_INLINE}`,
        'to request a replacement key for your machine.',
      ].join('\n'),
      'fingerprint_mismatch',
    );
  }

  return payload;
}

// ---- public API ----

export class LicenseGuard {
  private constructor(readonly state: LicenseState) {}

  static load(): LicenseGuard {
    const stateFile = readStateFile();
    const today = new Date().toISOString().slice(0, 10);
    const daysElapsed = daysBetween(stateFile.first_run, today);
    const fp = stateFile.fingerprint;
    const count = stateFile.assessment_count;

    // One-time migration: if the new path does not yet exist but the legacy
    // homedir path does, copy it forward so the operator keeps their tier
    // without needing to re-activate (#2588).
    if (!existsSync(_paths.licensePath) && existsSync(_paths.legacyLicencePath)) {
      try {
        mkdirSync(dirname(_paths.licensePath), { recursive: true });
        copyFileSync(_paths.legacyLicencePath, _paths.licensePath);
      } catch { /* non-fatal: will fall through to Community */ }
    }

    // Try to load license file
    if (existsSync(_paths.licensePath)) {
      const licenseFile = readLicenseFileKey(_paths.licensePath);
      if ('problem' in licenseFile) {
        // #3536: a malformed licence file degrades to Community with a warning
        // instead of a TypeError on every command. The file is left in place.
        reportLicenseFileProblem(_paths.licensePath, licenseFile.problem);
        return new LicenseGuard({
          tier: 'community',
          fingerprint: fp,
          firstRun: stateFile.first_run,
          assessmentCount: count,
          daysElapsed,
          licenseFileProblem: licenseFile.problem,
        });
      }

      const payload: LicensePayload = verifyKey(licenseFile.key, fp);

      const isExpired = new Date(payload.exp).getTime() < new Date(today).getTime();
      if (isExpired) {
        // Expired licence drops to plain Community (no grace period
        // since the Community cap was removed in M18 D-05 revised).
        // #2632: set expiredTier so the TUI can show a notification banner.
        return new LicenseGuard({
          tier: 'community',
          fingerprint: fp,
          firstRun: stateFile.first_run,
          assessmentCount: count,
          daysElapsed,
          exp: payload.exp,
          licensee: payload.licensee,
          email: payload.email,
          expiredTier: normalizeTier(payload.tier),
        });
      }

      return new LicenseGuard({
        // ADR-0049: the signature is verified over the raw payload bytes
        // above (verifyKey); only AFTER that succeeds do we normalise the
        // tier string into the canonical vocabulary. A licence signed with
        // the legacy `standard`/`premium` names still verifies (bytes
        // unchanged) and then surfaces as `consultant`/`enterprise`.
        tier: binaryTierCap(normalizeTier(payload.tier)),
        fingerprint: fp,
        firstRun: stateFile.first_run,
        assessmentCount: count,
        daysElapsed,
        assessmentLimit: payload.assessment_limit,
        exp: payload.exp,
        issuedAt: payload.iat,
        licensee: payload.licensee,
        email: payload.email,
        ...(payload.organisation ? { organisation: payload.organisation } : {}),
      });
    }

    return new LicenseGuard({
      tier: 'community',
      fingerprint: fp,
      firstRun: stateFile.first_run,
      assessmentCount: count,
      daysElapsed,
    });
  }

  requireTier(required: LicenseTier, opts?: { feature?: string; message?: string; hint?: string }): void {
    const current = this.state.tier;
    if (TIER_ORDER[current] < TIER_ORDER[required]) {
      throw new LicenseTierError(required, current, opts?.feature, opts?.hint);
    }
  }

  /** Named gate using the FEATURE_GATES registry -- prefer over inline requireTier strings. */
  requireFeature(key: FeatureKey): void {
    this.requireTier(FEATURE_GATES[key], { feature: key });
  }

  /**
   * Hard-block when a licensed user has reached their per-licence
   * assessment-count budget (M18 issue #0273). No-op for:
   *   - Community users (no `assessmentLimit` in state)
   *   - Enterprise / Consultant users with `assessment_limit: null` (unlimited)
   */
  guardAssessmentBudget(): void {
    const limit = this.state.assessmentLimit;
    if (limit == null) return;
    if (this.state.assessmentCount >= limit) {
      throw new LicenseLimitError(this.state.assessmentCount, limit);
    }
  }

  incrementAssessmentCount(): void {
    const stateFile = readStateFile();
    stateFile.assessment_count += 1;
    writeStateFile(stateFile);
  }

  /**
   * Returns just the machine fingerprint, without attempting to verify
   * any licence file. Useful for `swao license request` where we only
   * need the fingerprint to bind the request token to this machine.
   */
  static fingerprint(): string {
    return readStateFile().fingerprint;
  }

  static activate(rawKey: string): LicensePayload {
    const stateFile = readStateFile();
    const fp = stateFile.fingerprint;

    const payload = verifyKey(rawKey, fp);

    const today = new Date().toISOString().slice(0, 10);
    if (new Date(payload.exp).getTime() < new Date(today).getTime()) {
      throw new LicenseInvalidError(
        `License key expired on ${payload.exp}. Contact ${SWAO_CONTACTS_INLINE} for renewal.`,
        'expired',
      );
    }

    const licenseFile = {
      key: rawKey,
      activated_at: today,
      tier: payload.tier,
      exp: payload.exp,
      licensee: payload.licensee,
    };
    mkdirSync(dirname(_paths.licensePath), { recursive: true });
    writeFileSync(_paths.licensePath, JSON.stringify(licenseFile, null, 2), 'utf-8');

    return payload;
  }
}

// buildLicenseKey is a standalone function so esbuild can tree-shake it out of
// production bundles.  Class methods cannot be tree-shaken; a standalone export
// is excluded when no production entry point imports it.
// This function is used by tests only (license-issue.ts and per-module test
// helpers call it to generate ephemeral keys against the test keypair).
// The operator-side equivalent lives in the private licence tooling.
export function buildLicenseKey(payload: LicensePayload): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const message    = Buffer.from(payloadB64, 'utf-8');
  const seed       = signingPrivateSeed();
  const sig        = edSign(null, message, privateKeyFromSeed(seed)).toString('base64url');
  return `${payloadB64}.${sig}`;
}

export { LicensePayload };
