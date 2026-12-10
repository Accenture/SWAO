// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Landing zone module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4459 (Design 120 section 6.2): `swao lz credentials refresh <lz-id> <scope-id>`
// and the TUI action "Refresh the AWS SSO session". #4618: several scopes of
// one refresh share one device sign-in per SSO start URL and SSO region
// (`refreshAwsSsoScopes`). Resolves the AWS profile
// of a registered AWS session-keys scope, runs the SSO device sign-in
// (aws-sso-refresh.ts) and stores the four fields of the scope in one vault
// write. The profile is named with --profile, else by the optional
// `aws_profile` of the scope in .swao.yml (#4459, a name only), else found in
// the AWS config by the scope's target account; nothing is written to
// .swao.yml or the AWS files.

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { CredentialStore, logPortfolio, lzCredentialKey } from '@swao/core';
import type { LzCredentialField } from '@swao/core';
import type { FetchLike } from '../types.js';
import { LzLiveError, readLandingZones, writeLandingZones } from '../session.js';
import {
  AwsSsoRefreshError,
  awsConfigPath,
  pickAwsSsoProfile,
  awsSsoSignInKey,
  readAwsSsoProfiles,
  signInAwsSso,
  type AwsSsoErrorCode,
  type AwsSsoProfile,
  type AwsSsoPrompt,
  type AwsSsoSession,
} from './aws-sso-refresh.js';

/** The auth method whose keys the refresh replaces. */
export const AWS_SSO_REFRESH_AUTH = 'session-keys';

/** The four fields the refresh stores (the session-keys method of the AWS driver). */
export const AWS_SSO_REFRESH_FIELDS: readonly LzCredentialField[] = ['access-key-id', 'secret-access-key', 'session-token', 'expires-at'];

const globalFetch: FetchLike = (url, init) => fetch(url, init) as unknown as ReturnType<FetchLike>;

