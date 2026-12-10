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
import { isValidEndpointAllowEntry } from './endpoint-scanner.js';
import { maskSecretShapes } from './secret-mask.js';
import { SetupAssessmentTypeSchema, SetupStateRecordSchema } from './setup-types.js';
import {
  CODE_HEALTH_ALLOWLIST_MAX,
  CODE_HEALTH_TOOL_TIMEOUT_MAX_S,
  CODE_HEALTH_TOOL_TIMEOUT_MIN_S,
  CODE_HEALTH_TOP_N_MAX,
  CODE_HEALTH_TOP_N_MIN,
} from './code-health-config.js';
import { lzPrimaryInTargets, lzTargetsFromAssessment, lzTargetLabel } from './lz-targets.js';

export const SwaoYmlCrawlSchema = z.object({
  // Legacy fields -- accepted for backward compat but must NOT be written by
  // new code. Credentials (target_url, username, password) live in the SWAO
  // credential vault (playwright-url-*, playwright-user-*, playwright-pass-*).
  target_url: z.string().optional(),
  username: z.string().optional(),
  password: z.string().optional(),
  // Non-sensitive crawl settings -- safe to keep in YAML.
  auth_type: z.enum(['none', 'basic', 'form']).optional(),
  screenshot_quality: z
    .number()
    .int({ message: 'crawl.screenshot_quality must be an integer' })
    .min(0, { message: 'crawl.screenshot_quality must be >= 0' })
    .max(100, { message: 'crawl.screenshot_quality must be <= 100' })
    .optional(),
  viewport_width: z
    .number()
    .int({ message: 'crawl.viewport_width must be an integer' })
    .positive({ message: 'crawl.viewport_width must be positive' })
    .optional(),
  max_turns: z.number().int().positive().optional(),
  exclude_patterns: z.array(z.string()).optional(),
});

// #3404: `subdir` is read by resolveSourcePath (assess.ts, #1499) to scope every
// pass to a mono-repo subfolder. The block passes through so the other keys the
// clone path reads from the parsed object (token_scheme, git_proxy, ssl_verify,
// #0326 / #2749) are no longer stripped either. They stay undeclared on purpose:
// a strict type would reject configs that only parsed because Zod dropped them.
export const SwaoYmlVcsSchema = z.object({
  type: z.string().optional(),
  url: z.string().optional(),
  ref: z.string().optional(),
  subdir: z.string().optional(),
  // #3439: deadline for the assess clone step in minutes (integer, 1 to 240).
  // Absent means the clone helper's default of 10 minutes (CLONE_TIMEOUT_MS
  // in swao/src/providers/vcs/clone.ts); large mono-repos may need more.
  clone_timeout_minutes: z.number().int().min(1).max(240).optional(),
}).passthrough();

// Sprint-038 #0060: per-engagement overrides for the data-migration
// feasibility computation in derive-plan.ts. Both fields optional;
// the computation falls back to the assumed 100 GB/hr transfer rate
// and skips volume entirely if neither operator-supplied nor
// extracted from FinOps / CMDB (sprint-039 follow-up).
export const SwaoYmlMigrationSchema = z.object({
  transfer_rate_gbph: z.number().positive().optional(),
  total_storage_gb_override: z.number().nonnegative().optional(),
  rto_hours_override: z.number().positive().optional(),
});

// Publication config block (Design 041 §12)
export const SwaoYmlPublicationSiteSchema = z.object({
  base_url: z.string().optional(),
  theme: z.string().optional(),
  enable_remediation_board: z.boolean().optional(),
  enable_delta: z.boolean().optional(),
}).passthrough();

export const SwaoYmlPublicationSchema = z.object({
  cover_image: z.string().optional(),
  cover_subtitle: z.string().optional(),
  quote: z.object({
    text: z.string(),
    author: z.string(),
  }).optional(),
  custom_tags: z.array(z.string()).optional(),
  include_appendix_raw_wsp: z.boolean().optional(),
  template_level: z.number().int().min(1).max(4).optional(),
  default_lang: z.string().optional(),    // e.g. "en" | "de" (Design 041 §5 i18n)
  site: SwaoYmlPublicationSiteSchema.optional(),
  // Design 006 §10.2 -- configurable chrome text (no hardcoded strings in templates)
  classification_band: z.string().optional(),   // default: "SWAO - Sovereign Workload Assessment & Onboarding"
  logo_name: z.string().optional(),             // default: "SWAO"
  logo_sub: z.string().optional(),              // default: "Publication"
  footer_note: z.string().optional(),           // appended to footer
  engagement_lead_label: z.string().optional(), // default: "Engagement Lead"
  engagement_lead: z.string().optional(),       // email/name -- read from .swao.yml (never PII-scrubbed)
  primary_contact_label: z.string().optional(),
  secondary_contact_label: z.string().optional(),
  github_url: z.string().optional(),     // GitHub link shown in publication header/footer
  docs_url: z.string().optional(),       // Documentation link shown in publication header/footer
  // Design 006 §13.5 -- persona portal configuration
  personas: z.array(z.object({
    id: z.string(),
    enabled: z.boolean().optional(),
    display_name: z.string(),
    badge_label: z.string().optional(),
    context_text: z.string().optional(),
    primary_frameworks: z.array(z.string()).optional(),
    primary_signal_prefixes: z.array(z.string()).optional(),
    primary_risk_categories: z.array(z.string()).optional(),
  }).passthrough()).optional(),
}).passthrough();

