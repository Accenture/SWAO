// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module -- selectable provider rule (#4568)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4568 (owner decision 2026-11-28): no .swao.yml key may lower, raise or
// replace an assessment result; results change only because the inputs change.
// The former declarations (assessment.egress.declared #4559,
// assessment.vendor_sdk.declared #4563) are replaced by this rule, which reads
// the source only:
//
//   A service matched by Pass 07 (or a vendor SDK of Pass 01 whose packages all
//   map to one service category) whose sovereign verdict is unavailable or
//   partial is a SELECTABLE PROVIDER when production code also contains an
//   alternative of the SAME catalogue category whose verdict is available and
//   verified (EU-sovereign or self-hosted). Evidence of the alternative is a
//   package outside dev and test scope or an http(s) endpoint URL in production
//   code (the #4550 evidence classes; a mention or a test-only hit does not
//   count). A selectable provider is rated at most medium and is never a
//   migration blocker; the derivation names the alternative with its file:line,
//   and the pass YAML keeps severity_original / blocks_migration_original.
//
// The rule is applied only when it changes the rating (severity above medium or
// a migration blocker); a finding already at medium or below without a blocker
// carries no note. Egress catalogue entries without a sovereign service have no
// category, so the rule cannot apply to them.
//
// This module is pure (no file access) so Pass 01 and Pass 07 share it without
// an import cycle; Pass 07 collects the alternatives (collectSovereignAlternatives).

import type { Signal } from '@swao/core';
import type { SovereignServiceEntry } from '../catalogue/reference-catalogues.js';

/** One alternative found in production code: an available, verified catalogue service. */
export interface SovereignAlternative {
  service_id: string;
  name: string;
  category: string;
  detected_via: 'package' | 'source_scan';
  /** `file:line` of an endpoint URL, or `manifest (package: version)`; production only. */
  evidence: string[];
}

/** The `selectable_provider` block written into the pass YAML rows (#4568). */
export interface SelectableProviderRecord {
  alternative: { service_id: string; name: string; category: string; detected_via: 'package' | 'source_scan'; evidence: string[] };
  severity_original: NonNullable<Signal['severity']>;
  blocks_migration_original: boolean;
}

/** A catalogue verdict that qualifies a service as a sovereign alternative. */
export function isSovereignAlternative(s: SovereignServiceEntry): boolean {
  return s.portability_verdict === 'available' && s.verdict_confidence === 'verified';
}

/** Alternatives from sovereign service hits that were matched on production evidence only. */
export function sovereignAlternativesFrom(
  hits: ReadonlyArray<{ service: SovereignServiceEntry; detectedVia: 'package' | 'source_scan'; evidence: string[] }>,
): SovereignAlternative[] {
  return hits
    .filter((h) => isSovereignAlternative(h.service))
    .map((h) => ({ service_id: h.service.id, name: h.service.name, category: h.service.category, detected_via: h.detectedVia, evidence: [...h.evidence] }));
}

/** The first alternative of `category` (never the service itself). */
export function alternativeFor(
  category: string | undefined,
  selfId: string | undefined,
  alternatives: readonly SovereignAlternative[] | undefined,
): SovereignAlternative | undefined {
  if (!category || !alternatives || alternatives.length === 0) return undefined;
  return alternatives.find((a) => a.category === category && a.service_id !== selfId);
}

const SEVERITY_ORDER = ['informational', 'positive', 'low', 'medium', 'high', 'critical'] as const;

/** At most medium. */
export function capAtMedium(sev: NonNullable<Signal['severity']>): NonNullable<Signal['severity']> {
  const i = SEVERITY_ORDER.indexOf(sev as (typeof SEVERITY_ORDER)[number]);
  return i > SEVERITY_ORDER.indexOf('medium') ? 'medium' : sev;
}

/** The rule changes the rating: severity above medium or a migration blocker. */
export function selectableRuleChangesRating(sev: NonNullable<Signal['severity']>, blocker: boolean): boolean {
  return blocker || capAtMedium(sev) !== sev;
}

/** The pass YAML block of a selectable provider. */
export function selectableProviderRecord(
  alt: SovereignAlternative,
  severityOriginal: NonNullable<Signal['severity']>,
  blocksOriginal: boolean,
): SelectableProviderRecord {
  return {
    alternative: { service_id: alt.service_id, name: alt.name, category: alt.category, detected_via: alt.detected_via, evidence: alt.evidence.slice(0, 3) },
    severity_original: severityOriginal,
    blocks_migration_original: blocksOriginal,
  };
}

/** The derivation sentence of a selectable provider. */
export function selectableProviderText(
  alt: Pick<SovereignAlternative, 'name' | 'category' | 'detected_via' | 'evidence'>,
  severityOriginal: NonNullable<Signal['severity']>,
  blocksOriginal: boolean,
): string {
  const where = alt.evidence.slice(0, 2).join(', ');
  return ` Selectable provider (#4568): the same code also contains ${alt.name} (category ${alt.category}, catalogue verdict available, detected via ${alt.detected_via}: ${where}), so the provider is selectable and a sovereign alternative exists in the code.`
    + ` Rated at most medium and not a migration blocker; rating without the alternative: ${severityOriginal}${blocksOriginal ? ', migration blocker' : ''}.`
    + ' The call path stays in the code: confirm per engagement which provider is configured.';
}
