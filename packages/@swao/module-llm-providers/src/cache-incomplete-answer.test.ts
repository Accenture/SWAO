// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  LLM providers module -- cache replay of an incomplete answer (#4562)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4562: Pass 11 requests controls a batch answer left out again with a retry
// prompt (a different text, so a different cache key). With the real
// LlmCacheLayer behind the UsageTrackingLlmProvider the first run stores the
// short answer and the retry answer; the re-run replays both from the cache,
// so the result is complete without a provider call. #4554: the replay is
// counted as cache hits, never as calls. Temp directory and stub provider only.

import { describe, it, expect } from 'vitest';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { LlmCacheLayer } from './cache.js';
import { UsageTrackingLlmProvider } from './usage-tracker.js';
import type { LlmProvider } from './types.js';

const BATCH = 'COMPLIANCE_EVALUATION_PASS\nCONTROLS_BATCH:\n  - id: K_1\n  - id: K_2';
const RETRY = 'COMPLIANCE_EVALUATION_PASS\nRETRY: an earlier answer had no entry for these controls.\nCONTROLS_BATCH:\n  - id: K_2';

function stub(answers: Record<string, string>): LlmProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    name: 'anthropic', model: 'stub-model', calls,
    complete: async (prompt: string): Promise<string> => {
      calls.push(prompt);
      const a = answers[prompt];
      if (a === undefined) throw new Error('unexpected provider call');
      return a;
    },
  } as unknown as LlmProvider & { calls: string[] };
}

describe('#4562 LLM cache and the retry of left-out controls', () => {
  it('run 1 stores the short answer and the retry; run 2 replays both as cache hits (#4554)', async () => {
    const appDir = mkdtempSync(join(tmpdir(), 'swao-cache-4562-'));
    const short = JSON.stringify({ controls: [{ id: 'K_1', outcome: 'UNKNOWN', rationale: 'r' }], _note: 'placeholder' });
    const retry = JSON.stringify({ controls: [{ id: 'K_2', outcome: 'N_A', rationale: 'r' }] });

    const inner1 = stub({ [BATCH]: short, [RETRY]: retry });
    const run1 = new UsageTrackingLlmProvider(new LlmCacheLayer(inner1, appDir, 30, false));
    expect(await run1.complete(BATCH)).toBe(short);
    expect(await run1.complete(RETRY)).toBe(retry);
    expect(inner1.calls).toHaveLength(2);
    expect(run1.snapshot()).toMatchObject({ call_count: 2 });
    expect(run1.snapshot().cache_hits ?? 0).toBe(0);

    const inner2 = stub({});
    const run2 = new UsageTrackingLlmProvider(new LlmCacheLayer(inner2, appDir, 30, false));
    expect(await run2.complete(BATCH)).toBe(short);
    expect(await run2.complete(RETRY)).toBe(retry);
    expect(inner2.calls).toHaveLength(0);
    expect(run2.snapshot()).toMatchObject({ call_count: 0, cache_hits: 2 });
  });

  it('a short answer cached before the fix is completed by a fresh retry call, counted as one call', async () => {
    const appDir = mkdtempSync(join(tmpdir(), 'swao-cache-4562-'));
    const short = JSON.stringify({ controls: [{ id: 'K_1', outcome: 'UNKNOWN', rationale: 'r' }], _note: 'placeholder' });
    await new LlmCacheLayer(stub({ [BATCH]: short }), appDir, 30, false).complete(BATCH);

    const inner = stub({ [RETRY]: JSON.stringify({ controls: [{ id: 'K_2', outcome: 'N_A', rationale: 'r' }] }) });
    const tracked = new UsageTrackingLlmProvider(new LlmCacheLayer(inner, appDir, 30, false));
    await tracked.complete(BATCH);
    await tracked.complete(RETRY);
    expect(inner.calls).toEqual([RETRY]);
    expect(tracked.snapshot()).toMatchObject({ call_count: 1, cache_hits: 1 });
  });
});
