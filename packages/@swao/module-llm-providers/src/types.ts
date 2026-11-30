// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  LLM providers module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

export interface LlmUsage {
  /** Prompt / input tokens consumed by the call. */
  input_tokens: number;
  /** Completion / output tokens produced by the call. */
  output_tokens: number;
  /**
   * USD cost of this single call: the cost the provider billed (OpenRouter
   * usage accounting), else an estimate from the connector rates or a code
   * price table (Anthropic / OpenAI). For local models (Ollama) cost_usd is 0.
   */
  cost_usd: number;
  /**
   * #4372: where cost_usd comes from, when the driver knows it.
   * 'billed' = the cost the gateway reported in the response (OpenRouter
   * usage accounting); 'configured' = computed from the connector's rates
   * or a code price table (a list price estimate, never 'billed');
   * 'none' = no price known (cost_usd is 0 but means "not priced").
   * Absent = the driver does not say (legacy drivers).
   */
  cost_source?: 'billed' | 'configured' | 'none';
}

export type LlmProviderName = 'anthropic' | 'openai' | 'ollama' | 'open-llm-provider' | 'stub' | 'bedrock';

/** Post-redaction prompt and raw model response captured from one LLM call.
 *  The scrubbedPrompt is ALWAYS post-redaction (#1709 / CLAUDE.md §5.7). */
export interface LlmTrace {
  scrubbedPrompt: string;
  response: string;
}

/** Tool definition in Anthropic-compatible format (used by SWAO Chat tool-calling, #2915). */
export interface LlmTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/** Parameters of a tool-calling chat (#2915). */
export interface LlmToolChatParams {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  tools: LlmTool[];
  onToolCall: (name: string, input: Record<string, unknown>) => Promise<string>;
  maxIterations?: number;
}

/**
 * Result of one LLM call together with its own usage (#3301). Concurrent
 * calls on one provider (Pass 11, #3222 / #3284) each get their own usage
 * here, which the shared `getLastUsage()` state cannot guarantee.
 */
export interface LlmCompletion {
  text: string;
  /** Tokens and cost of this call (summed over every tool-call iteration).
   *  Undefined when the provider does not surface usage. */
  usage: LlmUsage | undefined;
  /** Post-redaction prompt + response of this call; never pre-redaction
   *  content (#1709 / CLAUDE.md section 5.7). */
  trace?: LlmTrace;
  /** #4554: true when the answer came from the LLM cache or a fixture cassette (no provider call). */
  cached?: boolean;
}

export interface LlmProvider {
  /** Provider type identifier; recorded in run-manifest.llm.provider. */
  readonly name: LlmProviderName;
  /** Model identifier (e.g. 'claude-opus-4-7', 'llama3', 'stub-fixture');
   *  recorded in run-manifest.llm.model. */
  readonly model: string;
  /**
   * In-flight request limit of this provider's endpoint (#3284, D-14):
   * `providers.llm.max_concurrency` in .swao.yml, else the gateway
   * connector's `max_concurrency`, else 4. Optional: fixtures and stubs omit
   * it. Wrappers forward it so callers such as Pass 11 size their fan-out.
   */
  readonly maxConcurrency?: number;
  complete(prompt: string): Promise<string>;
  /**
   * Multi-turn chat with dynamic MCP tool-calling (#2915).
   * Passes tool definitions to the LLM; handles tool_use -> MCP call -> tool_result loop.
   * Optional: providers that do not support tool calling leave this undefined.
   * Callers must check before invoking.
   */
  completeWithTools?(params: {
    system: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    tools: LlmTool[];
    onToolCall: (name: string, input: Record<string, unknown>) => Promise<string>;
    maxIterations?: number;
  }): Promise<string>;
  /**
   * Vision-capable completion (#1802). Sends one or more JPEG image buffers
   * alongside a text prompt. Optional -- providers that do not support vision
   * leave this undefined; callers must check before calling.
   * NOTE: images are NOT redacted. Cloud providers (anthropic, openai) will
   * receive raw screenshot data. Use only when `assessment.vision_analysis: true`
   * is explicitly set in .swao.yml (sovereignty warning shown at run start).
   */
  completeVision?(prompt: string, images: Buffer[]): Promise<string>;
  /** `complete()` returning the call's own usage and trace (#3301). */
  completeDetailed?(prompt: string): Promise<LlmCompletion>;
  /** `completeVision()` returning the call's own usage and trace (#3301). */
  completeVisionDetailed?(prompt: string, images: Buffer[]): Promise<LlmCompletion>;
  /** `completeWithTools()` returning the usage summed over all iterations (#3301). */
  completeWithToolsDetailed?(params: LlmToolChatParams): Promise<LlmCompletion>;
  /**
   * Usage from the most recent `complete()` call. Optional: providers
   * that do not surface usage (e.g. older fixtures or third-party
   * drivers) return undefined. The assess.ts accumulator skips those
   * silently rather than fail.
   *
   * @deprecated #3301: shared provider state; under concurrent calls it can
   * belong to another call. Read `usage` from the `*Detailed()` result
   * instead (see `completeWithUsage()`); kept only as a fallback for
   * providers without the detailed methods.
   */
  getLastUsage?(): LlmUsage | undefined;
  /**
   * Post-redaction prompt + raw response from the most recent successful
   * `complete()` call. Optional -- providers that cannot guarantee the
   * prompt is post-redaction (e.g. stub fixtures) return undefined.
   * Never contains pre-redaction content (#1709 / CLAUDE.md §5.7).
   */
  getLastTrace?(): LlmTrace | undefined;
}

