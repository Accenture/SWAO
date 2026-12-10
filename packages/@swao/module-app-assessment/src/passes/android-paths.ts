// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module -- Android (mobile) paths, shared by Passes 02, 06, 07, 08
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #3485 made Pass 02 skip the JVM files of an Android (mobile) app: an
// `android/` folder (React Native, Flutter, Capacitor), the `src/` tree of a
// module with a production `AndroidManifest.xml`, and build files that apply
// the Android Gradle plugin. A mobile app is not the deployed server workload,
// so its JVM code must not produce twelve-factor, egress or crypto findings
// either. #3493 moves the rule here so Passes 02, 06, 07 and 08 share it.

import { readFileSync } from 'node:fs';
import { isJvmBuildFile, isJvmCodeFile, isPropertiesFile, isSpringConfigFile } from './jvm-source-patterns.js';

/** The Android Gradle plugin in a build file (`com.android.application`, `com.android.library`, the AGP classpath). */
export const ANDROID_PLUGIN_RE = /com\.android\.(?:application|library|tools\.build:gradle)/;

/**
 * True for a path under an `android/` folder (React Native, Flutter,
 * Capacitor): the first `android` segment before any `src` segment, so a
 * Java package named `android` inside `src/` does not count.
 */
export function isAndroidFolderPath(rel: string): boolean {
  const segs = rel.split('/');
  for (let i = 0; i < segs.length - 1; i++) {
    const s = (segs[i] ?? '').toLowerCase();
    if (s === 'src') return false;
    if (s === 'android') return true;
  }
  return false;
}

interface ManifestCandidate { rel: string; name: string; isTest: boolean }

/**
 * Source folders (`<module>/src/`, `src/` for a module at the source root) of
 * Android modules, from their production `AndroidManifest.xml`. Only the
 * module's `src/` tree is excluded, so a Spring service next to a root-level
 * Android app keeps its files; the module build file is covered by
 * ANDROID_PLUGIN_RE. A manifest in test resources does not count.
 */
export function androidSourceRoots(files: readonly ManifestCandidate[]): string[] {
  const roots = new Set<string>();
  for (const f of files) {
    if (f.name !== 'AndroidManifest.xml' || f.isTest) continue;
    const i = f.rel.lastIndexOf('src/');
    if (i === 0 || (i > 0 && f.rel[i - 1] === '/')) roots.add(f.rel.slice(0, i + 4));
    else roots.add(`${f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/') + 1) : ''}src/`);
  }
  return [...roots].sort();
}

/** True for a path in an Android app folder or Android module source root of this file list. */
export function androidPathPredicate(files: readonly ManifestCandidate[]): (rel: string) => boolean {
  const roots = androidSourceRoots(files);
  return (rel: string) => isAndroidFolderPath(rel) || roots.some((r) => rel.startsWith(r));
}

interface ScopeFile extends ManifestCandidate { ext: string; abs: string }

/** A JVM file of the kinds Pass 02 skips in Android paths: code, build file, `.properties`, Spring configuration. */
function isJvmRelated(f: { name: string; ext: string }): boolean {
  return isJvmCodeFile(f) || isJvmBuildFile(f) || isPropertiesFile(f) || isSpringConfigFile(f);
}

function appliesAndroidPlugin(abs: string): boolean {
  try { return ANDROID_PLUGIN_RE.test(readFileSync(abs, 'utf-8')); } catch { return false; }
}

/**
 * #3493: the scope without the JVM files of an Android (mobile) app, for
 * Passes 06, 07 and 08: JVM code, build files, `.properties` and Spring
 * configuration in an `android/` folder or an Android module source root,
 * and build files that apply the Android Gradle plugin. Other files (for
 * example a Node or web front end) are kept. Returns the kept files and the
 * number of excluded ones.
 */
export function withoutAndroidJvmFiles<T extends ScopeFile>(files: readonly T[]): { files: T[]; excluded: number } {
  const isAndroid = androidPathPredicate(files);
  const kept: T[] = [];
  let excluded = 0;
  for (const f of files) {
    if (isJvmRelated(f) && (isAndroid(f.rel) || (isJvmBuildFile(f) && appliesAndroidPlugin(f.abs)))) { excluded++; continue; }
    kept.push(f);
  }
  return { files: kept, excluded };
}
