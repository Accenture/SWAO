// #4643 (Design 120 section 8.5): the host evaluator of the LZ live run. Pass 11
// with the workspace LLM (an injected mock factory here, no network, no spend),
// the usage for the manifest; without a configured provider every evaluated
// control is UNKNOWN with no_llm_provider and no factory call is made.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LlmProvider } from '@swao/module-llm-providers';
import { lzLiveComplianceEvaluator, lzLiveLlmConfigured } from './lz-live-compliance.js';

const tmp: string[] = [];
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }); });

function ws(): { root: string; lzDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'swao-lzl-host-'));
  tmp.push(root);
  const fw = join(root, 'wsp', 'inputs', 'catalogs', 'community', 'fw-a');
  mkdirSync(fw, { recursive: true });
  writeFileSync(join(fw, 'framework-meta.yaml'), 'framework:\n  id: FW_A\n  name: "FW A"\n  version: "1"\n');
  writeFileSync(join(fw, 'controls.yaml'), ['regime_meta:', '  id: FW_A', '  name: FW A', '  version: "1"', '  authority: SWAO Test Suite', '  catalogue_version: 1.0.0', 'controls:',
    '  - id: A1', '    title: Control A1', '    description: Synthetic control one.', '    evidence_basis:', '      - signal_prefix: IAM',
    '  - id: A2', '    title: Control A2', '    description: Synthetic control two.', '    assessment_type_scope: [app]', ''].join('\n'));
  const lzDir = join(root, 'landing-zones', 'otc-test');
  mkdirSync(lzDir, { recursive: true });
  return { root, lzDir };
}

const SIGNAL = { id: 'IAM-01', source: 'static_analysis' as const, category: 'infrastructure_platform' as const, severity: 'positive' as const, outcome: 'positive' as const, assessor: 'rule_engine' as const, confidence: 'high' as const, derivation: 'LZ live posture privileged_mfa: pass for the landing zone', evidence: ['lz-live:platform:POSTURE-IAM-01'] };

describe('lzLiveComplianceEvaluator (#4643)', () => {
  it('without a configured provider: no factory call, UNKNOWN with no_llm_provider, no usage', async () => {
    const { root, lzDir } = ws();
    let made = 0;
    const lines: string[] = [];
    const evaluate = lzLiveComplianceEvaluator({ llmConfig: undefined, cache: false, env: {}, factory: () => { made += 1; throw new Error('no'); } });
    const out = await evaluate({ workspaceRoot: root, lzDir, lzId: 'otc-test', runId: 'r', assessedAt: '2026-12-07T10:00:00.000Z', frameworks: ['FW_A'], signals: [SIGNAL], progress: (l) => lines.push(l) });
    expect(made).toBe(0);
    expect(out.llm).toBeUndefined();
    expect(out.result.assessment['skipped_reason']).toBe('no_llm_provider');
    const controls = (out.result.assessment['regimes'] as Array<{ controls: Array<{ id: string; outcome: string; not_evaluated_reason?: string }> }>)[0]!.controls;
    expect(controls.map((c) => [c.id, c.outcome, c.not_evaluated_reason])).toEqual([['A1', 'UNKNOWN', undefined], ['A2', 'UNKNOWN', 'out_of_scope']]);
    expect(lines.some((l) => l.includes('No LLM provider configured'))).toBe(true);
  });

  it('with a provider: Pass 11 calls it for the lz controls only and the usage is returned for the manifest', async () => {
    const { root, lzDir } = ws();
    const prompts: string[] = [];
    const mock: LlmProvider = {
      name: 'mock', model: 'mock-model',
      complete: async (p: string) => { prompts.push(p); return JSON.stringify({ controls: [{ id: 'A1', outcome: 'SATISFIED', rationale: 'MFA enforced for privileged principals.', signal_refs: ['IAM-01'] }] }); },
    } as unknown as LlmProvider;
    const evaluate = lzLiveComplianceEvaluator({ llmConfig: { type: 'mock' }, cache: false, env: {}, factory: () => mock });
    const out = await evaluate({ workspaceRoot: root, lzDir, lzId: 'otc-test', runId: 'r', assessedAt: '2026-12-07T10:00:00.000Z', frameworks: ['FW_A'], signals: [SIGNAL], progress: () => undefined });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('IAM-01');
    expect(prompts[0]).not.toContain('id: A2');
    const a1 = (out.result.assessment['regimes'] as Array<{ controls: Array<{ id: string; outcome: string }> }>)[0]!.controls[0]!;
    // #4643 (owner 2026-12-07): evaluated like every run, the model's SATISFIED on a posture signal stands.
    expect(a1).toMatchObject({ id: 'A1', outcome: 'SATISFIED' });
    expect(out.llm).toMatchObject({ provider: 'mock', model: 'mock-model', calls: 1 });
  });

  it('--skip-llm: no factory call even with a configured provider', async () => {
    const { root, lzDir } = ws();
    let made = 0;
    const evaluate = lzLiveComplianceEvaluator({ llmConfig: { type: 'mock' }, cache: false, skipLlm: true, env: { SWAO_LLM_PROVIDER: 'anthropic' }, factory: () => { made += 1; throw new Error('no'); } });
    const out = await evaluate({ workspaceRoot: root, lzDir, lzId: 'otc-test', runId: 'r', assessedAt: '2026-12-07T10:00:00.000Z', frameworks: ['FW_A'], signals: [SIGNAL], progress: () => undefined });
    expect(made).toBe(0);
    expect(out.llm).toBeUndefined();
    expect(out.result.assessment['skipped_reason']).toBe('no_llm_provider');
  });

  it('lzLiveLlmConfigured follows the swao assess rule', () => {
    expect(lzLiveLlmConfigured(undefined, {})).toBe(false);
    expect(lzLiveLlmConfigured({ connector: 'c' }, {})).toBe(true);
    expect(lzLiveLlmConfigured(undefined, { SWAO_LLM_PROVIDER: 'anthropic' })).toBe(true);
  });
});
