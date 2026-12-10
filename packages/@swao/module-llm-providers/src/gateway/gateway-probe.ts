// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  LLM providers module -- doctor probe contribution (#1402, #1410)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// Host-injected into @swao/module-health-check (sibling modules must not
// import each other; same mediation pattern as the audit-ingestion probe).
// Message uses the bracketed-state prefix convention ([PASS]/[WARNING]) that
// the health-check formatter maps onto aligned status tokens.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import type { ProbeContribution } from '@swao/core';
import { CredentialStore } from '@swao/core';
import { getConnector, listConnectors, outdatedWorkspaceConnectors, resolveBundledConnectorsDir, seedStatusText } from './connector-loader.js';
import { createProviderFromConnector, resolveCredential } from './resolve.js';
import type { LoadedConnector } from './connector-loader.js';
import { withLlmAttemptLimit, withLlmCaller } from '../llm-request.js';
import { resolveModelAlias } from './alias-resolver.js';
import { scaffoldWorkspaceGateway } from './scaffold.js';

export interface GatewayProbeContribution {
  // #2897: null = credential not loaded (skip live ping; run session setup first).
  ok: boolean | null;
  message: string;
}

/** Host-injectable ProbeContribution wrapper (#1402). */
export const llmGatewayProbeContribution: ProbeContribution = {
  id: 'llm-gateway',
  name: 'LLM gateway',
  run: async ({ workspacePath }) => buildLlmGatewayProbe(workspacePath),
};

// #1410 / #2751: hard ceiling for the live ping. 35 s covers the open-llm-provider
// MAX_RETRIES=3 back-off schedule (3 s + 6 s + 12 s = 21 s sleep + fetch latency)
// so the timeout never fires mid-retry for transient 503 responses. The previous
// 20 s ceiling fired during the third retry sleep, losing the HTTP 503 status from
// the thrown error and producing the misleading "endpoint unreachable" message.
const PING_TIMEOUT_MS = 35_000;
const PING_MAX_ATTEMPTS = 4;
const PING_PROMPT = 'SWAO connectivity check. Reply with the single word: OK';

interface ActiveConnectorSpec {
  connector: string;
  model?: string;
  label: string;
}

/** Read all configured LLM connectors from the workspace .swao.yml:
 *  primary, secondary, and any unique leg connectors (#1814). Env-var
 *  override wins and returns a single entry (spawned child context). */
