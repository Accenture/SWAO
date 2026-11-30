// #4548: the VM price table schema accepts the optional sovereign providers
// otc (eu-de) and stackit (eu01) with their own currency, and a table written
// before them (Azure and AWS only, USD) stays valid.

import { describe, expect, it } from 'vitest';
import { findVmPrice, safeParseVmPriceTable, VM_PRICE_PROVIDERS, VM_PRICE_TARGETS } from './vm-price-table.js';

const src = (provider: string, region: string, currency: string) => ({
  provider, api: `${provider} price API`, url: `https://example.test/${provider}`, region, currency, retrieved: '2026-11-28', published: null,
});
const row = (provider: string, sku: string, region: string, currency: string, price_per_hour: number) => ({
  provider, sku, os: 'linux', region, currency, price_per_hour,
});
const meta = (sources: unknown[]) => ({ schema_version: '1.0', name: 't', generated_at: '2026-11-28', hours_per_month: 730, price_type: 'on-demand', sources });

describe('VM price table schema (#4548)', () => {
  it('lists the sovereign providers with one target region each', () => {
    expect(VM_PRICE_PROVIDERS).toEqual(['azure', 'aws', 'otc', 'stackit']);
    expect(VM_PRICE_TARGETS.otc.region).toBe('eu-de');
    expect(VM_PRICE_TARGETS.stackit.region).toBe('eu01');
    expect(VM_PRICE_TARGETS.otc.skus).toContain('s3.large.4');
    expect(VM_PRICE_TARGETS.stackit.skus).toContain('g1a.2d');
  });

  it('keeps an Azure and AWS only table (USD) valid', () => {
    const r = safeParseVmPriceTable({
      meta: meta([src('azure', 'germanywestcentral', 'USD'), src('aws', 'eu-central-1', 'USD')]),
      prices: [row('azure', 'D2s_v3', 'germanywestcentral', 'USD', 0.115), row('aws', 'm5.large', 'eu-central-1', 'USD', 0.115)],
    });
    expect(r.ok).toBe(true);
  });

  it('accepts OTC and STACKIT rows in EUR next to USD rows, and finds them', () => {
    const r = safeParseVmPriceTable({
      meta: meta([src('azure', 'germanywestcentral', 'USD'), src('otc', 'eu-de', 'EUR'), src('stackit', 'eu01', 'EUR')]),
      prices: [
        row('azure', 'D2s_v3', 'germanywestcentral', 'USD', 0.115),
        row('otc', 's3.large.4', 'eu-de', 'EUR', 0.11385),
        row('stackit', 'g1a.2d', 'eu01', 'EUR', 0.098319),
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(findVmPrice(r.table, 'stackit', 'g1a.2d', 'linux')?.currency).toBe('EUR');
  });

  it('rejects a sovereign row without a source or with a currency other than its source', () => {
    const noSource = safeParseVmPriceTable({ meta: meta([src('azure', 'germanywestcentral', 'USD')]), prices: [row('otc', 's3.large.4', 'eu-de', 'EUR', 0.11385)] });
    expect(noSource.ok).toBe(false);
    if (!noSource.ok) expect(noSource.issues.join(';')).toMatch(/no source for otc region eu-de/);
    const wrongCurrency = safeParseVmPriceTable({ meta: meta([src('stackit', 'eu01', 'EUR')]), prices: [row('stackit', 'g1a.2d', 'eu01', 'USD', 0.1)] });
    expect(wrongCurrency.ok).toBe(false);
  });

  it('still rejects an unknown provider', () => {
    const r = safeParseVmPriceTable({ meta: meta([src('ionos', 'de-fra', 'EUR')]), prices: [] });
    expect(r.ok).toBe(false);
  });
});
