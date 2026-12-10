// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Landing zone module -- posture signals of an LZ Live run (#4643)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4643 (Design 120 section 8.5, owner decision 2026-12-07): the LZ Live
// Assessment evaluates every selected community framework like the other
// assessments, through Pass 11 over signals. This module turns the posture of
// the run into those signals, under the prefixes the frameworks already
// reference in `evidence_basis` (LZ_LIVE_POSTURE_SIGNAL_PREFIX, @swao/core):
//
//   - the 16 posture kinds, evaluated per scope with the existing evaluators
//     (evaluateLzBaseline): the parameters of the run's policy baseline when
//     one is selected (its results are reused), else LZ_LIVE_POSTURE_DEFAULTS;
//     kinds whose parameter is the client's requirement give a signal only
//     from a baseline (an empty parameter would be a vacuous pass);
//   - the scan findings: the estate checks of the LZ checks catalogue.
//
// One signal per kind or policy (and per check) for the landing zone: the
// worst status over the scopes. `unverified` gives no signal (listed under
// `not_evidenced`), so a control without evidence stays UNKNOWN. Pure and
// framework-agnostic: no framework id appears here.

import { LZ_LIVE_CHECK_SIGNAL_PREFIX, LZ_LIVE_POSTURE_SIGNAL_PREFIX, POLICY_KINDS, POLICY_KIND_CATEGORY, maskNativeIds } from '@swao/core';
import type { LzBaselineResult, LzLiveCheckStatus, LzLiveObservability, LzLiveScan, LzRegion, Policy, PolicyBaseline, PolicyKind, Signal } from '@swao/core';
import { evaluateLzBaseline } from './lz-baseline-eval.js';
import type { LzLiveCheckDefinition } from './lz-live-eval.js';

export const LZ_LIVE_SIGNALS_FILE = 'lz-live-signals.yaml';
export const LZ_LIVE_SIGNALS_SCHEMA = 'lz-live-signals/1';

/** Kinds whose parameter is the client's requirement: a signal only from a selected baseline. */
export const LZ_LIVE_POSTURE_CLIENT_KINDS: ReadonlySet<PolicyKind> = new Set<PolicyKind>(['region_residency', 'service_deny', 'service_allow_list', 'required_tags']);

/** Kinds no read-only API answers (Design 123 section 8.2a): never a signal. */
export const LZ_LIVE_POSTURE_UNOBSERVABLE_KINDS: ReadonlySet<PolicyKind> = new Set<PolicyKind>(['documented_exit']);

type DefaultPolicy = Policy & { state: 'enabled' };

function defaultPolicy<P extends Policy>(p: Omit<P, 'state' | 'default_source' | 'category'> & { kind: P['kind'] }): DefaultPolicy {
  return { ...p, state: 'enabled', category: POLICY_KIND_CATEGORY[p.kind], default_source: 'SWAO LZ live posture default (Design 120 section 8.5)' } as unknown as DefaultPolicy;
}

/**
 * Posture parameters when no policy baseline is selected (Design 120 section
 * 8.5): the values of the shipped baseline (Design 123 section 6.2), except
 * `min_key_custody` provider-managed (the fact is "encrypted"; a custody level
 * is a client requirement). The derivation names the parameters, so the
 * evaluation sees the threshold the fact was measured against.
 */
export const LZ_LIVE_POSTURE_DEFAULTS: readonly DefaultPolicy[] = [
  defaultPolicy({ id: 'POSTURE-ENC-01', kind: 'encryption_at_rest', control: 'POSTURE-ENC-01', params: { min_key_custody: 'provider-managed', applies_to: ['object_storage', 'block_storage', 'file_storage', 'postgresql', 'mysql', 'nosql_database'] } }),
  defaultPolicy({ id: 'POSTURE-ENC-02', kind: 'encryption_in_transit', control: 'POSTURE-ENC-02', params: { min_tls_version: '1.2', applies_to: ['load_balancer', 'api_gateway', 'cdn'] } }),
  defaultPolicy({ id: 'POSTURE-NET-01', kind: 'no_public_exposure', control: 'POSTURE-NET-01', params: { allow_capabilities: ['load_balancer', 'waf', 'api_gateway'] } }),
  defaultPolicy({ id: 'POSTURE-NET-02', kind: 'no_open_admin_ingress', control: 'POSTURE-NET-02', params: { ports: [22, 3389], forbidden_sources: ['0.0.0.0/0', '::/0'] } }),
  defaultPolicy({ id: 'POSTURE-NET-03', kind: 'no_open_admin_ingress', control: 'POSTURE-NET-03', params: { ports: [1433, 3306, 5432, 6379, 27017], forbidden_sources: ['0.0.0.0/0', '::/0'] } }),
  defaultPolicy({ id: 'POSTURE-IAM-01', kind: 'privileged_mfa', control: 'POSTURE-IAM-01', params: {} }),
  defaultPolicy({ id: 'POSTURE-IAM-02', kind: 'credential_age', control: 'POSTURE-IAM-02', params: { max_age_days: 90 } }),
  defaultPolicy({ id: 'POSTURE-LOG-01', kind: 'audit_trail', control: 'POSTURE-LOG-01', params: { all_regions: true } }),
  defaultPolicy({ id: 'POSTURE-LOG-02', kind: 'log_retention', control: 'POSTURE-LOG-02', params: { min_days: 180 } }),
  defaultPolicy({ id: 'POSTURE-AVL-01', kind: 'min_availability_zones', control: 'POSTURE-AVL-01', params: { min: 2 } }),
  defaultPolicy({ id: 'POSTURE-BCK-01', kind: 'backup_configured', control: 'POSTURE-BCK-01', params: { applies_to: ['vm_compute', 'block_storage', 'postgresql', 'mysql', 'nosql_database', 'file_storage'] } }),
  defaultPolicy({ id: 'POSTURE-COST-01', kind: 'budget_alerts', control: 'POSTURE-COST-01', params: { required: true } }),
];