function readAllActiveConnectors(workspaceRoot?: string | null): ActiveConnectorSpec[] {
  const envConnector = process.env['SWAO_LLM_CONNECTOR'];
  if (envConnector) {
    return [{ connector: envConnector, model: process.env['SWAO_LLM_MODEL'], label: 'env' }];
  }
  if (!workspaceRoot) return [];
  try {
    const raw = loadYaml(readFileSync(join(workspaceRoot, '.swao.yml'), 'utf-8')) as Record<string, unknown> | null;
    const providers = raw?.['providers'] as Record<string, unknown> | undefined;
    const llm = providers?.['llm'] as Record<string, unknown> | undefined;
    const results: ActiveConnectorSpec[] = [];
    const seen = new Set<string>();

    const push = (slot: Record<string, unknown> | undefined, label: string) => {
      const connector = typeof slot?.['connector'] === 'string' ? slot['connector'] : undefined;
      const model = typeof slot?.['model'] === 'string' ? slot['model'] : undefined;
      if (!connector) return;
      const key = `${connector}::${model ?? ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      results.push({ connector, model, label });
    };

    push(llm?.['primary'] as Record<string, unknown> | undefined, 'primary');
    push(llm?.['secondary'] as Record<string, unknown> | undefined, 'secondary');

    const legs = raw?.['llm_assessment'] as Record<string, unknown> | undefined;
    const legList = legs?.['legs'] as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(legList)) {
      legList.forEach((leg, i) => push(leg, `leg[${i}]`));
    }

    return results;
  } catch {
    return [];
  }
}

/** Map a raw driver error onto an actionable operator hint. Never echoes
 *  credential values; only the credential KEY name may appear. */
export function classifyPingFailure(rawMessage: string, opts: { credentialKey?: string; model: string; baseUrl?: string }): string {
  // #4572: status codes are matched as whole numbers in the message with every
  // URL removed. The auth failure message names the completions URL, and a port
  // such as 14049 made a 401 read as a 404 (model rejected).
  const msg = rawMessage.split(' ').map((t) => (t.includes('://') ? '<url>' : t)).join(' ').toLowerCase();
  const status = (code: number): boolean => new RegExp(`(^|[^0-9])${code}([^0-9]|$)`).test(msg);
  const keyHint = opts.credentialKey ? ` (credential key: ${opts.credentialKey})` : '';

  // AWS SDK semantic exception names (#2160): checked before generic HTTP patterns
  // because AWS throws named exceptions, not HTTP status codes.
  if (/AccessDeniedException|UnrecognizedClientException/i.test(rawMessage)) {
    return 'AWS credentials rejected; check AWS_PROFILE, aws sso login, or IAM bedrock:InvokeModel permission';
  }
  if (/ValidationException|ResourceNotFoundException/i.test(rawMessage)) {
    return `model '${opts.model}' not valid for this region; check the model id and active_env in bedrock.yaml`;
  }
  if (/ModelNotReadyException/i.test(rawMessage)) {
    return `model '${opts.model}' not enabled; request access in the AWS Bedrock Console for your region`;
  }
  if (/ThrottlingException/i.test(rawMessage)) {
    return `AWS throttling; retries exhausted; check quota or request limit increase in Bedrock Console`;
  }

  // #2751: 503 classified before the generic timeout check. 503 appears in the
  // LlmConnectivityError message when all retries exhaust on a transient HTTP error.
  if (status(503) || msg.includes('service unavailable')) {
    return 'endpoint returned HTTP 503 Service Unavailable; model may be loading, under maintenance, or overloaded; retry in a few minutes or check with the platform team';
  }
  if (status(402) || msg.includes('payment required') || msg.includes('insufficient credits')) {
    return `platform reports no credits (HTTP 402); add prepaid credits on the provider account${keyHint}`;
  }
  // Check 404 before auth keywords: an OpenRouter 404 "No endpoints found" response
  // can contain "authentication" in its body, causing misclassification (#1816).
  if (status(404) || msg.includes('no endpoints found') || (msg.includes('model') && (msg.includes('not found') || msg.includes('invalid') || msg.includes('unknown')))) {
    return `model '${opts.model}' rejected by the platform; check the model id`;
  }
  if (status(401) || status(403) || msg.includes('unauthorized') || msg.includes('invalid api key') || msg.includes('authentication')) {
    // #2897: ADFS/JWT token expiry -- distinct from a wrong key; re-login is the fix.
    const lc = rawMessage.toLowerCase();
    if (/jwt is expired|token is expired|jwt expired/i.test(rawMessage) ||
        (lc.includes('access token') && lc.includes('expired'))) {
      return `authentication token expired (JWT); re-run 'swao session setup' to refresh the ADFS token${keyHint}`;
    }
    // #2410: detect endpoint/key mismatch -- OpenRouter key used against api.openai.com is the
    // most common operator error (sk-or-v1* keys must go to openrouter.ai, not openai.com).
    if (opts.baseUrl && /openai\.com/i.test(opts.baseUrl) && opts.credentialKey) {
      return `authentication failed; endpoint is api.openai.com but the credential key may be an OpenRouter key. If you have an OpenRouter key (sk-or-v1*), set base_url to https://openrouter.ai/api/v1 in the connector${keyHint}`;
    }
    return `authentication failed; API key missing, wrong, or revoked${keyHint}`;
  }
  // #2894 Part A: TLS cert errors fail fast (< 2 s); surface before the generic
  // timeout/unreachable check so operators see the real cause, not "35 s timeout".
  if (/ERR_TLS_|UNABLE_TO_VERIFY_LEAF_SIGNATURE|CERT_HAS_EXPIRED|DEPTH_ZERO_SELF_SIGNED|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_GET_ISSUER_CERT/i.test(rawMessage)) {
    return `TLS certificate error; endpoint reachable but cert not trusted by Node.js. ` +
      `Fix: set NODE_EXTRA_CA_CERTS=<ca-bundle.pem>, or set tls.reject_unauthorized: false in the connector YAML${keyHint}`;
  }
  if (msg.includes('timed out') || msg.includes('timeout')) {
    return `no response within ${PING_TIMEOUT_MS / 1000}s; endpoint unreachable or overloaded`;
  }
  if (msg.includes('econnrefused') || msg.includes('enotfound') || msg.includes('fetch failed') || msg.includes('econnreset')) {
    return 'endpoint unreachable; check base_url, network, or proxy settings';
  }
  return rawMessage.slice(0, 160);
}

