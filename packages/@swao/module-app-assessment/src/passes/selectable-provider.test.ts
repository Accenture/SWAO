// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Selectable provider rule (#4568): Pass 07 and Pass 01 (INV-09)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4568 (owner decision 2026-11-28): a US AI inference provider is rated at most
// medium and is not a migration blocker when production code also contains a
// sovereign alternative of the same catalogue category (available, verified).
// Client-shaped TypeScript fixtures; the alternative names come from the
// catalogue, so the assertions read them from the pass output.

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { endSourceScopeRun, type PassContext, type PassResult, type Signal } from '@swao/core';
import { runEgrPass, collectSovereignAlternatives } from './pass-07-egr.js';
import { runInvPass } from './pass-01-inv.js';
import { countMigrationBlockers } from './pass-09-synth.js';
import { loadSovereignServiceCatalogue } from '../catalogue/reference-catalogues.js';

let tmp: string;
let src: string;

function put(rel: string, content: string): void {
  const p = join(src, ...rel.split('/'));
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content, 'utf-8');
}

function ctx(): PassContext {
  return { workspacePath: tmp, sourcePath: src, appId: 'llm-app', iter: 1, assessedAt: '2026-11-28' } as PassContext;
}

type Service = {
  service_id: string;
  blocks_migration: boolean;
  signal_ref: string;
  selectable_provider?: { alternative: { service_id: string; name: string; category: string; evidence: string[] }; severity_original: string; blocks_migration_original: boolean };
};
const services = (r: PassResult): Service[] => (r.assessment['sovereign_services'] ?? []) as Service[];
const service = (r: PassResult, id: string): Service => services(r).find((s) => s.service_id === id)!;
const signalOf = (r: PassResult, s: Service): Signal => r.signals.find((x) => x.id === s.signal_ref)!;

const catalogueName = (id: string): string => {
  const c = loadSovereignServiceCatalogue();
  if (!c.ok) throw new Error(c.reason);
  return c.data.services.find((s) => s.id === id)!.name;
};

const PACKAGE_JSON = (deps: Record<string, string>, devDeps: Record<string, string> = {}): string =>
  JSON.stringify({ name: 'llm-app', version: '1.0.0', dependencies: deps, devDependencies: devDeps }, null, 2);

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'swao-4568-'));
  src = join(tmp, 'source');
  mkdirSync(src, { recursive: true });
  endSourceScopeRun();
  put('package.json', PACKAGE_JSON({ express: '^4.19.0' }));
  put('src/llm/hosted.ts', 'export const HOSTED_URL = "https://api.anthropic.com/v1/messages";\n');
});

afterEach(() => {
  endSourceScopeRun();
  rmSync(tmp, { recursive: true, force: true });
});

describe('#4568 Pass 07: selectable provider', () => {
  it('without an alternative the US provider keeps its rating (critical, migration blocker)', async () => {
    const r = await runEgrPass(ctx());
    const s = service(r, 'anthropic-api');
    expect(s.blocks_migration).toBe(true);
    expect(s.selectable_provider).toBeUndefined();
    expect(signalOf(r, s).severity).toBe('critical');
    expect(signalOf(r, s).derivation).not.toContain('Selectable provider');
  });

  it('a local inference endpoint in production code: medium, not a blocker, alternative cited with file:line', async () => {
    put('src/llm/local.ts', 'const BASE = process.env.LLM_URL ?? "http://localhost:11434";\nexport default BASE;\n');
    const r = await runEgrPass(ctx());
    const s = service(r, 'anthropic-api');
    const sig = signalOf(r, s);
    expect(sig.severity).toBe('medium');
    expect(s.blocks_migration).toBe(false);
    expect(s.selectable_provider).toMatchObject({
      severity_original: 'critical',
      blocks_migration_original: true,
      alternative: { service_id: 'ollama-self-hosted', category: 'ai_inference', evidence: ['src/llm/local.ts:1 (localhost:11434)'] },
    });
    expect(sig.derivation).toContain('Selectable provider (#4568)');
    expect(sig.derivation).toContain(catalogueName('ollama-self-hosted'));
    expect(sig.derivation).toContain('src/llm/local.ts:1');
    expect(sig.derivation).toContain('rating without the alternative: critical, migration blocker');
    // the evidence of the US call is kept; the signal carries no test-code severity_original
    expect(sig.evidence.join(' ')).toContain('src/llm/hosted.ts:1');
    expect(sig).not.toHaveProperty('severity_original');
    expect(countMigrationBlockers({ '07-egr': r.assessment as Record<string, unknown> }).refs).not.toContain(s.signal_ref);
  });

  it('an EU-sovereign inference endpoint in production code is an alternative too', async () => {
    put('src/llm/eu.ts', 'export const EU_URL = "https://api.openai-compat.model-serving.eu01.onstackit.cloud/v1";\n');
    const r = await runEgrPass(ctx());
    const s = service(r, 'anthropic-api');
    expect(signalOf(r, s).severity).toBe('medium');
    expect(s.selectable_provider?.alternative.service_id).toBe('stackit-ai-model-serving');
    expect(signalOf(r, s).derivation).toContain(catalogueName('stackit-ai-model-serving'));
  });

  it('the local client package in production dependencies is an alternative', async () => {
    put('package.json', PACKAGE_JSON({ ollama: '^0.5.0' }));
    const r = await runEgrPass(ctx());
    expect(service(r, 'anthropic-api').selectable_provider?.alternative.service_id).toBe('ollama-self-hosted');
  });

  it.each([
    ['only in a test file', () => put('src/llm/local.test.ts', 'const BASE = "http://localhost:11434";\n')],
    ['only mentioned (no http(s) URL)', () => put('src/llm/hosts.ts', 'export const KNOWN = ["localhost:11434", "127.0.0.1:11434"];\n')],
    ['only in a comment', () => put('src/llm/note.ts', '// see http://localhost:11434 for the local runtime\nexport {};\n')],
    ['only as a dev dependency', () => put('package.json', PACKAGE_JSON({ express: '^4.19.0' }, { ollama: '^0.5.0' }))],
  ])('an alternative %s does not count: rating unchanged', async (_label, setup) => {
    setup();
    const r = await runEgrPass(ctx());
    const s = service(r, 'anthropic-api');
    expect(signalOf(r, s).severity).toBe('critical');
    expect(s.blocks_migration).toBe(true);
    expect(s.selectable_provider).toBeUndefined();
  });

  it('collectSovereignAlternatives lists only available, verified services found in production, with their category', async () => {
    const alts = collectSovereignAlternatives(src);
    expect(alts).toEqual([]);
    put('src/llm/local.ts', 'export const BASE = "http://127.0.0.1:11434";\n');
    endSourceScopeRun();
    const found = collectSovereignAlternatives(src);
    expect(found.map((a) => [a.service_id, a.category])).toEqual([['ollama-self-hosted', 'ai_inference']]);
  });
});