// Engagement block -- workspace-level engagement metadata (#0722)
export const SwaoYmlEngagementSchema = z.object({
  name: z.string().optional(),
  client_code: z.string().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  engagement_id: z.string().optional(),
  description: z.string().optional(),
  partnership_lead: z.string().optional(),
  engagement_lead: z.string().optional(),
  account_executive: z.string().optional(),
  project_manager: z.string().optional(),
}).passthrough();

export type SwaoYmlEngagement = z.infer<typeof SwaoYmlEngagementSchema>;

// Assessment block -- Design 043 §2.1 (pass profiles) + Design 049 §3 (type)
//
// Three orthogonal fields (see Design 043 v2 §2):
//   type         WHICH assessment kind (application | audit | landing-zone | hybrid | llm)
//   frameworks   WHAT to evaluate against  (community framework IDs; alias for regimes:)
//   pass_profile WHICH passes to run       (Prism profiles; application type only)
//
// Backwards compatibility:
//   type: source-code  deprecated alias for `application` (ADR-0039 amendment 3);
//                      normalised by the @swao/core assess router; removed at v2.0.0
//   lenses             deprecated alias for pass_profile (accepted, emits no warning yet)
//   regimes:           top-level key, unioned with assessment.frameworks at runtime

// #3281: LZ catalogue target, `<provider>:<region>` (for example
// `azure:germanywestcentral`). A `{ provider, region }` object is tolerated.
// The schema checks the shape only: an unknown provider or region is not a
// parse error. At run time a known geography (for example `azure:Europe`)
// resolves through the shared geography model of @swao/module-landing-zone
// (the same rule for every catalogue), and any
// other unknown value becomes a skipped target with a valid-region hint.
export const LZ_TARGET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*:\S.*$/;
export const SwaoYmlLzTargetSchema = z.union([
  z.string().regex(LZ_TARGET_PATTERN, {
    message: 'assessment.landing_zone.targets entries must have the form <provider>:<region>, for example azure:germanywestcentral',
  }),
  z.object({ provider: z.string().min(1), region: z.string().min(1) }).passthrough(),
]);

// #3281: assessment.landing_zone. `targets` is the multi-target list read by
// `swao assess --type landing-zone-catalog` and by the inline catalogue fit of
// an Application Assessment (`--lz-cat-targets` wins when given). The single
// `provider` + `region` pair stays supported; `provider` alone drives Pass 23
// (LZR) only.
export const SwaoYmlLandingZoneSchema = z.object({
  provider: z.string().nullish(),
  region: z.string().nullish(),
  targets: z.array(SwaoYmlLzTargetSchema).nullish(),
  // #4564 (owner decision 2026-11-28): the primary landing zone the user
  // selected, one of `targets` in the same form (`stackit:eu01`). SWAO never
  // writes it; the check that it is among the targets is in
  // SwaoYmlAssessmentSchema (it needs the whole assessment block).
  primary: z.string().regex(LZ_TARGET_PATTERN, {
    message: 'assessment.landing_zone.primary must have the form <provider>:<region>, for example stackit:eu01',
  }).nullish(),
}).passthrough();

// #3403: assessment.test_code (extended form of assessment.exclude_test_code).
export const SwaoYmlTestCodeSchema = z.object({
  mode: z.enum(['include', 'tag', 'exclude']).optional(),
  // Globs (root-relative, `**` / `*` / `{a,b}`) classified as test code in
  // addition to the built-in rules and the build-file folders.
  extra_patterns: z.array(z.string().min(1)).optional(),
  // Globs never classified as test code (wins over every other rule).
  keep_patterns: z.array(z.string().min(1)).optional(),
}).passthrough();

