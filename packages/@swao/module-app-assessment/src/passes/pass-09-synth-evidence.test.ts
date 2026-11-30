// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4563: publication accuracy after sprint 159.
// Item 1: informational listings and mention-only / test-only egress hosts are
// not evidence of use in the synthesis prompt.
// Item 2: the coverage score counts only weighed signals.
// Item 5: migration_blockers is derived from the pass outputs, not the LLM.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { dump } from 'js-yaml';
import type { PassContext, Signal } from '@swao/core';
import {
  buildSynthPrompt, computeCoverageScore, countMigrationBlockers, isWeighedEvidence,
  loadBlockerAssessments, migrationBlockerFields, runSynthPass,
} from './pass-09-synth.js';

const sig = (over: Partial<Signal> & { id: string }): Signal => ({
  source: 'static_analysis', category: 'application', severity: 'medium',
  derivation: 'Rated finding.', evidence: ['src/a.ts:1'], confidence: 'high', ...over,
});

// Shapes of run 2026-11-28T06-57-05: EGR-06 mention-only, EGR-08 declared, INV-09 high.
const EGR06 = sig({
  id: 'EGR-06', severity: 'informational', outcome: 'neutral',
  derivation: 'AWS Comprehend Medical (US-based NLP service). Jurisdiction: US. SCC in place: false. Detected via: mentioned. The host name appears only as a name (list, table or string), not as an http(s) address: no evidence of a call.',
});
const EGR07 = sig({
  id: 'EGR-07', severity: 'informational', outcome: 'neutral',
  derivation: 'AWS S3 (region-dependent; default US). Jurisdiction: US. SCC in place: false. Detected via: mentioned. The host name appears only as a name.',
});
const EGR08 = sig({ id: 'EGR-08', severity: 'medium', derivation: 'Anthropic API (first-party, api.anthropic.com) detected via source_scan.' });
const INV09 = sig({ id: 'INV-09', severity: 'high', derivation: 'Vendor SDK lock-in (vendor-sdk-catalogue.yaml): 1 proprietary SDK(s) found.' });
const CRYPTO_TEST = sig({ id: 'CRYPTO-05', severity: 'informational', outcome: 'neutral', confidence: 'low', derivation: 'md5 in test code only.' });

describe('isWeighedEvidence (#4563)', () => {
  it('rated signals are weighed; informational, missing severity and positive-neutral are not', () => {
    expect(isWeighedEvidence(EGR08)).toBe(true);
    expect(isWeighedEvidence(INV09)).toBe(true);
    expect(isWeighedEvidence(sig({ id: 'LZR-01', severity: 'positive', outcome: 'positive' }))).toBe(true);
    expect(isWeighedEvidence(EGR06)).toBe(false);
    expect(isWeighedEvidence(CRYPTO_TEST)).toBe(false);
    expect(isWeighedEvidence(sig({ id: 'X-01', severity: undefined }))).toBe(false);
    expect(isWeighedEvidence(sig({ id: 'X-02', severity: 'positive', outcome: 'neutral' }))).toBe(false);
  });

  it('a mention-only or test-only EGR host is not weighed even if rated (guard)', () => {
    expect(isWeighedEvidence(sig({ id: 'EGR-01', severity: 'high', derivation: 'Host. Detected via: mentioned. No call.' }))).toBe(false);
    expect(isWeighedEvidence(sig({ id: 'EGR-02', severity: 'high', derivation: 'Host. Detected via: test_code. The host appears only in test code.' }))).toBe(false);
    expect(isWeighedEvidence(sig({ id: 'EGR-03', severity: 'high', derivation: 'Host. Detected via: source_scan.' }))).toBe(true);
  });
});

