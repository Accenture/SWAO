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

/**
 * @swao/core plugin contract types.
 *
 * These are the load-bearing interfaces for the modular architecture
 * (ADR-0047). Every @swao/module-* package imports from here.
 *
 * WSP schema is the contract (Principle 5): Signal and related types
 * are defined here; @swao/swao's Zod schemas validate against this shape.
 */

import type { TestCodeSetting } from './test-code.js';
import type { ResolvedCodeHealthSetting } from './code-health-config.js';
import type { BaselineControlDecisions } from './baseline-decisions.js';

import type { SetupScope } from './setup-types.js';

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

export type LicenceTier = 'community' | 'consultant' | 'enterprise';

export type AssessmentType =
  | 'application'
  | 'audit'
  | 'landing-zone'
  | 'landing-zone-catalog'
  | 'landing-zone-live' // #3568, Design 120 section 13.1
  | 'hybrid'
  | 'llm'
  | 'service';

// ---------------------------------------------------------------------------
// LLM provider interface (minimal; full implementation in @swao/swao)
// ---------------------------------------------------------------------------

export interface LlmProvider {
  complete: (prompt: string) => Promise<string>;
  /** Vision-capable completion (#1802). Optional -- check before calling. */
  completeVision?: (prompt: string, images: Buffer[]) => Promise<string>;
  readonly model?: string;
  /** In-flight request limit of the provider's endpoint (#3284, D-14), from
   *  `providers.llm.max_concurrency` (default 4). Optional; callers that fan
   *  out (Pass 11) fall back to their own default when absent. */
  readonly maxConcurrency?: number;
}

// ---------------------------------------------------------------------------
// Signal types (WSP schema contract, Principle 5)
// Must match the Zod schema in @swao/core/src/signals.ts exactly so
// the two types are mutually assignable without casts.
// ---------------------------------------------------------------------------

export type SignalSource =
  | 'static_analysis'
  | 'dynamic_analysis'
  | 'workshop'
  | 'cmdb'
  | 'cmdb_export'
  | 'finops'
  | 'llm_inference'
  | 'incident'
  | 'ops_runbook'
  | 'ops_runbooks';

export type SignalCategory =
  | 'application'
  | 'infrastructure_platform'
  | 'enablement'
  | 'business_processes';

export type SignalSeverity = 'critical' | 'high' | 'medium' | 'low' | 'informational' | 'positive';

export type SignalConfidence = 'high' | 'medium' | 'low';

export type SignalLegacyTier =
  | 'tier_1_blocker'
  | 'tier_2_complicator'
  | 'tier_3_manageable';

export type SignalOutcome = 'positive' | 'negative' | 'neutral' | 'indeterminate';

// 'human' added for the audit assessment type (Design 049 §4): a human was the
// primary assessor from the outset (consultant checklist), distinct from
// 'human_override' (a human overrode a prior automated finding).
export type Assessor = 'rule_engine' | 'llm' | 'human_override' | 'human';

export interface Signal {
  id: string;
  source: SignalSource;
  category: SignalCategory;
  severity?: SignalSeverity;
  synthesis?: boolean;
  derivation: string;
  evidence: string[];
  signal_ref?: string;
  implies?: string[];
  confidence: SignalConfidence;
  legacy_tier?: SignalLegacyTier;
  outcome?: SignalOutcome;
  false_positive_considered?: boolean;
  false_positive_ruled_out?: string;
  assessor?: Assessor;
  assessed_at?: string;
  derivation_chain?: string[];
  false_positive_flag?: boolean;
  false_positive_note?: string;
  context_gaps?: string[];
  /** #3403: every cited file is test code (assessment.test_code tag / exclude). */
  test_code?: boolean;
  /** #3403: assessed severity before the tag-mode step down. */
  severity_original?: SignalSeverity;
  provenance?: {
    source: string;
    run_id: string;
    cassette_hit: boolean;
    assessed_at: string;
  };
}

// ---------------------------------------------------------------------------
// WSP result types
// ---------------------------------------------------------------------------