// #3487: assessment.code_health (Pass 26, Design 117 section 2). Every key is
// optional; absent keys keep the defaults, so a run without the block is
// byte-identical to a run before the block existed.
export const SwaoYmlCodeHealthSchema = z.object({
  // Worklist length (default 25).
  top_n: z.number().int().min(CODE_HEALTH_TOP_N_MIN).max(CODE_HEALTH_TOP_N_MAX).optional(),
  // Hosts whose hard-coded literals Pass 26 does not count (exact host,
  // `.suffix`, IPv4 or IPv6 literal). Pass 07 egress and TF-01 ignore it.
  endpoint_allowlist: z.array(z.string().refine(isValidEndpointAllowEntry, {
    message: 'assessment.code_health.endpoint_allowlist entries must be a host name, a .suffix, an IPv4 or an IPv6 literal (no scheme, port or path)',
  })).max(CODE_HEALTH_ALLOWLIST_MAX).optional(),
  // Opt-in tool enrichment (default: none, no external process is started).
  tools: z.array(z.enum(['lizard', 'jscpd'])).optional(),
  // Ceiling per tool run (default 300 s).
  tool_timeout_seconds: z.number().int().min(CODE_HEALTH_TOOL_TIMEOUT_MIN_S).max(CODE_HEALTH_TOOL_TIMEOUT_MAX_S).optional(),
}).passthrough();

// #4568 (owner decision 2026-11-28): assessment.egress.declared (#4559) and
// assessment.vendor_sdk.declared (#4563) were removed. No .swao.yml key may
// lower, raise or replace an assessment result; Pass 07 and Pass 01 rate a
// selectable provider from source evidence instead (a sovereign alternative of
// the same category in production code). A file that still carries either key
// stays valid (the assessment block is passthrough); `swao assess` prints one
// warning per key (removedAssessmentKeyWarnings) and ignores it.
export const REMOVED_ASSESSMENT_KEYS: ReadonlyArray<{ key: 'egress' | 'vendor_sdk'; path: string }> = [
  { key: 'egress', path: 'assessment.egress.declared' },
  { key: 'vendor_sdk', path: 'assessment.vendor_sdk.declared' },
];

/** #4568: one warning per removed declaration key present in an app .swao.yml assessment block. */
export function removedAssessmentKeyWarnings(assessment: unknown): string[] {
  if (assessment === null || typeof assessment !== 'object' || Array.isArray(assessment)) return [];
  const a = assessment as Record<string, unknown>;
  const out: string[] = [];
  for (const { key, path } of REMOVED_ASSESSMENT_KEYS) {
    const block = a[key];
    if (block === null || typeof block !== 'object' || Array.isArray(block)) continue;
    if (!('declared' in (block as Record<string, unknown>))) continue;
    out.push(`${path} in .swao.yml is ignored: it was removed in favour of source evidence (#4568). A provider counts as selectable only when the code itself contains a sovereign alternative of the same category; delete the key.`);
  }
  return out;
}

// #3451 (owner decision 2026-12-01): the analyst cannot set or change a 7R decision; SWAO assesses and sets the
// 7R. The analyst changes the inputs instead (additional information in the ingestion folder, proof of risk
// mitigations). `disposition.seven_r` in an app .swao.yml is therefore ignored with a warning, like the removed
// declarations of #4568, and the 7R source `analyst` is no longer written.
export const REMOVED_DISPOSITION_KEYS: ReadonlyArray<string> = ['disposition.seven_r'];

/** #3451: one warning when an app .swao.yml still carries the removed analyst 7R override. */
export function removedDispositionWarnings(appYml: unknown): string[] {
  if (appYml === null || typeof appYml !== 'object' || Array.isArray(appYml)) return [];
  const disp = (appYml as Record<string, unknown>)['disposition'];
  if (disp === null || typeof disp !== 'object' || Array.isArray(disp)) return [];
  const v = (disp as Record<string, unknown>)['seven_r'];
  if (typeof v !== 'string' || v.trim() === '') return [];
  return ['disposition.seven_r in .swao.yml is ignored: SWAO sets the 7R from the assessment (#3451). Change the inputs instead (additional information in the ingestion folder, proof of risk mitigations); delete the key.'];
}

// #4190 (Design 125 section 5.7): the LLM branch stores the 2 to 5 candidate
// connectors and the assessed app; the LLM Assessment preselects them. The older
// llm_assessment.legs / llm_assessment.default_app (Design 092) mean the same and
// stay valid; readers prefer assessment.llm and fall back to them, except that
// saved llm_assessment.legs win over the candidates (#4403, Design 092 section 4).
export const SwaoYmlAssessmentLlmCandidateSchema = z.object({
  connector: z.string().min(1),
  model: z.string().min(1).optional(),
}).passthrough();
export const SwaoYmlAssessmentLlmSchema = z.object({
  // 2 to 5 at run time (the LLM Assessment refuses fewer than 2); the schema
  // accepts 0 to 5 so a half-finished setup never makes the whole file invalid.
  candidates: z.array(SwaoYmlAssessmentLlmCandidateSchema).max(5).optional(),
  subject_app: z.string().min(1).optional(),
}).passthrough();

// #4190 (Design 125 section 5.7): the service branch stores the intake workbook
// and the optional column mapping file. `source` is the workbook recorded by
// `swao service init` (#3521); readers prefer `intake` and fall back to it.
// `swao service init` writes `mapping: null` when there is no column map, so
// every field accepts null (an existing service workspace must keep parsing).
export const SwaoYmlServicePortfolioSchema = z.object({
  source: z.string().nullish(),
  intake: z.string().min(1).nullish(),
  mapping: z.string().min(1).nullish(),
}).passthrough();