/** One posture fact of one scope (a policy result or a catalogue check). */
interface ScopeFact {
  scope_id: string;
  status: LzLiveCheckStatus;
  observability: LzLiveObservability;
  detail: string;
}

/** A fact of the landing zone over its scopes, before it becomes a signal. */
interface Fact {
  /** Kind of the posture fact, or `check` for a catalogue check. */
  kind: PolicyKind | 'check';
  /** Policy id (baseline or default) or check id. */
  id: string;
  prefix: string;
  label: string;
  severity: 'blocker' | 'warning' | 'info';
  scopes: ScopeFact[];
}

export interface LzLiveNotEvidenced {
  kind: PolicyKind | 'check';
  id: string;
  status: 'unverified';
  scopes: Record<string, LzLiveObservability>;
}

export interface LzLivePostureSignalsInput {
  /** The evaluated scans of the run (baseline checks already merged into estate.checks). */
  scans: readonly LzLiveScan[];
  /** The run's policy baseline results (one per scope), when a baseline is selected. */
  baselineResults: readonly LzBaselineResult[];
  /** The baseline framework id, for the derivation; absent without a baseline. */
  baselineFramework?: string;
  /** Definitions of the LZ checks catalogue (severity by id); checks outside it give no signal. */
  checks: readonly LzLiveCheckDefinition[];
  /** Catalogue region facts by region id (used by the zone kind). */
  regions: ReadonlyMap<string, LzRegion>;
}

export interface LzLivePostureSignals {
  signals: Signal[];
  not_evidenced: LzLiveNotEvidenced[];
}

/** Worst first: a fail in any scope is a fail of the landing zone (Design 123 section 8.3). */
const STATUS_RANK: Readonly<Record<LzLiveCheckStatus, number>> = { fail: 4, warn: 3, unverified: 2, pass: 1, na: 0 };

function worstStatus(facts: readonly ScopeFact[]): LzLiveCheckStatus {
  return facts.reduce<LzLiveCheckStatus>((w, f) => (STATUS_RANK[f.status] > STATUS_RANK[w] ? f.status : w), 'na');
}

