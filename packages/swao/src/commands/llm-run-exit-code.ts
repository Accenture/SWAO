// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  CLI orchestrator
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4514: the process exit code of `swao assess --type llm` follows the run
// status (Design 092 section 5.7). Before, the command exited 0 after every
// run, also when no leg completed, so a script or CI job read a failed
// comparison as a success.
//
//   complete   0    every leg completed
//   partial    1    at least one leg completed, at least one did not
//   failed     1    no leg completed
//   cancelled  130  the run was cancelled (128 + SIGINT, the shell convention)

import type { LlmRunStatus } from '@swao/module-llm-assessment';

/** Exit code of `swao assess --type llm` for an LLM Assessment run status. */
export function llmRunExitCode(status: LlmRunStatus): number {
  switch (status) {
    case 'complete':
      return 0;
    case 'partial':
    case 'failed':
      return 1;
    case 'cancelled':
      return 130;
    default: {
      const unknownStatus: never = status;
      void unknownStatus;
      return 1;
    }
  }
}
