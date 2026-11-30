// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Service assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4564 (owner decision 2026-11-28): the portfolio reads the verdict of
// latest-lz-primary.yaml only for the primary landing zone the user selected.

import { describe, it, expect } from 'vitest';
import { userLzPrimaryVerdict } from './application.js';

describe('#4564 userLzPrimaryVerdict', () => {
  it('reads the verdict of a user-selected primary', () => {
    expect(userLzPrimaryVerdict({ landing_zone: { primary: 'stackit/eu01', verdict: 'READY' }, selected_by: 'user' })).toBe('READY');
  });

  it('ignores a record SWAO wrote for the first ready target (no selected_by)', () => {
    expect(userLzPrimaryVerdict({ landing_zone: { primary: 'stackit/eu01', verdict: 'READY' } })).toBeNull();
  });

  it('is null without a record', () => {
    expect(userLzPrimaryVerdict(null)).toBeNull();
    expect(userLzPrimaryVerdict(undefined)).toBeNull();
  });
});
