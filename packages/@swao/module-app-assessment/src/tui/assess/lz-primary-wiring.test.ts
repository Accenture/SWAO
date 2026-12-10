// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module, tests of the primary landing zone step wiring
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4564 follow-up (owner decision 2026-11-28, CLI and TUI parity): the primary
// landing zone step (lz-primary-step.ts) is reached from every path that sets
// the targets: the region picker, the providers-without-region confirmation and
// the manual region entry (no catalogue loaded), on the Application Assessment
// and on the LZ Catalog Assessment. The step logic is tested in
// lz-primary-step.test.ts; this file pins the flow and the screen wiring.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LZ_CATALOG_PHASE_STEP, LZ_CATALOG_PRE_RUN, LZ_CATALOG_STEPS, lzCatalogBackPhase } from './lz-catalog-flow.js';

const here = dirname(fileURLToPath(import.meta.url));
const lzScreen = readFileSync(join(here, 'LzAssessmentScreen.tsx'), 'utf-8');
const appScreen = readFileSync(join(here, 'AppAssessmentScreen.tsx'), 'utf-8');

/** The source of one top-level `if (phase === '<phase>') { ... }` render branch (up to the next one). */
function phaseBranch(src: string, phase: string): string {
  const marker = '\n  if (phase === ';
  const start = src.indexOf(`${marker}'${phase}')`);
  expect(start).toBeGreaterThan(-1);
  const next = src.indexOf(marker, start + 10);
  return src.slice(start, next < 0 ? undefined : next);
}

describe('#4564 LZ Catalog flow: the primary landing zone step', () => {
  it('is a pre-run step of the Regions bar entry; back returns to the regions', () => {
    expect(LZ_CATALOG_PHASE_STEP['input-lz-primary']).toBe(LZ_CATALOG_STEPS.indexOf('Regions'));
    expect(LZ_CATALOG_PRE_RUN.has('input-lz-primary')).toBe(true);
    expect(lzCatalogBackPhase('input-lz-primary')).toBe('input-lz-region');
  });

  it('the region picker, the gap confirmation and the manual region entry go to the step, never straight to the run', () => {
    const region = phaseBranch(lzScreen, 'input-lz-region');
    expect(region).toContain("toPrimaryStep('input-lz-region'); // #4564");
    expect(region).toContain("toPrimaryStep('input-lz-region'); // #4564: the manual entry path");
    expect(region).not.toMatch(/beginRun\(\)/);
    expect(phaseBranch(lzScreen, 'input-lz-gap')).toContain("onConfirm={() => toPrimaryStep('input-lz-gap')}");
    // Without a workspace there is no app .swao.yml, so the Review opens directly (#4623).
    expect(lzScreen).toContain("if (workspace) { setLzPrimaryError(null); setPhase('input-lz-primary'); return; }" + String.fromCharCode(10) + '    toReview(from);');
  });

  it('the step reuses lz-primary-step.ts and writes before the Review opens (#4623: it never starts the run)', () => {
    const step = phaseBranch(lzScreen, 'input-lz-primary');
    expect(lzScreen).toContain("from './lz-primary-step.js'");
    expect(step).toContain('lzPrimaryOptions(appLzCatTargets, state, setupLz.resolved)');
    expect(step).toContain('saveAppLzPrimary(workspace, app, lzPrimaryEdits(v, appLzCatTargets, state, setupLz.resolved))');
    expect(step.indexOf('saveAppLzPrimary')).toBeLessThan(step.indexOf("toReview('input-lz-primary')"));
    expect(step).not.toContain('beginRun()');
    expect(step).toContain('if (err) { setLzPrimaryError(err); return; }');
    // #4245: no worded key hint in the TUI text (key hints go through KeyHints only).
    expect(step).not.toMatch(/\bEnter\b|\bEsc\b/);
  });
});

describe('#4564 Application Assessment: the manual region entry offers the primary step', () => {
  it('the manual entry (no catalogue loaded) goes to input-app-lz-primary when a workspace is found', () => {
    const region = phaseBranch(appScreen, 'input-app-lz-region');
    const manual = region.slice(region.indexOf('No catalogue loaded'));
    expect(manual).toContain("setAppLzCatTargets([target]);");
    expect(manual).toMatch(/if \(workspace\) \{ setLzPrimaryError\(null\); setPhase\('input-app-lz-primary'\); return; \}/);
  });
});