describe('buildSynthPrompt evidence sections (#4563 item 1)', () => {
  const prompt = buildSynthPrompt([EGR06, EGR07, EGR08, INV09, CRYPTO_TEST], 'swao');
  const egrSection = prompt.slice(prompt.indexOf('--- EGR SIGNALS ---'), prompt.indexOf('--- NOT EVIDENCE OF USE'));

  it('leaves informational EGR mentions out of the EGR section and the severity table', () => {
    expect(egrSection).toContain('EGR-08: Anthropic API');
    expect(egrSection).not.toContain('EGR-06');
    expect(egrSection).not.toContain('EGR-07');
    const severityLine = prompt.split('\n').find((l) => l.startsWith('By severity:'))!;
    expect(severityLine).not.toContain('informational');
    expect(severityLine).not.toContain('EGR-06');
  });

  it('names them in a labelled section, by ID and tag only, with the rule not to use them', () => {
    expect(prompt).toContain('--- NOT EVIDENCE OF USE (informational listings, mentions, test code only) ---');
    expect(prompt).toContain('Do not use them as SYNTH signals, as the key constraint, in migration_blockers, in the 7R verdict or in recommended_next_steps.');
    expect(prompt).toContain('EGR-06 (host name mentioned only, no call); EGR-07 (host name mentioned only, no call); CRYPTO-05 (informational listing)');
    expect(prompt).toContain('Weighed signals: 2 (3 not evidence of use, listed separately below)');
    // the service names of mentions do not reach the LLM at all
    expect(prompt).not.toContain('Comprehend Medical');
    expect(prompt).not.toContain('AWS S3');
  });

  it('a prompt without such signals has no section and no weighed line', () => {
    const plain = buildSynthPrompt([EGR08, INV09], 'swao');
    expect(plain).not.toContain('NOT EVIDENCE OF USE');
    expect(plain).not.toContain('Weighed signals:');
  });
});

describe('computeCoverageScore (#4563 item 2)', () => {
  it('informational low-confidence listings do not lower the score', () => {
    const rated = [EGR08, INV09, sig({ id: 'STATE-01', confidence: 'low' }), sig({ id: 'DATA-01' })];
    const before = computeCoverageScore(rated);
    expect(before).toBe(0.75);
    const withListings = [...rated, ...Array.from({ length: 9 }, (_, i) => ({ ...CRYPTO_TEST, id: `CRYPTO-${10 + i}` }))];
    expect(computeCoverageScore(withListings)).toBe(before);
  });

  it('no weighed signal gives the neutral 0.5', () => {
    expect(computeCoverageScore([])).toBe(0.5);
    expect(computeCoverageScore([EGR06, CRYPTO_TEST])).toBe(0.5);
  });
});

describe('countMigrationBlockers (#4563 item 5)', () => {
  it('run 2026-11-28T06-57-05: one blocker (INV-09), pass 07 selectable and mention-only rows are not', () => {
    const d = countMigrationBlockers({
      '01-inv': { vendor_sdks: [{ id: 'aws-sdk-js-v3', sovereign_impact: 'blocks_migration' }] },
      '07-egr': {
        egress_destinations: [{ domain: 's3.amazonaws.com', blocks_migration: false, detected_via: 'mentioned', signal_ref: 'EGR-07' }],
        sovereign_services: [{ service_id: 'anthropic-api', blocks_migration: false, signal_ref: 'EGR-08', selectable_provider: { severity_original: 'critical', blocks_migration_original: true } }],
        migration_blockers: 0,
      },
      '08-crypto': { blocks_migration: false },
    });
    expect(d).toEqual({ count: 1, refs: ['INV-09:aws-sdk-js-v3'] });
  });

  it('dedupes a merged egress destination and sovereign service by signal_ref', () => {
    const d = countMigrationBlockers({
      '07-egr': {
        egress_destinations: [{ domain: 'api.anthropic.com', blocks_migration: true, signal_ref: 'EGR-01' }, { domain: 'x.de', blocks_migration: true, signal_ref: 'EGR-02' }],
        sovereign_services: [{ service_id: 'anthropic-api', blocks_migration: true, signal_ref: 'EGR-01' }, { service_id: 'stripe', blocks_migration: true, signal_ref: 'EGR-03' }],
      },
    });
    expect(d).toEqual({ count: 3, refs: ['EGR-01', 'EGR-02', 'EGR-03'] });
  });

  it('#4568: a selectable vendor SDK (blocks_migration false) is not a blocker; weak crypto in production is one', () => {
    const d = countMigrationBlockers({
      '01-inv': { vendor_sdks: [
        { id: 'aws-sdk-js-v3', sovereign_impact: 'blocks_migration', blocks_migration: false, selectable_provider: { alternative: { service_id: 'ollama-self-hosted' }, severity_original: 'high', blocks_migration_original: true } },
        { id: 'gcp-sdk', sovereign_impact: 'blocks_migration', blocks_migration: true },
        { id: 'azure-sdk', sovereign_impact: 'partial' },
      ] },
      '08-crypto': { blocks_migration: true },
    });
    expect(d).toEqual({ count: 2, refs: ['INV-09:gcp-sdk', 'CRYPTO:weak_primitives'] });
  });

  it('#4568: a removed #4563 declared block no longer lowers the count; a run without blocks_migration falls back to sovereign_impact', () => {
    const d = countMigrationBlockers({
      '01-inv': { vendor_sdks: [{ id: 'aws-sdk-js-v3', sovereign_impact: 'blocks_migration', declared: { packages: ['@aws-sdk/client-bedrock-runtime'] } }] },
    });
    expect(d).toEqual({ count: 1, refs: ['INV-09:aws-sdk-js-v3'] });
  });

  it('no pass output: zero', () => {
    expect(countMigrationBlockers({})).toEqual({ count: 0, refs: [] });
  });

  it('migrationBlockerFields keeps the LLM number only when it differs', () => {
    const d = { count: 1, refs: ['INV-09:aws-sdk-js-v3'] };
    expect(migrationBlockerFields(d, 2)).toEqual({ migration_blockers: 1, migration_blocker_refs: ['INV-09:aws-sdk-js-v3'], migration_blockers_llm: 2 });
    expect(migrationBlockerFields(d, 1)).toEqual({ migration_blockers: 1, migration_blocker_refs: ['INV-09:aws-sdk-js-v3'] });
    expect(migrationBlockerFields(d)).toEqual({ migration_blockers: 1, migration_blocker_refs: ['INV-09:aws-sdk-js-v3'] });
  });
});

