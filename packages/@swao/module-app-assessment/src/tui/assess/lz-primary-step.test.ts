// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Application assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4564 (owner decision 2026-11-28): the Target LZ step lets the user mark one
// selected target as the primary landing zone; Enter keeps (nothing written).

import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { load } from 'js-yaml';
import { SwaoYmlSchema } from '@swao/core';
import {
  LZ_PRIMARY_CLEAR,
  LZ_PRIMARY_KEEP,
  lzPrimaryEdits,
  lzPrimaryOptions,
  readAppLzPrimaryState,
  saveAppLzPrimary,
} from './lz-primary-step.js';
import { APP_PHASE_STEP, APP_STEPS, appBackPhase } from './app-flow.js';

function ws(appYml: string): { root: string; file: string } {
  const root = mkdtempSync(join(tmpdir(), 'swao-4564-tui-'));
  mkdirSync(join(root, 'apps', 'demo'), { recursive: true });
  const file = join(root, 'apps', 'demo', '.swao.yml');
  writeFileSync(file, appYml, 'utf-8');
  return { root, file };
}
const lzOf = (file: string) => ((load(readFileSync(file, 'utf-8')) as { assessment?: { landing_zone?: { targets?: string[]; primary?: string } } }).assessment?.landing_zone);

describe('#4564 primary landing zone step', () => {
  it('Enter (the first option) keeps the stored state and writes nothing', () => {
    const { root, file } = ws('app_name: Demo  # kept\nassessment:\n  landing_zone:\n    targets: [stackit:eu01, otc:eu-de]\n');
    const state = readAppLzPrimaryState(root, 'demo');
    const opts = lzPrimaryOptions(['stackit:eu01', 'otc:eu-de'], state);
    expect(opts[0]!.value).toBe(LZ_PRIMARY_KEEP);
    expect(opts[0]!.label).toContain('no primary selected');
    expect(opts.map(o => o.value)).toEqual([LZ_PRIMARY_KEEP, 'stackit:eu01', 'otc:eu-de']);
    const before = readFileSync(file, 'utf-8');
    expect(saveAppLzPrimary(root, 'demo', lzPrimaryEdits(LZ_PRIMARY_KEEP, ['stackit:eu01', 'otc:eu-de'], state))).toBeNull();
    expect(readFileSync(file, 'utf-8')).toBe(before);
  });

  it('marking a listed target writes only the primary; comments stay; the file passes the schema', () => {
    const { root, file } = ws('app_name: Demo  # kept\nassessment:\n  landing_zone:\n    targets: [stackit:eu01, otc:eu-de]\n');
    const state = readAppLzPrimaryState(root, 'demo');
    expect(saveAppLzPrimary(root, 'demo', lzPrimaryEdits('otc:eu-de', ['stackit:eu01', 'otc:eu-de'], state))).toBeNull();
    expect(lzOf(file)).toEqual({ targets: ['stackit:eu01', 'otc:eu-de'], primary: 'otc:eu-de' });
    expect(readFileSync(file, 'utf-8')).toContain('# kept');
    expect(SwaoYmlSchema.safeParse(load(readFileSync(file, 'utf-8'))).success).toBe(true);
    // Now stored: the keep option names it, the target is not offered again, clear is offered.
    const next = lzPrimaryOptions(['stackit:eu01', 'otc:eu-de'], readAppLzPrimaryState(root, 'demo'));
    expect(next[0]!.label).toBe('Keep the primary landing zone otc:eu-de');
    expect(next.map(o => o.value)).toEqual([LZ_PRIMARY_KEEP, 'stackit:eu01', LZ_PRIMARY_CLEAR]);
  });

  it('a target the app file does not list is written with the targets of this run', () => {
    const { root, file } = ws('app_name: Demo\n');
    const state = readAppLzPrimaryState(root, 'demo');
    expect(saveAppLzPrimary(root, 'demo', lzPrimaryEdits('stackit:eu01', ['stackit:eu01', 'otc:eu-de'], state))).toBeNull();
    expect(lzOf(file)).toEqual({ targets: ['stackit:eu01', 'otc:eu-de'], primary: 'stackit:eu01' });
    expect(SwaoYmlSchema.safeParse(load(readFileSync(file, 'utf-8'))).success).toBe(true);
  });

  it('a region resolved from a stored geography is saved in the stored form', () => {
    const { root, file } = ws('assessment:\n  landing_zone:\n    targets: [azure:germany]\n');
    const state = readAppLzPrimaryState(root, 'demo');
    const resolved = [{ requested: 'azure:germany', resolved: 'azure:germanywestcentral' }];
    expect(saveAppLzPrimary(root, 'demo', lzPrimaryEdits('azure:germanywestcentral', ['azure:germanywestcentral'], state, resolved))).toBeNull();
    expect(lzOf(file)).toEqual({ targets: ['azure:germany'], primary: 'azure:germany' });
  });

  it('clear removes the primary', () => {
    const { root, file } = ws('assessment:\n  landing_zone:\n    targets: [stackit:eu01]\n    primary: stackit:eu01\n');
    const state = readAppLzPrimaryState(root, 'demo');
    expect(saveAppLzPrimary(root, 'demo', lzPrimaryEdits(LZ_PRIMARY_CLEAR, ['stackit:eu01'], state))).toBeNull();
    expect(lzOf(file)).toEqual({ targets: ['stackit:eu01'] });
  });

  it('the step belongs to Target LZ and goes back to the regions', () => {
    expect(APP_PHASE_STEP['input-app-lz-primary']).toBe(APP_STEPS.indexOf('Target LZ'));
    expect(appBackPhase('input-app-lz-primary', { hasLenses: true, reuseFromHub: false })).toBe('input-app-lz-region');
  });
});
