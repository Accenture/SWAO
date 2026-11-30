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

// #4564 (owner decision 2026-11-28): the LZ catalogue run records only the
// user-selected primary landing zone; no automatic primary on a READY verdict.

import { describe, it, expect, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { load } from 'js-yaml';
import { writeLzPrimaryPointer, LZ_PRIMARY_POINTER_FILE, readWorkspaceAssessment } from './lz-target-config.js';

const results = [
  { provider: 'aws', region: 'eu-central-1', overall: 'READY' },
  { provider: 'stackit', region: 'eu01', overall: 'NEEDS_VERIFICATION' },
];
const base = (wspDir: string, appAssessment?: Record<string, unknown>) => ({
  wspDir, runRef: 'runs/2026-11-28T10-00-00', assessedAt: '2026-11-28T10:00:00.000Z', appAssessment, results,
});
const pointer = (dir: string) => load(readFileSync(join(dir, LZ_PRIMARY_POINTER_FILE), 'utf-8')) as Record<string, unknown>;

describe('#4564 latest-lz-primary.yaml', () => {
  it('no primary selected: nothing is written, even with a READY target', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swao-4564-ptr-'));
    expect(writeLzPrimaryPointer(base(dir, { landing_zone: { targets: ['aws:eu-central-1', 'stackit:eu01'] } }))).toEqual({ kind: 'none' });
    expect(existsSync(join(dir, LZ_PRIMARY_POINTER_FILE))).toBe(false);
  });

  it('the user primary is recorded with its own verdict (not the first READY target)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swao-4564-ptr-'));
    const out = writeLzPrimaryPointer(base(dir, { landing_zone: { targets: ['aws:eu-central-1', 'stackit:eu01'], primary: 'stackit:eu01' } }));
    expect(out).toEqual({ kind: 'written', primary: 'stackit/eu01', verdict: 'NEEDS_VERIFICATION' });
    expect(pointer(dir)).toMatchObject({ landing_zone: { primary: 'stackit/eu01', verdict: 'NEEDS_VERIFICATION' }, selected_by: 'user', configured: 'stackit:eu01' });
  });

  it('an automatic pointer of an older run is removed when no primary is selected', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swao-4564-ptr-'));
    writeFileSync(join(dir, LZ_PRIMARY_POINTER_FILE), 'landing_zone:\n  primary: aws/eu-central-1\n  verdict: READY\n');
    expect(writeLzPrimaryPointer(base(dir, { landing_zone: { targets: ['aws:eu-central-1'] } }))).toEqual({ kind: 'removed' });
    expect(existsSync(join(dir, LZ_PRIMARY_POINTER_FILE))).toBe(false);
  });

  it('a user pointer for the same primary is kept when this run did not fit it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swao-4564-ptr-'));
    writeFileSync(join(dir, LZ_PRIMARY_POINTER_FILE), 'landing_zone:\n  primary: otc/eu-de\n  verdict: READY\nselected_by: user\nconfigured: otc:eu-de\n');
    expect(writeLzPrimaryPointer(base(dir, { landing_zone: { targets: ['otc:eu-de'], primary: 'otc:eu-de' } }))).toEqual({ kind: 'kept' });
  });

  it('a geography primary matches the region the run resolved it to', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swao-4564-ptr-'));
    const out = writeLzPrimaryPointer({
      ...base(dir, { landing_zone: { targets: ['stackit:germany'], primary: 'stackit:germany' } }),
      resolved: [{ requested: 'stackit:germany', resolved: 'stackit:eu01' }],
    });
    expect(out).toMatchObject({ kind: 'written', primary: 'stackit/eu01' });
  });
});

describe('#4564 an invalid workspace primary is reported, not silent', () => {
  it('warns once and ignores the workspace assessment block', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swao-4564-ws-'));
    writeFileSync(join(dir, '.swao.yml'), ['assessment:', '  landing_zone:', '    targets: [stackit:eu01]', '    primary: otc:eu-de', ''].join('\n'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(readWorkspaceAssessment(dir)).toBeUndefined();
      expect(readWorkspaceAssessment(dir)).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain('assessment.landing_zone.primary otc:eu-de is not one of assessment.landing_zone.targets');
    } finally {
      warn.mockRestore();
    }
  });
});
