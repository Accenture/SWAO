// #4620: the cost estimate of the Application Assessment Review step.

import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appEstimateText, estimateAppRun, readAppRunCosts, type AppRunCost } from './app-run-estimate.js';

const tmp: string[] = [];
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }); });

function manifest(ws: string, run: string, body: unknown): void {
  const d = join(ws, 'apps', 'demo', 'wsp', 'runs', run);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'run-manifest.json'), JSON.stringify(body));
}

const SONNET = { inputPerMillion: 3, outputPerMillion: 15, source: 'price table' as const };
const HAIKU = { inputPerMillion: 1, outputPerMillion: 5, source: 'bundled' as const };

function run(model: string, passes: Record<string, [number, number, number, number]>): AppRunCost {
  return {
    run: '2026-11-27T08-05-11', model, connector: 'anthropic',
    passes: new Map(Object.entries(passes).map(([k, [tokensIn, tokensOut, costUsd, llmCalls]]) => [k, { tokensIn, tokensOut, costUsd, llmCalls }])),
  };
}

describe('readAppRunCosts', () => {
  it('reads the LLM passes of the run manifests, newest first, and skips runs without LLM calls', () => {
    const ws = mkdtempSync(join(tmpdir(), 'swao-app-est-'));
    tmp.push(ws);
    manifest(ws, '2026-11-23T08-19-16', {
      llm: { provider: 'anthropic', model: 'claude-sonnet-5-5', gateway: { connector_id: 'anthropic' } },
      pass_stats: [
        { pass: 'inventory', llm_calls: 0, tokens_in: 0, tokens_out: 0, cost_usd: 0 },
        { pass: 'compliance_evaluation', llm_calls: 58, tokens_in: 803273, tokens_out: 212398, cost_usd: 3.7305 },
      ],
    });
    manifest(ws, '2026-11-27T08-26-05', { pass_stats: [{ pass: 'inventory', llm_calls: 0 }] });
    mkdirSync(join(ws, 'apps', 'demo', 'wsp', 'runs', '2026-12-05T16-38-51'), { recursive: true }); // cancelled: no manifest
    const runs = readAppRunCosts(ws, 'demo');
    expect(runs.map((r) => r.run)).toEqual(['2026-11-23T08-19-16']);
    expect(runs[0]!.model).toBe('claude-sonnet-5-5');
    expect(runs[0]!.connector).toBe('anthropic');
    expect([...runs[0]!.passes.keys()]).toEqual(['compliance_evaluation']);
    expect(readAppRunCosts(null, 'demo')).toEqual([]);
    expect(readAppRunCosts(ws, 'other')).toEqual([]);
  });
});

describe('estimateAppRun', () => {
  const earlier = run('claude-sonnet-5-5', {
    data_classification: [0, 0, 0, 1], // answered from the cache
    context_ingestion: [32956, 15934, 0.338, 1],
    compliance_evaluation: [803273, 212398, 3.7305, 58],
  });

  it('measured: the same model takes the recorded cost of the selected LLM passes', () => {
    const e = estimateAppRun({ passes: ['inventory', 'context_ingestion', 'compliance_evaluation', 'data_classification'], model: 'claude-sonnet-5-5', connector: 'anthropic', rates: SONNET, runs: [earlier] });
    expect(e.basis).toBe('measured');
    expect(e.usd).toBeCloseTo(4.0685, 4);
    expect(e.calls).toBe(59);
    expect(e.notCounted).toEqual(['data_classification']);
    expect(appEstimateText(e)).toBe('about 4.069 USD, measured in run 2026-11-27T08-05-11 (59 LLM calls); not counted: data_classification (no figure in that run)');
  });

  it('tokens: another model prices the tokens of the earlier run at its own rates', () => {
    const e = estimateAppRun({ passes: ['context_ingestion'], model: 'claude-haiku-5', rates: HAIKU, runs: [earlier] });
    expect(e.basis).toBe('tokens');
    expect(e.usd).toBeCloseTo((32956 * 1 + 15934 * 5) / 1e6, 6);
    expect(appEstimateText(e)).toBe('about 0.113 USD, the tokens of run 2026-11-27T08-05-11 (claude-sonnet-5-5) at 1/5 USD per 1M tokens, bundled price');
  });

  it('none: no earlier run with LLM calls, or no price for another model', () => {
    const first = estimateAppRun({ passes: ['synthesis'], model: 'claude-sonnet-5-5', rates: SONNET, runs: [] });
    expect(first.basis).toBe('none');
    expect(appEstimateText(first)).toBe('no estimate (no earlier run of this app with LLM calls)');
    const unpriced = estimateAppRun({ passes: ['context_ingestion'], model: 'local-model', runs: [earlier] });
    expect(appEstimateText(unpriced)).toBe('no estimate (no price for local-model)');
  });

  it('no LLM pass selected: no call, no cost', () => {
    const e = estimateAppRun({ passes: ['inventory', 'secret_scan'], model: 'claude-sonnet-5-5', rates: SONNET, runs: [earlier] });
    expect(e.basis).toBe('no-llm');
    expect(appEstimateText(e)).toBe('no LLM call (no LLM pass selected)');
  });
});
