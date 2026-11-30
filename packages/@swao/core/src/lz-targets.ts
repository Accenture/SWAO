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

// LZ catalogue target selection (#3281).
//
// One resolver for every place that needs the configured landing zone
// catalogue targets: `swao assess --type landing-zone-catalog`, the inline
// catalogue fit of an Application Assessment, run-context.yaml and the TUI
// pre-selection. Order (the first source that yields a target wins):
//
//   1. --lz-cat-targets "provider:region,..."                       (CLI)
//   2. --lz-provider/--lz-region (or --lz-cat-provider/--lz-cat-region);
//      a missing half is taken from the app, then the workspace config (CLI)
//   3. app .swao.yml        assessment.landing_zone.targets
//   4. app .swao.yml        assessment.lz_cat_targets (deprecated, #2755)
//   5. app .swao.yml        assessment.landing_zone.provider + region
//   6. workspace .swao.yml  the same three keys, in the same order
//
// The resolver does not validate provider or region ids: geography handling
// and the valid-region hint need the catalogues and live in
// @swao/module-landing-zone (resolveLzGeography) and the fit loop.

export interface LzTargetSpec {
  provider: string;
  region: string;
}

export type LzTargetSource =
  | 'cli:--lz-cat-targets'
  | 'cli:--lz-provider/--lz-region'
  | 'app:assessment.landing_zone.targets'
  | 'app:assessment.lz_cat_targets'
  | 'app:assessment.landing_zone.provider/region'
  | 'workspace:assessment.landing_zone.targets'
  | 'workspace:assessment.lz_cat_targets'
  | 'workspace:assessment.landing_zone.provider/region'
  | 'none';

export interface ResolvedLzTargets {
  targets: LzTargetSpec[];
  source: LzTargetSource;
}

