// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  CLI: Pass 11 of the Landing Zone Live Assessment (#4643)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4643 (Design 120 section 8.5): the host side of the LZ live compliance
// evaluation. module-landing-zone builds the posture signals and calls this
// evaluator (injected as `evaluateCompliance`, like the organisational
// documents of #4050), because the evaluator (module-framework) and the LLM
// provider belong to the host. Pass 11 runs with its rules unchanged:
//   - workspacePath landing-zones/<lz-id> (two levels below the workspace
//     root, as an app folder), so the workspace community catalogue resolves;
//   - assessmentType landing-zone-live (scope token lz, the single posture
//     check rule), the selected frameworks, the posture signals in memory, the
//     workspace framework_context and the baseline rule decisions;
//   - the workspace LLM (providers.llm of the workspace .swao.yml, pass comp),
//     the LLM cache under landing-zones/<lz-id>/wsp/cache/llm/ and the usage
//     tracker; without a usable provider every evaluated control is UNKNOWN
//     (no_llm_provider), as in an application run.

import { runCompliancePass } from '@swao/module-framework';
import { createLlmProvider, getLastGatewayProvenance, LlmCacheLayer, UsageTrackingLlmProvider } from '@swao/module-llm-providers';
import type { LlmProvider, LlmProviderConfig } from '@swao/module-llm-providers';
import type { LzLiveComplianceEvaluator } from '@swao/module-landing-zone';
import { preflightLlmProvider, llmUnavailableWarning, type LlmProviderFactory } from './assess-llm-preflight.js';

export interface LzLiveComplianceHostOptions {
  /** providers.llm of the workspace .swao.yml (readLlmPrimaryConfig), undefined when absent. */
  llmConfig: LlmProviderConfig | undefined;
  /** False skips the LLM cache (tests, --no-cache). Default true. */
  cache?: boolean;
  /** `--skip-llm`: no LLM call at all, whatever is configured (the controls stay UNKNOWN). */
  skipLlm?: boolean;
  /** Provider factory (tests inject a mock). */
  factory?: LlmProviderFactory;
  /** Environment for the provider detection (tests). */
  env?: Readonly<Record<string, string | undefined>>;
}

/** True when an LLM provider is configured (the rule of `swao assess`, llmConfigured). */
export function lzLiveLlmConfigured(cfg: LlmProviderConfig | undefined, env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return Boolean(cfg?.connector || env['SWAO_LLM_CONNECTOR'] || (cfg?.type ?? env['SWAO_LLM_PROVIDER']) || cfg?.environments);
}

/** The evaluator the host injects into runLzLiveAssessment. */
export function lzLiveComplianceEvaluator(o: LzLiveComplianceHostOptions): LzLiveComplianceEvaluator {
  return async (input) => {
    const factory = o.factory ?? createLlmProvider;
    const cfg: LlmProviderConfig | undefined = o.llmConfig ? { ...o.llmConfig, workspaceRoot: input.workspaceRoot } : undefined;
    let raw: LlmProvider | undefined;
    let tracking: UsageTrackingLlmProvider | undefined;
    if (o.skipLlm === true) {
      input.progress('[info] --skip-llm: no LLM calls in this run; the compliance controls stay UNKNOWN (no_llm_provider).');
    } else if (!lzLiveLlmConfigured(cfg, o.env ?? process.env)) {
      input.progress('[warn] No LLM provider configured: the compliance controls stay UNKNOWN (no_llm_provider). Set providers.llm in the workspace .swao.yml to evaluate them.');
    } else {
      const pre = preflightLlmProvider(factory, input.lzId, cfg);
      if (!pre.available) {
        input.progress(llmUnavailableWarning(pre.reason));
      } else {
        raw = factory(input.lzId, 'comp', cfg);
        const base = o.cache === false ? raw : new LlmCacheLayer(raw, input.lzDir, 30, false);
        tracking = new UsageTrackingLlmProvider(base);
      }
    }
    input.progress(`compliance: Pass 11 over ${input.frameworks.length} framework(s) and ${input.signals.length} posture signal(s)${raw ? ` with ${raw.name} / ${raw.model}` : ' without an LLM'}`);
    const result = await runCompliancePass({
      appId: input.lzId,
      sourcePath: '',
      workspacePath: input.lzDir,
      iter: 1,
      assessedAt: input.assessedAt,
      ...(tracking ? { llm: tracking } : {}),
      assessmentType: 'landing-zone-live',
      regimesActive: [...input.frameworks],
      signals: [...input.signals],
      ...(input.frameworkContext ? { frameworkContext: input.frameworkContext } : {}),
      ...(input.baselineDecisions ? { baselineDecisions: input.baselineDecisions } : {}),
    });
    if (!raw || !tracking) return { result };
    const u = tracking.snapshot();
    const connector = cfg?.connector ?? getLastGatewayProvenance()?.connector_id;
    return {
      result,
      llm: {
        provider: raw.name, model: raw.model, ...(connector ? { connector } : {}),
        calls: u.call_count, tokens_in: u.input_tokens, tokens_out: u.output_tokens, cost_usd: u.cost_usd,
      },
    };
  };
}
