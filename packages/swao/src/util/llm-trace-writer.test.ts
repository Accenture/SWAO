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

// #3447: LLM prompt traces are masked at write time, in the run dir and in a
// leg traces directory outside the run dir (never reached by the sweep).
// Drives the host composition: a mocked provider behind
// UsageTrackingLlmProvider, getFirstTrace() -> writeMaskedLlmTrace().

import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UsageTrackingLlmProvider } from '@swao/module-llm-providers';
import type { LlmCompletion, LlmProvider, LlmTrace } from '@swao/module-llm-providers';
import { buildMaskedLlmTrace, MAX_LLM_TRACES_PER_PASS, PassTraceCollector, writeMaskedLlmTrace, writePassLlmTraces } from './llm-trace-writer.js';

const PLANTED = 'Zx9-fake-Pw42'; // gitleaks:allow (synthetic #3447 fixture)
const PLANTED_TOKEN = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'; // gitleaks:allow (synthetic)

/** Mocked provider: the raw response repeats a credential in prose and JSON. */
class LeakyProvider implements LlmProvider {
  readonly name = 'stub' as const;
  readonly model = 'leaky';
  private last: LlmTrace | undefined;
  async complete(prompt: string): Promise<string> {
    const response =
      `{"finding":"hard-coded password = \\"${PLANTED}\\" in config"}\n` +
      `Note: the token ${PLANTED_TOKEN} and password = "${PLANTED}" were seen.`;
    // The prompt was scrubbed for egress, but a credential slipped through.
    this.last = { scrubbedPrompt: `${prompt} db password = "${PLANTED}"`, response };
    return response;
  }
  getLastTrace(): LlmTrace | undefined { return this.last; }
}

describe('writeMaskedLlmTrace (#3447)', () => {
  let root: string | undefined;
  afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined; });

  it('never writes the planted credential into run-dir or out-of-run-dir trace files', async () => {
    root = mkdtempSync(join(tmpdir(), 'swao-trace-'));
    const runDir = join(root, 'workspace', 'apps', 'a', 'wsp', 'runs', '2026-10-24T00-00-00');
    // Leg traces dir: derived from the sink path, outside any run dir.
    const legTracesDir = join(root, 'llm-assessments', 'swao', 'legs', 'or--x', 'traces');

    const tracker = new UsageTrackingLlmProvider(new LeakyProvider());
    await tracker.complete('classify this');
    const first = tracker.getFirstTrace();
    expect(first?.response).toContain(PLANTED);

    const files: string[] = [];
    for (const dir of [join(runDir, 'llm-traces'), legTracesDir]) {
      files.push(writeMaskedLlmTrace(dir, {
        pass: '03-data',
        callIndex: 1,
        model: 'leaky',
        connector: 'stub',
        scrubbedPrompt: first!.scrubbedPrompt,
        response: first!.response,
      }));
    }

    expect(files[0]).toBe(join(runDir, 'llm-traces', '03-data-call-1.json'));
    expect(files[1]).toBe(join(legTracesDir, '03-data-call-1.json'));
    for (const f of files) {
      const raw = readFileSync(f, 'utf-8');
      expect(raw).not.toContain(PLANTED);
      expect(raw).not.toContain(PLANTED_TOKEN);
      const parsed = JSON.parse(raw) as { response: { content: string; parse_valid: boolean }; prompt: { content: string } };
      expect(parsed.response.content).toContain('password');
      expect(parsed.prompt.content).toContain('classify this');
      expect(parsed.response.parse_valid).toBe(false);
    }
  });

  // #3456: a JSON answer whose credential value itself contains an escape
  // sequence, repeated decoded in prose.
  it('masks an escaped credential value that contains a backslash escape (#3456)', () => {
    const decoded = 'Zx9\\fake1'; // gitleaks:allow (synthetic #3456 fixture)
    const response = `${JSON.stringify({ finding: `password = "${decoded}" in config` })}\nRepeated: ${decoded}`;
    const { trace } = buildMaskedLlmTrace({
      pass: '03-data',
      callIndex: 1,
      model: 'm',
      connector: 'c',
      scrubbedPrompt: 'classify this',
      response,
    });
    expect(trace.response.content).not.toContain(decoded);
    expect(trace.response.content).not.toContain(JSON.stringify(decoded).slice(1, -1));
    expect(trace.response.content).toContain('***(');
  });

  it('keeps clean traces unchanged and reports parse_valid on the raw response', () => {
    const { trace, masked } = buildMaskedLlmTrace({
      pass: '09-synth',
      callIndex: 1,
      model: 'm',
      connector: 'c',
      scrubbedPrompt: 'summarise [REDACTED:email] and [REDACTED:email]',
      response: '{"summary":"ok"}',
      timestamp: '2026-10-24T00:00:00.000Z',
    });
    expect(masked).toBe(0);
    expect(trace.response.content).toBe('{"summary":"ok"}');
    expect(trace.response.parse_valid).toBe(true);
    expect(trace.prompt.redacted_placeholders).toBe(2);
  });
});

