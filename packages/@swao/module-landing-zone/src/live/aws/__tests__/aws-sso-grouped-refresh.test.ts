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

// #4618 (Design 120 section 6.2, CLAUDE.md section 5.9): one AWS SSO device
// sign-in per (start URL, SSO region) for every scope of a refresh, against a
// local mock of the SSO OIDC and portal endpoints (port 0). Pins: two scopes
// of one start URL (legacy and sso-session form, trailing slash) take one
// device authorisation and two GetRoleCredentials with the same bearer token
// and two vault writes; two start URLs take two; a 403 / 401 / 5xx of one
// scope or one group leaves the others stored and reports the failure; the
// selection of the due scopes without a scope; the CLI lines and exit codes;
// no token, key or code in any line or event; no file under ~/.aws written.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const events: Array<{ level: string; code: string; message: string; context: Record<string, unknown> }> = [];
vi.mock('@swao/core', async (importOriginal) => {
  const orig = await importOriginal<typeof import('@swao/core')>();
  return {
    ...orig,
    logPortfolio: (level: string, code: string, message: string, opts: { context?: Record<string, unknown> } = {}) => {
      events.push({ level, code, message, context: opts.context ?? {} });
    },
  };
});

const { CredentialStore } = await import('@swao/core');
const { awsSsoSignInKey, readAwsSsoProfiles } = await import('../aws-sso-refresh.js');
const { refreshAwsSsoScopes, dueAwsSessionScopes, formatAwsSsoRefreshSummary } = await import('../aws-sso-scope.js');
type FetchLike = import('../../types.js').FetchLike;

// Fake values, built at runtime so no secret-shaped literal is committed.
const fake = (...p: string[]): string => ['fake', ...p].join('-');
const CLIENT_SECRET = fake('client', 'secret');
const DEVICE_CODE = fake('device', 'code');
const ACCESS_TOKEN = fake('sso', 'access', 'token');
const keysOf = (account: string): { ak: string; sk: string; st: string } => ({ ak: fake('ak', account), sk: fake('sk', account), st: fake('st', account) });
const A_PLATFORM = '111122223333';
const A_LOGS = '222233334444';
const A_AUDIT = '333344445555';
const SECRETS = [CLIENT_SECRET, DEVICE_CODE, ACCESS_TOKEN, ...[A_PLATFORM, A_LOGS, A_AUDIT].flatMap((a) => Object.values(keysOf(a)))];
const USER_CODE = 'WXYZ-1234';
const EXPIRES_MS = Date.parse('2026-12-06T08:00:00Z');
const CORP_URL = 'https://corp-start.awsapps.com/start';
const OTHER_URL = 'https://other-start.awsapps.com/start';

// Two profiles of one start URL in both forms (the legacy one with a trailing slash), one of another.
const CONFIG = [
  '[profile plat]',
  'sso_session = corp',
  `sso_account_id = ${A_PLATFORM}`,
  'sso_role_name = ReadOnly',
  '',
  '[sso-session corp]',
  `sso_start_url = ${CORP_URL}`,
  'sso_region = eu-central-1',
  '',
  '[profile logs]',
  `sso_start_url = ${CORP_URL}/`,
  'sso_region = eu-central-1',
  `sso_account_id = ${A_LOGS}`,
  'sso_role_name = ReadOnly',
  '',
  '[profile audit]',
  `sso_start_url = ${OTHER_URL}`,
  'sso_region = eu-west-1',
  `sso_account_id = ${A_AUDIT}`,
  'sso_role_name = SecurityAudit',
  '',
].join('\n');

const scopeBlock = (id: string, account: string): string[] => [
  `      - id: ${id}`, `        kind: ${id === 'platform' ? 'platform' : 'application'}`, '        auth: session-keys', '        regions: [eu-central-1]', '        target:', `          account: "${account}"`,
];
const YML = [
  'name: demo', 'landing_zones:', '  - id: aws-test', '    provider: aws', '    scopes:',
  ...scopeBlock('platform', A_PLATFORM), ...scopeBlock('log-archive', A_LOGS), ...scopeBlock('audit', A_AUDIT),
  '  - id: otc-prod', '    provider: otc', '    scopes:', '      - id: platform', '        kind: platform', '        auth: iam-password-token', '        regions: [eu-de]', '',
].join('\n');

