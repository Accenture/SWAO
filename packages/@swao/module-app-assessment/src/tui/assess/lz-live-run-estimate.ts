// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module, cost estimate of the LZ Live Review step
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4643 (Design 120 sections 8.5 and 14.3, owner decision for #4620 and
// #4623): the LZ Live Assessment evaluates every selected framework with
// Pass 11, which calls the LLM once per batch of 20 evaluated controls per
// framework. The Review step before the run shows what those calls cost:
// - the call count is deterministic: per selected framework the controls Pass
//   11 sends to the LLM (applies_when matches the workspace framework_context,
//   assessment_type_scope empty or with `lz`; a policy baseline framework is
//   decided by rule and sends none), in batches of 20;
// - the price per call comes from the newest earlier LZ live run of the same
//   landing zone with LLM calls (manifest.json `compliance.llm`): measured
//   when it used the same model, else its tokens per call at this model's
//   rates (modelRates), else no estimate. Retries of left-out controls can add
//   calls, so the figure is a lower bound ("about").
// The price arithmetic and the USD text are the shared ones of
// @swao/module-llm-providers, as in the Application Assessment Review.

import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { load as loadYaml } from 'js-yaml';
import { appliesWhenMatches, discoverFrameworks, loadRegimeCatalogue } from '@swao/core';
import { formatUsd, ratesSourceText, tokenCostUsd, type ModelRates } from '@swao/module-llm-providers';

/** Pass 11 batch size (compliance-evaluator.ts BATCH_SIZE). */
export const LZ_LIVE_COMPLIANCE_BATCH = 20;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** The LLM figures of one earlier LZ live run. */
export interface LzLiveRunCost {
  run: string;
  model?: string;
  connector?: string;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

/** Earlier LZ live runs of the landing zone with Pass 11 LLM calls, newest first. Never throws. */
export function readLzLiveRunCosts(workspace: string | undefined, lzId: string, max = 10): LzLiveRunCost[] {
  if (!workspace || !lzId) return [];
  const dir = join(workspace, 'landing-zones', lzId, 'wsp', 'runs');
  let runs: string[] = [];
  try { runs = readdirSync(dir).filter((r) => existsSync(join(dir, r, 'manifest.json'))).sort().reverse(); } catch { return []; }
  const out: LzLiveRunCost[] = [];
  for (const run of runs) {
    try {
      const m = JSON.parse(readFileSync(join(dir, run, 'manifest.json'), 'utf-8')) as { compliance?: { llm?: Record<string, unknown> } };
      const l = m.compliance?.llm;
      if (!l || num(l['calls']) === 0) continue;
      out.push({
        run, calls: num(l['calls']), tokensIn: num(l['tokens_in']), tokensOut: num(l['tokens_out']), costUsd: num(l['cost_usd']),
        ...(typeof l['model'] === 'string' ? { model: l['model'] } : {}),
        ...(typeof l['connector'] === 'string' ? { connector: l['connector'] } : {}),
      });
      if (out.length >= max) break;
    } catch { /* unreadable manifest: skip */ }
  }
  return out;
}

/** Workspace framework_context (applies_when keys), scalars stringified. */
function workspaceFrameworkContext(workspace: string): Record<string, string> {
  try {
    const doc = (loadYaml(readFileSync(join(workspace, '.swao.yml'), 'utf-8')) ?? {}) as Record<string, unknown>;
    const fc = doc['framework_context'];
    if (!fc || typeof fc !== 'object' || Array.isArray(fc)) return {};
    return Object.fromEntries(Object.entries(fc as Record<string, unknown>).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, String(v)]));
  } catch { return {}; }
}

export interface LzLiveBatchCount {
  /** LLM calls of Pass 11 without retries: the sum of ceil(controls / 20) per framework. */
  batches: number;
  /** Controls sent to the LLM. */
  controls: number;
  /** Frameworks decided by rule (a policy baseline), no LLM call. */
  ruleOnly: string[];
}

/** The deterministic Pass 11 call count of a run over `frameworkIds` (workspace community catalogue). */
export function lzLiveBatchCount(workspace: string | undefined, frameworkIds: readonly string[]): LzLiveBatchCount {
  const out: LzLiveBatchCount = { batches: 0, controls: 0, ruleOnly: [] };
  if (!workspace) return out;
  const context = workspaceFrameworkContext(workspace);
  const installed = discoverFrameworks(join(workspace, 'wsp', 'inputs', 'catalogs', 'community'), { includeUnlisted: true, warn: () => {} });
  for (const id of frameworkIds) {
    const fw = installed.find((f) => f.id === id);
    if (!fw) continue;
    if (existsSync(join(fw.dir, 'policy-baseline.yaml'))) { out.ruleOnly.push(id); continue; }
    let n = 0;
    try {
      n = loadRegimeCatalogue(join(fw.dir, 'controls.yaml')).controls
        .filter((c) => appliesWhenMatches(c.applies_when, context))
        .filter((c) => c.assessment_type_scope.length === 0 || c.assessment_type_scope.includes('lz')).length;
    } catch { n = 0; }
    out.controls += n;
    out.batches += Math.ceil(n / LZ_LIVE_COMPLIANCE_BATCH);
  }
  return out;
}

