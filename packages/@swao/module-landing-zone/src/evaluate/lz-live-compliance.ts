// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Landing zone module -- Pass 11 compliance result of an LZ Live run (#4643)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4643 (Design 120 section 8.5): the parts of the LZ live compliance
// evaluation that belong to the landing zone module. The evaluation itself is
// Pass 11 (`runCompliancePass`, module-framework), injected by the host as
// `evaluateCompliance`, so this module keeps no dependency on module-framework.
// Here: the contract of that callback, the baseline decisions of the run (the
// baseline rule engine over this run's own results, Design 123 section 8.4),
// the merge of the organisational verdicts (section 8.4) into the result, and
// the per-framework counts of the manifest.

import type { BaselineControlDecisions, LzBaselineResult, LzOrganisationalResult, PassResult, PolicyBaseline, Signal } from '@swao/core';
import { evaluateAppBaselineRules } from './app-baseline-rules.js';

export const LZ_LIVE_COMPLIANCE_FILE = 'lz-live-compliance.yaml';

/** Input of the host's Pass 11 call for an LZ Live run. */
export interface LzLiveComplianceInput {
  workspaceRoot: string;
  /** `landing-zones/<lz-id>` (absolute): Pass 11 workspacePath, LLM cache folder. */
  lzDir: string;
  lzId: string;
  runId: string;
  assessedAt: string;
  /** The frameworks selected for the run, in selection order. */
  frameworks: readonly string[];
  /** The posture signals of the run (lz-live-signals.yaml). */
  signals: readonly Signal[];
  /** Workspace framework_context (applies_when). */
  frameworkContext?: Record<string, string>;
  /** Rule decisions of the selected policy baseline; absent without a baseline. */
  baselineDecisions?: BaselineControlDecisions;
  progress: (line: string) => void;
}

/** LLM usage of the evaluation, recorded in the manifest (the Review step's cost basis). */
export interface LzLiveComplianceLlmUsage {
  provider?: string;
  model?: string;
  connector?: string;
  calls: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
}

export interface LzLiveComplianceOutput {
  /** The Pass 11 result, same shape as `passes/11-comp.yaml` of an application run. */
  result: PassResult;
  llm?: LzLiveComplianceLlmUsage;
}

export type LzLiveComplianceEvaluator = (input: LzLiveComplianceInput) => Promise<LzLiveComplianceOutput>;

/**
 * Design 123 section 8.4 for the live run: every control of the selected
 * baseline is decided by the baseline rule engine from this run's own
 * results (estate only: a landing zone run has no app needs), never by the LLM.
 */
export function lzLiveBaselineDecisions(i: { framework: string; baseline: PolicyBaseline; sha256: string; runId: string; results: readonly LzBaselineResult[] }): BaselineControlDecisions {
  if (i.results.length === 0) {
    return { source: 'live', regimes: {}, reason: 'no scope of this live run was evaluated against the baseline' };
  }
  const decisions = evaluateAppBaselineRules({
    baseline: i.baseline, source: 'live', needs: undefined, estateOnly: true,
    live: { runId: i.runId, results: i.results, sha256: i.sha256, stale: false },
  });
  return { source: 'live', regimes: { [i.framework]: Object.fromEntries(decisions) } };
}

type Counts = { satisfied: number; partial: number; gap: number; unknown: number; na: number };

interface RegimeOut { id: string; status?: string; controls?: Array<Record<string, unknown>> }

function countsOf(controls: ReadonlyArray<Record<string, unknown>>): Counts {
  const n = (o: string): number => controls.filter((c) => c['outcome'] === o).length;
  return { satisfied: n('SATISFIED'), partial: n('PARTIAL'), gap: n('GAP'), unknown: n('UNKNOWN'), na: n('N_A') };
}

/** Per framework counts for the manifest. */
export function lzLiveComplianceCounts(result: PassResult): Array<{ id: string } & Counts> {
  const regimes = (result.assessment['regimes'] ?? []) as RegimeOut[];
  return regimes.map((r) => ({ id: r.id, ...countsOf(r.controls ?? []) }));
}

/**
 * Design 120 section 8.5: a governance control that the organisational result
 * decides (any outcome but UNKNOWN) takes that verdict in the compliance
 * result, so the file holds one verdict per control. The regime status and the
 * counts sentence of the COMP roll-up are recomputed.
 */
export function mergeLzOrganisationalVerdicts(result: PassResult, org: LzOrganisationalResult | undefined): { result: PassResult; merged: number } {
  if (!org) return { result, merged: 0 };
  let merged = 0;
  const regimes = ((result.assessment['regimes'] ?? []) as RegimeOut[]).map((r) => {
    const fw = org.frameworks.find((f) => f.id === r.id);
    if (!fw) return r;
    const byId = new Map(fw.controls.map((c) => [c.id, c] as const));
    const controls = (r.controls ?? []).map((c) => {
      const o = byId.get(String(c['id']));
      if (!o || o.outcome === 'UNKNOWN') return c;
      merged += 1;
      // The Pass 11 reason (insufficient evidence) no longer applies to a document verdict.
      const { not_evaluated_reason: _reason, missing_input: _missing, ...rest } = c;
      return { ...rest, outcome: o.outcome, status: o.outcome, rationale: `Organisational control decided from the landing zone ingestion folder (Design 120 section 8.4): ${o.rationale}`, signal_refs: [], evidence_ids: [...o.evidence_refs], assessor: 'rule_engine', ...(o.missing_input.length > 0 ? { missing_input: [...o.missing_input] } : {}) };
    });
    const resolved = controls.some((c) => c['outcome'] === 'SATISFIED' || c['outcome'] === 'PARTIAL' || c['outcome'] === 'GAP');
    return { ...r, controls, ...(r.status === 'insufficient_evidence' && resolved ? { status: 'evaluated' } : {}) };
  });
  if (merged === 0) return { result, merged };
  const counts = new Map(regimes.map((r) => [r.id, countsOf(r.controls ?? [])] as const));
  const signals = result.signals.map((s) => {
    const m = /^(\S+): \d+ SATISFIED, \d+ PARTIAL, \d+ GAP, \d+ UNKNOWN, \d+ N\/A out of (\d+) controls\./.exec(s.derivation);
    const c = m ? counts.get(m[1]!) : undefined;
    if (!m || !c) return s;
    return { ...s, derivation: s.derivation.replace(m[0], `${m[1]}: ${c.satisfied} SATISFIED, ${c.partial} PARTIAL, ${c.gap} GAP, ${c.unknown} UNKNOWN, ${c.na} N/A out of ${m[2]} controls.`) };
  });
  return { result: { ...result, signals, assessment: { ...result.assessment, regimes } }, merged };
}