/**
 * #4114: a connector whose credential is a session token with a TTL (an ADFS or
 * SSO token from `auth.token_command`, or a token whose lifetime is declared by
 * `auth.token_ttl_s`). Only these keep the "stored token may be expired" rule;
 * any other credential is a static API key.
 */
export function isSessionTokenConnector(auth: { token_command?: string; token_ttl_s?: number } | undefined): boolean {
  return !!auth && (!!auth.token_command || typeof auth.token_ttl_s === 'number');
}

/** #4114: the vault entry for a credential key, or undefined. The value is never logged. */
function readVaultKey(credentialKey: string): string | undefined {
  try {
    const store = new CredentialStore().loadSync();
    return (credentialKey in store && store[credentialKey]) || undefined;
  } catch {
    return undefined; // vault unavailable
  }
}

/** #1410: live connectivity ping of the ACTIVE connector. Sends a minimal
 *  prompt through the real driver (negligible token cost) so bad keys,
 *  missing credits, wrong model ids, and dead endpoints surface in the
 *  health check instead of mid-assessment. */
async function pingActiveConnector(
  workspaceRoot: string | null | undefined,
  active: { connector: string; model?: string },
): Promise<GatewayProbeContribution> {
  const loaded = getConnector(active.connector, { workspaceRoot: workspaceRoot ?? undefined, seedIfEmpty: true });
  if (!loaded) {
    const available = listConnectors({ workspaceRoot: workspaceRoot ?? undefined, seedIfEmpty: true })
      .connectors.map(c => c.file.connector.id);
    return {
      ok: false,
      message: `[WARNING] active connector '${active.connector}' not found; available: ${available.join(', ') || '(none)'}`,
    };
  }
  const auth = loaded.file.connector.auth;
  const credentialKey = auth?.credential_key;
  const envVar = auth?.env_var;

  // #2897: env var = live session token; vault = may be expired (ADFS 60-min TTL).
  // #4114: that rule holds for session-token connectors only. A static API key in
  // the vault (the wizard pings with it) is used for the live ping, the same
  // env -> vault order as the provider (resolve.ts resolveCredential).
  // Resolve ~-prefix model aliases before pinging (#1817).
  let apiKey: string | undefined;
  if (envVar) {
    // Env-var-configured connectors: check env var first (#2901 order).
    apiKey = process.env[envVar] || undefined;
    if (!apiKey) {
      const vaultKey = credentialKey ? readVaultKey(credentialKey) : undefined;
      if (isSessionTokenConnector(auth)) {
        // Session token: a stored vault token is likely stale (ADFS TTL). Return
        // ok: null so the operator gets a clear "run session-setup" hint rather
        // than a misleading 401 that looks like a wrong key.
        const vaultHint = vaultKey
          ? ` The credential vault holds a stored token that may be expired (session token TTL${auth?.token_ttl_s ? ` ${Math.round(auth.token_ttl_s / 60)} min` : ''}).`
          : '';
        return {
          ok: null,
          message: `[N/A] ${envVar} not set in this terminal; live ping skipped.${vaultHint} Re-run 'swao session setup' to refresh the token, then run health-check again.`,
        };
      }
      if (!vaultKey) {
        return {
          ok: null,
          message: credentialKey
            ? `[N/A] ${envVar} not set in this terminal and credential '${credentialKey}' not in the credential vault; live ping skipped. Store the API key via Credentials (swao setup), then run health-check again.`
            : `[N/A] ${envVar} not set in this terminal; live ping skipped. Set the API key, then run health-check again.`,
        };
      }
      // Static API key from the vault: ping with it (the provider resolves the
      // same vault entry when the env var is absent).
      apiKey = vaultKey;
    }
  } else if (credentialKey) {
    // Vault-only connector (static API key; no env_var configured).
    try {
      const store = new CredentialStore().loadSync();
      apiKey = store[credentialKey] || undefined;
    } catch { /* store unavailable */ }
    if (!apiKey) {
      return {
        ok: null,
        message: `[N/A] credential '${credentialKey}' not loaded; run 'swao session setup' to load the API key before the live ping`,
      };
    }
  }
  const activeModel = active.model
    ? await resolveModelAlias(active.model, loaded.file.connector, apiKey)
    : active.model;
  let model = activeModel ?? '';
  try {
    const resolved = createProviderFromConnector(loaded, { model: activeModel });
    model = resolved.provider.model;
    const started = Date.now();
    await Promise.race([
      // #3284: assessment calls make 6 attempts; the ping keeps 4 so its
      // back-off (3 + 6 + 12 s) stays inside PING_TIMEOUT_MS and the real
      // failure cause is reported instead of the ceiling.
      // #4270: the ping's provider.llm.* lines name their caller.
      withLlmCaller({ caller: 'health-check.llm_gateway.ping' }, () => withLlmAttemptLimit(PING_MAX_ATTEMPTS, () => resolved.provider.complete(PING_PROMPT))),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`live ping timed out after ${PING_TIMEOUT_MS}ms`)), PING_TIMEOUT_MS).unref?.(),
      ),
    ]);
    const ms = Date.now() - started;
    const windowNote = loaded.file.connector.context_window_k
      ? `, ctx_window ${loaded.file.connector.context_window_k}K`
      : '';
    return {
      ok: true,
      message: `[PASS] live ping OK; connector '${active.connector}', model '${model}'${windowNote}, ${ms} ms round trip`,
    };
  } catch (err) {
    // #2894 Part A: Node.js fetch() wraps TLS errors as TypeError("fetch failed") with
    // err.cause carrying the TLS error code. Build the raw message to include the cause
    // so classifyPingFailure can match TLS patterns rather than the generic "fetch failed".
    let raw = err instanceof Error ? err.message : String(err);
    if (err instanceof Error && err.cause instanceof Error) {
      const causeCode = (err.cause as { code?: string }).code;
      if (causeCode) raw = `${raw}: ${causeCode} (${err.cause.message})`;
    }
    // #2944 debug: include raw error string when SWAO_DEBUG_GATEWAY=1 to surface
    // the actual network error code (EPROTO, ECONNREFUSED, ERR_TLS_*, etc.)
    const classified = classifyPingFailure(raw, { credentialKey, model: model || active.model || '(connector default)' });
    const debugSuffix = process.env['SWAO_DEBUG_GATEWAY'] ? ` [debug raw: ${raw.slice(0, 400)}]` : '';
    return {
      ok: false,
      message: `[WARNING] connector '${active.connector}' live ping FAILED: ${classified}${debugSuffix}`,
    };
  }
}

