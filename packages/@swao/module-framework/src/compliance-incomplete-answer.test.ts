// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Framework module -- incomplete compliance LLM answer tests (#4562)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4562: the model answered a 20-control BSI batch with valid JSON that listed
// 4 controls plus "_note": "placeholder" (run 2026-11-28T06-49-20, cache entry
// db60b7ba...). The short list was accepted, the 16 missing controls were
// reported as llm_unavailable, and the LLM cache replayed the short answer on
// the re-run. Now missing controls are requested again once in smaller
// batches, still-missing controls are llm_incomplete_answer, and a cached
// short answer is completed by the (separately cached) retry.

import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { complianceNotEvaluatedReason, NOT_EVALUATED_RATIONALE_PREFIX, type PassContext, type LlmProvider } from '@swao/core';
import {
  runCompliancePass,
  controlIdKey,
  parseBatchAnswer,
  evaluateBatchWithRetry,
  llmIncompleteAnswerRationale,
  RETRY_BATCH_SIZE,
} from './compliance-evaluator.js';

function catalogue(id: string, n: number): string {
  const l = ['regime_meta:', `  id: ${id}`, `  name: ${id} test regime`, '  version: "1.0"',
    '  authority: SWAO Test Suite', '  catalogue_version: 1.0.0', 'controls:'];
  // Ids with sub-levels like the BSI catalogue (GSPP_KONF_2_5_1).
  for (let i = 1; i <= n; i += 1) {
    l.push(`  - id: ${id}_${i}_1`, `    title: Control ${i}`, '    description: Synthetic incomplete-answer probe.', '    severity_default: medium');
  }
  return l.join('\n') + '\n';
}

function workspace(regimes: Array<[string, number]>): { workspacePath: string; passesDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'swao-comp-4562-'));
  const workspacePath = join(root, 'apps', 'demo-app');
  const passesDir = join(workspacePath, 'wsp', 'runs', '2026-11-28T00-00-00', 'passes');
  mkdirSync(passesDir, { recursive: true });
  for (const [id, n] of regimes) {
    const dir = join(root, 'wsp', 'inputs', 'catalogs', 'community', id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'controls.yaml'), catalogue(id, n));
  }
  writeFileSync(join(workspacePath, '.swao.yml'), `assessment:\n  regimes_active:\n${regimes.map(([id]) => `    - ${id}\n`).join('')}`);
  writeFileSync(join(passesDir, '01-inv.yaml'),
    'pass:\n  id: 1\n  name: inventory\nsignals:\n  - id: INV-01\n    severity: high\n    derivation: "probe"\n');
  return { workspacePath, passesDir };
}

const ctxFor = (ws: { workspacePath: string; passesDir: string }, llm?: LlmProvider): PassContext =>
  ({ appId: 'demo-app', sourcePath: ws.workspacePath, workspacePath: ws.workspacePath, iter: 1, assessedAt: '2026-11-28', llm, passesDir: ws.passesDir });

type Ctl = { id: string; outcome: string; assessor: string; rationale: string; not_evaluated_reason?: string };
type Reg = { id: string; status: string; controls: Ctl[] };

const idsOf = (prompt: string): string[] => [...prompt.matchAll(/- id: (\S+)/g)].map((m) => m[1]!);
const answer = (ids: string[], extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ controls: ids.map((id) => ({ id, outcome: 'PARTIAL', rationale: `Probe ${id}.`, signal_refs: ['INV-01'], remediation: 'Fix it.' })), ...extra });

/** First answers list only `keep` controls plus "_note": "placeholder"; retries answer per `retryFull`. */
function shorteningLlm(keep: number, retryFull: boolean): LlmProvider & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    complete: async (prompt: string): Promise<string> => {
      prompts.push(prompt);
      const ids = idsOf(prompt);
      if (prompt.includes('RETRY:')) return answer(retryFull ? ids : []);
      return answer(ids.slice(0, keep), { _note: 'placeholder' });
    },
  } as unknown as LlmProvider & { prompts: string[] };
}

