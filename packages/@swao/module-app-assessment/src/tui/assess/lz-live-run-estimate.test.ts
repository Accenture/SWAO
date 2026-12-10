// #4643 (Design 120 section 14.3): the LLM cost estimate of the LZ Live Review
// step: the deterministic Pass 11 call count and the price per call of the
// newest earlier LZ live run. Synthetic workspace only.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { estimateLzLiveRun, lzLiveBatchCount, lzLiveEstimateText, lzLiveReviewView, readLzLiveRunCosts } from './lz-live-run-estimate.js';

const tmp: string[] = [];
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }); });

function framework(ws: string, folder: string, id: string, controls: string[][], baseline = false): void {
  const dir = join(ws, 'wsp', 'inputs', 'catalogs', 'community', folder);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'framework-meta.yaml'), `framework:\n  id: ${id}\n  name: "${id} test"\n  version: "1"\n`);
  writeFileSync(join(dir, 'controls.yaml'), ['regime_meta:', `  id: ${id}`, `  name: ${id} test`, '  version: "1"', '  authority: SWAO Test Suite', '  catalogue_version: 1.0.0', 'controls:', ...controls.flat(), ''].join('\n'));
  if (baseline) writeFileSync(join(dir, 'policy-baseline.yaml'), 'schema_version: "0.1"\n');
}
const control = (id: string, extra: string[] = []): string[] => [`  - id: ${id}`, `    title: Control ${id}`, '    description: Synthetic control for the estimate.', ...extra];

function ws(): string {
  const d = mkdtempSync(join(tmpdir(), 'swao-lzl-est-'));
  tmp.push(d);
  writeFileSync(join(d, '.swao.yml'), 'name: demo\nframework_context:\n  sector: public\n');
  framework(d, 'fw-a', 'FW_A', [
    ...Array.from({ length: 21 }, (_, i) => control(`A${i}`, ['    assessment_type_scope: [lz, app]'])),
    control('A_APP', ['    assessment_type_scope: [app]']),
    control('A_ANY'),
    control('A_NA', ['    applies_when:', '      sector: finance']),
    control('A_YES', ['    applies_when:', '      sector: public']),
  ]);
  framework(d, 'fw-b', 'FW_B', [control('B1')]);
  framework(d, 'base', 'BASE_X', [control('X1')], true);
  return d;
}

describe('lzLiveBatchCount (#4643)', () => {
  it('counts the controls Pass 11 sends to the LLM per framework, in batches of 20; a baseline framework is rule only', () => {
    const d = ws();
    // FW_A: 21 lz + A_ANY + A_YES = 23 (A_APP out of scope, A_NA not applicable): 2 batches; FW_B: 1 control, 1 batch.
    expect(lzLiveBatchCount(d, ['FW_A', 'FW_B', 'BASE_X', 'NOT_INSTALLED'])).toEqual({ batches: 3, controls: 24, ruleOnly: ['BASE_X'] });
  });
});

describe('estimateLzLiveRun (#4643)', () => {
  const batches = { batches: 3, controls: 24, ruleOnly: [] };
  const runs = [{ run: 'r2', model: 'm1', calls: 4, tokensIn: 4000, tokensOut: 400, costUsd: 0.2 }];

  it('measured: same model, cost per call times the calls of this run', () => {
    const e = estimateLzLiveRun({ configured: true, model: 'm1', batches, runs });
    expect(e).toMatchObject({ basis: 'measured', run: 'r2' });
    expect(e.usd).toBeCloseTo(0.15, 10);
    expect(lzLiveEstimateText(e)).toBe('about 0.150 USD: 3 Pass 11 call(s) for 24 control(s) at the cost per call measured in run r2');
  });

  it('tokens: another model, its tokens per call at this model rates; none without a price or an earlier run', () => {
    const rates = { inputPerMillion: 1, outputPerMillion: 10, source: 'bundled' as const };
    const e = estimateLzLiveRun({ configured: true, model: 'm2', rates, batches, runs });
    expect(e).toMatchObject({ basis: 'tokens', runModel: 'm1' });
    expect(e.usd).toBeCloseTo((3000 * 1 + 300 * 10) / 1_000_000, 12);
    expect(estimateLzLiveRun({ configured: true, model: 'm2', batches, runs }).basis).toBe('none');
    const none = estimateLzLiveRun({ configured: true, model: 'm1', batches, runs: [] });
    expect(lzLiveEstimateText(none)).toBe('no estimate (no earlier LZ live run of this landing zone with LLM calls); 3 Pass 11 call(s) for 24 control(s)');
  });

  it('no-llm: no provider, or no control goes to the LLM', () => {
    expect(lzLiveEstimateText(estimateLzLiveRun({ configured: false, batches, runs }))).toBe('no LLM call (no LLM provider configured)');
    expect(estimateLzLiveRun({ configured: true, model: 'm1', batches: { batches: 0, controls: 0, ruleOnly: ['BASE_X'] }, runs }).basis).toBe('no-llm');
  });
});

describe('readLzLiveRunCosts and lzLiveReviewView (#4643)', () => {
  it('reads compliance.llm of earlier runs, newest first, and builds the Review rows', () => {
    const d = ws();
    writeFileSync(join(d, '.swao.yml'), 'name: demo\nframework_context:\n  sector: public\nproviders:\n  llm:\n    primary:\n      type: anthropic\n      model: m1\n');
    for (const [run, cost] of [['2026-12-01T08-00-00', 0.4], ['2026-12-02T08-00-00', 0.2]] as const) {
      const dir = join(d, 'landing-zones', 'otc-test', 'wsp', 'runs', run);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ compliance: { llm: { model: 'm1', calls: 4, tokens_in: 4000, tokens_out: 400, cost_usd: cost } } }));
    }
    const noLlm = join(d, 'landing-zones', 'otc-test', 'wsp', 'runs', '2026-12-03T08-00-00');
    mkdirSync(noLlm, { recursive: true });
    writeFileSync(join(noLlm, 'manifest.json'), JSON.stringify({ compliance: { signals: 3 } }));
    expect(readLzLiveRunCosts(d, 'otc-test').map((r) => r.run)).toEqual(['2026-12-02T08-00-00', '2026-12-01T08-00-00']);
    const v = lzLiveReviewView({ workspace: d, lzId: 'otc-test', lzLabel: 'otc-test (OTC)', scopes: ['platform'], frameworks: ['FW_A', 'BASE_X'], acceptWriteCapableCredentials: true, acceptUnverifiedReadOnly: false, env: {} });
    expect(v.paid).toBe(true);
    const row = (l: string): string | undefined => v.rows.find((r) => r.label === l)?.value;
    expect(row('Frameworks')).toBe('FW_A, BASE_X');
    expect(row('By rule')).toBe('BASE_X (policy baseline, no LLM call)');
    expect(row('Read-only')).toBe('write-capable credential accepted for this run');
    expect(row('LLM')).toBe('anthropic / m1');
    expect(row('Estimated cost')).toBe('about 0.100 USD: 2 Pass 11 call(s) for 23 control(s) at the cost per call measured in run 2026-12-02T08-00-00');
    expect(v.guidance.cli).toBe('swao assess --type landing-zone-live --lz otc-test --scope platform --frameworks FW_A,BASE_X');
  });
});
