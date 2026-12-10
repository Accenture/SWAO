// #4548: per-target estimates of a service app's cost block for the engagement hub
import { describe, it, expect } from 'vitest';
import { costByTarget } from './score.js';

describe('costByTarget (#4548)', () => {
  it('takes the monthly estimate per provider, keeps null for an unpriced size and the no_price_source list', () => {
    const r = costByTarget({
      currency: 'EUR', monthly_estimate: 80,
      azure: { sku: 'D2s', monthly: 100 }, aws: { sku: 'm6i.large', monthly: 120 },
      otc: { sku: 's3.large.2', monthly: 80 }, stackit: null, no_price_source: ['x/y'],
    });
    expect(r.est_cloud_cost_by_target).toEqual({ currency: 'EUR', azure: 100, aws: 120, otc: 80, stackit: null, no_price_source: ['x/y'] });
  });

  it('a provider key that is absent stays absent; a skipped or missing block gives nothing', () => {
    expect(costByTarget({ currency: 'EUR', azure: { monthly: 10 } }).est_cloud_cost_by_target).toEqual({ currency: 'EUR', azure: 10 });
    expect(costByTarget({ currency: 'EUR', skipped_reason: 'hardware_unknown' })).toEqual({});
    expect(costByTarget(undefined)).toEqual({});
  });
});
