// #4578: an app .swao.yml whose landing-zone primary is not one of its targets
// ends the run with exactly one validation error line and exit 1.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', '..', 'dist', 'index.js');
const tmp: string[] = [];
afterEach(() => { for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe.skipIf(!existsSync(cli))('swao assess .swao.yml validation error (#4578)', () => {
  it('prints the primary-not-a-target error once and exits 1', () => {
    const ws = mkdtempSync(join(tmpdir(), 'swao-4578-'));
    tmp.push(ws);
    // Sandboxed profile: the licence state and config never touch the real home.
    const home = join(ws, '.home');
    mkdirSync(join(ws, 'apps', 'demo', 'source'), { recursive: true });
    writeFileSync(join(ws, '.swao.yml'), 'workspace:\n  name: t\n');
    writeFileSync(join(ws, 'apps', 'demo', '.swao.yml'),
      'app:\n  id: demo\nsource:\n  path: source\nassessment:\n  landing_zone:\n    targets:\n      - aws:eu-central-1\n    primary: aws:eu-west-1\n');
    writeFileSync(join(ws, 'apps', 'demo', 'source', 'package.json'), '{}\n');
    const r = spawnSync(process.execPath, [cli, 'assess', '--app', 'demo', '--passes', 'sbom'], {
      encoding: 'utf-8',
      cwd: ws,
      env: { ...process.env, HOME: home, USERPROFILE: home, SWAO_CONFIG_DIR: home, APPDATA: home },
      timeout: 120_000,
    });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    expect(r.status).toBe(1);
    const lines = out.split(/\r?\n/).filter((l) => l.includes('.swao.yml validation failed'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('assessment.landing_zone.primary aws:eu-west-1 is not one of assessment.landing_zone.targets');
  }, 150_000);
});
