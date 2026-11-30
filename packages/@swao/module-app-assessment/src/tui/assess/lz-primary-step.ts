// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Application assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4564 (owner decision 2026-11-28, Design 093 point 5): the user marks one
// of the selected landing-zone targets as the primary landing zone. The Target
// LZ step of the Application Assessment asks after the regions; the first
// entry keeps the stored state, so Enter writes nothing (ADR-0067: run-time
// picks change the file only on an explicit choice). Marking a target or
// clearing the primary edits apps/<id>/.swao.yml through the minimal-patch
// writer of @swao/core (comments stay): `assessment.landing_zone.primary`,
// and, when the app file does not list the chosen target, also its
// `assessment.landing_zone.targets` (the targets of this run), because the
// schema accepts a primary only among the targets of the same file. The CLI
// reads the same key, so TUI and CLI select the primary the same way.

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { load } from 'js-yaml';
import {
  lzTargetLabel,
  normaliseLzTargetId,
  patchSwaoYmlText,
  readLzPrimaryKey,
  readLzTargetsKey,
  stripCommentedLzTargetsTemplate,
  type SwaoYmlEdit,
} from '@swao/core';

export const LZ_PRIMARY_KEEP = '__lz-primary-keep__';
export const LZ_PRIMARY_CLEAR = '__lz-primary-clear__';

/** The primary and the own targets of apps/<id>/.swao.yml (`provider:region` labels). */
export interface AppLzPrimaryState {
  primary: string | null;
  appTargets: string[];
}

export function readAppLzPrimaryState(workspace: string | null, app: string): AppLzPrimaryState {
  const none: AppLzPrimaryState = { primary: null, appTargets: [] };
  if (!workspace || !app) return none;
  const p = join(workspace, 'apps', app, '.swao.yml');
  if (!existsSync(p)) return none;
  try {
    const yml = load(readFileSync(p, 'utf-8')) as Record<string, unknown> | null;
    const a = yml?.['assessment'];
    const assessment = a && typeof a === 'object' && !Array.isArray(a) ? (a as Record<string, unknown>) : undefined;
    return { primary: readLzPrimaryKey(assessment) ?? null, appTargets: readLzTargetsKey(assessment).map(lzTargetLabel) };
  } catch {
    return none;
  }
}

const same = (a: string, b: string): boolean => {
  const x = normaliseLzTargetId(a);
  return x !== undefined && x === normaliseLzTargetId(b);
};

/** The geography (as stored) a selected region was resolved from, when the app file lists it. */
function storedForm(target: string, state: AppLzPrimaryState, resolved: ReadonlyArray<{ requested: string; resolved: string }>): string | undefined {
  if (state.appTargets.some((t) => same(t, target))) return state.appTargets.find((t) => same(t, target));
  const r = resolved.find((x) => same(x.resolved, target) && state.appTargets.some((t) => same(t, x.requested)));
  return r ? state.appTargets.find((t) => same(t, r.requested)) : undefined;
}

/** True when `target` is the stored primary (directly or through its geography). */
export function isStoredPrimary(target: string, state: AppLzPrimaryState, resolved: ReadonlyArray<{ requested: string; resolved: string }> = []): boolean {
  if (!state.primary) return false;
  if (same(state.primary, target)) return true;
  return resolved.some((r) => same(r.resolved, target) && same(r.requested, state.primary!));
}

/** The options of the primary step: keep (first, Enter), one per selected target, clear when one is stored. */
export function lzPrimaryOptions(
  selected: readonly string[],
  state: AppLzPrimaryState,
  resolved: ReadonlyArray<{ requested: string; resolved: string }> = [],
): Array<{ label: string; value: string; guidance: { title: string; what: string } }> {
  const keepLabel = state.primary
    ? `Keep the primary landing zone ${state.primary}`
    : 'Keep: no primary selected (the publication names the recommended target)';
  const opts = [{
    label: keepLabel,
    value: LZ_PRIMARY_KEEP,
    guidance: { title: 'Keep', what: 'Nothing is written; apps/<id>/.swao.yml stays unchanged.' },
  }];
  for (const t of selected) {
    if (isStoredPrimary(t, state, resolved)) continue;
    const listed = storedForm(t, state, resolved) !== undefined;
    opts.push({
      label: `Mark ${t} as the primary landing zone`,
      value: t,
      guidance: {
        title: 'Primary landing zone',
        what: listed
          ? `Writes assessment.landing_zone.primary to apps/<id>/.swao.yml; only that key changes, comments stay. The cover and the Landing Zone Readiness section show the verdict of ${t}.`
          : `Writes assessment.landing_zone.primary and the targets of this run (${selected.join(', ')}) as assessment.landing_zone.targets to apps/<id>/.swao.yml, because the app file does not list ${t}; comments stay.`,
      },
    });
  }
  if (state.primary) {
    opts.push({
      label: `Clear the primary landing zone (${state.primary})`,
      value: LZ_PRIMARY_CLEAR,
      guidance: { title: 'Clear the primary', what: 'Removes assessment.landing_zone.primary from apps/<id>/.swao.yml; the publication then names the recommended target and says that no primary is selected.' },
    });
  }
  return opts;
}

/** The minimal edits of a choice; empty for keep. */
export function lzPrimaryEdits(
  choice: string,
  selected: readonly string[],
  state: AppLzPrimaryState,
  resolved: ReadonlyArray<{ requested: string; resolved: string }> = [],
): SwaoYmlEdit[] {
  if (choice === LZ_PRIMARY_KEEP) return [];
  if (choice === LZ_PRIMARY_CLEAR) return [{ path: ['assessment', 'landing_zone', 'primary'], value: undefined }];
  const stored = storedForm(choice, state, resolved);
  if (stored !== undefined) return [{ path: ['assessment', 'landing_zone', 'primary'], value: stored }];
  return [
    { path: ['assessment', 'landing_zone', 'targets'], value: [...new Set(selected)] },
    { path: ['assessment', 'lz_cat_targets'], value: undefined },
    { path: ['assessment', 'landing_zone', 'primary'], value: choice },
  ];
}

/** Writes the edits to apps/<app>/.swao.yml; the error text, or null when saved (or nothing to save). */
export function saveAppLzPrimary(workspace: string, app: string, edits: readonly SwaoYmlEdit[]): string | null {
  if (edits.length === 0) return null;
  const p = join(workspace, 'apps', app, '.swao.yml');
  if (!existsSync(p)) return 'Not saved: apps/<id>/.swao.yml does not exist';
  try {
    const raw = readFileSync(p, 'utf-8');
    // #4320: the commented `# landing_zone:` template goes when the live key is written.
    const r = patchSwaoYmlText(stripCommentedLzTargetsTemplate(raw), edits, { adoptCommentedTemplates: true });
    if (!r.ok) return `Not saved: ${r.error}`;
    if (r.text !== raw) writeFileSync(p, r.text, 'utf-8');
    return null;
  } catch (err) {
    return `Not saved: ${err instanceof Error ? err.message : String(err)}`;
  }
}
