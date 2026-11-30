// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  CLI orchestrator
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// LLM prompt-trace writer (#1709, #3447, Design 032 section 11.6).
// #4562: every call of a pass is traced (PassTraceCollector + writePassLlmTraces).
//
// #3447: the per-pass trace (post-redaction prompt + raw model response) is
// masked at WRITE time. The post-run sweep (report-scrub.ts) only covers the
// run directory, and leg traces (LLM Assessment, <sink>/traces/) live outside
// it. Masking happens on the string fields BEFORE JSON.stringify, so the
// mask sees the text as the model wrote it (#3456 also lets the core pattern
// match backslash-escaped quotes after serialisation).
//
// - prompt: already redacted by scrubForEgress; guardSecretText masks any
//   remaining credential values and secret shapes.
// - response: never redacted before; redactReportText applies the report
//   redactor classes (including `credential`) and the secret guard.
//
// Raw values are never logged; only class counts reach the redaction report.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractCredentialValues, guardSecretText, maskKnownSecret, recordRedaction, redactPreLlm } from '@swao/core';
import { completeVisionWithUsage, completeWithUsage } from '@swao/module-llm-providers';
import type { LlmCompletion, LlmProvider, LlmTrace, LlmUsage } from '@swao/module-llm-providers';
import { redactReportText } from './report-scrub.js';
import type { PreLlmRedactionCounts } from './redact-pre-llm.js';

export interface LlmTraceInput {
  /** `<num>-<passKey>`, also the file name stem. */
  pass: string;
  callIndex: number;
  leg?: string;
  model: string;
  connector: string;
  /** Post-redaction prompt as sent to the provider. */
  scrubbedPrompt: string;
  /** Raw model response (unredacted). */
  response: string;
  responseTokens?: number;
  timestamp?: string;
  /** #4562: true when the answer came from the LLM cache or a cassette (#4554). */
  cached?: boolean;
  /** #4562: set on the last file of a pass that reached MAX_LLM_TRACES_PER_PASS. */
  untracedCalls?: number;
}