describe('#4568 Pass 01 INV-09: selectable vendor SDK', () => {
  beforeEach(() => {
    put('package.json', PACKAGE_JSON({ '@aws-sdk/client-bedrock-runtime': '^3.1117.0' }));
  });

  const inv09 = (r: PassResult): Signal => r.signals.find((s) => s.id === 'INV-09')!;
  type Sdk = { id: string; blocks_migration?: boolean; sovereign_impact: string; selectable_provider?: { service_ids: string[]; severity_original: string; blocks_migration_original: boolean; alternative: { service_id: string; evidence: string[] } } };
  const sdks = (r: PassResult): Sdk[] => (r.assessment['vendor_sdks'] ?? []) as Sdk[];

  it('without an alternative the inference SDK stays high and a migration blocker', async () => {
    const r = await runInvPass(ctx());
    expect(inv09(r).severity).toBe('high');
    const aws = sdks(r).find((h) => h.id === 'aws-sdk-js-v3')!;
    expect(aws).toMatchObject({ sovereign_impact: 'blocks_migration', blocks_migration: true });
    expect(countMigrationBlockers({ '01-inv': r.assessment as Record<string, unknown> }).refs).toEqual(['INV-09:aws-sdk-js-v3']);
  });

  it('with a local inference endpoint in production code: medium, not counted as a blocker, alternative named', async () => {
    put('src/llm/local.ts', 'export const BASE = "http://localhost:11434";\n');
    const r = await runInvPass(ctx());
    const sig = inv09(r);
    expect(sig.severity).toBe('medium');
    const aws = sdks(r).find((h) => h.id === 'aws-sdk-js-v3')!;
    expect(aws.sovereign_impact).toBe('blocks_migration');
    expect(aws.blocks_migration).toBe(false);
    expect(aws.selectable_provider).toMatchObject({ service_ids: ['aws-bedrock'], severity_original: 'high', blocks_migration_original: true, alternative: { service_id: 'ollama-self-hosted' } });
    expect(sig.derivation).toContain('Selectable provider (#4568)');
    expect(sig.derivation).toContain('src/llm/local.ts:1');
    expect(sig.derivation).not.toContain('must be replaced before a sovereign migration');
    expect(countMigrationBlockers({ '01-inv': r.assessment as Record<string, unknown> })).toEqual({ count: 0, refs: [] });
  });

  it('an SDK hit with a package outside the inference category is not selectable', async () => {
    put('package.json', PACKAGE_JSON({ '@aws-sdk/client-bedrock-runtime': '^3.1117.0', '@aws-sdk/client-s3': '^3.1117.0' }));
    put('src/llm/local.ts', 'export const BASE = "http://localhost:11434";\n');
    const r = await runInvPass(ctx());
    expect(inv09(r).severity).toBe('high');
    expect(sdks(r).find((h) => h.id === 'aws-sdk-js-v3')!.blocks_migration).toBe(true);
  });
});