// #3447: assess.ts must write traces only through the masking writer.
// #4562: the call site writes every call through writePassLlmTraces, which
// delegates each file to writeMaskedLlmTrace.
describe('assess.ts trace call site (#3447, #4562)', () => {
  it('writes llm-traces through the masking writer, never a raw writeFileSync of the trace', () => {
    const src = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '..', 'commands', 'assess.ts'), 'utf-8');
    expect(src).toContain('writePassLlmTraces(traceOutDir,');
    expect(src).not.toMatch(/writeFileSync\([^)]*traceOutDir/);
    // #4562: the collector sits under the usage tracker on both the primary and the secondary path.
    expect(src).toContain('new UsageTrackingLlmProvider(traceCollector)');
    expect(src).toContain('new UsageTrackingLlmProvider(secondaryTraces)');
    expect(src).not.toContain('callIndex: 1,');
  });
});

// #4562: every call of a pass is traced, not only the first one.
/** Driver double: echoes a scrubbed prompt in its trace, like a real driver after scrubForEgress. */
class TracingProvider implements LlmProvider {
  readonly name = 'stub' as const;
  readonly model = 'multi';
  async complete(prompt: string): Promise<string> {
    return (await this.completeDetailed(prompt)).text;
  }
  async completeDetailed(prompt: string): Promise<LlmCompletion> {
    // Calls finish in reverse send order to exercise the send-sequence numbering (#3284).
    const n = Number(/#(\d+)/.exec(prompt)?.[1] ?? 0);
    await new Promise((r) => setTimeout(r, Math.max(0, 20 - n * 4)));
    const text = `{"answer":${n}}`;
    return { text, usage: { input_tokens: 10, output_tokens: 3 + n, cost_usd: 0 }, trace: { scrubbedPrompt: `scrubbed ${prompt}`, response: text } };
  }
}

/** Cache double: answers every prompt as a cache hit (no driver trace), like LlmCacheLayer. */
class CacheHitProvider implements LlmProvider {
  readonly name = 'stub' as const;
  readonly model = 'cache';
  async complete(prompt: string): Promise<string> {
    return (await this.completeDetailed(prompt)).text;
  }
  async completeDetailed(_prompt: string): Promise<LlmCompletion> {
    return { text: '{"cached":"answer"}', usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 }, cached: true };
  }
}

type TraceJson = { call_index: number; prompt: { content: string }; response: { content: string; tokens?: number }; cached?: boolean; untraced_calls?: number };
const readTrace = (f: string): TraceJson => JSON.parse(readFileSync(f, 'utf-8')) as TraceJson;
const META = { pass: '11-comp', model: 'multi', connector: 'stub' };

