import { describe, it, expect } from 'vitest';
import { isAbsolute } from 'node:path';
import { swaoConfigDirOverride, swaoVaultIdOverride } from './config-dir.js';

describe('SWAO_CONFIG_DIR and SWAO_VAULT_ID (#4544, #4545)', () => {
  it('is undefined when unset or blank, so the historic paths stay', () => {
    expect(swaoConfigDirOverride({})).toBeUndefined();
    expect(swaoConfigDirOverride({ SWAO_CONFIG_DIR: '   ' })).toBeUndefined();
    expect(swaoVaultIdOverride({ SWAO_VAULT_ID: '' })).toBeUndefined();
  });

  it('returns an absolute directory and a trimmed vault id', () => {
    expect(isAbsolute(swaoConfigDirOverride({ SWAO_CONFIG_DIR: 'state' })!)).toBe(true);
    expect(swaoVaultIdOverride({ SWAO_VAULT_ID: ' release-a ' })).toBe('release-a');
  });
});