/** #4500: the outcome of a test call of one chosen model (the Setup LLM step). */
export type ConnectorModelCheck =
  | { status: 'ok'; model: string; ms: number }
  /** No test call: no stored key yet (first Setup: the Credentials step tests it), a session token or AWS chain, or turned off. */
  | { status: 'skipped'; reason: 'no-key' | 'session-token' | 'bedrock' | 'off' }
  /** rejected: the platform does not serve the model (HTTP 404 class); the picker offers another choice. */
  | { status: 'fail'; model: string; message: string; rejected: boolean };

/** #4500: the test call times out after this long (3 attempts, 3 + 6 s back-off). */
const CHECK_TIMEOUT_MS = 20_000;
const CHECK_MAX_ATTEMPTS = 3;

/**
 * #4500 (Design 090 section 7.4): one test call of a chosen model, with the
 * same alias resolution (resolveModelAlias) and provider as the Health Check
 * llm_gateway ping above, so a model the Health Check would reject is caught
 * before Setup writes it. Never throws. SWAO_LLM_MODEL_CHECK=off skips it (the
 * swao test setup sets it, so no test reaches a platform).
 */
export async function checkConnectorModel(loaded: LoadedConnector, model: string): Promise<ConnectorModelCheck> {
  if (process.env['SWAO_LLM_MODEL_CHECK'] === 'off') return { status: 'skipped', reason: 'off' };
  const c = loaded.file.connector;
  if (c.protocol === 'bedrock') return { status: 'skipped', reason: 'bedrock' };
  if (isSessionTokenConnector(c.auth)) return { status: 'skipped', reason: 'session-token' };
  const needsKey = !!(c.auth.credential_key || c.auth.env_var);
  const apiKey = needsKey ? resolveCredential(c) : undefined;
  if (needsKey && !apiKey) return { status: 'skipped', reason: 'no-key' };
  let resolvedModel = model;
  try {
    resolvedModel = await resolveModelAlias(model, c, apiKey);
    const resolved = createProviderFromConnector(loaded, { model: resolvedModel });
    const started = Date.now();
    await Promise.race([
      withLlmCaller({ caller: 'setup.llm.model-check' }, () => withLlmAttemptLimit(CHECK_MAX_ATTEMPTS, () => resolved.provider.complete(PING_PROMPT))),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`test call timed out after ${CHECK_TIMEOUT_MS}ms`)), CHECK_TIMEOUT_MS).unref?.()),
    ]);
    return { status: 'ok', model: resolvedModel, ms: Date.now() - started };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const message = classifyPingFailure(raw, { credentialKey: c.auth.credential_key, model: resolvedModel, baseUrl: c.base_url });
    return { status: 'fail', model: resolvedModel, message, rejected: /rejected by the platform|not valid for this region/.test(message) };
  }
}