describe('PassTraceCollector + writePassLlmTraces (#4562)', () => {
  let root: string | undefined;
  afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined; });

  it('writes one file per call, numbered in send order, including the RETRY call', async () => {
    root = mkdtempSync(join(tmpdir(), 'swao-trace-'));
    const collector = new PassTraceCollector(new TracingProvider());
    const tracker = new UsageTrackingLlmProvider(collector);
    await Promise.all([
      tracker.complete('COMPLIANCE batch #1'),
      tracker.complete('COMPLIANCE batch #2'),
      tracker.complete('COMPLIANCE batch #3'),
    ]);
    await tracker.complete('COMPLIANCE\nRETRY: an earlier answer had no entry for these controls. #4');

    const files = writePassLlmTraces(join(root, 'llm-traces'), collector, META);
    expect(files.map((f) => f.split(/[\\/]/).pop())).toEqual([
      '11-comp-call-1.json', '11-comp-call-2.json', '11-comp-call-3.json', '11-comp-call-4.json',
    ]);
    const traces = files.map(readTrace);
    expect(traces.map((t) => t.call_index)).toEqual([1, 2, 3, 4]);
    expect(traces[0]!.prompt.content).toBe('scrubbed COMPLIANCE batch #1');
    expect(traces[3]!.prompt.content).toContain('RETRY:');
    // Per-call output tokens, not the pass total.
    expect(traces.map((t) => t.response.tokens)).toEqual([4, 5, 6, 7]);
    // A provider call keeps the pre-#4562 format: no cached / untraced_calls keys.
    expect('cached' in traces[0]!).toBe(false);
    expect('untraced_calls' in traces[3]!).toBe(false);
    expect(tracker.snapshot().call_count).toBe(4);
  });

  it('traces cache hits with cached: true, a redacted prompt and no provider call counted (#4554)', async () => {
    root = mkdtempSync(join(tmpdir(), 'swao-trace-'));
    const collector = new PassTraceCollector(new CacheHitProvider());
    const tracker = new UsageTrackingLlmProvider(collector);
    // The cache sits in front of the driver's egress scrub: the prompt is pre-redaction.
    await tracker.complete(`classify; contact ops@example.com; db password = "${PLANTED}"; token ${PLANTED_TOKEN}`);
    await tracker.complete('classify the second batch');

    const files = writePassLlmTraces(join(root, 'llm-traces'), collector, META);
    expect(files).toHaveLength(2);
    const raw = readFileSync(files[0]!, 'utf-8');
    expect(raw).not.toContain('ops@example.com');
    expect(raw).not.toContain(PLANTED);
    expect(raw).not.toContain(PLANTED_TOKEN);
    const t = readTrace(files[0]!);
    expect(t.cached).toBe(true);
    expect(t.prompt.content).toContain('classify');
    expect(t.response.content).toBe('{"cached":"answer"}');
    expect(t.response.tokens).toBeUndefined();
    expect(tracker.snapshot().call_count).toBe(0);
    expect(tracker.snapshot().cache_hits).toBe(2);
  });

  it('caps the files per pass and records the untraced calls in the last file', async () => {
    root = mkdtempSync(join(tmpdir(), 'swao-trace-'));
    expect(MAX_LLM_TRACES_PER_PASS).toBe(200);
    const collector = new PassTraceCollector(new TracingProvider(), 3);
    const tracker = new UsageTrackingLlmProvider(collector);
    for (let i = 1; i <= 5; i++) await tracker.complete(`batch #${i}`);

    const files = writePassLlmTraces(join(root, 'llm-traces'), collector, META);
    expect(files).toHaveLength(3);
    const traces = files.map(readTrace);
    expect(traces[0]!.untraced_calls).toBeUndefined();
    expect(traces[1]!.untraced_calls).toBeUndefined();
    expect(traces[2]!.untraced_calls).toBe(2);
    expect(traces[2]!.prompt.content).toBe('scrubbed batch #3');
    expect(tracker.snapshot().call_count).toBe(5);
  });

  it('writes nothing for a pass without LLM calls and forwards vision only when the inner provider has it', () => {
    const collector = new PassTraceCollector(new TracingProvider());
    expect(collector.traces()).toEqual([]);
    expect(collector.completeVision).toBeUndefined();
    expect(new UsageTrackingLlmProvider(collector).completeVision).toBeUndefined();
  });
});
