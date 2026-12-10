// #4643 (Design 120 section 8.5): the LZ live run turns its posture into
// signals under the evidence_basis prefixes (lz-live-signals.yaml) and hands
// them to the host's Pass 11 (injected evaluateCompliance), which writes
// lz-live-compliance.yaml. The evaluator here is a fake: Pass 11 itself is
// tested in module-framework (compliance-lz-live.test.ts). OTC mock, synthetic
// fixtures only; no framework is singled out in product code.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as yamlLoad } from 'js-yaml';
import { CredentialStore, LZ_LIVE_POSTURE_SIGNAL_PREFIX, LzLiveScanSchema, SignalSchema, SIGNAL_ID_REGEX, POLICY_KINDS } from '@swao/core';
import type { LzLiveScan, PassResult } from '@swao/core';
import { runLzLiveAssessment } from '../assess.js';
import { registerBuiltInLiveLzDrivers, UNVERIFIED_DRIVERS_ENV } from '../builtin.js';
import { unregisterLiveLzDriver } from '../registry.js';
import { READONLY_ROLE, makeOtcMock } from '../otc/__tests__/otc-mock.js';
import { lzLivePostureSignals, LZ_LIVE_POSTURE_CLIENT_KINDS, LZ_LIVE_POSTURE_DEFAULTS } from '../../evaluate/lz-live-posture-signals.js';
import { mergeLzOrganisationalVerdicts } from '../../evaluate/lz-live-compliance.js';
import type { LzLiveComplianceInput } from '../../evaluate/lz-live-compliance.js';

