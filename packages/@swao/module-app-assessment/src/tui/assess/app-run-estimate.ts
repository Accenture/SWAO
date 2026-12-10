// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module, cost estimate of the Review step
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4620 (owner decision 2026-12-05): the Review step of the Application
// Assessment shows what the LLM calls of the run cost, where an estimate is
// available. The basis is the newest earlier run of the same app
// (apps/<id>/wsp/runs/<run>/run-manifest.json, `pass_stats` per pass and the
// `llm` block), limited to the LLM passes of this run:
// - measured: that run used the same model (and connector), so the cost of
//   the selected passes is taken as recorded;
// - tokens: another model, so the tokens of the selected passes are priced at
//   the rates of this run's model (modelRates, as the LLM Assessment Review);
// - none: no earlier run with LLM calls, or no price for the model.
// No call-count guess is made: an application run's calls depend on the
// frameworks and inputs (Pass 11 makes one call per control batch), so a
// figure without an earlier run would mislead. The price arithmetic and the
// USD text are the shared ones of @swao/module-llm-providers.

import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { formatUsd, ratesSourceText, tokenCostUsd, type ModelRates } from '@swao/module-llm-providers';

/** The passes that call the LLM (03, 04, 09, 11, 12), by their long names in run-manifest.json. */
export const LLM_PASS_NAMES: readonly string[] = ['data_classification', 'context_ingestion', 'synthesis', 'compliance_evaluation', 'block_assessments'];

interface PassCost { tokensIn: number; tokensOut: number; costUsd: number; llmCalls: number }

/** The LLM figures of one earlier run of the app. */
export interface AppRunCost {
  run: string;
  model?: string;
  connector?: string;
  passes: ReadonlyMap<string, PassCost>;
}

export interface AppRunEstimate {
  basis: 'measured' | 'tokens' | 'none' | 'no-llm';
  usd: number | null;
  /** The run the figures come from. */
  run?: string;
  /** Its model, when it differs from this run's (tokens basis). */
  runModel?: string;
  rates?: ModelRates;
  /** LLM calls of the selected passes in that run. */
  calls?: number;
  /** Selected LLM passes the run has no figure for (answered from the cache, or not run). */
  notCounted: string[];
  /** Why there is no estimate. */
  reason?: string;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** The earlier runs of the app with LLM calls, newest first. Never throws. */
export function readAppRunCosts(workspace: string | null, app: string, max = 10): AppRunCost[] {
  if (!workspace || !app) return [];
  const dir = join(workspace, 'apps', app, 'wsp', 'runs');
  let runs: string[] = [];
  try { runs = readdirSync(dir).filter((r) => existsSync(join(dir, r, 'run-manifest.json'))).sort().reverse(); } catch { return []; }
  const out: AppRunCost[] = [];
  for (const run of runs) {
    try {
      const m = JSON.parse(readFileSync(join(dir, run, 'run-manifest.json'), 'utf-8')) as {
        pass_stats?: Array<Record<string, unknown>>;
        llm?: { model?: unknown; provider?: unknown; gateway?: { connector_id?: unknown } };
      };
      const passes = new Map<string, PassCost>();
      for (const p of m.pass_stats ?? []) {
        if (typeof p['pass'] !== 'string' || num(p['llm_calls']) === 0) continue;
        passes.set(p['pass'], { tokensIn: num(p['tokens_in']), tokensOut: num(p['tokens_out']), costUsd: num(p['cost_usd']), llmCalls: num(p['llm_calls']) });
      }
      if (passes.size === 0) continue;
      const connector = typeof m.llm?.gateway?.connector_id === 'string' ? m.llm.gateway.connector_id : typeof m.llm?.provider === 'string' ? m.llm.provider : undefined;
      out.push({ run, ...(typeof m.llm?.model === 'string' ? { model: m.llm.model } : {}), ...(connector ? { connector } : {}), passes });
      if (out.length >= max) break;
    } catch { /* unreadable manifest: skip */ }
  }
  return out;
}

/**
 * The estimate of a run of `passes` (long names) with `model` on `connector`;
 * `rates` are the rates of that model (modelRates), undefined when unknown.
 */
export function estimateAppRun(opts: {
  passes: readonly string[];
  connector?: string;
  model?: string;
  rates?: ModelRates;
  runs: readonly AppRunCost[];
}): AppRunEstimate {
  const llm = opts.passes.filter((p) => LLM_PASS_NAMES.includes(p));
  if (llm.length === 0) return { basis: 'no-llm', usd: 0, notCounted: [] };
  // The newest run that has a figure (tokens or cost) for at least one selected LLM pass.
  const priced = (r: AppRunCost, p: string): boolean => { const c = r.passes.get(p); return !!c && (c.tokensIn + c.tokensOut > 0 || c.costUsd > 0); };
  const ref = opts.runs.find((r) => llm.some((p) => priced(r, p)));
  if (!ref) return { basis: 'none', usd: null, notCounted: [], reason: 'no earlier run of this app with LLM calls' };
  const counted = llm.filter((p) => priced(ref, p));
  const notCounted = llm.filter((p) => !priced(ref, p));
  const calls = counted.reduce((s, p) => s + (ref.passes.get(p)?.llmCalls ?? 0), 0);
  const sameModel = !!opts.model && ref.model === opts.model && (!opts.connector || !ref.connector || ref.connector === opts.connector);
  const measured = counted.reduce((s, p) => s + (ref.passes.get(p)?.costUsd ?? 0), 0);
  if (sameModel && measured > 0) return { basis: 'measured', usd: measured, run: ref.run, calls, notCounted };
  if (!opts.rates) {
    return { basis: 'none', usd: null, run: ref.run, notCounted, reason: `no price for ${opts.model ?? 'the model of this run'}` };
  }
  const usd = counted.reduce((s, p) => {
    const c = ref.passes.get(p)!;
    return s + tokenCostUsd(c.tokensIn, c.tokensOut, opts.rates!);
  }, 0);
  return { basis: 'tokens', usd, run: ref.run, ...(ref.model && ref.model !== opts.model ? { runModel: ref.model } : {}), rates: opts.rates, calls, notCounted };
}

/** The "Estimated cost" value of the Review step. */
export function appEstimateText(e: AppRunEstimate): string {
  const missing = e.notCounted.length > 0 ? `; not counted: ${e.notCounted.join(', ')} (no figure in that run)` : '';
  switch (e.basis) {
    case 'no-llm': return 'no LLM call (no LLM pass selected)';
    case 'none': return `no estimate (${e.reason ?? 'no earlier run'})`;
    case 'measured': return `about ${formatUsd(e.usd ?? 0)}, measured in run ${e.run} (${e.calls} LLM calls)${missing}`;
    case 'tokens': {
      const r = e.rates!;
      const from = e.runModel ? `the tokens of run ${e.run} (${e.runModel})` : `the tokens of run ${e.run}`;
      return `about ${formatUsd(e.usd ?? 0)}, ${from} at ${r.inputPerMillion}/${r.outputPerMillion} USD per 1M tokens, ${ratesSourceText(r)}${missing}`;
    }
  }
}
