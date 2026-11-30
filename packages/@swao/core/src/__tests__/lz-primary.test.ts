// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Core library
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4564 (owner decision 2026-11-28): assessment.landing_zone.primary is the
// user's choice, one of assessment.landing_zone.targets of the same block.
// Fixtures are .swao.yml texts parsed through SwaoYmlSchema, as assess.ts does.

import { describe, it, expect } from 'vitest';
import { load } from 'js-yaml';
import { SwaoYmlSchema } from '../swao-yml.js';
import {
  lzPrimaryInTargets,
  lzPrimaryMatchesTarget,
  lzPrimarySpineId,
  normaliseLzTargetId,
  resolveLzPrimary,
  setLzTargetsInSwaoYml,
} from '../lz-targets.js';

const parse = (text: string) => SwaoYmlSchema.safeParse(load(text) ?? {});
const firstMessage = (text: string): string => {
  const r = parse(text);
  return r.success ? '' : r.error.issues[0]?.message ?? '';
};

describe('#4564 schema: assessment.landing_zone.primary', () => {
  it('accepts a primary that is one of the targets', () => {
    expect(parse('assessment:\n  landing_zone:\n    targets: [stackit:eu01, otc:eu-de]\n    primary: stackit:eu01\n').success).toBe(true);
  });

  it('accepts another case of a target', () => {
    expect(parse('assessment:\n  landing_zone:\n    targets: [stackit:eu01]\n    primary: STACKIT:eu01\n').success).toBe(true);
  });

  it('accepts a primary that names an object-form target', () => {
    expect(parse('assessment:\n  landing_zone:\n    targets:\n      - { provider: otc, region: eu-de }\n    primary: otc:eu-de\n').success).toBe(true);
  });

  it('accepts no primary and a null primary', () => {
    expect(parse('assessment:\n  landing_zone:\n    targets: [stackit:eu01]\n').success).toBe(true);
    expect(parse('assessment:\n  landing_zone:\n    targets: [stackit:eu01]\n    primary: null\n').success).toBe(true);
  });

  it('refuses a primary that is not among the targets, naming the targets', () => {
    const msg = firstMessage('assessment:\n  landing_zone:\n    targets: [stackit:eu01, otc:eu-de]\n    primary: aws:eu-central-1\n');
    expect(msg).toContain('assessment.landing_zone.primary aws:eu-central-1 is not one of assessment.landing_zone.targets');
    expect(msg).toContain('stackit:eu01, otc:eu-de');
  });

  it('refuses a primary without targets in the same file', () => {
    expect(firstMessage('assessment:\n  landing_zone:\n    primary: stackit:eu01\n')).toContain('needs assessment.landing_zone.targets in the same .swao.yml');
  });

  it('refuses a primary that is not of the form provider:region', () => {
    expect(firstMessage('assessment:\n  landing_zone:\n    targets: [stackit:eu01]\n    primary: stackit\n')).toContain('must have the form <provider>:<region>');
  });
});

describe('#4564 primary helpers', () => {
  it('normalises case and separator', () => {
    expect(normaliseLzTargetId('STACKIT:eu01')).toBe('stackit/eu01');
    expect(normaliseLzTargetId('stackit')).toBeUndefined();
    expect(lzPrimaryInTargets('stackit/EU01', [{ provider: 'stackit', region: 'eu01' }])).toBe(true);
  });

  it('takes the primary from the block that supplies the targets', () => {
    const app = { landing_zone: { targets: ['otc:eu-de'] } };
    const ws = { landing_zone: { targets: ['stackit:eu01'], primary: 'stackit:eu01' } };
    // The app has its own targets and no primary: the workspace primary does not apply.
    expect(resolveLzPrimary({ appAssessment: app, workspaceAssessment: ws })).toBeUndefined();
    expect(resolveLzPrimary({ appAssessment: { landing_zone: { targets: ['otc:eu-de'], primary: 'otc:eu-de' } }, workspaceAssessment: ws }))
      .toEqual({ primary: 'otc:eu-de', source: 'app' });
    expect(resolveLzPrimary({ appAssessment: {}, workspaceAssessment: ws })).toEqual({ primary: 'stackit:eu01', source: 'workspace' });
    expect(resolveLzPrimary({})).toBeUndefined();
  });

  it('matches a geography primary through the resolved targets of the run', () => {
    const resolved = [{ requested: 'azure:germany', resolved: 'azure:germanywestcentral' }];
    expect(lzPrimaryMatchesTarget('azure:germany', { provider: 'azure', region: 'germanywestcentral' }, resolved)).toBe(true);
    expect(lzPrimaryMatchesTarget('azure:germany', { provider: 'azure', region: 'germanywestcentral' })).toBe(false);
    expect(lzPrimaryMatchesTarget('stackit:eu01', { provider: 'stackit', region: 'eu01' })).toBe(true);
    expect(lzPrimarySpineId('azure:germany', resolved)).toBe('azure/germanywestcentral');
    expect(lzPrimarySpineId('stackit:eu01')).toBe('stackit/eu01');
  });

  it('setLzTargetsInSwaoYml keeps a primary among the new targets and removes one that is not', () => {
    const keep = setLzTargetsInSwaoYml({ assessment: { landing_zone: { targets: ['a:x'], primary: 'stackit:eu01' } } }, ['stackit:eu01', 'otc:eu-de']);
    expect((keep['assessment'] as { landing_zone: { primary?: string } }).landing_zone.primary).toBe('stackit:eu01');
    const drop = setLzTargetsInSwaoYml({ assessment: { landing_zone: { targets: ['stackit:eu01'], primary: 'stackit:eu01' } } }, ['otc:eu-de']);
    expect((drop['assessment'] as { landing_zone: { primary?: string } }).landing_zone.primary).toBeUndefined();
    expect(SwaoYmlSchema.safeParse(drop).success).toBe(true);
  });
});