export const SwaoYmlAssessmentSchema = z.object({
  // WHICH assessment kind (default: application when absent). Deprecated aliases
  // accepted here and normalised by the assess router: `source-code` ->
  // `application` (am.3), `human` -> `audit` (am.4).
  type: z.enum(['application', 'audit', 'landing-zone', 'landing-zone-catalog', 'landing-zone-live', 'hybrid', 'llm', 'service', 'source-code', 'human']).optional(),
  // WHAT: community frameworks to evaluate (alias for top-level regimes:)
  frameworks: z.array(z.string()).optional(),
  // WHICH: analysis pass profiles to run (source-code mode only)
  pass_profile: z.array(z.string()).optional(),
  // deprecated alias for pass_profile; accepted for backwards compatibility
  lenses: z.array(z.string()).optional(),
  lens_version: z.string().optional(),
  // #0800: per-app display metadata for reports and the TUI wizard
  display_name: z.string().optional(),
  description: z.string().optional(),
  // #1802: vision analysis of Playwright screenshots via configured LLM connector.
  // Off by default; enabling sends JPEG screenshots to the configured LLM -- cloud
  // connectors (anthropic, openai) will receive raw screen data. Set to true only
  // after reviewing the data-sovereignty implications.
  vision_analysis: z.boolean().optional(),
  vision_max_screens: z.number().int().positive().optional(),
  // #3281: landing zone catalogue targets (see SwaoYmlLandingZoneSchema).
  landing_zone: SwaoYmlLandingZoneSchema.nullish(),
  // #2755, deprecated by #3281: comma-separated `provider:region` pairs written
  // by older TUI versions. Still read when assessment.landing_zone.targets is absent.
  lz_cat_targets: z.string().nullish(),
  // #3403: test-code handling (Design 070 section 2.5, test-code.ts). Default
  // false / include: all code is analysed and results are unchanged.
  exclude_test_code: z.boolean().optional(),
  // #3403: extended form; `mode` wins over exclude_test_code. include | tag
  // (findings in test code marked, severity one step lower) | exclude (test
  // code not read; the secret scan is exempt and only marks its findings).
  test_code: SwaoYmlTestCodeSchema.optional(),
  // #3487: Pass 26 code health settings (see SwaoYmlCodeHealthSchema).
  code_health: SwaoYmlCodeHealthSchema.optional(),
  // #4568: assessment.egress / assessment.vendor_sdk (removed declarations) pass through and are ignored with a warning.
  // #4190 (Design 125 section 5.7): LLM Assessment defaults set up by the LLM branch.
  llm: SwaoYmlAssessmentLlmSchema.optional(),
}).passthrough().superRefine((a, ctx) => {
  // #3403: a contradictory pair is an operator error, not a silent pick.
  const mode = a.test_code?.mode;
  if (mode !== undefined && a.exclude_test_code !== undefined
      && (mode === 'exclude') !== a.exclude_test_code) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['test_code', 'mode'],
      message: `assessment.exclude_test_code: ${String(a.exclude_test_code)} contradicts assessment.test_code.mode: ${mode}; keep one of the two`,
    });
  }
  // #4564: the primary landing zone must be one of the targets of the same block.
  const primary = typeof a.landing_zone?.primary === 'string' ? a.landing_zone.primary.trim() : '';
  if (primary !== '') {
    const configured = lzTargetsFromAssessment(a as Record<string, unknown>)?.targets ?? [];
    if (configured.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['landing_zone', 'primary'],
        message: `assessment.landing_zone.primary ${primary} needs assessment.landing_zone.targets in the same .swao.yml; add the targets there or remove the primary`,
      });
    } else if (!lzPrimaryInTargets(primary, configured)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['landing_zone', 'primary'],
        message: `assessment.landing_zone.primary ${primary} is not one of assessment.landing_zone.targets (${configured.map(lzTargetLabel).join(', ')}); choose one of them, written as the target is written`,
      });
    }
  }
});

// #1016: workspace-level settings (run retention, housekeeping)
export const SwaoYmlWorkspaceSchema = z.object({
  run_retention: z.object({
    keep_latest: z.number().int().positive().optional(),
  }).optional(),
  // #4190 / #4191 (Design 125 section 7): the assessment types chosen in the
  // setup, and the state of each type's setup branch from its scoped health check.
  assessment_types: z.array(SetupAssessmentTypeSchema).optional(),
  setup_state: SetupStateRecordSchema.optional(),
}).passthrough();

