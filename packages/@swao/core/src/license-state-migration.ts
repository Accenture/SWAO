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

// #4633: switch for the pre-v2 licence state migration of #2633 (read per call by
// readStateFile in license-guard.ts, like _stateIo). On by default; the vitest setup
// files turn it off so fixtures keep their own fingerprint. A separate module with
// no imports, so a setup file can load it without the core barrel (#4582).
export const _stateMigration = {
  legacyFingerprint: true,
};
