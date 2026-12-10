// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Framework module -- Pass 11 in the LZ Live Assessment (#4643)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4643 (Design 120 section 8.5): the LZ Live Assessment runs Pass 11 over its
// posture signals (in memory, PassContext.signals) for every selected
// framework, from landing-zones/<lz-id> (no .swao.yml there; the workspace
// framework_context comes in PassContext.frameworkContext). The rules are the
// ones of every run, plus one for the live run: SATISFIED needs at least two
// cited posture checks, else PARTIAL. Two bundled community frameworks are
// copied into a temporary workspace (any two do); the expectations are derived from their
// catalogues, so no framework is special. Mocked LLM output only.

import { describe, it, expect } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { appliesWhenMatches, loadRegimeCatalogue } from '@swao/core';
import type { BaselineControlDecisions, LlmProvider, PassContext, Signal } from '@swao/core';
import { runCompliancePass } from './compliance-evaluator.js';

const FRAMEWORKS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'community-frameworks', 'frameworks');
const TWO = [{ folder: 'dora', id: 'DORA' }, { folder: 'nis2', id: 'NIS2' }] as const;
const BASELINE = { folder: 'client-lz-policy-baseline', id: 'CLIENT_LZ_POLICY_BASELINE' } as const;

/** Posture signals as module-landing-zone writes them (lz-live-signals.yaml). */
const SIGNALS: Signal[] = [
  { id: 'IAM-01', source: 'static_analysis', category: 'infrastructure_platform', severity: 'high', outcome: 'negative', assessor: 'rule_engine', confidence: 'high', derivation: 'LZ live posture privileged_mfa (posture default: no parameters): fail for the landing zone; fail in scope platform (observed): 2 of 5 privileged principals without MFA', evidence: ['lz-live:platform:POSTURE-IAM-01'] },
  { id: 'STATE-01', source: 'static_analysis', category: 'infrastructure_platform', severity: 'positive', outcome: 'positive', assessor: 'rule_engine', confidence: 'high', derivation: 'LZ live posture backup_configured (posture default: applies_to block_storage): pass for the landing zone; pass in scope platform (observed): every stateful resource read (3) has a backup', evidence: ['lz-live:platform:POSTURE-BCK-01'] },
];

function workspace(folders: readonly string[]): { root: string; lzDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'swao-comp-lzlive-'));
  const community = join(root, 'wsp', 'inputs', 'catalogs', 'community');
  for (const f of folders) cpSync(join(FRAMEWORKS, f), join(community, f), { recursive: true });
  const lzDir = join(root, 'landing-zones', 'otc-test');
  mkdirSync(lzDir, { recursive: true });
  return { root, lzDir };
}

function ctx(lzDir: string, frameworks: string[], extra: Partial<PassContext> = {}): PassContext {
  return { appId: 'otc-test', sourcePath: '', workspacePath: lzDir, iter: 1, assessedAt: '2026-12-07T10:00:00.000Z', assessmentType: 'landing-zone-live', regimesActive: frameworks, signals: SIGNALS, frameworkContext: {}, ...extra };
}

/** An LLM that answers SATISFIED citing `refs` for every control and records the prompts. */
function satisfiedLlm(prompts: string[], refs: string[] = ['IAM-01']): LlmProvider {
  return {
    complete: async (prompt: string): Promise<string> => {
      prompts.push(prompt);
      const ids = [...prompt.matchAll(/- id: (\S+)/g)].map((m) => m[1]!);
      return JSON.stringify({ controls: ids.map((id) => ({ id, outcome: 'SATISFIED', rationale: `Model says SATISFIED for ${id}.`, signal_refs: refs })) });
    },
  } as unknown as LlmProvider;
}

type Control = { id: string; outcome: string; rationale: string; assessor: string; not_evaluated_reason?: string; signal_refs: string[] };
type Regime = { id: string; status: string; controls: Control[] };