interface Seen { method: string; path: string; headers: Record<string, string | string[] | undefined>; body: string }
type Reply = { status: number; body?: unknown };

/**
 * The mock: OIDC (register, device authorisation, token) and portal on one server.
 * `device` replies per start URL, `portal` per account id, `register` once for all.
 */
async function mockServer(o: { device?: Record<string, Reply>; portal?: Record<string, Reply>; register?: Reply } = {}): Promise<{ base: string; seen: Seen[]; close: () => Promise<void> }> {
  const seen: Seen[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString('utf-8'); });
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      seen.push({ method: req.method ?? '', path: `${url.pathname}${url.search}`, headers: req.headers, body });
      const send = (r: Reply): void => {
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(r.body === undefined ? '' : JSON.stringify(r.body));
      };
      if (url.pathname === '/oidc/client/register') return send(o.register ?? { status: 200, body: { clientId: 'client-1', clientSecret: CLIENT_SECRET } });
      if (url.pathname === '/oidc/device_authorization') {
        const startUrl = String((JSON.parse(body || '{}') as { startUrl?: string }).startUrl ?? '');
        return send(o.device?.[startUrl] ?? { status: 200, body: { deviceCode: DEVICE_CODE, userCode: USER_CODE, verificationUri: 'https://device.sso.example/', verificationUriComplete: `https://device.sso.example/?user_code=${USER_CODE}`, expiresIn: 600, interval: 1 } });
      }
      if (url.pathname === '/oidc/token') return send({ status: 200, body: { accessToken: ACCESS_TOKEN, expiresIn: 28800 } });
      if (url.pathname === '/portal/federation/credentials') {
        const account = url.searchParams.get('account_id') ?? '';
        const k = keysOf(account);
        return send(o.portal?.[account] ?? { status: 200, body: { roleCredentials: { accessKeyId: k.ak, secretAccessKey: k.sk, sessionToken: k.st, expiration: EXPIRES_MS } } });
      }
      return send({ status: 404 });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, seen, close: () => new Promise<void>((r) => server.close(() => r())) };
}

const transport: FetchLike = (url, init) => fetch(url, init) as unknown as ReturnType<FetchLike>;
const tmp: string[] = [];
const tempDir = (p: string): string => { const d = mkdtempSync(join(tmpdir(), p)); tmp.push(d); return d; };
let closeServer: (() => Promise<void>) | null = null;
beforeEach(() => { events.length = 0; });
afterEach(async () => {
  if (closeServer) await closeServer();
  closeServer = null;
  for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
});

function expectNoSecret(text: string): void {
  for (const s of SECRETS) expect(text).not.toContain(s);
}

type Store = InstanceType<typeof CredentialStore>;
function setup(): { ws: string; home: string; store: Store; writes: Array<string[]> } {
  const ws = tempDir('swao-sso-grp-ws-');
  writeFileSync(join(ws, '.swao.yml'), YML);
  const home = tempDir('swao-sso-grp-home-');
  mkdirSync(join(home, '.aws'), { recursive: true });
  writeFileSync(join(home, '.aws', 'config'), CONFIG);
  const store = new CredentialStore(tempDir('swao-sso-grp-vault-'));
  const writes: Array<string[]> = [];
  const orig = store.importAll.bind(store);
  store.importAll = async (data: Record<string, string>, mode: 'merge' | 'replace') => { writes.push(Object.keys(data).sort()); return orig(data, mode); };
  return { ws, home, store, writes };
}

const deviceCalls = (seen: Seen[]): string[] => seen.filter((s) => s.path === '/oidc/device_authorization').map((s) => (JSON.parse(s.body) as { startUrl: string }).startUrl);
const portalCalls = (seen: Seen[]): Seen[] => seen.filter((s) => s.path.startsWith('/portal/federation/credentials'));
const fourKeys = (scope: string): string[] => ['access-key-id', 'expires-at', 'secret-access-key', 'session-token'].map((f) => `lz:aws-test:${scope}:${f}`);