export interface LzLiveRunEstimate {
  basis: 'measured' | 'tokens' | 'none' | 'no-llm';
  usd: number | null;
  batches: LzLiveBatchCount;
  run?: string;
  runModel?: string;
  rates?: ModelRates;
  reason?: string;
}

/** The estimate of a run with `batches` Pass 11 calls on `model`; `configured` false: no LLM provider. */
export function estimateLzLiveRun(o: { configured: boolean; model?: string; connector?: string; rates?: ModelRates; batches: LzLiveBatchCount; runs: readonly LzLiveRunCost[] }): LzLiveRunEstimate {
  if (!o.configured) return { basis: 'no-llm', usd: 0, batches: o.batches, reason: 'no LLM provider configured' };
  if (o.batches.batches === 0) return { basis: 'no-llm', usd: 0, batches: o.batches, reason: 'no control of the selected frameworks goes to the LLM' };
  const ref = o.runs.find((r) => r.calls > 0 && (r.costUsd > 0 || r.tokensIn + r.tokensOut > 0));
  if (!ref) return { basis: 'none', usd: null, batches: o.batches, reason: 'no earlier LZ live run of this landing zone with LLM calls' };
  const sameModel = !!o.model && ref.model === o.model && (!o.connector || !ref.connector || ref.connector === o.connector);
  if (sameModel && ref.costUsd > 0) return { basis: 'measured', usd: (ref.costUsd / ref.calls) * o.batches.batches, batches: o.batches, run: ref.run };
  if (!o.rates) return { basis: 'none', usd: null, batches: o.batches, run: ref.run, reason: `no price for ${o.model ?? 'the model of this run'}` };
  const usd = tokenCostUsd((ref.tokensIn / ref.calls) * o.batches.batches, (ref.tokensOut / ref.calls) * o.batches.batches, o.rates);
  return { basis: 'tokens', usd, batches: o.batches, run: ref.run, ...(ref.model && ref.model !== o.model ? { runModel: ref.model } : {}), rates: o.rates };
}

/** The "Estimated cost" value of the Review step. */
export function lzLiveEstimateText(e: LzLiveRunEstimate): string {
  const calls = `${e.batches.batches} Pass 11 call(s) for ${e.batches.controls} control(s)`;
  switch (e.basis) {
    case 'no-llm': return `no LLM call (${e.reason ?? 'none needed'})`;
    case 'none': return `no estimate (${e.reason ?? 'no earlier run'}); ${calls}`;
    case 'measured': return `about ${formatUsd(e.usd ?? 0)}: ${calls} at the cost per call measured in run ${e.run}`;
    case 'tokens': {
      const r = e.rates!;
      const from = e.runModel ? `the tokens per call of run ${e.run} (${e.runModel})` : `the tokens per call of run ${e.run}`;
      return `about ${formatUsd(e.usd ?? 0)}: ${calls}, ${from} at ${r.inputPerMillion}/${r.outputPerMillion} USD per 1M tokens, ${ratesSourceText(r)}`;
    }
  }
}

/** Workspace LLM of the run (providers.llm.primary of the workspace .swao.yml), as the host reads it. */
export function readLzLiveLlm(workspace: string | undefined, env: Readonly<Record<string, string | undefined>> = process.env): { configured: boolean; connector?: string; type?: string; model?: string } {
  let primary: Record<string, unknown> = {};
  let environments = false;
  if (workspace) {
    try {
      const doc = (loadYaml(readFileSync(join(workspace, '.swao.yml'), 'utf-8')) ?? {}) as Record<string, unknown>;
      const llm = ((doc['providers'] ?? {}) as Record<string, unknown>)['llm'] as Record<string, unknown> | undefined;
      primary = (llm?.['primary'] ?? {}) as Record<string, unknown>;
      environments = !!llm?.['environments'];
    } catch { /* no workspace LLM */ }
  }
  const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);
  const connector = str(primary['connector']) ?? str(env['SWAO_LLM_CONNECTOR']);
  const type = str(primary['type']) ?? str(env['SWAO_LLM_PROVIDER']);
  const model = str(primary['model']) ?? str(env['SWAO_LLM_MODEL']);
  return { configured: !!(connector || type || environments), ...(connector ? { connector } : {}), ...(type ? { type } : {}), ...(model ? { model } : {}) };
}

