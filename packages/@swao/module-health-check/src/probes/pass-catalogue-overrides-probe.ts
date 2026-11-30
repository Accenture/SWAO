// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Health check module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

/**
 * Pass-catalogue override check (#4557 follow-up).
 *
 * Lists the pass-catalogue override folders of a workspace
 * (`<root>/wsp/inputs/pass-catalogs` and `<root>/apps/<id>/wsp/inputs/pass-catalogs`),
 * counts the override entries per file and folder, and warns when a file is an
 * unchanged seed (the loader ignores it) or when an override entry replaces a
 * bundled entry whose content differs (a later product fix to that entry is
 * hidden while the override stays).
 *
 * #4557 entry level: per file it reports how many entries are operator edits
 * (they apply) and how many are unchanged seed entries (copies of a committed
 * bundled version of the same id, which the loader ignores), with one [WARN]
 * per file that holds ignored seed entries.
 *
 * The report is built by `describePassCatalogOverrides` in
 * @swao/module-app-assessment, which shares the bundled-catalogue resolution
 * and the seed-hash rule with the loader. module-health-check does not depend
 * on that module, so the host injects the builder (HealthCheckHostDeps
 * `passCatalogOverrides`, the same host-mediated pattern as the LLM gateway
 * probe). The types below mirror its report structurally.
 */

import { relative, sep } from 'node:path';

export interface PassCatalogueOverrideFile {
  filename: string;
  file: string;
  status: 'override' | 'ignored_seed' | 'malformed' | 'no_bundled';
  entries: number;
  /** #4557 entry level: entries that apply; absent in older reports (then `entries`). */
  operator_edits?: number;
  /** #4557 entry level: ids of unchanged seed entries the loader ignores; absent in older reports (then none). */
  ignored_seed_entries?: string[];
  shadowed_differs: string[];
  shadowed_identical: string[];
}

export interface PassCatalogueOverrideFolder {
  scope: 'workspace' | 'app';
  app?: string;
  dir: string;
  files: PassCatalogueOverrideFile[];
}

export interface PassCatalogueOverridesReport {
  bundled_dir: string | null;
  folders: PassCatalogueOverrideFolder[];
}

/** Check key of the workspace-check list (CHECK_APPLIES_TO, payload, log). */
export const PASS_CATALOGUE_OVERRIDE_CHECK_KEY = 'pass_catalog_override_warnings';

/** Warned-check name in the health-check summary when a line is a [WARN]. */
export const PASS_CATALOGUE_OVERRIDE_WARNING_NAME = 'Pass-catalogue overrides';

const MAX_IDS = 5;

function rel(workspacePath: string, p: string): string {
  const r = relative(workspacePath, p);
  return (r === '' || r.startsWith('..') ? p : r).split(sep).join('/');
}

function idList(ids: string[]): string {
  const shown = ids.slice(0, MAX_IDS).join(', ');
  return ids.length > MAX_IDS ? `${shown} and ${ids.length - MAX_IDS} more` : shown;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Formats the report as check lines (`[INFO]` / `[WARN]` prefixed, like the
 * other workspace checks). No folder found: no lines (bundled catalogues
 * apply and there is nothing to report).
 */
export function formatPassCatalogueOverrideLines(workspacePath: string, report: PassCatalogueOverridesReport): string[] {
  const out: string[] = [];
  if (report.folders.length === 0) return out;
  if (report.bundled_dir === null) {
    out.push('[WARN] Pass-catalogue overrides: the bundled pass catalogues were not found; the seed and shadow checks were skipped (#4557).');
  }
  for (const folder of report.folders) {
    const where = folder.scope === 'app' ? `app ${folder.app ?? '?'}` : 'workspace root';
    const active = folder.files.filter((f) => f.status === 'override' || f.status === 'no_bundled');
    const edits = (f: PassCatalogueOverrideFile): number => f.operator_edits ?? f.entries;
    const seeds = (f: PassCatalogueOverrideFile): number => f.ignored_seed_entries?.length ?? 0;
    const total = active.reduce((n, f) => n + edits(f), 0);
    const totalSeeds = active.reduce((n, f) => n + seeds(f), 0);
    const perFile = active
      .map((f) => `${f.filename} ${plural(edits(f), 'operator edit', 'operator edits')}${seeds(f) > 0 ? `, ${plural(seeds(f), 'ignored seed entry', 'ignored seed entries')}` : ''}`)
      .join('; ');
    out.push(
      `[INFO] Pass-catalogue overrides, ${where} (${rel(workspacePath, folder.dir)}): ` +
        (active.length === 0
          ? 'no active override file, the bundled catalogues apply'
          : `${plural(active.length, 'file', 'files')}, ${plural(total, 'operator edit', 'operator edits')}, ` +
            `${plural(totalSeeds, 'ignored seed entry', 'ignored seed entries')} (${perFile})`) +
        (folder.scope === 'workspace' && active.length > 0 ? '; applies to every app, an app folder wins on the same id' : ''),
    );
    for (const f of folder.files) {
      const file = rel(workspacePath, f.file);
      if (f.status === 'ignored_seed') {
        out.push(`[WARN] Pass catalogue ${file} is an unchanged copy of a bundled version and is ignored, the bundled file applies. Delete it or keep only the entries you override (#4557).`);
      } else if (f.status === 'malformed') {
        out.push(`[WARN] Pass catalogue ${file} could not be parsed; the assessment skips it.`);
      }
      if (f.status !== 'override' && f.status !== 'no_bundled') continue;
      const ignored = f.ignored_seed_entries ?? [];
      if (ignored.length > 0) {
        out.push(
          `[WARN] Pass catalogue ${file} holds ${plural(ignored.length, 'unchanged copy', 'unchanged copies')} of bundled entries ` +
            `(${idList(ignored)}); ${ignored.length === 1 ? 'it is' : 'they are'} ignored and the bundled ${ignored.length === 1 ? 'entry applies' : 'entries apply'}, ` +
            `${plural(edits(f), 'operator edit', 'operator edits')} ${edits(f) === 1 ? 'wins' : 'win'}. Keep only the entries you override (#4557).`,
        );
      }
      if (f.shadowed_differs.length > 0) {
        out.push(
          `[WARN] Pass catalogue ${file} replaces ${plural(f.shadowed_differs.length, 'bundled entry', 'bundled entries')} ` +
            `whose bundled content differs (${idList(f.shadowed_differs)}); product fixes to ${f.shadowed_differs.length === 1 ? 'this entry' : 'these entries'} do not apply while the override stays (#4557).`,
        );
      }
    }
  }
  return out;
}

/**
 * Runs the host-injected report builder and formats it. Without a builder
 * (module tests, hosts that do not wire it) the check prints nothing; a
 * builder error becomes one [WARN] line, never a failed health check.
 */
export function buildPassCatalogueOverrideLines(
  workspacePath: string,
  builder: ((workspaceRoot: string) => PassCatalogueOverridesReport) | undefined,
): string[] {
  if (!builder) return [];
  try {
    return formatPassCatalogueOverrideLines(workspacePath, builder(workspacePath));
  } catch (e) {
    return [`[WARN] Pass-catalogue overrides could not be checked: ${(e as Error).message}`];
  }
}
