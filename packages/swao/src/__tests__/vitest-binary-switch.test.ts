// #4616: a command-line --exclude does not reach the spawn project (it brings its own include
// list), so the binary tests ran in "excluded" local full runs and started held binaries (#4609).
// SWAO_NO_BINARY_TESTS=1 removes them from both projects in the config itself.
import { describe, it, expect } from 'vitest';
import config, { BINARY_TESTS, SPAWN_TESTS, excludedFiles } from '../../vitest.config.js';

describe('SWAO_NO_BINARY_TESTS switch (#4616)', () => {
  it('without the switch the exclude list is unchanged', () => {
    expect(excludedFiles(['a.test.ts'], {})).toEqual(['a.test.ts']);
    expect(excludedFiles(['a.test.ts'], { SWAO_NO_BINARY_TESTS: '0' })).toEqual(['a.test.ts']);
  });

  it('with the switch every binary test is excluded, once', () => {
    const out = excludedFiles(['src/__tests__/binary-distribution.test.ts', 'a.test.ts'], { SWAO_NO_BINARY_TESTS: '1' });
    for (const f of BINARY_TESTS) expect(out).toContain(f);
    expect(out.filter((f) => f === 'src/__tests__/binary-distribution.test.ts')).toHaveLength(1);
    expect(out).toContain('a.test.ts');
  });

  it('the binary tests the spawn project includes are all covered by the switch', () => {
    const spawnBinary = SPAWN_TESTS.filter((f) => /binary|cli-smoke|mcp-assess-e2e|mcp-http-smoke|pass-smoke|private-distribution/.test(f));
    for (const f of spawnBinary) expect(BINARY_TESTS).toContain(f);
  });

  it('both projects build their exclude list through the switch', () => {
    const projects = (config as { test?: { projects?: Array<{ test?: { name?: string; exclude?: string[] } }> } }).test?.projects ?? [];
    expect(projects.map((p) => p.test?.name)).toEqual(['unit', 'spawn']);
    // This test runs without the switch, so the binary tests appear only where they always did.
    if (process.env['SWAO_NO_BINARY_TESTS'] === '1') {
      for (const p of projects) for (const f of BINARY_TESTS) expect(p.test?.exclude).toContain(f);
    } else {
      expect(projects[1]?.test?.exclude).not.toContain('src/__tests__/binary-e2e.test.ts');
    }
  });
});
