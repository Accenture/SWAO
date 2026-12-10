// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module -- Android paths shared by Passes 02, 06, 07, 08 (#3493)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #3493: a React Native (or native Android) repo yields no JVM findings in
// Passes 06, 07 and 08; a Spring service next to an `android/` folder keeps
// its findings. The rule is the one Pass 02 applies since #3485.

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { endSourceScopeRun, listSourceFiles, type PassContext, type PassResult } from '@swao/core';
import { withoutAndroidJvmFiles, androidPathPredicate } from './android-paths.js';
import { runTfPass } from './pass-06-tf.js';
import { runEgrPass } from './pass-07-egr.js';
import { runCryptoPass } from './pass-08-crypto.js';

let tmp: string;
let src: string;

function put(rel: string, content: string): void {
  const p = join(src, ...rel.split('/'));
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content, 'utf-8');
}

function ctx(): PassContext {
  return { workspacePath: tmp, sourcePath: src, appId: 'mobile', iter: 1, assessedAt: '2026-11-30' } as PassContext;
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'swao-3493-'));
  src = join(tmp, 'src');
  mkdirSync(src, { recursive: true });
});

afterEach(() => {
  endSourceScopeRun();
  rmSync(tmp, { recursive: true, force: true });
});

const STRIPE_CALL = 'https://api.stripe.com/v1/charges';
const WEAK_CIPHER = 'Cipher.getInstance("DESede/CBC/PKCS5Padding")';

/** A React Native app: JVM files only under android/, the app itself in TypeScript. */
function reactNative(): void {
  put('package.json', JSON.stringify({ name: 'mobile', dependencies: { 'react-native': '0.74.0' } }));
  put('App.tsx', 'export default function App() { return null; }\n');
  put('android/build.gradle', "buildscript { dependencies { classpath('com.android.tools.build:gradle:8.2.0') } }\n");
  put('android/app/build.gradle', 'apply plugin: "com.android.application"\nandroid { namespace "com.mobile" }\n');
  put('android/app/src/main/AndroidManifest.xml', '<manifest/>\n');
  put('android/app/src/main/java/com/mobile/Pay.java', [
    'package com.mobile;',
    'import javax.crypto.Cipher;',
    'public class Pay {',
    `  String url = "${STRIPE_CALL}";`,
    `  Cipher c() throws Exception { return ${WEAK_CIPHER}; }`,
    '}',
  ].join('\n'));
}

/** A Spring service at the root, next to a React Native android/ folder. */
function springNextToAndroid(): void {
  reactNative();
  put('pom.xml', '<project><modelVersion>4.0.0</modelVersion><groupId>de.acme</groupId><artifactId>pay</artifactId><version>1</version><parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId><version>3.3.0</version></parent><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency></dependencies></project>\n');
  put('src/main/java/de/acme/Pay.java', [
    'package de.acme;',
    'import javax.crypto.Cipher;',
    'public class Pay {',
    `  String url = "${STRIPE_CALL}";`,
    `  Cipher c() throws Exception { return ${WEAK_CIPHER}; }`,
    '}',
  ].join('\n'));
}

// Stripe is reported as a sovereign service (and an egress destination when catalogued); check both lists.
const destinations = (r: PassResult) => [
  ...((r.assessment['egress_destinations'] ?? []) as Array<{ domain: string }>).map((d) => d.domain),
  ...((r.assessment['sovereign_services'] ?? []) as Array<{ service_id: string }>).map((s) => s.service_id),
];
const mentionsDesede = (r: PassResult) => r.signals.some((s) => /desede|3des|triple.?des/i.test(s.derivation));

describe('#3493 shared Android rule', () => {
  it('excludes JVM code, build and configuration files of android/ and keeps the rest', () => {
    reactNative();
    const all = listSourceFiles(src, { purpose: 'code', includeHidden: true });
    const { files, excluded } = withoutAndroidJvmFiles(all);
    const kept = files.map((f) => f.rel).sort();
    expect(kept).toContain('App.tsx');
    expect(kept).toContain('package.json');
    expect(kept.some((r) => r.endsWith('.java'))).toBe(false);
    expect(excluded).toBeGreaterThan(0);
  });

  it('a module with a production AndroidManifest.xml is Android; a Java package named android inside src/ is not', () => {
    const isAndroid = androidPathPredicate([{ rel: 'app/src/main/AndroidManifest.xml', name: 'AndroidManifest.xml', isTest: false }]);
    expect(isAndroid('app/src/main/java/x/A.kt')).toBe(true);
    expect(isAndroid('android/app/build.gradle')).toBe(true);
    expect(isAndroid('service/src/main/java/com/acme/android/Util.java')).toBe(false);
  });
});

describe('#3493 Pass 07: a React Native repo has no JVM egress findings', () => {
  it('a call URL in the android/ Java code is no egress destination', async () => {
    reactNative();
    const r = await runEgrPass(ctx());
    expect(destinations(r)).not.toContain('stripe');
    expect(destinations(r)).not.toContain('api.stripe.com');
    expect(r.assessment['android_files_excluded']).toBeGreaterThan(0);
  });

  it('a Spring service next to android/ keeps its egress finding', async () => {
    springNextToAndroid();
    const r = await runEgrPass(ctx());
    expect(destinations(r)).toContain('stripe');
  });
});

describe('#3493 Pass 08: a React Native repo has no JVM crypto findings', () => {
  it('a weak cipher in the android/ Java code is no finding', async () => {
    reactNative();
    const r = await runCryptoPass(ctx());
    expect(mentionsDesede(r)).toBe(false);
    expect(r.assessment['blocks_migration']).toBe(false);
  });

  it('a Spring service next to android/ keeps its weak-cipher finding', async () => {
    springNextToAndroid();
    const r = await runCryptoPass(ctx());
    expect(mentionsDesede(r)).toBe(true);
  });
});

describe('#3493 Pass 06: a React Native repo is not assessed as a Java service', () => {
  const javaDerivation = (r: PassResult) => r.signals.some((s) => /for this Java service|Spring Boot/i.test(s.derivation));

  it('the android/ build files do not make it a JVM workload', async () => {
    reactNative();
    const r = await runTfPass(ctx());
    expect(javaDerivation(r)).toBe(false);
  });

  it('a Spring service next to android/ is still assessed as a Java service', async () => {
    springNextToAndroid();
    const r = await runTfPass(ctx());
    expect(javaDerivation(r)).toBe(true);
  });
});