export interface AwsSsoScopeOptions {
  workspaceRoot: string;
  lzId: string;
  scopeId: string;
  store: CredentialStore;
  /** --profile; without it the profile is matched by the scope's target account. */
  profileName?: string;
  env?: Record<string, string | undefined>;
  /** Home directory for <home>/.aws/config (tests use a temporary one). */
  home?: string;
  transport?: FetchLike;
  onPrompt: (p: AwsSsoPrompt) => void;
  onWaiting?: (state: 'pending' | 'slow_down', nextPollS: number) => void;
  oidcBaseUrl?: string;
  portalBaseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface AwsSsoScopeOutcome {
  profile: string;
  expiresAt: string;
  storedKeys: string[];
}

/**
 * The registered AWS session-keys scope, or a clear refusal: its target
 * account and, when set, its `aws_profile` (#4459, a profile name only).
 */
export function sessionKeysScope(workspaceRoot: string, lzId: string, scopeId: string): { account?: string; awsProfile?: string } {
  const lz = readLandingZones(workspaceRoot).find((l) => l.id === lzId);
  if (!lz) throw new LzLiveError(`landing zone ${lzId} is not registered in .swao.yml; run swao lz connect first`);
  if (lz.provider !== 'aws') throw new LzLiveError(`landing zone ${lzId} is not an AWS landing zone (provider ${lz.provider}); the SSO refresh is for AWS session keys`);
  const scope = lz.scopes.find((s) => s.id === scopeId);
  if (!scope) throw new LzLiveError(`landing zone ${lzId} has no scope ${scopeId}`);
  if (scope.auth !== AWS_SSO_REFRESH_AUTH) throw new LzLiveError(`scope ${scopeId} of ${lzId} uses ${scope.auth}, not ${AWS_SSO_REFRESH_AUTH}; the SSO refresh replaces session keys only`);
  const account = (scope.target as Record<string, string> | undefined)?.['account'];
  return { ...(account ? { account } : {}), ...(scope.aws_profile ? { awsProfile: scope.aws_profile } : {}) };
}

/**
 * #4496: stores `profile` as `aws_profile` of the scope in .swao.yml (a
 * profile name only) through the landing zone writer (the minimal-patch
 * writer of @swao/core). Returns false when the scope already names it.
 */
export function storeScopeAwsProfile(workspaceRoot: string, lzId: string, scopeId: string, profile: string): boolean {
  sessionKeysScope(workspaceRoot, lzId, scopeId); // the same refusals as the refresh
  const lzs = readLandingZones(workspaceRoot);
  const lz = lzs.find((l) => l.id === lzId)!;
  const scope = lz.scopes.find((s) => s.id === scopeId)!;
  if (scope.aws_profile === profile) return false;
  scope.aws_profile = profile;
  writeLandingZones(workspaceRoot, lzs);
  return true;
}

/**
 * #4496: true for an AWS sign-in URL of the device flow (https on an AWS
 * host); only such a URL is opened in the browser.
 */
export function isAwsSignInUrl(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase();
  // #4555: the IAM Identity Center sign-in page of the device flow is served on signin.aws
  // (for example eu-central-1.signin.aws) since 2026.
  return host === 'signin.aws' || host.endsWith('.signin.aws') || host.endsWith('.amazonaws.com') || host.endsWith('.awsapps.com') || host.endsWith('.aws.amazon.com') || host.endsWith('.amazonaws.cn');
}

/**
 * #4496: opens the AWS sign-in URL in the default browser (no shell; the
 * same launch as the console links of `swao lz evidence --open`). Returns
 * false when the URL is not an AWS sign-in URL or no browser could be started.
 */
export function openAwsSignInUrl(url: string, spawnImpl: typeof spawn = spawn): boolean {
  if (!isAwsSignInUrl(url)) return false;
  try {
    const [cmd, args] = process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]] as const
      : process.platform === 'darwin' ? ['open', [url]] as const : ['xdg-open', [url]] as const;
    const child = spawnImpl(cmd, [...args], { detached: true, stdio: 'ignore', shell: false });
    child.on('error', () => undefined);
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/** The SSO profiles of the AWS config file (empty when there is none). */
export function listAwsSsoProfiles(opts: { env?: Record<string, string | undefined>; home?: string }): AwsSsoProfile[] {
  const file = awsConfigPath(opts.env ?? process.env, opts.home ?? homedir());
  if (!existsSync(file)) return [];
  try {
    return readAwsSsoProfiles(readFileSync(file, 'utf-8'));
  } catch {
    return [];
  }
}

/**
 * The profiles the TUI offers for one scope: the scope's `aws_profile` when
 * it is set and found in the AWS config (#4459; the TUI then skips the
 * picker), else with a target account the profiles of that account only
 * (the CLI refuses any other), else every SSO profile.
 */
export function awsSsoProfilesForScope(opts: { workspaceRoot: string; lzId: string; scopeId: string; env?: Record<string, string | undefined>; home?: string }): AwsSsoProfile[] {
  const { account, awsProfile } = sessionKeysScope(opts.workspaceRoot, opts.lzId, opts.scopeId);
  const all = listAwsSsoProfiles(opts);
  const fits = account ? all.filter((p) => p.accountId === account) : all;
  if (awsProfile !== undefined) {
    const named = fits.filter((p) => p.name === awsProfile);
    if (named.length === 1) return named;
  }
  return fits;
}

/**
 * Refreshes the session keys of one scope. Writes only after the sign-in has
 * returned complete role credentials: a refused or expired sign-in leaves the
 * vault unchanged. Logs `lz.credentials.refresh` with the landing zone, the
 * scope, the profile name and the outcome; never a token, key or code.
 * #4618: a thin wrapper of `refreshAwsSsoScopes` with one scope; a failure
 * is thrown (exit code 2 for a sign-in failure) as before.
 */
export async function refreshAwsSsoScope(opts: AwsSsoScopeOptions): Promise<AwsSsoScopeOutcome> {
  const { scopeId, profileName, onPrompt, ...rest } = opts;
  const out = await refreshAwsSsoScopes({
    ...rest,
    scopes: [{ scopeId, ...(profileName !== undefined ? { profileName } : {}) }],
    onPrompt: (p) => onPrompt(p),
  });
  const r = out.results[0]!;
  if (r.ok) return { profile: r.profile, expiresAt: r.expiresAt, storedKeys: r.storedKeys };
  if (r.error instanceof AwsSsoRefreshError) throw new LzLiveError(`AWS SSO refresh: ${r.error.message}`, 2);
  throw r.error;
}

// ---------------------------------------------------------------------------
// #4618: several scopes, one device sign-in per SSO start URL and region
// ---------------------------------------------------------------------------

/** One scope of a grouped refresh; `profileName` as --profile of the single refresh. */
export interface AwsSsoScopeRequest {
  scopeId: string;
  profileName?: string;
}

export interface AwsSsoScopesOptions extends Omit<AwsSsoScopeOptions, 'scopeId' | 'profileName' | 'onPrompt'> {
  scopes: readonly AwsSsoScopeRequest[];
  /** Called once per sign-in (one per start URL and SSO region) with the scopes it serves. */
  onPrompt: (p: AwsSsoPrompt, scopeIds: readonly string[]) => void;
}

export type AwsSsoScopeResult =
  | { scopeId: string; ok: true; profile: string; expiresAt: string; storedKeys: string[] }
  | { scopeId: string; ok: false; profile?: string; code: AwsSsoErrorCode | 'error'; reason: string; error: unknown };

export interface AwsSsoScopesOutcome {
  /** One result per requested scope, in request order. */
  results: AwsSsoScopeResult[];
  /** Device sign-ins started (one per start URL and SSO region with at least one resolved profile). */
  signIns: number;
}

/**
 * #4618 (Design 120 section 6.2): refreshes several AWS session-keys scopes of
 * one landing zone with one device sign-in per (SSO start URL, SSO region).
 * 1. Every scope is checked (registered, AWS, session keys) before any call;
 *    a scope that is not refreshable refuses the whole command.
 * 2. The profile of every scope is resolved before any sign-in (as the single
 *    refresh does); a scope whose profile cannot be chosen fails alone.
 * 3. One sign-in per group; its access token stays in the closure of the
 *    session handle (memory only, never logged or written; no AWS file is
 *    written and the SSO token cache is not touched). A failed sign-in fails
 *    the scopes of its group only.
 * 4. GetRoleCredentials per scope (account and role of its profile) and one
 *    vault write per scope with the four fields; a failure of one scope never
 *    stops the others. One `lz.credentials.refresh` event per scope.
 */
export async function refreshAwsSsoScopes(opts: AwsSsoScopesOptions): Promise<AwsSsoScopesOutcome> {
  const started = Date.now();
  const seen = new Set<string>();
  const requests = opts.scopes.filter((s) => (seen.has(s.scopeId) ? false : (seen.add(s.scopeId), true)));
  const checked = requests.map((s) => ({ req: s, scope: sessionKeysScope(opts.workspaceRoot, opts.lzId, s.scopeId) }));
  const profiles = listAwsSsoProfiles({ ...(opts.env ? { env: opts.env } : {}), ...(opts.home ? { home: opts.home } : {}) });
  const results = new Map<string, AwsSsoScopeResult>();

  const context = (scopeId: string, source: string, extra: Record<string, unknown>): Record<string, unknown> =>
    ({ lz_id: opts.lzId, scope_id: scopeId, profile_source: source, duration_ms: Date.now() - started, ...extra });
  const failScope = (scopeId: string, source: string, err: unknown, profile: string | undefined, signInScopes?: number): void => {
    const code = err instanceof AwsSsoRefreshError ? err.code : 'error';
    // #4612: the reason goes into the same line; the kind alone ("stopped: profile") read as cut off.
    const reason = err instanceof Error ? err.message : String(err);
    logPortfolio('warn', 'lz.credentials.refresh', `AWS SSO session refresh of ${opts.lzId}/${scopeId} stopped (${code}): ${reason}`, {
      context: context(scopeId, source, {
        ...(profile ? { profile } : {}),
        outcome: code,
        ...(err instanceof AwsSsoRefreshError && err.httpStatus !== undefined ? { http_status: err.httpStatus } : {}),
        ...(signInScopes !== undefined ? { sign_in_scopes: signInScopes } : {}),
      }),
    });
    results.set(scopeId, { scopeId, ok: false, ...(profile ? { profile } : {}), code, reason, error: err });
  };

  // 2. Profiles first: --profile wins; else the scope's aws_profile; else the match by the target account (#4459).
  type Resolved = { scopeId: string; profile: AwsSsoProfile; source: string };
  const groups = new Map<string, Resolved[]>();
  for (const { req, scope } of checked) {
    const name = req.profileName ?? scope.awsProfile;
    const source = req.profileName !== undefined ? 'option' : scope.awsProfile !== undefined ? 'swao_yml' : 'account_match';
    try {
      const profile = pickAwsSsoProfile(profiles, { ...(name !== undefined ? { name } : {}), ...(scope.account ? { scopeAccount: scope.account } : {}) });
      const key = awsSsoSignInKey(profile);
      groups.set(key, [...(groups.get(key) ?? []), { scopeId: req.scopeId, profile, source }]);
    } catch (err) {
      failScope(req.scopeId, source, err, undefined);
    }
  }

  // 3. and 4. One sign-in per group, then the role credentials and the vault write per scope.
  let signIns = 0;
  for (const members of groups.values()) {
    const first = members[0]!.profile;
    let session: AwsSsoSession;
    try {
      signIns += 1;
      session = await signInAwsSso({
        profile: first,
        transport: opts.transport ?? globalFetch,
        onPrompt: (p) => opts.onPrompt(p, members.map((m) => m.scopeId)),
        ...(opts.onWaiting ? { onWaiting: opts.onWaiting } : {}),
        ...(opts.oidcBaseUrl ? { oidcBaseUrl: opts.oidcBaseUrl } : {}),
        ...(opts.portalBaseUrl ? { portalBaseUrl: opts.portalBaseUrl } : {}),
        ...(opts.sleep ? { sleep: opts.sleep } : {}),
        ...(opts.now ? { now: opts.now } : {}),
      });
    } catch (err) {
      for (const m of members) failScope(m.scopeId, m.source, err, m.profile.name, members.length);
      continue;
    }
    for (const m of members) {
      try {
        const creds = await session.roleCredentials(m.profile.accountId, m.profile.roleName);
        const key = (f: LzCredentialField): string => lzCredentialKey(opts.lzId, m.scopeId, f);
        const values: Record<string, string> = {
          [key('access-key-id')]: creds.accessKeyId,
          [key('secret-access-key')]: creds.secretAccessKey,
          [key('session-token')]: creds.sessionToken,
          [key('expires-at')]: creds.expiresAt,
        };
        await opts.store.importAll(values, 'merge');
        logPortfolio('info', 'lz.credentials.refresh', `AWS SSO session refreshed for ${opts.lzId}/${m.scopeId}`, {
          context: context(m.scopeId, m.source, { profile: m.profile.name, outcome: 'stored', expires_at: creds.expiresAt, fields: AWS_SSO_REFRESH_FIELDS.length, sign_in_scopes: members.length }),
        });
        results.set(m.scopeId, { scopeId: m.scopeId, ok: true, profile: m.profile.name, expiresAt: creds.expiresAt, storedKeys: Object.keys(values) });
      } catch (err) {
        failScope(m.scopeId, m.source, err, m.profile.name, members.length);
      }
    }
  }
  return { results: requests.map((s) => results.get(s.scopeId)!), signIns };
}

/** #4618: the window of a refresh without a scope (the default window of `swao lz list --check-expiry`). */
export const AWS_SSO_REFRESH_DUE_WINDOW_MS = 15 * 60 * 1000;

/**
 * #4618: the AWS session-keys scopes of a landing zone that a refresh without
 * a scope serves, in registration order: a scope without stored keys
 * (access-key-id or session-token missing), or whose stored `expires-at` is
 * unreadable, past or within `windowMs` (default 15 min, the window of
 * `swao lz list --check-expiry`). Keys without a stored expiry are not due
 * (as in the expiry check). `among` limits the scopes looked at; scopes of
 * another auth method are left out.
 */
export async function dueAwsSessionScopes(opts: { workspaceRoot: string; lzId: string; store: CredentialStore; now?: Date; windowMs?: number; among?: readonly string[] }): Promise<string[]> {
  const lz = readLandingZones(opts.workspaceRoot).find((l) => l.id === opts.lzId);
  if (!lz) throw new LzLiveError(`landing zone ${opts.lzId} is not registered in .swao.yml; run swao lz connect first`);
  if (lz.provider !== 'aws') throw new LzLiveError(`landing zone ${opts.lzId} is not an AWS landing zone (provider ${lz.provider}); the SSO refresh is for AWS session keys`);
  const unknown = (opts.among ?? []).filter((id) => !lz.scopes.some((s) => s.id === id));
  if (unknown.length > 0) throw new LzLiveError(`landing zone ${opts.lzId} has no scope ${unknown.join(', ')}`);
  const now = (opts.now ?? new Date()).getTime();
  const windowMs = opts.windowMs ?? AWS_SSO_REFRESH_DUE_WINDOW_MS;
  const due: string[] = [];
  for (const sc of lz.scopes) {
    if (sc.auth !== AWS_SSO_REFRESH_AUTH) continue;
    if (opts.among && !opts.among.includes(sc.id)) continue;
    const get = async (f: LzCredentialField): Promise<string> => (await opts.store.get(lzCredentialKey(opts.lzId, sc.id, f))) ?? '';
    if ((await get('access-key-id')) === '' || (await get('session-token')) === '') { due.push(sc.id); continue; }
    const expiresAt = await get('expires-at');
    if (expiresAt === '') continue;
    const t = Date.parse(expiresAt);
    if (!/^\d{4}-\d{2}-\d{2}T/.test(expiresAt) || Number.isNaN(t) || t - now < windowMs) due.push(sc.id);
  }
  return due;
}

/**
 * #4618: the summary line of a refresh, which the TUI reads back
 * (`parseAwsSsoRefreshSummary` in module-app-assessment lz-live-flow.ts and
 * lz-connections-flow.ts keep the same text):
 * `AWS SSO refresh of <lz>: refreshed a, b with 1 sign-in; not refreshed c`.
 */
export const AWS_SSO_REFRESH_SUMMARY_PREFIX = 'AWS SSO refresh of ';

export function formatAwsSsoRefreshSummary(lzId: string, outcome: AwsSsoScopesOutcome): string {
  const ok = outcome.results.filter((r) => r.ok).map((r) => r.scopeId);
  const failed = outcome.results.filter((r) => !r.ok).map((r) => r.scopeId);
  const parts: string[] = [];
  if (ok.length > 0) parts.push(`refreshed ${ok.join(', ')} with ${outcome.signIns} sign-in${outcome.signIns === 1 ? '' : 's'}`);
  if (failed.length > 0) parts.push(`not refreshed ${failed.join(', ')}`);
  return `${AWS_SSO_REFRESH_SUMMARY_PREFIX}${lzId}: ${parts.join('; ')}`;
}

/** #4618: the summary line read back from the refresh output (Landing Zone Connections); null without one. */
export function parseAwsSsoRefreshSummary(lines: readonly string[], lzId: string): { refreshed: string[]; notRefreshed: string[]; signIns: number } | null {
  const prefix = `${AWS_SSO_REFRESH_SUMMARY_PREFIX}${lzId}: `;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!.trim();
    if (!line.startsWith(prefix)) continue;
    const out = { refreshed: [] as string[], notRefreshed: [] as string[], signIns: 0 };
    for (const part of line.slice(prefix.length).split('; ')) {
      const ok = /^refreshed (.+) with ([0-9]+) sign-ins?$/.exec(part);
      if (ok) { out.refreshed = ok[1]!.split(', '); out.signIns = Number(ok[2]); continue; }
      if (part.startsWith('not refreshed ')) out.notRefreshed = part.slice('not refreshed '.length).split(', ');
    }
    return out;
  }
  return null;
}
