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

import { swaoConfigDirOverride, swaoVaultIdOverride } from './config-dir.js';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { writeFileAtomicSync } from './atomic-write.js';
import { join } from 'path';
import { homedir, hostname, userInfo } from 'os';
import { logPortfolio } from './log.js';
import {
  randomBytes,
  scryptSync,
  createCipheriv,
  createDecipheriv,
} from 'crypto';

// #4544: SWAO_CONFIG_DIR (shared with the licence state) overrides the vault directory.
const DEFAULT_CONFIG_DIR = swaoConfigDirOverride() ?? join(homedir(), '.config', 'swao');
const CREDENTIALS_FILE = '.swao-credentials.json';

// EncryptedVault -- the on-disk format after migration from plaintext.
// All byte arrays stored as lowercase hex strings.
interface EncryptedVault {
  v: 1;
  alg: 'aes-256-gcm';
  kdf: 'scrypt';
  n: number;
  r: number;
  p: number;
  salt: string;
  iv: string;
  tag: string;
  data: string;
}

// scrypt params for machine-attribute key (option c).
// N=16384 keeps derivation to ~100ms; option b (passphrase) uses N=131072.
const KDF_N = 16384;
const KDF_R = 8;
const KDF_P = 1;

function machineInput(): string {
  // #4545: a stable SWAO_VAULT_ID replaces user and host name (containers, changing pod names).
  const vaultId = swaoVaultIdOverride();
  if (vaultId) return `${vaultId}:swao-vault-v1`;
  // username@hostname deliberately avoids the license fingerprint inputs
  // (platform + firstRun). See src/license/license-guard.ts.
  try {
    return `${userInfo().username}@${hostname()}:swao-vault-v1`;
  } catch {
    return `${process.env['USERNAME'] ?? 'unknown'}@${hostname()}:swao-vault-v1`;
  }
}

function deriveKey(salt: Buffer): Buffer {
  return scryptSync(machineInput(), salt, 32, { N: KDF_N, r: KDF_R, p: KDF_P }) as Buffer;
}

function encryptCredentials(plaintext: string, existingSalt?: Buffer): EncryptedVault {
  const salt = existingSalt ?? randomBytes(32);
  const iv = randomBytes(12);
  const key = deriveKey(salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: 'aes-256-gcm',
    kdf: 'scrypt',
    n: KDF_N,
    r: KDF_R,
    p: KDF_P,
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: encrypted.toString('hex'),
  };
}

function decryptCredentials(vault: EncryptedVault): string {
  const salt = Buffer.from(vault.salt, 'hex');
  const iv = Buffer.from(vault.iv, 'hex');
  const tag = Buffer.from(vault.tag, 'hex');
  const data = Buffer.from(vault.data, 'hex');
  const key = deriveKey(salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  try {
    return decipher.update(data).toString('utf-8') + decipher.final('utf-8');
  } catch {
    throw new Error(
      '[credential] Vault decryption failed. The vault key is derived from the user name and the host name ' +
      '(or SWAO_VAULT_ID when set): it was probably written on another machine or container, under another user, ' +
      'or with another SWAO_VAULT_ID, or the file is corrupt. Credentials can still come from SWAO_CREDENTIAL_<NAME> ' +
      'environment variables; to start a new vault, move the file away and store the credentials again.'
    );
  }
}

function isEncryptedVault(obj: unknown): obj is EncryptedVault {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    (obj as Record<string, unknown>)['v'] === 1 &&
    (obj as Record<string, unknown>)['alg'] === 'aes-256-gcm'
  );
}

// #3570 (Design 121 Q-M5): `:` in scoped names (lz:<lz-id>:<scope-id>:<field>,
// provider:<p>:token) is not portable in environment variable names, so it
// maps to `__` before `-` maps to `_`. The ids around the separators are
// kebab-case (no `_`, no double hyphen), so list() can reverse the mapping.
export function credentialEnvVarName(name: string): string {
  return `SWAO_CREDENTIAL_${name.toUpperCase().replace(/:/g, '__').replace(/-/g, '_')}`;
}

function credentialNameFromEnvVar(envKey: string): string {
  return envKey.slice('SWAO_CREDENTIAL_'.length).toLowerCase().replace(/__/g, ':').replace(/_/g, '-');
}

const envVarName = credentialEnvVarName;

function redact(_value: string): string {
  return '[REDACTED]';
}

export class CredentialStore {
  private readonly configDir: string;
  private readonly credFile: string;

  constructor(configDir?: string) {
    this.configDir = configDir ?? DEFAULT_CONFIG_DIR;
    this.credFile = join(this.configDir, CREDENTIALS_FILE);
  }

  private load(): { data: Record<string, string>; salt?: Buffer } {
    if (!existsSync(this.credFile)) return { data: {} };
    let raw: string;
    try {
      raw = readFileSync(this.credFile, 'utf-8').trim();
    } catch (err) {
      logPortfolio('error', 'credential.store.error', 'Credential vault read failed', {
        context: { error: (err as NodeJS.ErrnoException).code ?? (err as Error).constructor.name },
      });
      return { data: {} };
    }

    if (!raw || raw === '{}') return { data: {} };

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { data: {} };
    }