export interface LlmTraceFile {
  pass: string;
  call_index: number;
  leg?: string;
  model: string;
  connector: string;
  timestamp: string;
  prompt: {
    chars: number;
    tokens_est: number;
    redacted_placeholders: number;
    note: string;
    content: string;
  };
  response: {
    chars: number;
    tokens?: number;
    parse_valid: boolean;
    content: string;
  };
  /** #4562: present (true) only on a cache or cassette hit; no provider call was made. */
  cached?: true;
  /** #4562: present only on the last file of a capped pass: later calls were not traced. */
  untraced_calls?: number;
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** #3447: build the masked trace object; pure, no I/O. */
/**
 * #3447: credential values named anywhere in the prompt or response. A model
 * often answers in JSON (`password = \"value\"`) and can repeat the same value
 * bare in prose, where no keyword precedes it. Masking every literal
 * occurrence closes that gap. Values are read from the raw text and from a
 * quote-unescaped view. #3456: the core credential pattern now matches
 * backslash-escaped quotes itself; the unescaped view stays as defence in
 * depth. A value that carries JSON escape sequences (`Zx\\fake`) is also
 * added in its decoded form, so a decoded repeat in prose is masked too.
 */
function harvestCredentialValues(...texts: string[]): string[] {
  const values = new Set<string>();
  const add = (v: string): void => {
    values.add(v);
    if (!v.includes('\\') || v.includes('"')) return;
    try {
      const decoded: unknown = JSON.parse(`"${v}"`);
      if (typeof decoded === 'string' && decoded.length >= 3) values.add(decoded);
    } catch {
      // Not a valid JSON string body: keep the raw form only.
    }
  };
  for (const t of texts) {
    for (const v of extractCredentialValues(t)) add(v);
    for (const v of extractCredentialValues(t.replace(/\\"/g, '"').replace(/\\'/g, "'"))) add(v);
  }
  return [...values].sort((a, b) => b.length - a.length);
}

function maskLiterals(text: string, values: readonly string[]): { text: string; count: number } {
  let out = text;
  let count = 0;
  for (const v of values) {
    const next = maskKnownSecret(out, v);
    if (next !== out) {
      count += out.split(v).length - 1;
      out = next;
    }
  }
  return { text: out, count };
}

/** #3447: build the masked trace object; pure, no I/O. */
export function buildMaskedLlmTrace(input: LlmTraceInput): { trace: LlmTraceFile; counts: PreLlmRedactionCounts; masked: number } {
  const known = harvestCredentialValues(input.scrubbedPrompt, input.response);
  const promptLit = maskLiterals(input.scrubbedPrompt, known);
  const responseLit = maskLiterals(input.response, known);
  const prompt = guardSecretText(promptLit.text);
  const response = redactReportText(responseLit.text);
  const counts: PreLlmRedactionCounts = { ...response.counts };
  counts.secret_shape += prompt.count;
  counts.credential += promptLit.count + responseLit.count;
  const masked = Object.values(counts).reduce((a, b) => a + b, 0);
  const trace: LlmTraceFile = {
    pass: input.pass,
    call_index: input.callIndex,
    leg: input.leg,
    model: input.model,
    connector: input.connector,
    timestamp: input.timestamp ?? new Date().toISOString(),
    prompt: {
      chars: prompt.text.length,
      tokens_est: Math.ceil(prompt.text.length / 4),
      redacted_placeholders: (prompt.text.match(/\[REDACTED/g) ?? []).length,
      note: 'post-redaction only -- [REDACTED...] markers in place',
      content: prompt.text,
    },
    response: {
      chars: response.text.length,
      tokens: input.responseTokens,
      // Shape check on the raw text; a boolean carries no value.
      parse_valid: isJson(input.response),
      content: response.text,
    },
    // #4562: optional fields, set only when they apply, so the file of a
    // provider call keeps the call-1 format readers already parse.
    ...(input.cached ? { cached: true as const } : {}),
    ...(input.untracedCalls ? { untraced_calls: input.untracedCalls } : {}),
  };
  return { trace, counts, masked };
}

/**
 * #3447: write one masked trace file to `dir` (run-dir `llm-traces/` or a
 * leg traces directory outside the run dir). Returns the file path.
 */
export function writeMaskedLlmTrace(dir: string, input: LlmTraceInput): string {
  const { trace, counts, masked } = buildMaskedLlmTrace(input);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${input.pass}-call-${input.callIndex}.json`);
  writeFileSync(file, JSON.stringify(trace, null, 2), 'utf-8');
  if (masked > 0) {
    // Audit trail only: class counts, never values.
    recordRedaction({
      surface: 'report_write',
      provider: 'llm-trace-writer',
      model: `${input.pass}-call-${input.callIndex}.json`,
      input_chars: input.scrubbedPrompt.length + input.response.length,
      scrubbed_chars: trace.prompt.content.length + trace.response.content.length,
      counts,
    });
  }
  return file;
}

// ---------------------------------------------------------------------
// #4562: every LLM call of a pass is traced, not only the first one.
// ---------------------------------------------------------------------

/**
 * #4562: upper bound of trace files per pass. Pass 11 sends one call per
 * control batch plus the RETRY batches, so a large regime set can reach a
 * few hundred calls. Calls sent after the cap are counted, not stored, and
 * the last file written names how many were left out (`untraced_calls`).
 */
export const MAX_LLM_TRACES_PER_PASS = 200;

/** One recorded call of a pass (#4562). */
export interface PassTraceEntry {
  /** Send sequence within the pass (0-based); orders the files under concurrency (#3284). */
  seq: number;
  /** Post-redaction prompt; never the pre-redaction text (CLAUDE.md 5.7). */
  scrubbedPrompt: string;
  /** Raw model response; masked by writeMaskedLlmTrace at write time (#3447). */
  response: string;
  responseTokens?: number;
  cached: boolean;
}

/**
 * #4562: provider wrapper that records the trace of every call of one pass.
 * The host places it between the cache layer (or the raw driver) and
 * UsageTrackingLlmProvider, so it sees cache hits and provider calls alike;
 * results pass through untouched (the `cached` flag keeps the #4554 counting).
 *
 * Cache hits carry no driver trace: the cache sits in front of the driver's
 * egress scrub, so the only prompt available is the pre-redaction one. It is
 * redacted here with redactPreLlm() before it is stored, so no unredacted
 * prompt reaches a trace file (CLAUDE.md 5.7). scrubForEgress() is not
 * called: it records an egress event, and a cache hit is no egress.
 */
export class PassTraceCollector implements LlmProvider {
  private readonly inner: LlmProvider;
  private readonly cap: number;
  private readonly entries: PassTraceEntry[] = [];
  private sendSeq = 0;
  private untraced = 0;
  completeVision?: (prompt: string, images: Buffer[]) => Promise<string>;
  completeVisionDetailed?: (prompt: string, images: Buffer[]) => Promise<LlmCompletion>;

  get name(): LlmProvider['name'] { return this.inner.name; }
  get model(): string { return this.inner.model; }
  get maxConcurrency(): number | undefined { return this.inner.maxConcurrency; }

  constructor(inner: LlmProvider, cap: number = MAX_LLM_TRACES_PER_PASS) {
    this.inner = inner;
    this.cap = cap;
    // Exposed only when the inner provider supports vision, so wrappers that
    // probe `completeVision` (UsageTrackingLlmProvider) behave as before.
    if (inner.completeVision) {
      this.completeVisionDetailed = async (prompt: string, images: Buffer[]): Promise<LlmCompletion> => {
        const seq = this.sendSeq++;
        const result = await completeVisionWithUsage(inner, prompt, images);
        this.record(seq, prompt, result);
        return result;
      };
      this.completeVision = async (prompt: string, images: Buffer[]): Promise<string> =>
        (await this.completeVisionDetailed!(prompt, images)).text;
    }
  }

  async complete(prompt: string): Promise<string> {
    return (await this.completeDetailed(prompt)).text;
  }

  async completeDetailed(prompt: string): Promise<LlmCompletion> {
    // #3284: the sequence is taken at send time; concurrent calls (Pass 11) finish out of order.
    const seq = this.sendSeq++;
    const result = await completeWithUsage(this.inner, prompt);
    this.record(seq, prompt, result);
    return result;
  }

  /** @deprecated #3301: forwarded for providers that read shared state. */
  getLastUsage(): LlmUsage | undefined { return this.inner.getLastUsage?.(); }
  getLastTrace(): LlmTrace | undefined { return this.inner.getLastTrace?.(); }

  private record(seq: number, prompt: string, result: LlmCompletion): void {
    const cached = result.cached === true;
    // A provider call without a trace (third-party driver) has no
    // post-redaction prompt to show; it is not traced, as before #4562.
    if (!cached && !result.trace) return;
    // The cap is decided by send sequence, so the kept files are the first
    // calls sent, whatever order they finish in.
    if (seq >= this.cap) { this.untraced += 1; return; }
    this.entries.push({
      seq,
      scrubbedPrompt: cached ? redactPreLlm(prompt).text : result.trace!.scrubbedPrompt,
      response: cached ? result.text : result.trace!.response,
      ...(!cached && result.usage ? { responseTokens: result.usage.output_tokens } : {}),
      cached,
    });
  }

  /** Recorded calls in send order (#4562). */
  traces(): PassTraceEntry[] {
    return [...this.entries].sort((a, b) => a.seq - b.seq);
  }

  /** Answered calls sent after the cap and therefore not stored (#4562). */
  untracedCalls(): number {
    return this.untraced;
  }
}

/**
 * #4562: write one masked file per recorded call, `<pass>-call-<n>.json`,
 * n = 1.. in send order, so call 1 is still the first call sent (the file
 * written before #4562). The last file of a capped pass carries
 * `untraced_calls`. Returns the file paths.
 */
export function writePassLlmTraces(
  dir: string,
  collector: PassTraceCollector,
  meta: { pass: string; leg?: string; model: string; connector: string },
): string[] {
  const entries = collector.traces();
  const untraced = collector.untracedCalls();
  return entries.map((e, i) => writeMaskedLlmTrace(dir, {
    pass: meta.pass,
    callIndex: i + 1,
    leg: meta.leg,
    model: meta.model,
    connector: meta.connector,
    scrubbedPrompt: e.scrubbedPrompt,
    response: e.response,
    responseTokens: e.responseTokens,
    cached: e.cached,
    ...(i === entries.length - 1 && untraced > 0 ? { untracedCalls: untraced } : {}),
  }));
}