// #3474: MCP tool profile of the workspace (Design 116 REQ-08.3). Either a
// built-in profile or an explicit tool list, never both. The CLI flag and the
// env (SWAO_MCP_PROFILE / SWAO_MCP_TOOLS) beat this block; tool names are
// checked against the listed tools when the MCP server starts.
export const SWAO_MCP_PROFILE_NAMES = ['starter', 'assess', 'full'] as const;
// #4128 BC-05 (Design 123 section 17.5.3): who confirms a baseline write over
// MCP. elicitation (default): the client UI asks the user; client-approval:
// also clients without elicitation write, relying on their own tool approval
// (provisional O-1 default: opt-in, off by default); disabled: never.
export const SWAO_MCP_BASELINE_WRITE_MODES = ['elicitation', 'client-approval', 'disabled'] as const;
export const SwaoYmlMcpSchema = z.object({
  profile: z.enum(SWAO_MCP_PROFILE_NAMES).optional(),
  tools: z.array(z.string().min(1)).min(1).optional(),
  baseline_write: z.enum(SWAO_MCP_BASELINE_WRITE_MODES).optional(),
}).passthrough().refine((m) => !(m.profile !== undefined && m.tools !== undefined), {
  message: 'mcp.profile and mcp.tools are mutually exclusive',
});

// #1322: IaC provider config -- Pulumi Cloud API ingestion
export const SwaoYmlIacPulumiStackSchema = z.object({
  org: z.string(),
  project: z.string(),
  stack: z.string(),
});

export const SwaoYmlIacSchema = z.object({
  pulumi: z.object({
    stacks: z.array(SwaoYmlIacPulumiStackSchema).optional(),
  }).optional(),
}).passthrough();

// #1419 (Design 092 s4): LLM Assessment for SWAO -- portfolio-level config.
// The target app is chosen at run time (--app / TUI picker, which lists only
// apps with a completed App Assessment run); default_app may pin a default.
export const SwaoYmlLlmAssessmentLegSchema = z.object({
  connector: z.string().min(1),
  // Model id within the connector's catalogue; omitted = connector default.
  model: z.string().optional(),
  // Exactly one leg may be primary; when absent, the first leg is primary.
  primary: z.boolean().optional(),
});

export const SwaoYmlLlmAssessmentSchema = z.object({
  default_app: z.string().optional(),
  legs: z.array(SwaoYmlLlmAssessmentLegSchema).min(2).max(5).optional(),
  execution: z.enum(['serial', 'parallel']).optional(),
  repeat: z.number().int().positive().max(10).optional(),
  prompt_size_probe: z.boolean().optional(),
  // Leg WSPs are working data, discarded after metric extraction (092 s7.2);
  // true retains them for debugging only.
  keep_leg_wsp: z.boolean().optional(),
  // LLM-written interpretation of the final comparison (092 s9.2).
  interpretation: z.boolean().optional(),
  // Final-result weights (092 s5.8); published next to every final result.
  weights: z.object({
    quality: z.number().nonnegative().optional(),
    reliability: z.number().nonnegative().optional(),
    performance: z.number().nonnegative().optional(),
    cost: z.number().nonnegative().optional(),
    security: z.number().nonnegative().optional(),
  }).optional(),
}).passthrough()
  .superRefine((val, ctx) => {
    const primaries = (val.legs ?? []).filter((l) => l.primary === true).length;
    if (primaries > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['legs'],
        message: `at most one leg may set primary: true (found ${primaries})`,
      });
    }
  });

// Design 106 s6: per-workspace context configuration (#2968).
// allocations: per-pass char limit overrides (integer 10,000-500,000).
// categories: per-category relevance multipliers (float 0.0-1.0) applied on top
//   of per-pass code defaults in context-file-weights.ts.
// #3429: infra_roles declares whether an infrastructure input under wsp/inputs/
// describes the CURRENT platform (contradictions vs docs are findings; feeds
// INV service_dep) or a TARGET landing zone (mismatches are target-platform
// gaps; feeds LZR only). path is relative to wsp/inputs/: a file, a directory
// prefix, or a glob (* within a segment, ** across segments). First match wins.
// Without an entry the defaults apply: infra/current/** = current,
// infra/target/** = target, lz-*-snapshot.json = target, *.tfstate and other
// terraform/ or pulumi/ files = current (Design 088 section 7).
export const InfraRoleEntrySchema = z.object({
  path: z.string().min(1),
  role: z.enum(['current', 'target']),
});

export type InfraRoleEntry = z.infer<typeof InfraRoleEntrySchema>;

export const SwaoYmlContextSchema = z.object({
  allocations: z.record(z.string(), z.number().int().min(10_000).max(500_000)).optional(),
  categories: z.record(z.string(), z.number().min(0).max(1)).optional(),
  infra_roles: z.array(InfraRoleEntrySchema).optional(),
});

export type SwaoYmlContext = z.infer<typeof SwaoYmlContextSchema>;

