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

import { z } from 'zod';

export const REGIME_ID_REGEX = /^[A-Z][A-Z0-9_-]{1,31}$/;

export const RegimeIdSchema = z.string().regex(REGIME_ID_REGEX);

// Scope enum (design 029 §11; sprint-037 #0341; sprint-039 #0358 Phase 3).
// The legacy `overlay` scope from sprint-034 retired sprint-037 (ADR-0035).
// The legacy `standard` scope retired sprint-039 (#0358 Phase 3) -- every
// flagship regime ships as a community framework now (5 thin migrations in
// Phase 1; HIPAA + GDPR already there in earlier sprints). The enum kept as
// a single-element enum (rather than dropping the field entirely) so the
// schema bump is purely subtractive at the wrapper level; an existing
// catalogue with `scope: standard` would fail validation, which is the
// intended forcing function for any straggler operator-overlay files.
//
// The earlier `classification:` field (sprint-037 #0341) was removed in
// sprint-038 #0349 -- it carried no engine semantics beyond a one-line CLI
// display, and `authority:` + `tags:` (#0348) cover the categorisation use
// case more cleanly.
export const ScopeSchema = z.enum(['community']);

const SemverSchema = z.string().regex(/^\d+\.\d+\.\d+$/);

const ContributorSchema = z.object({
  name: z.string().min(1),
  email: z.string().optional(),
  url: z.string().optional(),
});

const ReplacesEntrySchema = z.union([
  z.string().regex(REGIME_ID_REGEX),
  z.object({
    regime_id: z.string().regex(REGIME_ID_REGEX),
    location: z.string().optional(),
    controls_carried_over: z.array(z.string()).optional(),
    note: z.string().optional(),
  }),
]);

// Design 104 §5.1: typed schema for framework-meta.yaml (raw yaml.load passthrough
// in framework.ts cmdInfo/readReplaces; this schema is used by compliance-registry.ts
// when building the bundled registry from Phase 3 onwards). Exported for Phase 2
// publication-model typing; call sites added in Phase 3.
export const FrameworkMetaSchema = z.object({
  framework: z.object({
    id: RegimeIdSchema,
    name: z.string().min(3).max(120).optional(),
    version: z.string().min(1).optional(),
    authority: z.string().optional(),
    contributor: z.union([
      z.string().min(1),
      ContributorSchema,
    ]).optional(),
    description: z.string().optional(),
    applicability_hints: z.array(z.string()).default([]),
    replaces: z.array(ReplacesEntrySchema).optional(),
    // Design 104 §5.1 new meta fields.
    scoring_mode: z.enum(['binary', 'maturity', 'score']).default('binary'),
    effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    next_review_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    national_overlay_of: RegimeIdSchema.optional(),
    companion_standards: z.array(z.string()).default([]),
    assessment_type_scope: z.array(z.string()).default([]),
    // #3297: the framework list is built from these metas (no _registry.yaml).
    // `listed: false` keeps a shipped folder out of `swao framework list` and
    // the copy helper (the role absence from the old registry played).
    listed: z.boolean().default(true),
  }),
});

export const RegimeMetaSchema = z.object({
  id: RegimeIdSchema,
  name: z.string().min(3).max(120),
  version: z.string().min(1),
  scope: ScopeSchema.optional(),
  authority: z.string().min(1),
  applicability_hints: z.array(z.string()).default([]),
  // Description optional per design 029 §11: the canonical description lives
  // in the sibling framework-meta.yaml. The regime_meta block in controls.yaml
  // is a minimal back-compat index entry. Sprint-037 #0341.
  description: z.string().min(20).optional(),
  references: z.array(z.string()).default([]),
  last_reviewed: z.string().optional(),
  catalogue_version: SemverSchema,
  // Design 029 §11 community-framework fields (sprint-037 #0341 additive).
  // `classification:` removed in sprint-038 #0349 (see ScopeSchema comment).
  contributor: ContributorSchema.optional(),
  signal_prefix: z.string().optional(),
  source_sha256: z.string().optional(),
  replaces: z.array(ReplacesEntrySchema).optional(),
  // Design 104 §5.1: extended meta-model fields (sprint-138 #2817). All optional
  // / defaulted so existing controls.yaml files without these fields continue
  // to parse cleanly (additive-only change).
  scoring_mode: z.enum(['binary', 'maturity', 'score']).default('binary'),
  effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  next_review_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  national_overlay_of: RegimeIdSchema.optional(),
  companion_standards: z.array(z.string()).default([]),
});