/** The outcome each catalogue control must get under satisfiedLlm citing `cited` signals, from the catalogue alone. */
function expected(c: ReturnType<typeof loadRegimeCatalogue>['controls'][number]): string {
  if (!appliesWhenMatches(c.applies_when, {})) return 'N_A';
  if (c.assessment_type_scope.length > 0 && !c.assessment_type_scope.includes('lz')) return 'UNKNOWN';
  if (c.layer === 'governance') return 'UNKNOWN';
  // #4643 (owner 2026-12-07): no live-only rule; the model's SATISFIED stands as in every run.
  return 'SATISFIED';
}

describe('Pass 11 in an LZ Live Assessment (#4643)', () => {
  it('evaluates two frameworks in one run from the in-memory posture signals; the outcomes follow the catalogue rules only', async () => {
    const { lzDir } = workspace(TWO.map((f) => f.folder));
    const prompts: string[] = [];
    const out = await runCompliancePass(ctx(lzDir, TWO.map((f) => f.id), { llm: satisfiedLlm(prompts) }));
    const regimes = out.assessment['regimes'] as Regime[];
    expect(regimes.map((r) => r.id)).toEqual(TWO.map((f) => f.id));
    let satisfied = 0;
    for (const [i, fw] of TWO.entries()) {
      const catalogue = loadRegimeCatalogue(join(FRAMEWORKS, fw.folder, 'controls.yaml'));
      const controls = regimes[i]!.controls;
      expect(controls.map((c) => c.id)).toEqual(catalogue.controls.map((c) => c.id));
      for (const c of catalogue.controls) {
        const got = controls.find((x) => x.id === c.id)!;
        expect(`${fw.id}/${c.id} ${got.outcome}`).toBe(`${fw.id}/${c.id} ${expected(c)}`);
        if (got.outcome === 'SATISFIED') satisfied += 1;
      }
    }
    // The model's verdicts stand, as in an application run.
    expect(satisfied).toBeGreaterThan(0);
    // The prompts carry the posture signals and nothing from a passes folder.
    expect(prompts.length).toBeGreaterThan(0);
    for (const p of prompts) { expect(p).toContain('IAM-01'); expect(p).toContain('STATE-01'); }
    expect(existsSync(join(lzDir, 'wsp'))).toBe(false);
  });

  it('two cited posture checks keep the model SATISFIED (the rule needs at least two)', async () => {
    const { lzDir } = workspace(TWO.map((f) => f.folder));
    const out = await runCompliancePass(ctx(lzDir, TWO.map((f) => f.id), { llm: satisfiedLlm([], ['IAM-01', 'STATE-01']) }));
    const regimes = out.assessment['regimes'] as Regime[];
    let satisfied = 0;
    for (const [i, fw] of TWO.entries()) {
      for (const c of loadRegimeCatalogue(join(FRAMEWORKS, fw.folder, 'controls.yaml')).controls) {
        const got = regimes[i]!.controls.find((x) => x.id === c.id)!;
        expect(`${fw.id}/${c.id} ${got.outcome}`).toBe(`${fw.id}/${c.id} ${expected(c)}`);
        if (got.outcome === 'SATISFIED') satisfied += 1;
      }
    }
    expect(satisfied).toBeGreaterThan(0);
  });

  it('a control without matching evidence stays UNKNOWN: with no posture signal the model answers UNKNOWN and no verdict is guessed', async () => {
    const { lzDir } = workspace([TWO[0].folder]);
    const unknownLlm = { complete: async (p: string) => JSON.stringify({ controls: [...p.matchAll(/- id: (\S+)/g)].map((m) => ({ id: m[1], outcome: 'UNKNOWN', rationale: 'No signal addresses it.', signal_refs: [] })) }) } as unknown as LlmProvider;
    const out = await runCompliancePass(ctx(lzDir, [TWO[0].id], { llm: unknownLlm, signals: [] }));
    const controls = (out.assessment['regimes'] as Regime[])[0]!.controls;
    expect(controls.every((c) => c.outcome === 'UNKNOWN' || c.outcome === 'N_A')).toBe(true);
    expect((out.assessment['regimes'] as Regime[])[0]!.status).toBe('insufficient_evidence');
  });

  it('without an LLM every evaluated control is UNKNOWN and the result carries no_llm_provider', async () => {
    const { lzDir } = workspace(TWO.map((f) => f.folder));
    const out = await runCompliancePass(ctx(lzDir, TWO.map((f) => f.id)));
    expect(out.assessment['skipped_reason']).toBe('no_llm_provider');
    for (const r of out.assessment['regimes'] as Regime[]) {
      expect(r.status).toBe('pending-llm');
      expect(r.controls.every((c) => c.outcome === 'UNKNOWN' || c.outcome === 'N_A')).toBe(true);
    }
  });

  it('policy baseline precedence: its controls take the rule decisions of the live run and never reach the LLM', async () => {
    const { lzDir } = workspace([BASELINE.folder, TWO[0].folder]);
    const catalogue = loadRegimeCatalogue(join(FRAMEWORKS, BASELINE.folder, 'controls.yaml'));
    const decisions: BaselineControlDecisions = {
      source: 'live',
      regimes: { [BASELINE.id]: Object.fromEntries(catalogue.controls.map((c, i) => [c.id, { policy_id: c.id, outcome: i % 2 === 0 ? 'GAP' : 'SATISFIED', rationale: `${c.id}: decided by the baseline rule engine, no LLM evaluation.` }])) },
    };
    const prompts: string[] = [];
    const out = await runCompliancePass(ctx(lzDir, [BASELINE.id, TWO[0].id], { llm: satisfiedLlm(prompts), baselineDecisions: decisions }));
    const [baseline, other] = out.assessment['regimes'] as Regime[];
    for (const [i, c] of baseline!.controls.entries()) {
      expect(c.outcome).toBe(i % 2 === 0 ? 'GAP' : 'SATISFIED');
      expect(c.assessor).toBe('rule_engine');
    }
    for (const p of prompts) for (const c of catalogue.controls) expect(p).not.toContain(`id: ${c.id}\n`);
    expect(prompts.some((p) => p.includes(`Regime: ${TWO[0].id}`))).toBe(true);
    expect(prompts.some((p) => p.includes(`Regime: ${BASELINE.id}`))).toBe(false);
    expect(other!.controls.length).toBeGreaterThan(0);
  });

  it('framework_context comes from the PassContext (the landing zone folder has no .swao.yml)', async () => {
    const { lzDir } = workspace(TWO.map((f) => f.folder));
    const all = TWO.flatMap((f) => loadRegimeCatalogue(join(FRAMEWORKS, f.folder, 'controls.yaml')).controls.map((c) => ({ fw: f.id, c })));
    // applies_when is decided before the scope check, so a match is never N_A, whatever the scope.
    const conditional = all.find((x) => x.c.applies_when && Object.keys(x.c.applies_when).length > 0);
    expect(conditional).toBeDefined();
    if (!conditional) return;
    const context = Object.fromEntries(Object.entries(conditional.c.applies_when!).map(([k, v]) => [k, v.split('|')[0]!]));
    const out = await runCompliancePass(ctx(lzDir, TWO.map((f) => f.id), { llm: satisfiedLlm([]), frameworkContext: context }));
    const got = (out.assessment['regimes'] as Regime[]).find((r) => r.id === conditional.fw)!.controls.find((c) => c.id === conditional.c.id)!;
    expect(got.outcome).not.toBe('N_A');
    // Without the context the same control is N_A.
    const bare = await runCompliancePass(ctx(lzDir, TWO.map((f) => f.id), { llm: satisfiedLlm([]) }));
    expect((bare.assessment['regimes'] as Regime[]).find((r) => r.id === conditional.fw)!.controls.find((c) => c.id === conditional.c.id)!.outcome).toBe('N_A');
  });

});