/** The rows, subtitle and guidance of the LZ Live Review step (Design 120 section 14.3). */
export interface LzLiveReviewView {
  subtitle: string;
  rows: Array<{ label: string; value: string }>;
  /** True when Enter starts LLM calls: the step holds Enter while the guidance is open (Design 126 section 7.8). */
  paid: boolean;
  estimate: LzLiveRunEstimate;
  guidance: { title: string; what: string; sections: Array<{ label: string; text: string }>; cli: string };
}

export function lzLiveReviewView(o: {
  workspace: string | undefined;
  lzId: string;
  lzLabel: string;
  scopes: readonly string[];
  frameworks: readonly string[];
  acceptWriteCapableCredentials: boolean;
  acceptUnverifiedReadOnly: boolean;
  env?: Readonly<Record<string, string | undefined>>;
  /** Rates of the model (modelRates), resolved by the caller; undefined when unknown. */
  ratesOf?: (connector: string | undefined, model: string) => ModelRates | undefined;
  /** Default model of a connector, resolved by the caller. */
  defaultModelOf?: (connector: string) => string | undefined;
}): LzLiveReviewView {
  const llm = readLzLiveLlm(o.workspace, o.env);
  const model = llm.model ?? (llm.connector ? o.defaultModelOf?.(llm.connector) : undefined);
  const rates = model ? o.ratesOf?.(llm.connector, model) : undefined;
  const estimate = estimateLzLiveRun({
    configured: llm.configured, ...(model ? { model } : {}), ...(llm.connector ? { connector: llm.connector } : {}), ...(rates ? { rates } : {}),
    batches: lzLiveBatchCount(o.workspace, o.frameworks), runs: readLzLiveRunCosts(o.workspace, o.lzId),
  });
  const llmText = llm.connector ? `${llm.connector} / ${model ?? 'connector default model'}` : llm.type ? `${llm.type}${model ? ` / ${model}` : ''}` : 'none configured (the controls stay UNKNOWN)';
  const overrides = [o.acceptWriteCapableCredentials ? 'write-capable credential accepted for this run' : '', o.acceptUnverifiedReadOnly ? 'unverified read-only accepted for this run' : ''].filter(Boolean);
  const paid = estimate.basis !== 'no-llm';
  return {
    subtitle: paid ? 'The compliance evaluation (Pass 11) calls the LLM; the cost is charged by the provider.' : 'The run makes no LLM call.',
    rows: [
      { label: 'Landing zone', value: o.lzLabel },
      { label: 'Scopes', value: o.scopes.join(', ') },
      { label: 'Frameworks', value: o.frameworks.length > 0 ? o.frameworks.join(', ') : 'none' },
      ...(estimate.batches.ruleOnly.length > 0 ? [{ label: 'By rule', value: `${estimate.batches.ruleOnly.join(', ')} (policy baseline, no LLM call)` }] : []),
      { label: 'Read-only', value: overrides.length > 0 ? overrides.join('; ') : 'verified by the probe' },
      { label: 'LLM', value: paid ? llmText : `${llmText} (not called)` },
      { label: 'Estimated cost', value: lzLiveEstimateText(estimate) },
    ],
    paid,
    estimate,
    guidance: {
      title: 'Review',
      what: 'What the run does and what its LLM calls cost. Confirming starts the run; going back keeps every choice.',
      sections: [
        { label: 'Evaluation', text: 'The run reads the selected scopes, turns the posture into signals and evaluates every selected framework with the compliance evaluation of the other assessments (Pass 11). A policy baseline is decided by rule, without the LLM. Without an LLM provider the controls stay UNKNOWN.' },
        { label: 'Cost basis', text: 'One LLM call per batch of 20 controls per framework (the controls in scope for a landing zone run). The price per call is the one measured in the newest earlier live run of this landing zone with the same model, else its tokens per call at the price of this model. Without such a run, or without a price, there is no estimate. Retries of controls an answer left out add calls.' },
        { label: 'Cancel', text: 'The run screen cancels the run and returns here.' },
      ],
      cli: `swao assess --type landing-zone-live --lz ${o.lzId}${o.scopes.map((s) => ` --scope ${s}`).join('')} --frameworks ${o.frameworks.join(',')}`,
    },
  };
}