// Evidence-basis variants per design 029 §4.5. The first three (signal_prefix,
// context_input, pass) shipped in design 018 §2.1; the remaining three
// (local_signal_regex, manual_questionnaire, external_scanner) were defined
// in design 029 §4.5 as the sprint-034 schema additions but were never landed.
// Sprint-037 #0341 closes that implementation gap so the operator-authored
// community frameworks (GDPR, AI-10-Pillars, Gartner-G00840416) parse cleanly.
const EvidenceBasisEntrySchema = z.union([
  z.object({ signal_prefix: z.string() }),
  z.object({ context_input: z.string() }),
  z.object({ pass: z.union([z.number(), z.string()]) }),
  z.object({ local_signal_regex: z.string().min(3) }),
  z.object({ manual_questionnaire: z.string().regex(/\.ya?ml$/) }),
  z.object({ external_scanner: z.string().regex(/^[a-z_]+::.+/) }),
  // Design 104 §5.2: new evidence-basis variants (sprint-138 #2817).
  z.object({ scorecard_api: z.string() }),
  z.object({ csp_certification: z.string() }),
  z.object({ regulatory_approval: z.string() }),
  z.object({ sbom_scan: z.string() }),
  z.object({ apm_export: z.string() }),
  // #3150: a single named signal (used by EC_CSF and SECNUMCLOUD controls).
  z.object({ signal: z.string().min(1) }),
]);

export const RegimeControlSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(3),
  description: z.string().min(10),
  severity_default: z
    .enum(['critical', 'high', 'medium', 'low', 'informational'])
    .optional(),
  evidence_basis: z.array(EvidenceBasisEntrySchema).default([]),
  references: z.array(z.string()).default([]),
  overrides: z.array(z.string()).default([]),
  // Design 029 §4.5 + §11 community-framework fields (sprint-037 #0341).
  pillar: z.string().optional(),
  maps_to: z.array(z.string()).default([]),
  remediation: z.string().optional(),
  // Sprint-038 #0348: secondary categorisation axis orthogonal to `pillar`.
  // Tag taxonomies live in each framework's controls.yaml (not in source);
  // see design 029 §13.7-§13.10 for the per-framework conventions. The
  // PowerBI slicers are a sprint-039 follow-up (the framework info command
  // was removed in #4126).
  tags: z.array(z.string()).default([]),
  // Design 104 §5.2: extended control fields (sprint-138 #2817). All optional
  // / defaulted so existing controls.yaml files without these fields continue
  // to parse cleanly (additive-only change).
  csp_inherited: z.boolean().default(false),
  csp_evidence_required: z.array(z.string()).default([]),
  // applies_when: YAML key-value map evaluated against framework_context in
  // .swao.yml (Q-CODE-7 decision). Missing or mismatched keys -> N_A (#3425);
  // a value may list alternatives separated by `|`.
  applies_when: z.record(z.string(), z.string()).optional(),
  // #3425: per-control assessment-type scope (`app`, `aud`, `lz`, `llm`,
  // `service`). Pass 11 skips controls outside the running assessment type.
  // Previously stripped by this schema although 300+ catalogue controls set it.
  assessment_type_scope: z.array(z.string()).default([]),
  maturity_required: z.number().int().min(0).max(5).optional(),
  score_threshold: z.number().int().min(0).max(10).optional(),
  regulatory_basis: z.string().optional(),
  official_control_id: z.string().optional(),
  reliability: z.enum(['automated', 'verified', 'self-asserted']).optional(),
  // #4656: the architectural layer of the control. `governance` marks an
  // organisational control (a policy, a register, a plan, an approval): Pass 11
  // needs organisational document evidence for a SATISFIED or PARTIAL verdict
  // (requireOrganisationalEvidence, module-framework compliance-evaluator.ts)
  // and an LZ live run decides it from the landing zone ingestion folder
  // (lz-organisational-eval.ts, Design 120 section 8.4). Rule for every shipped
  // framework (gate tests/audit-gates/framework-governance-layer.gate.mjs):
  // a document-only control (isDocumentOnlyControl: every evidence_basis entry
  // is a DOCUMENT_EVIDENCE_KINDS kind) carries `layer: governance`, and a
  // `governance` control names at least one document kind (a signal_prefix
  // next to it is allowed). Shipped frameworks use only `runtime` and
  // `governance`; `devops` stays accepted for operator-authored frameworks.
  layer: z.enum(['runtime', 'devops', 'governance']).optional(),
  // #3962: earlier ids of this control (a corrected id keeps the old one
  // resolvable, e.g. for publications of earlier assessments). Resolved by
  // controlIdAliases(); an old id must not be the id of another control.
  replaces: z.array(z.string().min(1).max(80)).optional(),
});