// #3284 (Design 110 D-14): providers.llm. Only the keys SWAO validates are
// declared; primary / secondary / environments and every other providers.*
// block pass through unchanged (read by assess.ts and the LLM factory).
export const SwaoYmlProvidersLlmSchema = z
  .object({
    // In-flight LLM request limit per endpoint, shared by all passes. Default 4;
    // a gateway connector may set its own max_concurrency, this value wins.
    max_concurrency: z.number().int().min(1).max(64).optional(),
  })
  .passthrough();

export const SwaoYmlProvidersSchema = z
  .object({
    llm: SwaoYmlProvidersLlmSchema.nullish(),
  })
  .passthrough();

// #3567: workspace `landing_zones[]` (Design 120 section 6.1). Registers the
// live landing zones and their scopes as durable topology; per-run choices
// (frameworks) stay out of the file (ADR-0067). The block holds no secret,
// tenant id or user name (Design 120 section 6.2, Design 016 section 9):
// objects are strict, so a `password:` or `tenant_id:` key is a parse error,
// and every string value runs through the secret-shape detector of the
// output guard (secret-mask.ts) plus a high-entropy token check. Credentials
// live in the vault under `lz:<lz-id>:<scope-id>:<field>`.
export const LZ_REGISTRATION_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Catalogue provider ids follow the 077 slug rule (otc, aws, azure, stackit,
// onprem-<slug>, ...); the schema checks the shape only, the driver registry
// decides at run time whether a provider is supported.
export const LZ_PROVIDER_ID_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;
const LZ_AUTH_METHOD_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;
const lzRegistrationId = (what: string) => z.string().regex(LZ_REGISTRATION_ID_PATTERN, {
  message: `${what} must be kebab-case (lowercase letters, digits and single hyphens), for example otc-prod`,
});

// Scope locator inside the landing zone (Design 120 section 5.2): a project,
// subscription, account, resource group or folder name. Keys are fixed so the
// block cannot carry identity data.
export const SwaoYmlLzScopeTargetSchema = z.object({
  project: z.string().min(1).optional(),
  subscription: z.string().min(1).optional(),
  account: z.string().min(1).optional(),
  resource_group: z.string().min(1).optional(),
  folder: z.string().min(1).optional(),
}).strict();

/** #4459: an AWS config profile name (`[profile <name>]`), 1 to 128 characters. */
export const LZ_AWS_PROFILE_PATTERN = /^[A-Za-z0-9_.+=@,-]{1,128}$/;

/** #3975: what a scope is registered for besides its kind (Design 120 section 6.1). */
export const LZ_SCOPE_PURPOSES = ['log-archive'] as const;
export type LzScopePurpose = (typeof LZ_SCOPE_PURPOSES)[number];

export const SwaoYmlLzScopeSchema = z.object({
  id: lzRegistrationId('landing_zones[].scopes[].id'),
  kind: z.enum(['platform', 'application']),
  // Driver-specific auth method (Design 120 section 7.1), e.g. iam-password-token.
  auth: z.string().regex(LZ_AUTH_METHOD_PATTERN, {
    message: 'landing_zones[].scopes[].auth must be a driver auth method id, for example iam-password-token',
  }),
  regions: z.array(z.string().regex(/^[a-z0-9-]+$/, {
    message: 'landing_zones[].scopes[].regions[] must be a CSP region id (lowercase letters, digits and hyphens), for example eu-de',
  })).optional(),
  target: SwaoYmlLzScopeTargetSchema.optional(),
  // Optional link to apps/<id> (Design 120 section 7.4).
  app: lzRegistrationId('landing_zones[].scopes[].app').optional(),
  // #3975 (Design 120 section 6.1, Design 123 section 5.4): the scope is the
  // landing zone's log archive (an application scope). The other scopes read
  // the audit log store their trails deliver to (an organisation trail's
  // bucket) through its login.
  purpose: z.enum(LZ_SCOPE_PURPOSES).optional(),
  // #4459 (Design 120 section 6.1): the SSO profile of the AWS config file
  // that `swao lz credentials refresh` signs in with. A name only, never a
  // credential; the secret-shape check of the block applies to it as well.
  aws_profile: z.string().regex(LZ_AWS_PROFILE_PATTERN, {
    message: 'landing_zones[].scopes[].aws_profile must be an AWS profile name (letters, digits and _ - . + = @ ,), for example prod-readonly',
  }).optional(),
}).strict();

export const SwaoYmlLzRegistrationSchema = z.object({
  id: lzRegistrationId('landing_zones[].id'),
  provider: z.string().regex(LZ_PROVIDER_ID_PATTERN, {
    message: 'landing_zones[].provider must be a catalogue provider id, for example otc',
  }),
  display: z.string().min(1).optional(),
  scopes: z.array(SwaoYmlLzScopeSchema).min(1),
  // #4190 (Design 125 section 5.7): frameworks the LZ Live Assessment
  // preselects for this landing zone, for example CLIENT_LZ_POLICY_BASELINE.
  frameworks: z.array(z.string().min(1)).optional(),
}).strict().superRefine((lz, ctx) => {
  const seen = new Set<string>();
  lz.scopes.forEach((s, i) => {
    if (seen.has(s.id)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scopes', i, 'id'], message: `landing zone ${lz.id}: duplicate scope id ${s.id}` });
    }
    seen.add(s.id);
  });
  // #4459: aws_profile names a profile of the AWS config file; other providers have none.
  if (lz.provider !== 'aws') {
    lz.scopes.forEach((s, i) => {
      if (s.aws_profile !== undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scopes', i, 'aws_profile'], message: `landing zone ${lz.id}: aws_profile is for AWS landing zones only (provider ${lz.provider})` });
      }
    });
  }
  const platforms = lz.scopes.filter((s) => s.kind === 'platform').length;
  if (platforms > 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scopes'], message: `landing zone ${lz.id}: at most one platform scope is allowed (found ${platforms})` });
  }
  // #3975: one log archive per landing zone, and it is an account of the
  // organisation (application), never the platform scope that reads through it.
  const archives = lz.scopes.filter((s) => s.purpose === 'log-archive');
  if (archives.length > 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scopes'], message: `landing zone ${lz.id}: at most one log-archive scope is allowed (found ${archives.length})` });
  }
  lz.scopes.forEach((s, i) => {
    if (s.purpose === 'log-archive' && s.kind !== 'application') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scopes', i, 'purpose'], message: `landing zone ${lz.id}: the log-archive scope ${s.id} must be kind application` });
    }
  });
});