describe('refreshAwsSsoScopes: one device sign-in per SSO start URL and region (#4618)', () => {
  it('groups by start URL and SSO region; a trailing slash and the two config forms are one group', () => {
    const p = readAwsSsoProfiles(CONFIG);
    const key = (n: string): string => awsSsoSignInKey(p.find((x) => x.name === n)!);
    expect(key('plat')).toBe(key('logs'));
    expect(key('plat')).not.toBe(key('audit'));
    expect(awsSsoSignInKey({ startUrl: CORP_URL, ssoRegion: 'eu-west-1' })).not.toBe(key('plat'));
  });

  it('two scopes of one start URL: one device authorisation, two GetRoleCredentials with the same token, two vault writes', async () => {
    const h = setup();
    const m = await mockServer();
    closeServer = m.close;
    const prompts: Array<{ scopes: readonly string[]; line: string }> = [];
    const out = await refreshAwsSsoScopes({
      workspaceRoot: h.ws, lzId: 'aws-test', scopes: [{ scopeId: 'platform' }, { scopeId: 'log-archive' }], store: h.store, env: {}, home: h.home,
      transport, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0,
      onPrompt: (p, scopes) => prompts.push({ scopes, line: `${p.verificationUri} ${p.userCode}` }),
    });
    expect(out.signIns).toBe(1);
    expect(out.results.map((r) => [r.scopeId, r.ok])).toEqual([['platform', true], ['log-archive', true]]);
    expect(m.seen.filter((s) => s.path === '/oidc/client/register')).toHaveLength(1);
    expect(deviceCalls(m.seen)).toEqual([CORP_URL]);
    const portal = portalCalls(m.seen);
    expect(portal.map((s) => new URL(s.path, 'http://x').searchParams.get('account_id'))).toEqual([A_PLATFORM, A_LOGS]);
    expect(portal.every((s) => s.headers['x-amz-sso_bearer_token'] === ACCESS_TOKEN)).toBe(true);
    expect(h.writes).toEqual([fourKeys('platform'), fourKeys('log-archive')]);
    expect(await h.store.get('lz:aws-test:platform:secret-access-key')).toBe(keysOf(A_PLATFORM).sk);
    expect(await h.store.get('lz:aws-test:log-archive:secret-access-key')).toBe(keysOf(A_LOGS).sk);
    expect(prompts).toEqual([{ scopes: ['platform', 'log-archive'], line: `https://device.sso.example/ ${USER_CODE}` }]);
    const refresh = events.filter((e) => e.code === 'lz.credentials.refresh');
    expect(refresh.map((e) => [e.level, e.context['scope_id'], e.context['profile'], e.context['outcome'], e.context['sign_in_scopes']]))
      .toEqual([['info', 'platform', 'plat', 'stored', 2], ['info', 'log-archive', 'logs', 'stored', 2]]);
    expectNoSecret(JSON.stringify(events));
    expectNoSecret(JSON.stringify(prompts));
    // The token lives in memory only: the AWS folder holds the config and nothing else (no SSO cache).
    expect(readdirSync(join(h.home, '.aws'))).toEqual(['config']);
    expect(formatAwsSsoRefreshSummary('aws-test', out)).toBe('AWS SSO refresh of aws-test: refreshed platform, log-archive with 1 sign-in');
  });

  it('two start URLs: two device authorisations, one per group, each scope stored', async () => {
    const h = setup();
    const m = await mockServer();
    closeServer = m.close;
    const groups: Array<readonly string[]> = [];
    const out = await refreshAwsSsoScopes({
      workspaceRoot: h.ws, lzId: 'aws-test', scopes: [{ scopeId: 'platform' }, { scopeId: 'audit' }, { scopeId: 'log-archive' }], store: h.store, env: {}, home: h.home,
      transport, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0,
      onPrompt: (_p, scopes) => groups.push(scopes),
    });
    expect(out.signIns).toBe(2);
    expect(deviceCalls(m.seen)).toEqual([CORP_URL, OTHER_URL]);
    expect(groups).toEqual([['platform', 'log-archive'], ['audit']]);
    expect(out.results.map((r) => r.scopeId)).toEqual(['platform', 'audit', 'log-archive']);
    expect(out.results.every((r) => r.ok)).toBe(true);
    expect(h.writes).toHaveLength(3);
    expect(formatAwsSsoRefreshSummary('aws-test', out)).toBe('AWS SSO refresh of aws-test: refreshed platform, audit, log-archive with 2 sign-ins');
  });

  it('a 403 on GetRoleCredentials of one scope stores the other and reports the failure; a 5xx too', async () => {
    for (const status of [403, 503]) {
      const h = setup();
      const m = await mockServer({ portal: { [A_LOGS]: { status, body: { message: `nope ${ACCESS_TOKEN}` } } } });
      events.length = 0;
      try {
        const out = await refreshAwsSsoScopes({
          workspaceRoot: h.ws, lzId: 'aws-test', scopes: [{ scopeId: 'platform' }, { scopeId: 'log-archive' }], store: h.store, env: {}, home: h.home,
          transport, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0, onPrompt: () => {},
        });
        expect(deviceCalls(m.seen)).toHaveLength(1);
        expect(out.results[0]).toMatchObject({ scopeId: 'platform', ok: true });
        expect(out.results[1]).toMatchObject({ scopeId: 'log-archive', ok: false, code: status === 403 ? 'unauthorized' : 'server' });
        expect(h.writes).toEqual([fourKeys('platform')]);
        expect(await h.store.get('lz:aws-test:log-archive:access-key-id')).toBeNull();
        const warn = events.find((e) => e.code === 'lz.credentials.refresh' && e.level === 'warn')!;
        expect(warn.context).toMatchObject({ scope_id: 'log-archive', outcome: status === 403 ? 'unauthorized' : 'server', http_status: status, profile: 'logs' });
        expect(formatAwsSsoRefreshSummary('aws-test', out)).toBe('AWS SSO refresh of aws-test: refreshed platform with 1 sign-in; not refreshed log-archive');
        expectNoSecret(JSON.stringify(events) + JSON.stringify(out.results.map((r) => (r.ok ? r.scopeId : r.reason))));
      } finally { await m.close(); }
    }
  });

  it('a 5xx on the device authorisation of one group and a 401 on the client registration fail their group only', async () => {
    const h = setup();
    const m = await mockServer({ device: { [OTHER_URL]: { status: 500, body: { message: 'down' } } } });
    closeServer = m.close;
    const run = (): ReturnType<typeof refreshAwsSsoScopes> => refreshAwsSsoScopes({
      workspaceRoot: h.ws, lzId: 'aws-test', scopes: [{ scopeId: 'audit' }, { scopeId: 'platform' }, { scopeId: 'log-archive' }], store: h.store, env: {}, home: h.home,
      transport, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0, onPrompt: () => {},
    });
    const out = await run();
    expect(out.signIns).toBe(2);
    expect(out.results.map((r) => [r.scopeId, r.ok])).toEqual([['audit', false], ['platform', true], ['log-archive', true]]);
    expect(out.results[0]).toMatchObject({ code: 'server' });
    expect(portalCalls(m.seen)).toHaveLength(2);

    const m401 = await mockServer({ register: { status: 401, body: { error: 'unauthorized_client' } } });
    try {
      const h2 = setup();
      const r = await refreshAwsSsoScopes({
        workspaceRoot: h2.ws, lzId: 'aws-test', scopes: [{ scopeId: 'platform' }, { scopeId: 'log-archive' }], store: h2.store, env: {}, home: h2.home,
        transport, oidcBaseUrl: `${m401.base}/oidc`, portalBaseUrl: `${m401.base}/portal`, sleep: async () => {}, now: () => 0, onPrompt: () => {},
      });
      expect(r.results.map((x) => (x.ok ? 'ok' : x.code))).toEqual(['unauthorized', 'unauthorized']);
      expect(h2.writes).toEqual([]);
      expect(deviceCalls(m401.seen)).toEqual([]);
    } finally { await m401.close(); }
  });

  it('a scope whose profile cannot be chosen fails alone, before any sign-in; an unknown scope refuses the whole refresh', async () => {
    const h = setup();
    const m = await mockServer();
    closeServer = m.close;
    const base = { workspaceRoot: h.ws, lzId: 'aws-test', store: h.store, env: {}, home: h.home, transport, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0, onPrompt: () => {} };
    // The profile of another account for the audit scope is refused; platform still signs in.
    const out = await refreshAwsSsoScopes({ ...base, scopes: [{ scopeId: 'audit', profileName: 'plat' }, { scopeId: 'platform' }] });
    expect(out.results.map((r) => (r.ok ? 'ok' : r.code))).toEqual(['profile', 'ok']);
    expect(out.signIns).toBe(1);
    expect(deviceCalls(m.seen)).toEqual([CORP_URL]);
    await expect(refreshAwsSsoScopes({ ...base, scopes: [{ scopeId: 'platform' }, { scopeId: 'nope' }] })).rejects.toThrow(/no scope nope/);
    await expect(refreshAwsSsoScopes({ ...base, lzId: 'otc-prod', scopes: [{ scopeId: 'platform' }] })).rejects.toThrow(/not an AWS landing zone/);
    expect(deviceCalls(m.seen)).toEqual([CORP_URL]);
  });
});