describe('runSynthPass blocker count (#4563 item 5)', () => {
  let dir: string;
  let passesDir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'swao-4563-synth-'));
    passesDir = join(dir, 'wsp', 'runs', 'now', 'passes');
    mkdirSync(passesDir, { recursive: true });
    writeFileSync(join(passesDir, '01-inv.yaml'), dump({
      signals: [INV09],
      assessment: { vendor_sdks: [{ id: 'aws-sdk-js-v3', sovereign_impact: 'blocks_migration' }] },
    }));
    writeFileSync(join(passesDir, '07-egr.yaml'), dump({
      signals: [EGR06, EGR08],
      assessment: { egress_destinations: [{ domain: 'comprehendmedical.amazonaws.com', blocks_migration: false, detected_via: 'mentioned', signal_ref: 'EGR-06' }], migration_blockers: 0 },
    }));
  });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks(); });

  const ctx = (llmBlockers: unknown, capture: { prompt: string }): PassContext => ({
    appId: 'swao', sourcePath: dir, workspacePath: dir, iter: 1, assessedAt: '2026-11-28', passesDir,
    llm: { complete: async (p: string) => {
      capture.prompt = p;
      return JSON.stringify({ signals: [], assessment: { seven_r_label: 'Rehost', modernization_position: 'migrate_stabilize', landing_zone: '', migration_blockers: llmBlockers } });
    } },
  });

  it('writes the derived count and keeps a differing LLM count as migration_blockers_llm', async () => {
    const capture = { prompt: '' };
    const result = await runSynthPass(ctx(2, capture));
    expect(result.pass.status).toBe('complete');
    expect(result.assessment['migration_blockers']).toBe(1);
    expect(result.assessment['migration_blockers_llm']).toBe(2);
    expect(result.assessment['migration_blocker_refs']).toEqual(['INV-09:aws-sdk-js-v3']);
    expect(capture.prompt).toContain('--- MIGRATION BLOCKERS (derived by SWAO, not to be recounted) ---');
    expect(capture.prompt).toContain('migration_blockers: 1 (INV-09:aws-sdk-js-v3)');
    expect(capture.prompt).toContain('EGR-06 (host name mentioned only, no call)');
    expect(loadBlockerAssessments(passesDir)['07-egr']).toBeDefined();
  });

  it('no migration_blockers_llm when the LLM agrees', async () => {
    const result = await runSynthPass(ctx(1, { prompt: '' }));
    expect(result.assessment['migration_blockers']).toBe(1);
    expect(result.assessment).not.toHaveProperty('migration_blockers_llm');
  });

  it('a skipped synthesis (no LLM) still carries the derived blocker count', async () => {
    const result = await runSynthPass({ ...ctx(0, { prompt: '' }), llm: undefined });
    expect(result.pass.status).not.toBe('complete');
    expect(result.assessment['migration_blockers']).toBe(1);
    expect(result.assessment['migration_blocker_refs']).toEqual(['INV-09:aws-sdk-js-v3']);
  });
});