const FRAMEWORKS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'community-frameworks', 'frameworks');
const tmp: string[] = [];
function tempDir(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  tmp.push(d);
  return d;
}
beforeEach(() => { unregisterLiveLzDriver(); registerBuiltInLiveLzDrivers({ [UNVERIFIED_DRIVERS_ENV]: 'otc' }); });
afterEach(() => {
  unregisterLiveLzDriver();
  for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Framework id of a bundled framework folder (framework-meta.yaml). */
function frameworkId(folder: string): string {
  const meta = yamlLoad(readFileSync(join(FRAMEWORKS, folder, 'framework-meta.yaml'), 'utf-8')) as { framework: { id: string } };
  return meta.framework.id;
}

async function harness(folders: readonly string[]): Promise<{ ws: string; store: CredentialStore }> {
  const ws = tempDir('swao-lzl-comp-');
  writeFileSync(join(ws, '.swao.yml'), ['name: demo', 'framework_context:', '  sector: public', 'landing_zones:', '  - id: otc-test', '    provider: otc', '    scopes:', '      - id: platform', '        kind: platform', '        auth: iam-password-token', '        regions: [eu-de, eu-nl]', ''].join('\n'));
  for (const f of folders) cpSync(join(FRAMEWORKS, f), join(ws, 'wsp', 'inputs', 'catalogs', 'community', f), { recursive: true });
  const store = new CredentialStore(tempDir('swao-lzl-comp-vault-'));
  await store.set('lz:otc-test:platform:username', 'mock-user');
  await store.set('lz:otc-test:platform:password', 'mock-pass-value');
  await store.set('lz:otc-test:platform:domain', 'MOCK-DOMAIN');
  return { ws, store };
}

/** A fake Pass 11: one regime per framework, every control UNKNOWN, recording its input. */
function fakeEvaluator(calls: LzLiveComplianceInput[]) {
  return async (input: LzLiveComplianceInput): Promise<{ result: PassResult; llm: { calls: number; tokens_in: number; tokens_out: number; cost_usd: number; model: string } }> => {
    calls.push(input);
    return {
      result: {
        pass: { id: 11, name: 'compliance_evaluation', signal_prefix: 'COMP', status: 'complete', iter: 1, assessed_at: input.assessedAt },
        signals: [],
        assessment: { regimes: input.frameworks.map((id) => ({ id, name: id, version: '1', status: 'insufficient_evidence', controls: [{ id: `${id}-C1`, outcome: 'UNKNOWN', status: 'UNKNOWN', rationale: 'r', signal_refs: [], evidence_ids: [], assessor: 'llm' }] })), regimes_evaluated: input.frameworks.length, controls_total: input.frameworks.length },
      },
      llm: { calls: 2, tokens_in: 1000, tokens_out: 200, cost_usd: 0.01, model: 'mock-model' },
    };
  };
}

// Two bundled community frameworks without a policy baseline (any two do; the product code names none).
const TWO = ['dora', 'nis2'] as const;

describe('LZ live compliance from posture signals (#4643)', () => {
  it('writes posture signals under the table prefixes, passes every selected framework to the evaluator and writes its result', async () => {
    const { ws, store } = await harness(TWO);
    const ids = TWO.map(frameworkId);
    const calls: LzLiveComplianceInput[] = [];
    const lines: string[] = [];
    const out = await runLzLiveAssessment({
      workspaceRoot: ws, lzId: 'otc-test', frameworks: ids.join(','), checks: [], store, env: {},
      fetchImpl: makeOtcMock({ roles: [READONLY_ROLE] }).fetch, now: () => new Date('2026-12-07T10:00:00Z'), progress: (l) => lines.push(l),
      evaluateCompliance: fakeEvaluator(calls),
    });
    expect(out.status).toBe('complete');
    const file = yamlLoad(readFileSync(join(out.runDir, 'lz-live-signals.yaml'), 'utf-8')) as { schema: string; lz_id: string; signals: unknown[]; not_evidenced: Array<{ status: string }> };
    expect(file).toMatchObject({ schema: 'lz-live-signals/1', lz_id: 'otc-test' });
    const signals = file.signals.map((s) => SignalSchema.parse(s));
    expect(signals.length).toBeGreaterThan(0);
    const allowed = new Set(Object.values(LZ_LIVE_POSTURE_SIGNAL_PREFIX));
    for (const s of signals) {
      expect(s.id).toMatch(SIGNAL_ID_REGEX);
      expect(s.id.endsWith('-00')).toBe(false);
      expect(allowed.has(s.id.split('-')[0] as never)).toBe(true);
      expect(s.outcome).not.toBe('indeterminate');
      expect(s.assessor).toBe('rule_engine');
      // No file path: a posture signal is never organisational document evidence.
      for (const e of s.evidence) expect(e).toMatch(/^lz-live:platform:[A-Za-z0-9_-]+$/);
    }
    // Without a baseline the client-parameter kinds give no signal.
    for (const k of LZ_LIVE_POSTURE_CLIENT_KINDS) expect(signals.some((s) => s.derivation.includes(`posture ${k} `))).toBe(false);
    for (const n of file.not_evidenced) expect(n.status).toBe('unverified');
    // The evaluator gets every selected framework, the same signals and the workspace framework_context.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.frameworks).toEqual(ids);
    expect(calls[0]!.signals).toEqual(signals);
    expect(calls[0]!.frameworkContext).toEqual({ sector: 'public' });
    expect(calls[0]!.baselineDecisions).toBeUndefined();
    expect(calls[0]!.lzDir).toBe(join(ws, 'landing-zones', 'otc-test'));
    const compliance = yamlLoad(readFileSync(join(out.runDir, 'lz-live-compliance.yaml'), 'utf-8')) as PassResult;
    expect(compliance.pass).toMatchObject({ id: 11, name: 'compliance_evaluation' });
    expect(compliance.assessment).toMatchObject({ lz_id: 'otc-test', run_id: out.runId, organisational_merged: 0 });
    expect((compliance.assessment['regimes'] as Array<{ id: string }>).map((r) => r.id)).toEqual(ids);
    const manifest = JSON.parse(readFileSync(join(out.runDir, 'manifest.json'), 'utf-8')) as { compliance: Record<string, unknown> };
    expect(manifest.compliance).toMatchObject({ file: 'lz-live-compliance.yaml', signals_file: 'lz-live-signals.yaml', signals: signals.length, frameworks: ids.map((id) => ({ id, unknown: 1 })), llm: { calls: 2, cost_usd: 0.01 } });
    expect(lines.some((l) => l.startsWith(`compliance ${ids[0]}:`))).toBe(true);
  }, 30_000);

  it('with a policy baseline: its policy results become signals and its controls get rule decisions from this run (estate only)', async () => {
    const { ws, store } = await harness(['client-lz-policy-baseline', TWO[0]]);
    const baselineId = frameworkId('client-lz-policy-baseline');
    const calls: LzLiveComplianceInput[] = [];
    const out = await runLzLiveAssessment({
      workspaceRoot: ws, lzId: 'otc-test', frameworks: `${baselineId},${frameworkId(TWO[0])}`, checks: [], store, env: {},
      fetchImpl: makeOtcMock({ roles: [READONLY_ROLE] }).fetch, now: () => new Date('2026-12-07T11:00:00Z'),
      evaluateCompliance: fakeEvaluator(calls),
    });
    expect(out.status).toBe('complete');
    const result = JSON.parse(readFileSync(join(out.runDir, 'otc-test.platform.lz-baseline.json'), 'utf-8')) as { policies: Array<{ id: string; kind: string; estate: string }> };
    const decisions = calls[0]!.baselineDecisions!;
    expect(decisions.source).toBe('live');
    const byControl = decisions.regimes[baselineId]!;
    // Every enabled policy of the baseline is decided by rule from this run's estate (Design 123 section 8.4).
    const ESTATE: Record<string, string> = { pass: 'SATISFIED', fail: 'GAP', warn: 'PARTIAL', na: 'N_A', unverified: 'UNKNOWN' };
    for (const p of result.policies) expect(byControl[p.id]?.outcome).toBe(ESTATE[p.estate]);
    // The disabled service policies are N_A, not decided from app needs.
    expect(byControl['CPB-SVC-01']?.outcome).toBe('N_A');
    // The baseline's evidenced policies are signals; their kinds no longer use the defaults.
    const signals = (yamlLoad(readFileSync(join(out.runDir, 'lz-live-signals.yaml'), 'utf-8')) as { signals: Array<{ derivation: string }> }).signals;
    const evidenced = result.policies.filter((p) => p.estate !== 'unverified' && p.kind !== 'documented_exit');
    for (const p of evidenced) expect(signals.some((s) => s.derivation.includes(`policy ${p.id})`))).toBe(true);
    expect(signals.some((s) => s.derivation.includes('posture default'))).toBe(signals.length > evidenced.length);
  }, 30_000);

  it('without the host evaluator the run writes the signals but no compliance result', async () => {
    const { ws, store } = await harness([TWO[0]]);
    const out = await runLzLiveAssessment({ workspaceRoot: ws, lzId: 'otc-test', frameworks: frameworkId(TWO[0]), checks: [], store, env: {}, fetchImpl: makeOtcMock({ roles: [READONLY_ROLE] }).fetch, now: () => new Date('2026-12-07T12:00:00Z') });
    expect(existsSync(join(out.runDir, 'lz-live-signals.yaml'))).toBe(true);
    expect(existsSync(join(out.runDir, 'lz-live-compliance.yaml'))).toBe(false);
  }, 30_000);
});

describe('lzLivePostureSignals (#4643)', () => {
  /** A minimal scan from the OTC mock run, re-scoped. */
  async function mockScan(): Promise<LzLiveScan> {
    const { ws, store } = await harness([TWO[0]]);
    const out = await runLzLiveAssessment({ workspaceRoot: ws, lzId: 'otc-test', frameworks: frameworkId(TWO[0]), checks: [], store, env: {}, fetchImpl: makeOtcMock({ roles: [READONLY_ROLE] }).fetch, now: () => new Date('2026-12-07T13:00:00Z') });
    return LzLiveScanSchema.parse(JSON.parse(readFileSync(join(out.runDir, 'otc-test.platform.lz-live-scan.json'), 'utf-8')));
  }
  const withChecks = (scan: LzLiveScan, scope: string, checks: LzLiveScan['estate']['checks']): LzLiveScan => ({ ...scan, meta: { ...scan.meta, scope_id: scope }, estate: { ...scan.estate, posture: undefined, checks } });

  it('the posture defaults cover only kinds with a neutral default; every kind has a prefix in SIGNAL_ID_REGEX', () => {
    for (const k of POLICY_KINDS) expect(`${LZ_LIVE_POSTURE_SIGNAL_PREFIX[k]}-01`).toMatch(SIGNAL_ID_REGEX);
    for (const p of LZ_LIVE_POSTURE_DEFAULTS) expect(LZ_LIVE_POSTURE_CLIENT_KINDS.has(p.kind)).toBe(false);
  });

  it('#4661: the backup default counts VMs (vm_compute) and equals the shipped baseline CPB-BCK-01 (Design 123 section 6.2)', () => {
    const bck = LZ_LIVE_POSTURE_DEFAULTS.find((p) => p.id === 'POSTURE-BCK-01');
    const appliesTo = bck?.kind === 'backup_configured' ? bck.params.applies_to : undefined;
    expect(appliesTo).toContain('vm_compute');
    const shipped = yamlLoad(readFileSync(join(FRAMEWORKS, 'client-lz-policy-baseline', 'policy-baseline.yaml'), 'utf-8')) as { policies: { id: string; params: { applies_to?: string[] } }[] };
    expect(shipped.policies.find((p) => p.id === 'CPB-BCK-01')?.params.applies_to).toEqual(appliesTo);
  });

  it('a catalogue check: worst status over the scopes, fail negative with the check severity; unverified only is not evidenced', async () => {
    const base = await mockScan();
    const checks = [{ id: 'LZC-T-01', severity: 'blocker' as const }, { id: 'LZC-T-02', severity: 'info' as const }, { id: 'CPB-X-01', severity: 'blocker' as const, framework: 'SOME_BASELINE' }];
    const a = withChecks(base, 'platform', [
      { id: 'LZC-T-01', title: 'Check one', controls: [], status: 'pass' },
      { id: 'LZC-T-02', title: 'Check two', controls: [], status: 'unverified', observability: 'not_collected' },
      { id: 'CPB-X-01', title: 'Baseline check', controls: [], status: 'fail' },
    ]);
    const b = withChecks(base, 'app-a', [{ id: 'LZC-T-01', title: 'Check one', controls: [], status: 'fail', detail: '3 of 4 resources (arn:aws:iam::123456789012:user/x)' }]);
    const out = lzLivePostureSignals({ scans: [a, b], baselineResults: [], checks, regions: new Map() });
    const lz = out.signals.filter((s) => s.derivation.includes('LZ check'));
    expect(lz).toHaveLength(1);
    expect(lz[0]).toMatchObject({ outcome: 'negative', severity: 'high', evidence: ['lz-live:platform:LZC-T-01', 'lz-live:app-a:LZC-T-01'] });
    expect(lz[0]!.id).toMatch(/^LZ-\d{2}$/);
    expect(lz[0]!.derivation).not.toContain('123456789012');
    // A baseline-owned check is no catalogue finding; the unverified one is listed, not signalled.
    expect(out.signals.some((s) => s.derivation.includes('CPB-X-01'))).toBe(false);
    expect(out.not_evidenced).toContainEqual({ kind: 'check', id: 'LZC-T-02', status: 'unverified', scopes: { platform: 'not_collected' } });
  }, 30_000);

  it('ids are numbered per prefix from 01 in kind order, deterministic', async () => {
    const base = await mockScan();
    const one = lzLivePostureSignals({ scans: [base], baselineResults: [], checks: [], regions: new Map() });
    const two = lzLivePostureSignals({ scans: [base], baselineResults: [], checks: [], regions: new Map() });
    expect(one.signals).toEqual(two.signals);
    const byPrefix = new Map<string, number[]>();
    for (const s of one.signals) {
      const [p, n] = s.id.split('-');
      byPrefix.set(p!, [...(byPrefix.get(p!) ?? []), Number(n)]);
    }
    for (const ns of byPrefix.values()) expect(ns).toEqual(ns.map((_, i) => i + 1));
  }, 30_000);
});

describe('mergeLzOrganisationalVerdicts (#4643)', () => {
  const pass = (controls: Array<Record<string, unknown>>): PassResult => ({
    pass: { id: 11, name: 'compliance_evaluation', signal_prefix: 'COMP', status: 'complete', iter: 1, assessed_at: 't' },
    signals: [{ id: 'COMP-01', source: 'llm_inference', category: 'application', severity: 'informational', derivation: 'FW_X: 0 SATISFIED, 0 PARTIAL, 0 GAP, 2 UNKNOWN, 0 N/A out of 2 controls.', evidence: [], confidence: 'high' }],
    assessment: { regimes: [{ id: 'FW_X', name: 'x', version: '1', status: 'insufficient_evidence', controls }] },
  });
  const org = {
    schema: 'lz-organisational-result/1' as const, lz_id: 'l', run_id: 'r', generated_at: 't', folder: 'landing-zones/l/ingestion', documents: { total: 1, readable: 1, matched: 1 },
    frameworks: [{ id: 'FW_X', version: '1', out_of_scope: 0, counts: { satisfied: 1, partial: 0, unknown: 1, n_a: 0 }, controls: [
      { id: 'GOV-1', title: 'Policy', outcome: 'SATISFIED' as const, reason: 'all_documents' as const, expected_inputs: ['policy'], found_inputs: ['policy'], missing_input: [], evidence_refs: ['ev:r:document:Ref-0123456789'], rationale: 'Documented.' },
      { id: 'GOV-2', title: 'Plan', outcome: 'UNKNOWN' as const, reason: 'no_matching_document' as const, expected_inputs: ['plan'], found_inputs: [], missing_input: ['plan'], evidence_refs: [], rationale: 'Not evaluated.' },
    ] }],
  };

  it('a decided governance control takes the document verdict; UNKNOWN keeps the Pass 11 entry; status and counts follow', () => {
    const out = mergeLzOrganisationalVerdicts(pass([
      { id: 'GOV-1', outcome: 'UNKNOWN', status: 'UNKNOWN', not_evaluated_reason: 'insufficient_evidence', missing_input: ['policy'], signal_refs: ['IAM-01'], evidence_ids: [], assessor: 'rule_engine' },
      { id: 'GOV-2', outcome: 'UNKNOWN', status: 'UNKNOWN', signal_refs: [], evidence_ids: [], assessor: 'llm' },
    ]), org);
    expect(out.merged).toBe(1);
    const regime = (out.result.assessment['regimes'] as Array<{ status: string; controls: Array<Record<string, unknown>> }>)[0]!;
    expect(regime.status).toBe('evaluated');
    expect(regime.controls[0]).toMatchObject({ id: 'GOV-1', outcome: 'SATISFIED', status: 'SATISFIED', assessor: 'rule_engine', signal_refs: [], evidence_ids: ['ev:r:document:Ref-0123456789'] });
    expect(regime.controls[0]!['not_evaluated_reason']).toBeUndefined();
    expect(regime.controls[0]!['missing_input']).toBeUndefined();
    expect(regime.controls[1]).toMatchObject({ id: 'GOV-2', outcome: 'UNKNOWN', assessor: 'llm' });
    expect(out.result.signals[0]!.derivation).toBe('FW_X: 1 SATISFIED, 0 PARTIAL, 0 GAP, 1 UNKNOWN, 0 N/A out of 2 controls.');
  });

  it('without an organisational result nothing changes', () => {
    const p = pass([{ id: 'A', outcome: 'UNKNOWN' }]);
    expect(mergeLzOrganisationalVerdicts(p, undefined)).toEqual({ result: p, merged: 0 });
  });
});