describe('dueAwsSessionScopes: the scopes a refresh without a scope serves (#4618)', () => {
  it('no stored keys, an expired, unreadable or within-15-min expiry is due; a later expiry and keys without expiry are not', async () => {
    const h = setup();
    const now = new Date('2026-12-05T20:00:00Z');
    const put = async (scope: string, expiresAt?: string): Promise<void> => {
      await h.store.set(`lz:aws-test:${scope}:access-key-id`, fake('old', scope));
      await h.store.set(`lz:aws-test:${scope}:session-token`, fake('old', 'st', scope));
      if (expiresAt !== undefined) await h.store.set(`lz:aws-test:${scope}:expires-at`, expiresAt);
    };
    // platform: no keys at all -> due.
    await put('log-archive', '2026-12-05T20:10:00Z'); // within 15 min -> due
    await put('audit', '2026-12-05T22:00:00Z'); // 2 h -> not due
    expect(await dueAwsSessionScopes({ workspaceRoot: h.ws, lzId: 'aws-test', store: h.store, now })).toEqual(['platform', 'log-archive']);
    await put('audit', 'soon'); // unreadable -> due
    expect(await dueAwsSessionScopes({ workspaceRoot: h.ws, lzId: 'aws-test', store: h.store, now, among: ['audit'] })).toEqual(['audit']);
    await put('platform'); // keys without expiry -> not due (as lz list --check-expiry)
    expect(await dueAwsSessionScopes({ workspaceRoot: h.ws, lzId: 'aws-test', store: h.store, now, among: ['platform'] })).toEqual([]);
    await expect(dueAwsSessionScopes({ workspaceRoot: h.ws, lzId: 'aws-test', store: h.store, now, among: ['nope'] })).rejects.toThrow(/no scope nope/);
    await expect(dueAwsSessionScopes({ workspaceRoot: h.ws, lzId: 'otc-prod', store: h.store, now })).rejects.toThrow(/not an AWS landing zone/);
    await expect(dueAwsSessionScopes({ workspaceRoot: h.ws, lzId: 'gone', store: h.store, now })).rejects.toThrow(/not registered/);
  });
});

