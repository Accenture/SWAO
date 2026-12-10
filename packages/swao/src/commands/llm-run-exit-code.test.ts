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

// #4514: `swao assess --type llm` exits non-zero when not every leg completed.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { llmRunExitCode } from './llm-run-exit-code.js';

describe('llmRunExitCode (#4514)', () => {
  it('a complete run exits 0', () => {
    expect(llmRunExitCode('complete')).toBe(0);
  });

  it('a partial run (some legs did not complete) exits 1', () => {
    expect(llmRunExitCode('partial')).toBe(1);
  });

  it('a failed run (no leg completed) exits 1', () => {
    expect(llmRunExitCode('failed')).toBe(1);
  });

  it('a cancelled run exits 130', () => {
    expect(llmRunExitCode('cancelled')).toBe(130);
  });
});

describe('assess --type llm wiring (#4514)', () => {
  const src = readFileSync(fileURLToPath(new URL('./assess.ts', import.meta.url)), 'utf8');
  const counter = "incrementAssessmentCounterStep(undefined, () => LicenseGuard.load().incrementAssessmentCount(), undefined, { app: llmAppId, assessmentType: 'llm' });";

  it('the run status of the orchestration is kept for the exit code', () => {
    expect(src).toContain("let llmRunStatus: LlmRunStatus = 'failed';");
    expect(src).toContain('llmRunStatus = orchestration.status;');
  });

  it('the assessment counter runs first, then the process exits with the status exit code, not 0', () => {
    const at = src.indexOf(counter);
    expect(at).toBeGreaterThan(-1);
    const after = src.slice(at + counter.length, at + counter.length + 200);
    expect(after).toMatch(/process\.exit\(llmRunExitCode\(llmRunStatus\)\)/);
    expect(after).not.toMatch(/process\.exit\(0\)/);
  });
});