function signalSeverity(status: LzLiveCheckStatus, severity: Fact['severity']): NonNullable<Signal['severity']> {
  switch (status) {
    case 'pass': return 'positive';
    case 'na': return 'informational';
    case 'warn': return 'low';
    case 'unverified': return 'informational';
    case 'fail': return severity === 'blocker' ? 'high' : severity === 'warning' ? 'medium' : 'low';
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function signalOutcome(status: LzLiveCheckStatus): NonNullable<Signal['outcome']> {
  switch (status) {
    case 'pass': return 'positive';
    case 'fail':
    case 'warn': return 'negative';
    case 'na': return 'neutral';
    case 'unverified': return 'indeterminate';
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function paramsText(p: Policy): string {
  const parts = Object.entries(p.params as Record<string, unknown>).map(([k, v]) => `${k} ${Array.isArray(v) ? v.join(', ') : String(v)}`);
  return parts.length > 0 ? parts.join('; ') : 'no parameters';
}

/** Posture facts of the default kinds for one scan (the kinds the baseline does not cover). */
function defaultFacts(scan: LzLiveScan, regions: ReadonlyMap<string, LzRegion>, covered: ReadonlySet<PolicyKind>): Array<{ policy: Policy; fact: ScopeFact; severity: Fact['severity'] }> {
  const policies = LZ_LIVE_POSTURE_DEFAULTS.filter((p) => !covered.has(p.kind));
  if (policies.length === 0) return [];
  const baseline: PolicyBaseline = { schema_version: '0.1', framework: 'LZ_LIVE_POSTURE', baseline_of: 'LZ_LIVE_POSTURE', catalogue_version: '1.0.0', policies: [...policies] };
  const out = evaluateLzBaseline(scan, { framework: 'LZ_LIVE_POSTURE', baseline, sha256: 'defaults', controls: new Map(), regions, sovereigntyDecls: [] });
  return out.result.policies.map((r) => ({
    policy: policies.find((p) => p.id === r.id)!,
    fact: { scope_id: scan.meta.scope_id, status: r.estate, observability: r.observability, detail: r.detail },
    severity: r.severity,
  }));
}

/**
 * The posture signals of an LZ Live run (Design 120 section 8.5). Ids are
 * `<PREFIX>-NN` numbered per prefix from 01 (kinds in POLICY_KINDS order, then
 * checks by id); at most 99 per prefix (SIGNAL_ID_REGEX). Facts beyond that
 * are counted in `dropped`, which the caller reports.
 */
export function lzLivePostureSignals(input: LzLivePostureSignalsInput): LzLivePostureSignals & { dropped: number } {
  const facts = new Map<string, Fact>();
  const add = (key: string, base: Omit<Fact, 'scopes'>, f: ScopeFact): void => {
    const cur = facts.get(key);
    if (cur) cur.scopes.push(f);
    else facts.set(key, { ...base, scopes: [f] });
  };

  // Kinds the baseline covers with an enabled policy: its results, the client's parameters.
  const covered = new Set<PolicyKind>();
  for (const r of input.baselineResults) for (const p of r.policies) covered.add(p.kind);
  const baselineName = input.baselineFramework ?? 'policy baseline';
  for (const r of input.baselineResults) {
    if (!input.scans.some((s) => s.meta.scope_id === r.scope_id)) continue;
    for (const p of r.policies) {
      if (LZ_LIVE_POSTURE_UNOBSERVABLE_KINDS.has(p.kind)) continue;
      add(`${p.kind}|${p.id}`, { kind: p.kind, id: p.id, prefix: LZ_LIVE_POSTURE_SIGNAL_PREFIX[p.kind], label: `${p.kind} (${baselineName} policy ${p.id})`, severity: p.severity },
        { scope_id: r.scope_id, status: p.estate, observability: p.observability, detail: p.detail });
    }
  }
  for (const scan of input.scans) {
    for (const d of defaultFacts(scan, input.regions, covered)) {
      if (LZ_LIVE_POSTURE_CLIENT_KINDS.has(d.policy.kind) || LZ_LIVE_POSTURE_UNOBSERVABLE_KINDS.has(d.policy.kind)) continue;
      add(`${d.policy.kind}|${d.policy.id}`, { kind: d.policy.kind, id: d.policy.id, prefix: LZ_LIVE_POSTURE_SIGNAL_PREFIX[d.policy.kind], label: `${d.policy.kind} (posture default: ${paramsText(d.policy)})`, severity: d.severity }, d.fact);
    }
  }
  // Scan findings: the estate checks of the LZ checks catalogue (baseline policy checks are covered above).
  const defs = new Map(input.checks.map((c) => [c.id, c] as const));
  for (const scan of input.scans) {
    for (const c of scan.estate.checks) {
      const def = defs.get(c.id);
      if (!def || def.framework !== undefined) continue;
      add(`check|${c.id}`, { kind: 'check', id: c.id, prefix: LZ_LIVE_CHECK_SIGNAL_PREFIX, label: `LZ check ${c.id} ${c.title}`, severity: def.severity },
        { scope_id: scan.meta.scope_id, status: c.status, observability: c.observability ?? 'observed', detail: c.detail ?? '' });
    }
  }

  const kindOrder = (k: Fact['kind']): number => (k === 'check' ? POLICY_KINDS.length : POLICY_KINDS.indexOf(k));
  const ordered = [...facts.values()].sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind) || a.id.localeCompare(b.id));
  const counters = new Map<string, number>();
  const signals: Signal[] = [];
  const notEvidenced: LzLiveNotEvidenced[] = [];
  let dropped = 0;
  for (const f of ordered) {
    const status = worstStatus(f.scopes);
    if (status === 'unverified') {
      notEvidenced.push({ kind: f.kind, id: f.id, status: 'unverified', scopes: Object.fromEntries(f.scopes.map((s) => [s.scope_id, s.observability])) });
      continue;
    }
    const n = (counters.get(f.prefix) ?? 0) + 1;
    if (n > 99) { dropped += 1; continue; }
    counters.set(f.prefix, n);
    const perScope = f.scopes.map((s) => `${s.status} in scope ${s.scope_id} (${s.observability})${s.detail ? `: ${s.detail}` : ''}`).join('; ');
    const catalogueOnly = f.scopes.every((s) => s.observability === 'catalogue');
    signals.push({
      id: `${f.prefix}-${String(n).padStart(2, '0')}`,
      source: 'static_analysis',
      category: 'infrastructure_platform',
      severity: signalSeverity(status, f.severity),
      outcome: signalOutcome(status),
      assessor: 'rule_engine',
      confidence: catalogueOnly ? 'medium' : 'high',
      derivation: maskNativeIds(`LZ live posture ${f.label}: ${status} for the landing zone; ${perScope}`).slice(0, 900),
      evidence: f.scopes.map((s) => `lz-live:${s.scope_id}:${f.id}`),
    });
  }
  return { signals, not_evidenced: notEvidenced, dropped };
}