// A bare value (no keyword context) counts as key material when it is a long
// unbroken high-entropy token that mixes digits and letters. The charset covers
// hex, base64 and the extra characters of AWS secret access keys (`/`, `+`) and
// Azure client secrets (`~`, `.`); base rule as the LLM gateway connector
// refusal (connector-schema.ts). Identifier-shaped values (lowercase letters,
// digits, `_` and `-` with at least one separator, for example
// eu-de_payments-platform-shared-services-2024) and 32-character lowercase hex
// ids (OTC project and domain ids) are locators, not secrets, and are exempt.
const LZ_IDENTIFIER_SHAPED_RE = /^[a-z0-9_-]+$/;
const LZ_HEX32_ID_RE = /^[0-9a-f]{32}$/;
// #4459: the AWS CLI names an SSO profile `<RoleName>-<12-digit account id>`
// (`aws configure sso`), for example AdministratorAccess-123456789012; a
// locator, not a secret. The account id suffix is exempt from the entropy
// heuristic; the role name part is still checked, so a random token with an
// account id appended is refused. The key shapes (AKIA/ASIA, PEM) and the
// output-guard detector still apply.
const LZ_AWS_ROLE_ACCOUNT_PROFILE_RE = /^([A-Za-z][A-Za-z0-9_.+=@,]*)-[0-9]{12}$/;
function looksHighEntropyToken(value: string): boolean {
  const roleAccount = LZ_AWS_ROLE_ACCOUNT_PROFILE_RE.exec(value);
  if (roleAccount) return looksHighEntropyToken(roleAccount[1] ?? '');
  if ((LZ_IDENTIFIER_SHAPED_RE.test(value) && /[_-]/.test(value)) || LZ_HEX32_ID_RE.test(value)) return false;
  if (!/^[A-Za-z0-9+/=_.~-]{32,}$/.test(value)) return false;
  if (!/[0-9]/.test(value) || !/[A-Za-z]/.test(value)) return false;
  const freq = new Map<string, number>();
  for (const ch of value) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const count of freq.values()) {
    const p = count / value.length;
    bits -= p * Math.log2(p);
  }
  return bits >= 4.0;
}

// Key shapes the shared output guard does not cover: AWS temporary access key
// ids (ASIA, next to AKIA), OTC access keys (20 upper-case alphanumerics with
// digits and letters) and a PEM private key header without a complete body.
const LZ_AWS_KEY_ID_RE = /(?:AKIA|ASIA)[0-9A-Z]{16}/;
const LZ_OTC_AK_RE = /^[A-Z0-9]{20}$/;
const LZ_PEM_HEADER_RE = /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----/;
function looksKeyShaped(value: string): boolean {
  if (LZ_AWS_KEY_ID_RE.test(value) || LZ_PEM_HEADER_RE.test(value)) return true;
  return LZ_OTC_AK_RE.test(value) && /[0-9]/.test(value) && /[A-Z]/.test(value);
}

// Exported for the policy-baseline.yaml loader (#3862, Design 123 section 7.2):
// the same secret-shape refusal for framework content. Returns paths only; a
// caller reports the path, never the value (CLAUDE.md section 5.7).
export function collectSecretShapedPaths(node: unknown, path: (string | number)[], hits: (string | number)[][]): void {
  if (typeof node === 'string') {
    if (maskSecretShapes(node).count > 0 || looksKeyShaped(node) || looksHighEntropyToken(node)) hits.push(path);
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((v, i) => collectSecretShapedPaths(v, [...path, i], hits));
    return;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectSecretShapedPaths(v, [...path, k], hits);
  }
}

