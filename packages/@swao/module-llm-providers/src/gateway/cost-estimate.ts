// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  LLM providers module, cost estimate primitives
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4620: the price arithmetic and the USD text of the cost estimates before a
// run, shared by the Review step of the LLM Assessment (#4497,
// review-estimate.ts of the host) and the Review step of the Application
// Assessment (module-app-assessment app-run-estimate.ts). The rates come from
// modelRates (resolve.ts).

import type { ModelRates } from './resolve.js';

/** USD of `tokensIn` input and `tokensOut` output tokens at the rates per million tokens. */
export function tokenCostUsd(tokensIn: number, tokensOut: number, rates: Pick<ModelRates, 'inputPerMillion' | 'outputPerMillion'>): number {
  return (tokensIn * rates.inputPerMillion + tokensOut * rates.outputPerMillion) / 1_000_000;
}

/** "0.317 USD"; four decimals below one cent. */
export function formatUsd(usd: number): string {
  return `${usd.toFixed(usd < 0.01 ? 4 : 3)} USD`;
}

/** Where the rates come from, in words ("bundled price", "connector file price", "price table"). */
export function ratesSourceText(rates: Pick<ModelRates, 'source'>): string {
  return rates.source === 'bundled' ? 'bundled price' : rates.source === 'connector' ? 'connector file price' : 'price table';
}
