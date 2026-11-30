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

// #4564 (owner decision 2026-11-28): wsp.yaml landing_zone.primary carries the
// primary landing zone the user selected in .swao.yml, as provider/region, and
// stays null without one (SWAO never picks it).

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect } from 'vitest';
import { load } from 'js-yaml';
import { derivePlanForRun, loadUserLzPrimary } from './derive-plan.js';

function workspace(appAssessment: string[], wsAssessment: string[] = []): { wsRoot: string; appDir: string; runDir: string } {
  const wsRoot = mkdtempSync(join(tmpdir(), 'swao-lzprimary-'));
  const appDir = join(wsRoot, 'apps', 'demo');
  const runDir = join(appDir, 'wsp', 'runs', '2026-11-28-100000');
  mkdirSync(join(runDir, 'passes'), { recursive: true });
  writeFileSync(join(wsRoot, '.swao.yml'), ['workspace_name: lz-primary', ...wsAssessment, ''].join('\n'), 'utf-8');
  writeFileSync(join(appDir, '.swao.yml'), ['app_name: Demo', 'app_id: demo', ...appAssessment, ''].join('\n'), 'utf-8');
  writeFileSync(join(runDir, 'passes', '01-inv.yaml'), 'signals:\n  - id: INV-01\n    severity: low\n    outcome: neutral\n    derivation: x\n', 'utf-8');
  return { wsRoot, appDir, runDir };
}

const spinePrimary = (runDir: string): unknown =>
  ((load(readFileSync(join(runDir, 'wsp.yaml'), 'utf-8')) as { landing_zone: { primary: unknown } }).landing_zone.primary);

describe('#4564 wsp.yaml landing_zone.primary', () => {
  it('writes the user-selected primary as provider/region', () => {
    const { wsRoot, appDir, runDir } = workspace(['assessment:', '  landing_zone:', '    targets: [stackit:eu01, otc:eu-de]', '    primary: otc:eu-de']);
    derivePlanForRun(wsRoot, appDir, runDir, 'demo', 'RUN-1', '2026-11-28T10:00:00.000Z');
    expect(spinePrimary(runDir)).toBe('otc/eu-de');
  });

  it('writes null without a selected primary, even with targets (no automatic choice)', () => {
    const { wsRoot, appDir, runDir } = workspace(['assessment:', '  landing_zone:', '    targets: [stackit:eu01, otc:eu-de]']);
    derivePlanForRun(wsRoot, appDir, runDir, 'demo', 'RUN-2', '2026-11-28T10:00:00.000Z');
    expect(spinePrimary(runDir)).toBeNull();
  });

  it('takes the workspace primary when the workspace supplies the targets', () => {
    const { wsRoot, appDir, runDir } = workspace([], ['assessment:', '  landing_zone:', '    targets: [stackit:eu01]', '    primary: stackit:eu01']);
    expect(loadUserLzPrimary(wsRoot, appDir, runDir)).toBe('stackit/eu01');
  });

  it('ignores the workspace primary when the app has its own targets', () => {
    const { wsRoot, appDir, runDir } = workspace(
      ['assessment:', '  landing_zone:', '    targets: [otc:eu-de]'],
      ['assessment:', '  landing_zone:', '    targets: [stackit:eu01]', '    primary: stackit:eu01'],
    );
    expect(loadUserLzPrimary(wsRoot, appDir, runDir)).toBeNull();
  });

  it('writes a geography primary as the region the run resolved', () => {
    const { wsRoot, appDir, runDir } = workspace(['assessment:', '  landing_zone:', '    targets: [azure:germany]', '    primary: azure:germany']);
    writeFileSync(join(runDir, 'run-status.json'), JSON.stringify({
      schema_version: '1.1', assessment_type: 'application', app: 'demo', run_id: 'RUN-5', swao_version: '0.0.0',
      status: 'complete', started_at: '2026-11-28T10:00:00.000Z',
      resolved_targets: [{ requested: 'azure:germany', resolved: 'azure:germanywestcentral', geography: 'germany' }],
    }), 'utf-8');
    expect(loadUserLzPrimary(wsRoot, appDir, runDir)).toBe('azure/germanywestcentral');
  });
});
