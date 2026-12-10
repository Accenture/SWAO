// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module, the Review step before a run
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4620 / #4623 (Design 126 section 4.4): the shared pieces of the Review step
// that the Application Assessment and the LZ Catalog Assessment open before
// their run. Choosing (the last choice step) and starting (Enter on the Review)
// are separate actions; the left arrow returns to the step that opened the
// Review, Esc aborts.

import type { KeyHint } from '@swao/tui-kit';

/** Owner decision 2026-12-06: the hint says what Enter does on the Review step. */
export const RUN_REVIEW_KEYS: readonly KeyHint[] = [{ key: 'Enter', verb: 'start', object: 'the run' }, { key: '←', verb: 'back' }, { key: 'Esc', verb: 'abort' }];

/**
 * Design 126 section 7.8: shown while the guidance box is open on a Review step
 * whose Enter starts a paid run (the Application Assessment); that step does not
 * read Enter while the box is open.
 */
export const RUN_REVIEW_PAID_GUIDANCE_HINT = 'Start waits while the guidance is open, because starting the run calls the LLM, which the provider charges.';