/**
 * #4491: the llm_gateway probe, plus a warning when a workspace connector file is
 * an unedited seed older than the packaged one (stale prices and models). A
 * passing probe then reads WARN ([WARNING], ok null: never a failure).
 */
export async function buildLlmGatewayProbe(workspaceRoot?: string | null): Promise<GatewayProbeContribution> {
  const result = await buildLlmGatewayProbeCore(workspaceRoot);
  if (!workspaceRoot || !existsSync(join(workspaceRoot, '.swao.yml'))) return result;
  let outdated: string[] = [];
  try { outdated = outdatedWorkspaceConnectors(workspaceRoot).filter((x) => x.status === 'outdated').map((x) => seedStatusText(x)); } catch { /* best-effort */ }
  if (outdated.length === 0) return result;
  const note = outdated.join('; ');
  if (result.ok === true) {
    const body = result.message.startsWith('[PASS] ') ? result.message.slice('[PASS] '.length) : result.message;
    return { ok: null, message: `[WARNING] ${body}; ${note}` };
  }
  return { ...result, message: `${result.message}; ${note}` };
}

async function buildLlmGatewayProbeCore(workspaceRoot?: string | null): Promise<GatewayProbeContribution> {
  // #3388: only a real workspace (a `.swao.yml` present) is scaffolded or seeded.
  // health-check resolves workspaceRoot from `process.cwd()` when no `--workspace`
  // is given, so without this guard a run from any directory would write
  // wsp/inputs/llm-gateway/ there (both the scaffold below and the seedIfEmpty
  // self-heal in listConnectors). A non-workspace directory is read-only here.
  const isRealWorkspace = !!workspaceRoot && existsSync(join(workspaceRoot, '.swao.yml'));
  // #2953: on pre-Design-090 workspaces, wsp/inputs/llm-gateway/ is not seeded
  // automatically. Scaffold the directory (README + template) on health-check so
  // subsequent `swao assess` commands can discover workspace connector files.
  if (isRealWorkspace && workspaceRoot) {
    const gatewayDir = join(workspaceRoot, 'wsp', 'inputs', 'llm-gateway');
    if (!existsSync(gatewayDir)) {
      scaffoldWorkspaceGateway(workspaceRoot);
    }
  }
  const { connectors, warnings } = listConnectors({ workspaceRoot: workspaceRoot ?? undefined, seedIfEmpty: isRealWorkspace });
  const bundled = connectors.filter(c => c.origin === 'bundled').length;
  const workspace = connectors.length - bundled;

  if (connectors.length === 0) {
    // #4292: outside a workspace no connector is read (Design 112 D-3: connectors live in the
    // workspace wsp/inputs/llm-gateway/ only); that is info, not a missing build artefact.
    if (!isRealWorkspace) {
      return {
        ok: null,
        message: '[N/A] not a workspace: connectors are seeded by setup into wsp/inputs/llm-gateway/; run health-check in a workspace or pass --workspace',
      };
    }
    // #4292: the build-artefact message only when the packaged seeds are really absent.
    if (resolveBundledConnectorsDir() === null) {
      return {
        ok: false,
        message: '[WARNING] no LLM-Gateway connectors discovered; bundled seeds missing from the build (dist/_llm-gateway)',
      };
    }
    return {
      ok: false,
      message: '[WARNING] no LLM-Gateway connectors in wsp/inputs/llm-gateway/ and none could be seeded; run swao setup or copy a connector YAML into wsp/inputs/llm-gateway/',
    };
  }
  if (warnings.length > 0) {
    const first = warnings[0] ?? '';
    return {
      ok: false,
      message: `[WARNING] ${connectors.length} connector(s) valid (${bundled} bundled, ${workspace} workspace); ` +
        `${warnings.length} file(s) skipped; ${first.slice(0, 120)}`,
    };
  }

  // #1410 / #1814: when connectors are ACTIVE (workspace .swao.yml or env),
  // verify all of them (primary + secondary + leg connectors) end to end.
  // Discovery alone said OK while the platform behind the connector was
  // unusable; and probing only primary missed broken secondary/leg keys.
  const activeSpecs = readAllActiveConnectors(workspaceRoot);
  if (activeSpecs.length > 0) {
    // #4461 (owner dev10: 3 live pings, 12.1 s): the connectors are pinged at
    // the same time; the models of one connector stay in turn (one credential,
    // one token refresh). The result order is the order of activeSpecs.
    const pings = new Array<GatewayProbeContribution>(activeSpecs.length);
    const byConnector = new Map<string, number[]>();
    activeSpecs.forEach((s, i) => byConnector.set(s.connector, [...(byConnector.get(s.connector) ?? []), i]));
    await Promise.all([...byConnector.values()].map(async (indexes) => {
      for (const i of indexes) {
        const spec = activeSpecs[i]!;
        pings[i] = await pingActiveConnector(workspaceRoot, { connector: spec.connector, model: spec.model });
      }
    }));
    const results: Array<{ label: string; ping: GatewayProbeContribution }> = activeSpecs.map((spec, i) => ({ label: spec.label, ping: pings[i]! }));
    // #2897: ok === false = hard failure; ok === null = credential not loaded (SKIP).
    const failed = results.filter(r => r.ping.ok === false);
    const skipped = results.filter(r => r.ping.ok === null);
    if (failed.length === 0) {
      if (skipped.length === 0) {
        // All connectors passed.
        const primaryMsg = results[0]!.ping.message;
        const suffix = results.length > 1
          ? ` (${results.length} connectors checked: ${results.map(r => r.label).join(', ')})`
          : '';
        return {
          ok: true,
          message: `${primaryMsg}${suffix}; ${connectors.length} connector(s) discovered (${bundled} bundled, ${workspace} workspace)`,
        };
      }
      // Some credentials not loaded -- no hard failure but live ping was skipped.
      const primaryResult = results.find(r => r.label === 'primary') ?? results[0]!;
      if (primaryResult.ping.ok === null) {
        return {
          ok: null,
          message: `${primaryResult.ping.message}; ${connectors.length} connector(s) discovered (${bundled} bundled, ${workspace} workspace)`,
        };
      }
      // Primary passed; secondary/leg credential(s) not loaded -- informational only.
      const primaryMsg = primaryResult.ping.message;
      const suffix = results.length > 1
        ? ` (${results.length} connectors checked: ${results.map(r => r.label).join(', ')})`
        : '';
      return {
        ok: true,
        message: `${primaryMsg}${suffix}; ${skipped.length} secondary/leg credential(s) not loaded; run 'swao session setup'; ` +
          `${connectors.length} connector(s) discovered (${bundled} bundled, ${workspace} workspace)`,
      };
    }

    // #2392: a secondary or leg connector probe failure must NOT be reported as
    // a gateway-level failure when the primary connector is healthy.
    // Only the primary connector's reachability determines ok/fail for the
    // gateway category; secondary/leg failures are warnings included in the
    // message so operators can see them but assessments are not blocked.
    const primaryResult = results.find(r => r.label === 'primary');
    const primaryPassed = primaryResult?.ping.ok === true;
    if (primaryPassed) {
      const primaryMsg = primaryResult!.ping.message;
      const suffix = results.length > 1
        ? ` (${results.length} connectors checked: ${results.map(r => r.label).join(', ')})`
        : '';
      const warnNote = failed.map(r => `${r.label}: ${classifyPingFailure(r.ping.message, { model: r.label })}`).join('; ');
      return {
        ok: true,
        message: `${primaryMsg}${suffix}; ${connectors.length} connector(s) discovered (${bundled} bundled, ${workspace} workspace)` +
          `; ${failed.length} secondary/leg probe warning(s): ${warnNote}`,
      };
    }

    // #1837: primary failed (or env-only context) -- include both pass/fail in message.
    const passing = results.filter(r => r.ping.ok).map(r => r.label);
    const first = failed[0]!;
    const passingNote = passing.length > 0 ? ` (${passing.join(', ')}: OK)` : '';
    const moreNote = failed.length > 1 ? `; ${failed.length - 1} more connector(s) also failed` : '';
    return {
      ok: false,
      message: `${first.ping.message} [${first.label}]${passingNote}${moreNote}`,
    };
  }

  // #3375 (ADR-0069): no LLM configured at all is a warning, not a pass. ok
  // stays null so it never counts as a failed probe; the [WARNING] prefix
  // renders as WARN. A legacy provider slot without connector: stays a pass.
  if (!hasLegacyLlmSlot(workspaceRoot)) {
    return {
      ok: null,
      message: `[WARNING] no LLM configured; LLM passes will be skipped (${connectors.length} connector(s) discovered: ` +
        `${bundled} bundled, ${workspace} workspace)`,
    };
  }
  return {
    ok: true,
    message: `[PASS] ${connectors.length} connector(s) discovered (${bundled} bundled, ${workspace} workspace); ` +
      'all files schema-valid (no active connector; discovery-only)',
  };
}

/** #3375: a providers.llm.primary/secondary slot that names a provider or model without a gateway connector. */
function hasLegacyLlmSlot(workspaceRoot?: string | null): boolean {
  if (!workspaceRoot) return false;
  try {
    const raw = loadYaml(readFileSync(join(workspaceRoot, '.swao.yml'), 'utf-8')) as Record<string, unknown> | null;
    const llm = (raw?.['providers'] as Record<string, unknown> | undefined)?.['llm'] as Record<string, unknown> | undefined;
    return ['primary', 'secondary'].some((k) => {
      const slot = llm?.[k] as Record<string, unknown> | undefined;
      return typeof slot?.['provider'] === 'string' || typeof slot?.['model'] === 'string';
    });
  } catch {
    return false;
  }
}