export interface ResolveLzTargetsInput {
  /** Value of --lz-cat-targets. */
  cliTargets?: string;
  /** Value of --lz-provider (standalone) or --lz-cat-provider (inline fit). */
  cliProvider?: string;
  /** Value of --lz-region (standalone) or --lz-cat-region (inline fit). */
  cliRegion?: string;
  /** Parsed `assessment` block of the app .swao.yml. */
  appAssessment?: Record<string, unknown> | null;
  /** Parsed `assessment` block of the workspace .swao.yml. */
  workspaceAssessment?: Record<string, unknown> | null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;

/**
 * Parse one `provider:region` string; undefined when it has no provider or region.
 * #4007: `provider/region`, the form SWAO prints (the #3980 seeding notice,
 * run-context.yaml `seeded_targets` and `lz_targets`, the catalogue labels of
 * the ranked baseline contributions), is accepted too, so a printed target can
 * be passed back. The colon wins when both appear (region ids hold neither).
 */
export function parseLzTarget(raw: string): LzTargetSpec | undefined {
  const t = raw.trim();
  const colon = t.indexOf(':');
  const sep = colon >= 0 ? colon : t.indexOf('/');
  if (sep <= 0) return undefined;
  const provider = t.slice(0, sep).trim();
  const region = t.slice(sep + 1).trim();
  return provider && region ? { provider, region } : undefined;
}

/** Parse a comma-separated `provider:region` list (the --lz-cat-targets form). */
export function parseLzTargetList(raw: string): LzTargetSpec[] {
  return dedupe(raw.split(',').map(parseLzTarget).filter((t): t is LzTargetSpec => !!t));
}

/**
 * #4007: entries of a --lz-cat-targets value that name no target (no
 * provider, no region or no separator); empty entries of a trailing comma do
 * not count. The CLI refuses a value with any, instead of dropping them.
 */
export function invalidLzTargetEntries(raw: string): string[] {
  return raw.split(',').map((x) => x.trim()).filter((x) => x !== '' && parseLzTarget(x) === undefined);
}

/** `provider:region` label used in events, run-status.json and reports. */
export const lzTargetLabel = (t: LzTargetSpec): string => `${t.provider}:${t.region}`;

function dedupe(targets: LzTargetSpec[]): LzTargetSpec[] {
  const seen = new Set<string>();
  return targets.filter((t) => {
    const k = lzTargetLabel(t);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function landingZoneBlock(assessment: Record<string, unknown> | null | undefined): Record<string, unknown> | undefined {
  const lz = assessment?.['landing_zone'];
  return isObject(lz) ? lz : undefined;
}

/** Entries of assessment.landing_zone.targets (strings or { provider, region } objects). */
export function readLzTargetsKey(assessment: Record<string, unknown> | null | undefined): LzTargetSpec[] {
  const list = landingZoneBlock(assessment)?.['targets'];
  if (!Array.isArray(list)) return [];
  const out: LzTargetSpec[] = [];
  for (const entry of list) {
    if (typeof entry === 'string') {
      const t = parseLzTarget(entry);
      if (t) out.push(t);
    } else if (isObject(entry)) {
      const provider = str(entry['provider']);
      const region = str(entry['region']);
      if (provider && region) out.push({ provider, region });
    }
  }
  return dedupe(out);
}

/** Targets configured in one `assessment` block, with the key they came from. */
export function lzTargetsFromAssessment(
  assessment: Record<string, unknown> | null | undefined,
): { targets: LzTargetSpec[]; key: 'assessment.landing_zone.targets' | 'assessment.lz_cat_targets' | 'assessment.landing_zone.provider/region' } | undefined {
  if (!assessment) return undefined;
  const listed = readLzTargetsKey(assessment);
  if (listed.length > 0) return { targets: listed, key: 'assessment.landing_zone.targets' };
  const legacy = str(assessment['lz_cat_targets']);
  if (legacy) {
    const parsed = parseLzTargetList(legacy);
    if (parsed.length > 0) return { targets: parsed, key: 'assessment.lz_cat_targets' };
  }
  const lz = landingZoneBlock(assessment);
  const provider = str(lz?.['provider']);
  const region = str(lz?.['region']);
  if (provider && region) return { targets: [{ provider, region }], key: 'assessment.landing_zone.provider/region' };
  return undefined;
}

/** Resolve the LZ catalogue targets of a run (see the order at the top of this file). */
export function resolveLzTargets(input: ResolveLzTargetsInput): ResolvedLzTargets {
  if (input.cliTargets && input.cliTargets.trim() !== '') {
    const targets = parseLzTargetList(input.cliTargets);
    if (targets.length > 0) return { targets, source: 'cli:--lz-cat-targets' };
  }
  const cliProvider = str(input.cliProvider);
  const cliRegion = str(input.cliRegion);
  if (cliProvider || cliRegion) {
    const appLz = landingZoneBlock(input.appAssessment);
    const wsLz = landingZoneBlock(input.workspaceAssessment);
    const provider = cliProvider ?? str(appLz?.['provider']) ?? str(wsLz?.['provider']);
    const region = cliRegion ?? str(appLz?.['region']) ?? str(wsLz?.['region']);
    if (provider && region) return { targets: [{ provider, region }], source: 'cli:--lz-provider/--lz-region' };
  }
  const app = lzTargetsFromAssessment(input.appAssessment);
  if (app) return { targets: app.targets, source: `app:${app.key}` };
  const ws = lzTargetsFromAssessment(input.workspaceAssessment);
  if (ws) return { targets: ws.targets, source: `workspace:${ws.key}` };
  return { targets: [], source: 'none' };
}

// ---------------------------------------------------------------------------
// #4564 (owner decision 2026-11-28, Design 093 point 5): the primary landing
// zone is the user's choice, `assessment.landing_zone.primary: <provider>:<region>`,
// one of the `targets` of the same block (written as the target is written,
// so a geography target `azure:germany` is chosen as `azure:germany`). SWAO
// never sets or overwrites it; without one the publication names SWAO's
// recommended target and says that no primary is selected.
// ---------------------------------------------------------------------------

/** `stackit:eu01`, `STACKIT/eu01` and `stackit/eu01` give `stackit/eu01`; undefined when no target. */
export function normaliseLzTargetId(id: string): string | undefined {
  const t = parseLzTarget(id);
  return t ? `${t.provider}/${t.region}`.toLowerCase() : undefined;
}

/** The raw `assessment.landing_zone.primary` of one assessment block, or undefined. */
export function readLzPrimaryKey(assessment: Record<string, unknown> | null | undefined): string | undefined {
  return str(landingZoneBlock(assessment)?.['primary']);
}

/** True when `primary` names one of `targets` (case and `:` or `/` do not matter). */
export function lzPrimaryInTargets(primary: string, targets: readonly LzTargetSpec[]): boolean {
  const p = normaliseLzTargetId(primary);
  return p !== undefined && targets.some((t) => normaliseLzTargetId(lzTargetLabel(t)) === p);
}

export interface ResolvedLzPrimary {
  /** As configured, `<provider>:<region>` (or `/`). */
  primary: string;
  source: 'app' | 'workspace';
}

/**
 * #4564: the primary landing zone of an app run. It comes from the block
 * that supplies the configured targets: an app .swao.yml with its own
 * targets uses its own primary (none when it sets none); otherwise the app
 * primary, else the workspace primary. Undefined when no primary is set.
 */
export function resolveLzPrimary(input: Pick<ResolveLzTargetsInput, 'appAssessment' | 'workspaceAssessment'>): ResolvedLzPrimary | undefined {
  const app = readLzPrimaryKey(input.appAssessment);
  if (app) return { primary: app, source: 'app' };
  if (lzTargetsFromAssessment(input.appAssessment)) return undefined;
  const ws = readLzPrimaryKey(input.workspaceAssessment);
  return ws ? { primary: ws, source: 'workspace' } : undefined;
}

/**
 * #4564: true when the configured `primary` names the fitted `target`:
 * directly, or through a geography the run resolved to that region
 * (run-status.json `resolved_targets`, e.g. `azure:germany` assessed as
 * `azure:germanywestcentral`).
 */
export function lzPrimaryMatchesTarget(
  primary: string,
  target: LzTargetSpec,
  resolved: ReadonlyArray<{ requested: string; resolved: string }> = [],
): boolean {
  const p = normaliseLzTargetId(primary);
  const t = normaliseLzTargetId(lzTargetLabel(target));
  if (p === undefined || t === undefined) return false;
  if (p === t) return true;
  return resolved.some((r) => normaliseLzTargetId(r.requested) === p && normaliseLzTargetId(r.resolved) === t);
}

/**
 * #4564: the primary in the form the wsp.yaml spine and the publication carry,
 * `<provider>/<region>`; a geography the run resolved is replaced by its region.
 */
export function lzPrimarySpineId(
  primary: string,
  resolved: ReadonlyArray<{ requested: string; resolved: string }> = [],
): string | undefined {
  const p = normaliseLzTargetId(primary);
  if (p === undefined) return undefined;
  const hit = resolved.find((r) => normaliseLzTargetId(r.requested) === p);
  const t = parseLzTarget(hit ? hit.resolved : primary);
  return t ? `${t.provider}/${t.region}` : undefined;
}

/**
 * Write `targets` to `assessment.landing_zone.targets` of a parsed .swao.yml
 * object (TUI persistence). Removes the deprecated `assessment.lz_cat_targets`
 * so a single key is authoritative; `provider` / `region` are left untouched
 * (Pass 23 reads `provider`). Returns the same object for chaining.
 * #4564: a `primary` that is not among the new targets is removed, so the
 * written file never fails the primary-in-targets check of the schema.
 */
export function setLzTargetsInSwaoYml(yml: Record<string, unknown>, targets: readonly string[]): Record<string, unknown> {
  const assessment = isObject(yml['assessment']) ? yml['assessment'] : {};
  const lz = isObject(assessment['landing_zone']) ? assessment['landing_zone'] : {};
  lz['targets'] = [...new Set(targets.map((t) => t.trim()).filter(Boolean))];
  const primary = str(lz['primary']);
  if (primary !== undefined && !lzPrimaryInTargets(primary, (lz['targets'] as string[]).map(parseLzTarget).filter((t): t is LzTargetSpec => !!t))) {
    delete lz['primary'];
  }
  assessment['landing_zone'] = lz;
  delete assessment['lz_cat_targets'];
  yml['assessment'] = assessment;
  return yml;
}

/** `<indent># <spaces><text>`: the indent before `#`, the spaces after it and the text; null for other lines. */
function commentParts(line: string): { prefix: string; depth: number; text: string } | null {
  const hash = line.indexOf('#');
  if (hash < 0 || line.slice(0, hash).trim() !== '') return null;
  const after = line.slice(hash + 1);
  const text = after.trimStart();
  const depth = after.length - text.length;
  if (depth === 0 || text === '') return null;
  return { prefix: line.slice(0, hash), depth, text };
}

function isLandingZoneHeader(text: string): boolean {
  if (!text.startsWith('landing_zone:')) return false;
  const rest = text.slice('landing_zone:'.length).trim();
  return rest === '' || rest.startsWith('#');
}

/**
 * #4320 (Design 125 section 7, rule of #4280): the commented
 * `landing_zone:` template that `swao init` ships (workspace file: `#
 * landing_zone:` with its `#     targets: [...]` line and the explanation line
 * above it; app file: `  # landing_zone:` inside the live `assessment:`
 * block) is removed when a writer sets the live
 * `assessment.landing_zone.targets`, so uncommenting it can never give a
 * second `landing_zone` key. Only comment lines are removed (the parsed
 * document is unchanged); a blank line left doubled is dropped. Any line
 * endings: lines are split on `\n` and a `\r` stays with its line.
 */
export function stripCommentedLzTargetsTemplate(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    const h = commentParts(lines[i]!);
    if (!h || !isLandingZoneHeader(h.text)) { out.push(lines[i]!); continue; }
    let j = i + 1;
    for (; j < lines.length; j++) {
      const c = commentParts(lines[j]!);
      if (!c || c.prefix !== h.prefix || c.depth <= h.depth) break;
    }
    const above = out.length > 0 ? commentParts(out[out.length - 1]!) : null;
    if (above && above.prefix === '' && above.text.startsWith('LZ catalogue targets')) out.pop();
    // Two blank lines would meet where the template stood: keep one.
    if (out.length > 0 && out[out.length - 1]!.trim() === '' && j < lines.length && lines[j]!.trim() === '') {
      if (j < lines.length - 1) j++;
      else out.pop(); // the template was last: the final newline stays, the blank line before it goes
    }
    changed = true;
    i = j - 1;
  }
  return changed ? out.join('\n') : text;
}