    if (isEncryptedVault(parsed)) {
      const salt = Buffer.from(parsed.salt, 'hex');
      const plaintext = decryptCredentials(parsed);
      let inner: unknown;
      try {
        inner = JSON.parse(plaintext);
      } catch {
        return { data: {}, salt };
      }
      return {
        data: (typeof inner === 'object' && inner !== null ? inner : {}) as Record<string, string>,
        salt,
      };
    }

    // Plaintext legacy format -- migrate on next save.
    return { data: parsed as Record<string, string> };
  }

  /** #4545: load() for read paths: a vault that cannot be decrypted reads as empty (logged). */
  private loadForRead(): { data: Record<string, string>; salt?: Buffer } {
    try {
      return this.load();
    } catch (err) {
      logPortfolio('error', 'credential.store.error', 'Credential vault unreadable; using SWAO_CREDENTIAL_* only', {
        context: { error: 'decrypt_failed', vaultIdSet: swaoVaultIdOverride() !== undefined },
      });
      return { data: {} };
    }
  }

  private save(data: Record<string, string>, existingSalt?: Buffer): void {
    try {
      mkdirSync(this.configDir, { recursive: true });
      const vault = encryptCredentials(JSON.stringify(data), existingSalt);
      // #2961: atomic write -- write to a sibling temp file then rename to final
      // path. On POSIX, rename(2) is atomic; on Windows, renameSync uses
      // MoveFileExW which is not crash-atomic but avoids EBUSY from concurrent
      // writeFileSync calls racing on the same file handle.
      // #3686/#3823: a unique temp name per write, a bounded retry of a
      // transient Windows lock (EPERM/EBUSY/EACCES from an antivirus scanner
      // or the indexer) on the rename, and the temp file removed on failure.
      writeFileAtomicSync(this.credFile, JSON.stringify(vault, null, 2), { mode: 0o600 });
    } catch (err) {
      logPortfolio('error', 'credential.store.error', 'Credential vault write failed', {
        context: { error: (err as NodeJS.ErrnoException).code ?? (err as Error).constructor.name },
      });
      throw err;
    }
  }

  async set(name: string, value: string): Promise<void> {
    const { data, salt } = this.load();
    data[name] = value;
    this.save(data, salt);
    // #2325: audit log -- key name only, never the value
    logPortfolio('info', 'credential.stored', 'Credential stored', { context: { key: name } });
  }

  async get(name: string): Promise<string | null> {
    const envKey = envVarName(name);
    const envVal = process.env[envKey];
    if (envVal !== undefined) return envVal;

    // #4545: an unreadable vault must not block credentials that come from the environment;
    // reads degrade to 'not stored' with an error log, writes keep refusing (see set()).
    const { data } = this.loadForRead();
    return data[name] ?? null;
  }

  async list(): Promise<string[]> {
    const { data } = this.loadForRead();
    const fileKeys = Object.keys(data);
    const envKeys = Object.keys(process.env)
      .filter((k) => k.startsWith('SWAO_CREDENTIAL_'))
      .map(credentialNameFromEnvVar);
    return [...new Set([...fileKeys, ...envKeys])].sort();
  }

  async delete(name: string): Promise<boolean> {
    const { data, salt } = this.load();
    if (!(name in data)) return false;
    delete data[name];
    this.save(data, salt);
    // #2325: audit log -- key name only, never the value
    logPortfolio('info', 'credential.deleted', 'Credential deleted', { context: { key: name } });
    return true;
  }

  // #3570: rename vault keys in one load/modify/save, so a failed write cannot
  // leave half the keys moved. Refuses (throws, vault unchanged) when a source
  // key is missing or a target key already exists. Logs key names only.
  async moveKeys(moves: ReadonlyArray<{ from: string; to: string }>): Promise<void> {
    const { data, salt } = this.load();
    for (const { from, to } of moves) {
      if (!(from in data)) throw new Error(`[credential] cannot move "${from}": not in the vault`);
      if (to in data) throw new Error(`[credential] cannot move "${from}" to "${to}": target already exists`);
    }
    const targets = new Set<string>();
    for (const { to } of moves) {
      if (targets.has(to)) throw new Error(`[credential] cannot move two keys to "${to}"`);
      targets.add(to);
    }
    for (const { from, to } of moves) {
      data[to] = data[from] as string;
      delete data[from];
    }
    this.save(data, salt);
    for (const { from, to } of moves) {
      logPortfolio('info', 'credential.moved', 'Credential moved', { context: { from, to } });
    }
  }

  loadSync(): Record<string, string> {
    return this.load().data;
  }

  // #2325 Feature 2: import a Record of credentials in merge or replace mode.
  // Merge: existing keys not in data are preserved. Replace: vault is cleared.
  // Logs credential.stored for each imported key (key name only, never value).
  async importAll(data: Record<string, string>, mode: 'merge' | 'replace'): Promise<void> {
    const { data: existing, salt } = mode === 'merge' ? this.load() : { data: {} as Record<string, string>, salt: undefined };
    const merged = { ...existing, ...data };
    this.save(merged, salt);
    for (const key of Object.keys(data)) {
      logPortfolio('info', 'credential.stored', 'Credential stored', { context: { key } });
    }
  }

  async getOrThrow(name: string, _context: string): Promise<string> {
    const value = await this.get(name);
    if (!value) {
      throw new Error(`[credential] "${name}" not found. Set ${envVarName(name)} or run: swao credential set ${name} <value>`);
    }
    void redact;
    return value;
  }
}

export const credentialStore = new CredentialStore();