describe('swao lz credentials refresh <lz> [scope-ids...] (#4618, CLI)', () => {
  beforeAll(async () => { await import('../../cli.js'); }, 60_000);

  const expired = async (store: Store, scope: string, at: string): Promise<void> => {
    await store.set(`lz:aws-test:${scope}:access-key-id`, fake('old', scope));
    await store.set(`lz:aws-test:${scope}:session-token`, fake('old', 'st', scope));
    await store.set(`lz:aws-test:${scope}:expires-at`, at);
  };
  const cliDeps = (h: ReturnType<typeof setup>, out: string[], err: string[]): Record<string, unknown> & { cwd: string } =>
    ({ cwd: h.ws, store: h.store, env: {}, fetchImpl: transport, out: (l: string) => out.push(l), err: (l: string) => err.push(l), guard: { requireFeature: () => undefined } });

  it('without a scope refreshes the expired scopes of the landing zone with one sign-in per start URL and names them', async () => {
    const { lzCredentialsRefreshAction } = await import('../../cli.js');
    const h = setup();
    await expired(h.store, 'platform', '2020-01-01T00:00:00Z');
    await expired(h.store, 'log-archive', '2020-01-01T00:00:00Z');
    await expired(h.store, 'audit', '2999-01-01T00:00:00Z');
    const m = await mockServer();
    closeServer = m.close;
    const out: string[] = [];
    const err: string[] = [];
    const code = await lzCredentialsRefreshAction('aws-test', undefined, {}, cliDeps(h, out, err) as never, { home: h.home, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0, openUrl: () => true });
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(deviceCalls(m.seen)).toEqual([CORP_URL]);
    expect(out).toContain('AWS session-keys scopes of aws-test to refresh (no stored keys, expired or expiring within 15 min): platform, log-archive');
    expect(out.filter((l) => l.startsWith('AWS SSO sign-in for '))).toEqual([
      'AWS SSO sign-in for aws-test / platform, log-archive (one sign-in for 2 scopes of the same SSO start URL): open this URL in a browser and confirm the code (the code expires in 10 min):',
    ]);
    expect(out.filter((l) => l.startsWith('stored 4 credential field(s) for aws-test / '))).toHaveLength(2);
    // The summary line the TUI reads back (lz-live-flow.ts parseAwsSsoRefreshSummary pins the same literal).
    expect(out.at(-1)).toBe('AWS SSO refresh of aws-test: refreshed platform, log-archive with 1 sign-in');
    const opened = events.filter((e) => e.code === 'lz.credentials.signin_url.opened');
    expect(opened.map((e) => e.context)).toEqual([{ lz_id: 'aws-test', scope_id: 'platform', scope_ids: ['platform', 'log-archive'], outcome: 'opened', ok: true, host: 'device.sso.example' }]);
    expect(events.filter((e) => e.code === 'lz.credentials.refresh').map((e) => e.context['scope_id'])).toEqual(['platform', 'log-archive']);
    expect(await h.store.get('lz:aws-test:audit:access-key-id')).toBe(fake('old', 'audit'));
    expectNoSecret([...out, ...err, JSON.stringify(events)].join('\n'));
  });

  it('nothing due: exit 0 without any call; --profile without a scope is refused; --expired-only filters the named scopes', async () => {
    const { lzCredentialsRefreshAction } = await import('../../cli.js');
    const h = setup();
    for (const s of ['platform', 'log-archive', 'audit']) await expired(h.store, s, '2999-01-01T00:00:00Z');
    const m = await mockServer();
    closeServer = m.close;
    const seams = { home: h.home, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0 };
    const out: string[] = [];
    const err: string[] = [];
    expect(await lzCredentialsRefreshAction('aws-test', [], {}, cliDeps(h, out, err) as never, seams)).toBe(0);
    expect(out).toEqual(['no AWS session-keys scope of aws-test is expired or expires within 15 min; nothing to refresh']);
    expect(await lzCredentialsRefreshAction('aws-test', undefined, { profile: 'plat' }, cliDeps(h, out, err) as never, seams)).toBe(1);
    expect(err.at(-1)).toMatch(/name the scope too/);
    expect(m.seen).toEqual([]);

    await expired(h.store, 'log-archive', '2020-01-01T00:00:00Z');
    out.length = 0;
    expect(await lzCredentialsRefreshAction('aws-test', ['platform', 'log-archive'], { expiredOnly: true }, cliDeps(h, out, err) as never, seams)).toBe(0);
    expect(out.at(-1)).toBe('AWS SSO refresh of aws-test: refreshed log-archive with 1 sign-in');
    expect(portalCalls(m.seen)).toHaveLength(1);
  });

  it('named scopes with a failing one: exit 2, the failure line names the scope, the other is stored; --aws-profile names the first scope', async () => {
    const { lzCredentialsRefreshAction } = await import('../../cli.js');
    const h = setup();
    const m = await mockServer({ portal: { [A_LOGS]: { status: 403, body: { message: 'denied' } } } });
    closeServer = m.close;
    const out: string[] = [];
    const err: string[] = [];
    const code = await lzCredentialsRefreshAction('aws-test', ['platform', 'log-archive'], { awsProfile: 'plat' }, cliDeps(h, out, err) as never, { home: h.home, oidcBaseUrl: `${m.base}/oidc`, portalBaseUrl: `${m.base}/portal`, sleep: async () => {}, now: () => 0 });
    expect(code).toBe(2);
    expect(deviceCalls(m.seen)).toHaveLength(1);
    expect(err).toEqual(['[lz live] AWS SSO refresh of aws-test / log-archive: the AWS sign-in refused the role credentials request (HTTP 403)']);
    expect(out).toContain('  aws_profile plat stored for aws-test / platform in .swao.yml');
    expect(out.at(-1)).toBe('AWS SSO refresh of aws-test: refreshed platform with 1 sign-in; not refreshed log-archive');
    expect(await h.store.get('lz:aws-test:platform:session-token')).toBe(keysOf(A_PLATFORM).st);
    expectNoSecret([...out, ...err].join('\n'));
  });
});