// ---------------------------------------------------------------------
// Anthropic price table (USD per 1M tokens, model -> [input, output])
// Update when Anthropic publishes new pricing.
// ---------------------------------------------------------------------
const ANTHROPIC_PRICING_PER_MTOK: Record<string, { input: number; output: number }> = {
  // Anthropic model table of 2026-10-06 (#4475). Claude Haiku 5.5: rate for prompts up to 100K tokens.
  'claude-opus-5-5':            { input:  4.00, output: 20.00 },
  'claude-sonnet-5-5':          { input:  2.00, output: 10.00 },
  'claude-haiku-5-5':           { input:  0.10, output:  0.50 },
  'claude-fable-5-1':           { input: 10.00, output: 50.00 },
  'claude-opus-4-7':            { input:  5.00, output: 25.00 },
  'claude-sonnet-4-6':          { input:  3.00, output: 15.00 },
  'claude-haiku-4-5':           { input:  1.00, output:  5.00 },
  'claude-haiku-4-5-20251001':  { input:  1.00, output:  5.00 },
};

export function anthropicCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const price = ANTHROPIC_PRICING_PER_MTOK[model];
  if (!price) return 0;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

/** #4372: rates of one model in USD per 1M tokens (connector yaml or code table). */
export interface CostRates { inputPerMillion: number; outputPerMillion: number }

/** #4372: rates of the Anthropic code table; undefined when the model is not in it. */
export function anthropicTableRates(model: string): CostRates | undefined {
  const price = ANTHROPIC_PRICING_PER_MTOK[model];
  return price ? { inputPerMillion: price.input, outputPerMillion: price.output } : undefined;
}

/**
 * #4372: cost and cost source of a native driver call priced from rates
 * (connector yaml rates or a code price table): `configured` when rates are
 * known, `none` (cost 0, meaning not priced) when the model has no price.
 * `billed` is reserved for a cost the provider returned in its response.
 */
export function ratedUsageCost(
  rates: CostRates | undefined, inputTokens: number, outputTokens: number,
): { cost_usd: number; cost_source: 'configured' | 'none' } {
  if (!rates) return { cost_usd: 0, cost_source: 'none' };
  return {
    cost_usd: (inputTokens * rates.inputPerMillion + outputTokens * rates.outputPerMillion) / 1_000_000,
    cost_source: 'configured',
  };
}

// ---------------------------------------------------------------------
// OpenAI price table (USD per 1M tokens, model -> [input, output])
// Update when OpenAI publishes new pricing. Unknown models yield 0
// (run-manifest still records token counts; cost is best-effort).
// #0330 sprint-036.
// ---------------------------------------------------------------------
const OPENAI_PRICING_PER_MTOK: Record<string, { input: number; output: number }> = {
  // GPT-4o family (legacy but widely available 2025+)
  'gpt-4o':                     { input:  2.50, output: 10.00 },
  'gpt-4o-mini':                { input:  0.15, output:  0.60 },
  // GPT-5 family (current line; pricing snapshot at sprint-036 authoring)
  'gpt-5':                      { input: 10.00, output: 30.00 },
  'gpt-5-mini':                 { input:  0.50, output:  2.00 },
  'gpt-5-nano':                 { input:  0.10, output:  0.40 },
};

export function openaiCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const price = OPENAI_PRICING_PER_MTOK[model];
  if (!price) return 0;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

/** #4372: rates of the OpenAI code table; undefined when the model is not in it. */
export function openaiTableRates(model: string): CostRates | undefined {
  const price = OPENAI_PRICING_PER_MTOK[model];
  return price ? { inputPerMillion: price.input, outputPerMillion: price.output } : undefined;
}

// ---------------------------------------------------------------------
// Embedding interfaces (Design 082 §5.2)
// EmbeddingProvider covers any vector-embedding endpoint (TEI 1.8,
// OpenAI embeddings, etc.).  The completions and embedding concerns are
// intentionally separated: a single deployment may expose both via
// different paths / models.
// ---------------------------------------------------------------------

/** Result returned by EmbeddingProvider.embed(). */
export interface EmbeddingResult {
  /** Dense float vector; dimension determined by the model. */
  vector: number[];
  /** Token count for cost/quota tracking; 0 when not surfaced by the endpoint. */
  input_tokens: number;
  /** USD cost; 0 for on-premise models. */
  cost_usd: number;
}

/** Generic embedding provider interface (Design 082 §5.2). */
export interface EmbeddingProvider {
  /** Provider + model identifier for run-manifest recording. */
  readonly name: string;
  /** Model identifier. */
  readonly model: string;
  /** Embed a single text string. */
  embed(text: string): Promise<EmbeddingResult>;
  /**
   * Embed a batch of strings.
   * Default: sequential calls to embed().
   * Implementations may override for true batched HTTP calls.
   */
  embedBatch?(texts: string[]): Promise<EmbeddingResult[]>;
}