export const SwaoYmlLandingZonesSchema = z.array(SwaoYmlLzRegistrationSchema).superRefine((lzs, ctx) => {
  const seen = new Set<string>();
  lzs.forEach((lz, i) => {
    if (seen.has(lz.id)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i, 'id'], message: `duplicate landing zone id ${lz.id}` });
    }
    seen.add(lz.id);
  });
  const hits: (string | number)[][] = [];
  collectSecretShapedPaths(lzs, [], hits);
  for (const p of hits) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: p,
      message: 'landing_zones: secret-shaped value refused; credentials belong in the SWAO credential vault (lz:<lz-id>:<scope-id>:<field>), never in .swao.yml',
    });
  }
});

export const SwaoYmlSchema = z
  .object({
    source: z
      .object({
        path: z.string().optional(),
        vcs: SwaoYmlVcsSchema.optional(),
        // #4541: root-relative globs left out of the assessment (rule tables, vendored
        // scanners, fixture apps); the secret scan still reads them.
        exclude: z.array(z.string().min(1)).optional(),
      })
      .passthrough()
      .optional(),
    crawl: SwaoYmlCrawlSchema.nullish(),
    context_inputs: z.array(z.object({}).passthrough()).optional(),
    // Design 104 Q-CODE-7: applies_when evaluation context (sprint-138 #2817).
    // Key-value map matched against RegimeControl.applies_when at assessment time;
    // controls whose applies_when keys are absent or mismatched are N_A
    // (not-applicable RAG), decided by Pass 11 without an LLM call (#3425).
    // A catalogue value may list alternatives with `|` (e.g. "energy|water").
    // Known keys: has_ot_systems ("true"), kritis_sector (energy, water,
    // health, finance, transport, ict), host_platform (windows) and host_managed
    // ("true") for the MITRE_ATTACK host mitigations (Design 131 section 4.3),
    // c3a_localisation (de) and c3a_additional ("true") for the BSI_C3A German
    // variants and additional criteria (Design 133 section 4.3).
    framework_context: z.record(z.string(), z.string()).optional(),
    workspace: SwaoYmlWorkspaceSchema.optional(),
    engagement: SwaoYmlEngagementSchema.optional(),
    assessment: SwaoYmlAssessmentSchema.optional(),
    migration: SwaoYmlMigrationSchema.optional(),
    publication: SwaoYmlPublicationSchema.optional(),
    iac: SwaoYmlIacSchema.optional(),
    llm_assessment: SwaoYmlLlmAssessmentSchema.optional(),
    context: SwaoYmlContextSchema.optional(),
    providers: SwaoYmlProvidersSchema.nullish(),
    mcp: SwaoYmlMcpSchema.optional(), // #3474
    landing_zones: SwaoYmlLandingZonesSchema.optional(), // #3567, Design 120 section 6.1
    service_portfolio: SwaoYmlServicePortfolioSchema.optional(), // #4190, Design 125 section 5.7
  })
  .passthrough();

export type SwaoYml = z.infer<typeof SwaoYmlSchema>;
export type SwaoYmlCrawl = z.infer<typeof SwaoYmlCrawlSchema>;
export type SwaoYmlMcp = z.infer<typeof SwaoYmlMcpSchema>;
export type SwaoYmlAssessment = z.infer<typeof SwaoYmlAssessmentSchema>;
export type SwaoYmlLandingZone = z.infer<typeof SwaoYmlLandingZoneSchema>;
export type SwaoYmlLzRegistration = z.infer<typeof SwaoYmlLzRegistrationSchema>;
export type SwaoYmlLzScope = z.infer<typeof SwaoYmlLzScopeSchema>;
export type SwaoYmlPublication = z.infer<typeof SwaoYmlPublicationSchema>;
export type SwaoYmlWorkspace = z.infer<typeof SwaoYmlWorkspaceSchema>;
export type SwaoYmlIac = z.infer<typeof SwaoYmlIacSchema>;
export type SwaoYmlLlmAssessment = z.infer<typeof SwaoYmlLlmAssessmentSchema>;
export type SwaoYmlLlmAssessmentLeg = z.infer<typeof SwaoYmlLlmAssessmentLegSchema>;
export type SwaoYmlAssessmentLlm = z.infer<typeof SwaoYmlAssessmentLlmSchema>;
export type SwaoYmlAssessmentLlmCandidate = z.infer<typeof SwaoYmlAssessmentLlmCandidateSchema>;
export type SwaoYmlServicePortfolio = z.infer<typeof SwaoYmlServicePortfolioSchema>;
