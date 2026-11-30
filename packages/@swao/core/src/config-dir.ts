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

// #4544: one directory for the per-machine state SWAO keeps outside the workspace
// (licence state, licence file, credential vault). A container sets SWAO_CONFIG_DIR to a
// persisted volume, so a new pod is not a first run with a new licence fingerprint and an
// empty vault. Unset (the default), every file keeps its historic location.

import { isAbsolute, resolve } from 'path';

export const SWAO_CONFIG_DIR_ENV = 'SWAO_CONFIG_DIR';

/** The SWAO_CONFIG_DIR override as an absolute path, or undefined when unset or blank. */
export function swaoConfigDirOverride(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const raw = env[SWAO_CONFIG_DIR_ENV]?.trim();
  if (!raw) return undefined;
  return isAbsolute(raw) ? raw : resolve(raw);
}

// #4545: the vault key is derived from user name and host name by default. A container whose
// host name changes per pod sets SWAO_VAULT_ID (any stable, non-secret id such as the release
// name) so a persisted vault stays readable. A vault written without it cannot be read with it.
export const SWAO_VAULT_ID_ENV = 'SWAO_VAULT_ID';

/** The SWAO_VAULT_ID override, or undefined when unset or blank. */
export function swaoVaultIdOverride(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const raw = env[SWAO_VAULT_ID_ENV]?.trim();
  return raw ? raw : undefined;
}