describe('#4562 control id matching and answer parsing', () => {
  it('matches ids regardless of case, dots and dashes', () => {
    expect(controlIdKey('gspp_konf_2.5.1')).toBe(controlIdKey('GSPP_KONF_2_5_1'));
    expect(controlIdKey(' GSPP-KONF-2-5 ')).toBe('GSPP_KONF_2_5');
    expect(controlIdKey('GSPP_KONF_2_5')).not.toBe(controlIdKey('GSPP_KONF_2_5_1'));
  });

  it('parses the recorded short answer (4 entries plus _note) as 4 evaluations', () => {
    const parsed = parseBatchAnswer(answer(['GSPP_KONF_2_3', 'GSPP_KONF_2_4', 'GSPP_KONF_2_4_1', 'GSPP_KONF_2_4_2'], { _note: 'placeholder' }));
    expect(parsed?.size).toBe(4);
    expect(parsed?.has('GSPP_KONF_2_4_1')).toBe(true);
    expect(parseBatchAnswer('I cannot answer that.')).toBeNull();
    expect(parseBatchAnswer(null)).toBeNull();
  });
});

describe('#4562 retry of controls an answer left out', () => {
  it('requests the missing controls again in batches of RETRY_BATCH_SIZE and evaluates all of them', async () => {
    const llm = shorteningLlm(2, true);
    const result = await runCompliancePass(ctxFor(workspace([['BSI_T', 12]]), llm));
    const bsi = (result.assessment['regimes'] as Reg[])[0]!;
    expect(bsi.status).toBe('evaluated');
    expect(bsi.controls.every((c) => c.assessor === 'llm' && c.outcome === 'PARTIAL')).toBe(true);
    expect(result.assessment['degraded']).toBeUndefined();
    // 1 batch call + ceil(10 / 5) retry calls; every retry asks for at most RETRY_BATCH_SIZE controls.
    expect(llm.prompts).toHaveLength(1 + Math.ceil(10 / RETRY_BATCH_SIZE));
    const retries = llm.prompts.filter((p) => p.includes('RETRY:'));
    expect(retries.every((p) => idsOf(p).length <= RETRY_BATCH_SIZE)).toBe(true);
    expect(retries.flatMap(idsOf)).toEqual(Array.from({ length: 10 }, (_, i) => `BSI_T_${i + 3}_1`));
  });

  it('controls still missing after the retry are llm_incomplete_answer, not llm_unavailable', async () => {
    const result = await runCompliancePass(ctxFor(workspace([['BSI_T', 6]]), shorteningLlm(4, false)));
    const bsi = (result.assessment['regimes'] as Reg[])[0]!;
    expect(bsi.status).toBe('degraded');
    const missing = bsi.controls.filter((c) => c.assessor !== 'llm');
    expect(missing.map((c) => c.id)).toEqual(['BSI_T_5_1', 'BSI_T_6_1']);
    for (const c of missing) {
      expect(c).toMatchObject({ outcome: 'UNKNOWN', not_evaluated_reason: 'llm_incomplete_answer', assessor: 'rule_engine' });
      expect(c.rationale.startsWith(NOT_EVALUATED_RATIONALE_PREFIX.llm_incomplete_answer)).toBe(true);
      // The publication classifies by rationale prefix: it must not read as llm_unavailable.
      expect(complianceNotEvaluatedReason({ rationale: c.rationale })).toBe('llm_incomplete_answer');
      expect(c.rationale).toContain('batch of 6 controls with 4 entries');
      expect(c.rationale).toContain('--no-cache');
    }
    expect(result.assessment).toMatchObject({ degraded: true, degraded_reason: 'llm_incomplete_answer', degraded_regimes: [{ id: 'BSI_T', controls_without_verdict: 2 }] });
    const comp = result.signals.find((s) => s.derivation.startsWith('BSI_T'))!;
    expect(comp.derivation).toContain('2 UNKNOWN have no model verdict because the LLM answer left them out, also after a retry');
    expect(comp.derivation).not.toContain('LLM evaluation failed');
  });

  it('a call that throws is not retried and stays llm_unavailable; it wins the pass-level reason', async () => {
    class LlmConnectivityError extends Error { override name = 'LlmConnectivityError'; }
    const prompts: string[] = [];
    const llm = {
      complete: async (prompt: string): Promise<string> => {
        prompts.push(prompt);
        if (prompt.includes('Regime: DOWN_T')) throw new LlmConnectivityError('HTTP 500 after 6 attempts');
        return prompt.includes('RETRY:') ? answer([]) : answer(idsOf(prompt).slice(0, 1));
      },
    } as unknown as LlmProvider;
    const result = await runCompliancePass(ctxFor(workspace([['DOWN_T', 2], ['SHORT_T', 2]]), llm));
    const regimes = result.assessment['regimes'] as Reg[];
    expect(regimes.find((r) => r.id === 'DOWN_T')!.controls.map((c) => c.not_evaluated_reason)).toEqual(['llm_unavailable', 'llm_unavailable']);
    expect(regimes.find((r) => r.id === 'SHORT_T')!.controls.map((c) => c.not_evaluated_reason)).toEqual([undefined, 'llm_incomplete_answer']);
    expect(prompts.filter((p) => p.includes('Regime: DOWN_T'))).toHaveLength(1);
    expect(result.assessment['degraded_reason']).toBe('llm_unavailable');
  });

  it('a retry call that throws marks its controls llm_unavailable', async () => {
    class LlmConnectivityError extends Error { override name = 'LlmConnectivityError'; }
    const llm = {
      complete: async (prompt: string): Promise<string> => {
        if (prompt.includes('RETRY:')) throw new LlmConnectivityError('HTTP 503');
        return answer(idsOf(prompt).slice(0, 1));
      },
    } as unknown as LlmProvider;
    const result = await runCompliancePass(ctxFor(workspace([['BSI_T', 2]]), llm));
    const c = (result.assessment['regimes'] as Reg[])[0]!.controls[1]!;
    expect(c.not_evaluated_reason).toBe('llm_unavailable');
    expect(c.rationale).toContain('LlmConnectivityError');
  });
});