export interface WspResult {
  wsp_version: string;
  generated_at: string;
  signals: Signal[];
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Data source (LLM provenance for a pass run)
// ---------------------------------------------------------------------------

export interface DataSource {
  llm_provider: string;
  llm_model: string;
  llm_temperature: number;
  llm_seed?: number | null;
  cassette_hit: boolean;
  placeholder_inputs: string[];
  false_positive_flags: number;
  assessed_at: string;
}

// ---------------------------------------------------------------------------
// Pass types (will be moved to pass-types.ts in #0544; kept here for the
// plugin contract so PassContribution compiles without circular deps)
// ---------------------------------------------------------------------------

export interface PassContext {
  appId: string;
  sourcePath: string;
  workspacePath: string;
  iter: number;
  assessedAt: string;
  /** Populated when an LLM provider is configured; absent means LLM-optional
   *  passes skip gracefully (Principle 10). The concrete LlmProvider in
   *  @swao/swao satisfies this interface structurally. */
  llm?: LlmProvider;
  landingZoneRegion?: string;
  /** Run-scoped passes directory for the current assessment run. When set,
   *  synthesis and other late passes read prior-pass YAMLs from this path
   *  directly instead of going through wsp/latest.txt (which is written
   *  only AFTER the run completes). Injected by assess.ts. (#1055) */
  passesDir?: string;
  /** Pre-computed CTX prompt budget in characters, derived from the active
   *  connector's declared context window. Injected by assess.ts (#2959).
   *  When absent, pass-04-ctx falls back to the env-var / hard-coded ceiling. */
  ctxPromptBudget?: number;
  /** #3425: effective assessment type of the run, as routed by
   *  AssessmentTypeRouter (the `--type` CLI override, else `assessment.type`
   *  in .swao.yml, else the default, with alias normalisation applied).
   *  Passes that scope work by assessment type (pass 11
   *  `assessment_type_scope`) read this instead of the raw .swao.yml value,
   *  so a `--type` override is honoured. Injected by assess.ts; absent in
   *  callers that do not route, which fall back to `assessment.type` in
   *  .swao.yml, then `application`. */
  assessmentType?: AssessmentType;
  /** #3403: effective test-code setting of the run (assessment.test_code /
   *  assessment.exclude_test_code, app .swao.yml first, then workspace).
   *  The source scope already applies the listing (beginSourceScopeRun);
   *  passes read this only to mark test files in an LLM prompt (`tag`).
   *  Injected by assess.ts; absent means `include`. */
  testCode?: TestCodeSetting;
  /** #3487: effective `assessment.code_health` settings of the run (top_n,
   *  endpoint allowlist, opt-in tools; app .swao.yml first per key, then
   *  workspace). Injected by assess.ts; absent means the defaults (top 25,
   *  no allowlist, no external tool). Read by Pass 26. */
  codeHealth?: ResolvedCodeHealthSetting;
  /** #3888 (Design 123 section 8.4): rule-engine decisions of the Client LZ
   *  Policy Baseline controls, made by the host against the app's needs and
   *  the selected LZ source. Read by Pass 11, which never sends a baseline
   *  control to the LLM. Absent: every baseline control is UNKNOWN by rule. */
  baselineDecisions?: BaselineControlDecisions;
  /** #4284 (Design 125 section 5.7): the frameworks (regime ids) chosen for
   *  this run (`swao assess --regimes`, the TUI framework step). Replaces
   *  `assessment.regimes_active` of the app (then workspace) .swao.yml for
   *  this run only; the file is not changed. Absent: the file selection. */
  regimesActive?: string[];
  /** #4481 (Design 012 section 5a): the LZ catalogue targets selected for
   *  this run (the same targets the inline LZ catalogue fit assesses after the
   *  passes; empty for --no-lz-fit and service runs). Pass 09 matches only
   *  these. Absent or empty: no landing zone selected, the match is skipped. */
  lzTargets?: Array<{ provider: string; region: string }>;
  /** #4481: opt-in market scan over the bundled cloud provider list
   *  (`swao assess --lz-market-scan`, the TUI Target LZ step). Off by default;
   *  when on, Pass 09 also scores the bundled list, labelled lower confidence. */
  lzMarketScan?: boolean;
  /** #4643 (Design 120 section 8.5): the signals of the run, in memory. Set by
   *  the LZ Live Assessment, whose evidence is its posture signals; Pass 11
   *  then evaluates exactly these and reads no passes folder. Absent: the
   *  passes folder of the run (every other assessment). */
  signals?: Signal[];
  /** #4643: framework_context for applies_when (the workspace `.swao.yml`
   *  block, scalars stringified). Set by the LZ Live Assessment, whose
   *  workspacePath (`landing-zones/<lz-id>`) has no `.swao.yml`. Absent: the
   *  `.swao.yml` of workspacePath. */
  frameworkContext?: Record<string, string>;
}

export interface PassHeader {
  id: number;
  name: string;
  signal_prefix: string;
  status: 'complete' | 'stub' | 'not_applicable';
  iter: number;
  assessed_at: string;
}

export interface PassResult {
  pass: PassHeader;
  data_source?: DataSource;
  signals: Signal[];
  assessment: Record<string, unknown>;
}

export type PassRunner = (ctx: PassContext) => Promise<PassResult>;

// ---------------------------------------------------------------------------
// Workspace context (will be extended in workspace.ts when #0543 runs)
// ---------------------------------------------------------------------------

export interface WorkspaceContext {
  workspacePath: string;
  appId?: string;
}

// ---------------------------------------------------------------------------
// Licence state (will be extended in license-guard.ts when #0546 runs)
// ---------------------------------------------------------------------------

export interface LicenceState {
  tier: LicenceTier;
  fingerprint: string;
  firstRun: string;
  assessmentCount: number;
  daysElapsed: number;
  assessmentLimit?: number | null;
  exp?: string;
  licensee?: string;
  email?: string;
  organisation?: string;
}

// ---------------------------------------------------------------------------
// Assessment run context (passed to AssessmentTypeContribution.run)
// ---------------------------------------------------------------------------

export interface AssessmentRunContext {
  appId: string;
  workspacePath: string;
  iter: number;
  assessedAt: string;
  core: CoreContext;
}

// ---------------------------------------------------------------------------
// Compliance evaluation types
// ---------------------------------------------------------------------------

export interface EvalOptions {
  assessmentType: AssessmentType;
  [key: string]: unknown;
}

export interface ComplianceResult {
  frameworks: string[];
  results: Array<{
    framework: string;
    score?: number;
    controls: Array<{
      id: string;
      verdict: string;
      evidence?: string[];
    }>;
  }>;
}

// ---------------------------------------------------------------------------
// Module contribution types
// ---------------------------------------------------------------------------

export interface CommandContribution {
  name: string;
  description: string;
  register: (program: unknown) => void;
}

export interface PassContribution {
  id: string;
  name: string;
  signal_prefix: string;
  run: PassRunner;
}

export interface ReportFormatContribution {
  format: string;
  description: string;
  render: (wsp: WspResult, opts: Record<string, unknown>) => Promise<Buffer | string>;
}

export interface ExportFormatContribution {
  format: string;
  description: string;
  export: (wsp: WspResult, opts: Record<string, unknown>) => Promise<Buffer | string>;
}

export interface CatalogueContribution {
  id: string;
  tier: LicenceTier;
  load: () => Promise<unknown>;
}

export interface TuiScreenContribution {
  name: string;
  tier: LicenceTier;
  component: unknown;
}

export interface ProbeContribution {
  id: string;
  name: string;
  run: (ctx: WorkspaceContext) => Promise<{ ok: boolean | null; message: string }>;
  /** #4190 (Design 125 section 6): the setup scopes this probe serves; absent = generic. */
  applies_to?: readonly SetupScope[];
}

export interface AssessmentTypeContribution {
  type: AssessmentType;
  run: (ctx: AssessmentRunContext) => Promise<WspResult>;
  /** When true, the assess router prints a coming-soon notice and exits 0
   *  instead of invoking run(). Lets a module register a skeleton type before
   *  its orchestration is implemented. */
  comingSoon?: boolean;
  /** Optional one-line description shown by the coming-soon notice and in the
   *  unknown-type error's list of registered types. */
  description?: string;
}

export interface ComplianceEvaluatorContribution {
  evaluate: (
    signals: Signal[],
    frameworks: string[],
    opts: EvalOptions,
  ) => Promise<ComplianceResult>;
}

// ---------------------------------------------------------------------------
// Module manifest
// ---------------------------------------------------------------------------

export interface ModuleContributions {
  commands?: CommandContribution[];
  passes?: PassContribution[];
  reportFormats?: ReportFormatContribution[];
  exportFormats?: ExportFormatContribution[];
  catalogues?: CatalogueContribution[];
  tuiScreens?: TuiScreenContribution[];
  probes?: ProbeContribution[];
  assessmentTypes?: AssessmentTypeContribution[];
  complianceEvaluators?: ComplianceEvaluatorContribution[];
}

export interface SwaoModuleManifest {
  id: string;
  version: string;
  tier: LicenceTier;
  contributions: ModuleContributions;
}

// ---------------------------------------------------------------------------
// Core context (injected into every module contribution at startup)
// ---------------------------------------------------------------------------

export interface CoreContext {
  workspace: WorkspaceContext;
  licence: LicenceState;
  complianceEvaluator: ComplianceEvaluatorContribution;
  /** When SWAO_MODULE_VERBOSE=1, core logs each registered module to stderr. */
  verbose: boolean;
}
