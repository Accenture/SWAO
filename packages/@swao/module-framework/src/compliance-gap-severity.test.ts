// #4566: the regime roll-up signal takes the severity of its worst GAP control.
import { describe, it, expect } from 'vitest';
import { worstGapSeverity } from './compliance-evaluator.js';

describe('#4566 worstGapSeverity', () => {
  it('uses the worst GAP control severity', () => {
    expect(worstGapSeverity(['low'])).toBe('low');
    expect(worstGapSeverity(['low', 'medium'])).toBe('medium');
    expect(worstGapSeverity(['medium', 'high'])).toBe('high');
    expect(worstGapSeverity(['critical'])).toBe('high');
  });
  it('treats a missing or unknown severity as high (behaviour before #4566)', () => {
    expect(worstGapSeverity([undefined])).toBe('high');
    expect(worstGapSeverity(['low', 'whatever'])).toBe('high');
    expect(worstGapSeverity([])).toBe('high');
  });
});