describe('#4562 a cached short answer is not replayed as complete', () => {
  /** Prompt-keyed replay like LlmCacheLayer: a hit never reaches `inner`. */
  function promptCache(inner: (p: string) => Promise<string>): LlmProvider & { store: Map<string, string>; calls: number; hits: number } {
    const store = new Map<string, string>();
    const self = {
      store, calls: 0, hits: 0,
      complete: async (prompt: string): Promise<string> => {
        const hit = store.get(prompt);
        if (hit !== undefined) { self.hits += 1; return hit; }
        self.calls += 1;
        const text = await inner(prompt);
        store.set(prompt, text);
        return text;
      },
    };
    return self as unknown as LlmProvider & { store: Map<string, string>; calls: number; hits: number };
  }

  it('run 1 caches the short answer and the retry; run 2 replays both and is complete without a provider call', async () => {
    const short = shorteningLlm(1, true);
    const run1 = promptCache((p) => short.complete(p));
    const r1 = await runCompliancePass(ctxFor(workspace([['BSI_T', 4]]), run1));
    expect((r1.assessment['regimes'] as Reg[])[0]!.status).toBe('evaluated');
    expect(run1.calls).toBe(2);

    const run2 = promptCache(async () => { throw new Error('the provider must not be called on a full cache replay'); });
    for (const [k, v] of run1.store) run2.store.set(k, v);
    const r2 = await runCompliancePass(ctxFor(workspace([['BSI_T', 4]]), run2));
    const bsi = (r2.assessment['regimes'] as Reg[])[0]!;
    expect(bsi.status).toBe('evaluated');
    expect(bsi.controls.every((c) => c.assessor === 'llm')).toBe(true);
    expect(run2.calls).toBe(0);
    expect(run2.hits).toBe(2);
  });

  it('when every control of a batch is missing, the retry prompt still differs from the cached batch prompt', async () => {
    const prompts: string[] = [];
    const llm = { complete: async (p: string) => { prompts.push(p); return answer(p.includes('RETRY:') ? idsOf(p) : []); } };
    const batch = [{ id: 'A_1' }, { id: 'A_2' }];
    const out = await evaluateBatchWithRetry(llm, (cs, retry) => `${retry ? 'RETRY:\n' : ''}${cs.map((c) => `- id: ${c.id}`).join('\n')}`, batch);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).not.toBe(prompts[1]);
    expect(idsOf(prompts[1]!)).toEqual(['A_1', 'A_2']);
    expect(out.answers?.size).toBe(2);
    expect(out.retried).toEqual(['A_1', 'A_2']);
    expect(out.firstAnswerCount).toBe(0);
  });
});

describe('#4562 rationale text', () => {
  it('names the batch size, the answer size and the --no-cache advice', () => {
    const r = llmIncompleteAnswerRationale(20, 4);
    expect(r).toContain('batch of 20 controls with 4 entries');
    expect(complianceNotEvaluatedReason({ rationale: r })).toBe('llm_incomplete_answer');
    expect([...r].some((ch) => ch.charCodeAt(0) === 0x2013 || ch.charCodeAt(0) === 0x2014)).toBe(false);
  });
});