/**
 * #4656: the evidence_basis kinds that name a document or a questionnaire
 * answer the operator supplies (`context_input`: a document in the ingestion
 * folder, named after the input; `manual_questionnaire`: a questionnaire file).
 * Every other kind is evidence SWAO observes or reads: code and configuration
 * signals (`signal_prefix`, `signal`, `local_signal_regex`, `pass`,
 * `external_scanner`, `scorecard_api`, `sbom_scan`) or records from a register
 * or a tool export (`apm_export`, `csp_certification`, `regulatory_approval`).
 */
export const DOCUMENT_EVIDENCE_KINDS: readonly string[] = ['context_input', 'manual_questionnaire'];

/**
 * #4656: a control is document-only when it has at least one evidence_basis
 * entry and every entry is a DOCUMENT_EVIDENCE_KINDS kind. Such a control is
 * organisational and carries `layer: governance`. An empty evidence_basis is
 * not document-only. Takes raw parsed YAML (non-object entries count as not a
 * document kind).
 */
export function isDocumentOnlyControl(evidenceBasis: unknown): boolean {
  if (!Array.isArray(evidenceBasis) || evidenceBasis.length === 0) return false;
  return evidenceBasis.every((e) => e !== null && typeof e === 'object' && Object.keys(e).length > 0
    && Object.keys(e).every((k) => DOCUMENT_EVIDENCE_KINDS.includes(k)));
}

/** #4656: whether an evidence_basis names at least one document kind (required for `layer: governance`). */
export function namesDocumentEvidence(evidenceBasis: unknown): boolean {
  return Array.isArray(evidenceBasis) && evidenceBasis.some((e) => e !== null && typeof e === 'object'
    && Object.keys(e).some((k) => DOCUMENT_EVIDENCE_KINDS.includes(k)));
}

export const RegimeCatalogueSchema = z.object({
  regime_meta: RegimeMetaSchema,
  controls: z.array(RegimeControlSchema).min(1),
});

const IndexEntrySchema = z.object({
  id: RegimeIdSchema,
  name: z.string().min(3),
  version: z.string().min(1),
  file: z.string().regex(/\.ya?ml$/),
  controls_count: z.number().int().min(1),
  applicability_hints: z.array(z.string()).default([]),
});

export const RegimeIndexSchema = z.object({
  schema_version: z.literal('1'),
  scope: ScopeSchema,
  regimes: z.array(IndexEntrySchema),
});

export type RegimeId = z.infer<typeof RegimeIdSchema>;
export type Scope = z.infer<typeof ScopeSchema>;
export type FrameworkMeta = z.infer<typeof FrameworkMetaSchema>;
export type RegimeMeta = z.infer<typeof RegimeMetaSchema>;
export type RegimeControl = z.infer<typeof RegimeControlSchema>;
export type RegimeCatalogue = z.infer<typeof RegimeCatalogueSchema>;
export type RegimeIndex = z.infer<typeof RegimeIndexSchema>;
export type RegimeIndexEntry = z.infer<typeof IndexEntrySchema>;

/**
 * #3962: old control id -> current control id (both lower-case) from the
 * control-level `replaces:` lists of one catalogue. Takes raw parsed YAML
 * (non-string entries are skipped). An old id that is still the id of a
 * control of the catalogue is ignored, so a current id never resolves to
 * another control; when two controls claim the same old id the first wins.
 */
export function controlIdAliases(controls: ReadonlyArray<{ id?: unknown; replaces?: unknown }>): Map<string, string> {
  const current = new Set(controls.map((c) => (typeof c.id === 'string' ? c.id.toLowerCase() : '')).filter((x) => x !== ''));
  const out = new Map<string, string>();
  for (const c of controls) {
    if (typeof c.id !== 'string' || !Array.isArray(c.replaces)) continue;
    for (const old of c.replaces) {
      if (typeof old !== 'string' || old === '') continue;
      const k = old.toLowerCase();
      if (current.has(k) || out.has(k)) continue;
      out.set(k, c.id.toLowerCase());
    }
  }
  return out;
}

/** #3962: the current id key (lower-case) of a control id, following `replaces:` aliases. */
export function resolveControlIdKey(id: string, aliases: ReadonlyMap<string, string>): string {
  const k = id.toLowerCase();
  return aliases.get(k) ?? k;
}
