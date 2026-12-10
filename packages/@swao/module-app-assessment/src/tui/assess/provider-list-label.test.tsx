// #4619: the Target LZ region header names each selected provider once and
// wraps instead of cutting. ink-testing-library is a dependency of
// packages/swao only, so this file renders through ink directly with a minimal
// in-memory stdout (the TargetLzNotice.test.tsx pattern).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { Box, Text, render as inkRender, type Instance } from 'ink';
import type { ReactElement } from 'react';
import { providerLabel } from '@swao/core';
import { providerListLabel, PROVIDER_LIST_SEPARATOR } from './provider-list-label.js';

const ESC = String.fromCharCode(27);
const ANSI = new RegExp(`${ESC}\\[[0-9;]*m`, 'g');
const FOUR = ['aws', 'azure', 'otc', 'stackit'];
const pair = (id: string): string => providerLabel(id, 'pair');

class FakeStdout extends EventEmitter {
  constructor(public columns = 120) { super(); }
  last = '';
  write = (frame: string): boolean => { this.last = frame; return true; };
}
class FakeStdin extends EventEmitter {
  isTTY = true;
  read = (): string | null => null;
  setEncoding(): void { /* no-op */ }
  setRawMode(): void { /* no-op */ }
  resume(): void { /* no-op */ }
  pause(): void { /* no-op */ }
  ref(): void { /* no-op */ }
  unref(): void { /* no-op */ }
}

const instances: Instance[] = [];
afterEach(() => { for (const i of instances.splice(0)) i.unmount(); });

function frameOf(tree: ReactElement, columns: number): string {
  const stdout = new FakeStdout(columns);
  instances.push(inkRender(tree, {
    stdout: stdout as unknown as NodeJS.WriteStream,
    stderr: new FakeStdout() as unknown as NodeJS.WriteStream,
    stdin: new FakeStdin() as unknown as NodeJS.ReadStream,
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false,
  }));
  return stdout.last.replace(ANSI, '');
}

/** The header line as the region phases of both screens render it. */
function Header({ app, providers }: { app: string; providers: string }): JSX.Element {
  return (
    <Box flexDirection="column">
      <Text>App: <Text>{app}</Text>, CSP(s): <Text>{providers}</Text></Text>
    </Box>
  );
}

describe('providerListLabel (#4619)', () => {
  it('names each of four providers once, in selection order, separated by "; "', () => {
    const label = providerListLabel(FOUR, pair);
    expect(label.split(PROVIDER_LIST_SEPARATOR)).toEqual(FOUR.map(pair));
    for (const id of FOUR) expect(label.split(pair(id)).length - 1).toBe(1);
    expect(label).not.toMatch(/\.\.\.$/);
  });

  it('drops a repeated id (case-insensitive) and an empty one', () => {
    expect(providerListLabel(['aws', 'AWS', '', 'stackit'], pair)).toBe([pair('aws'), pair('stackit')].join(PROVIDER_LIST_SEPARATOR));
  });

  for (const width of [80, 60]) {
    it(`the rendered header shows all four providers once and wraps at ${width} columns`, () => {
      const out = frameOf(<Header app="sovereign-health" providers={providerListLabel(FOUR, pair)} />, width);
      const lines = out.split('\n').filter((l) => l.trim() !== '');
      expect(lines.length).toBeGreaterThan(1);
      for (const l of lines) expect(l.length).toBeLessThanOrEqual(width);
      const flat = lines.map((l) => l.trim()).join(' ');
      expect(flat).not.toContain('...');
      for (const id of FOUR) {
        const abbr = providerLabel(id, 'abbr');
        expect(flat.split(abbr).length - 1, abbr).toBeGreaterThanOrEqual(1);
        const full = providerLabel(id, 'full');
        expect(flat.split(full).length - 1, full).toBeGreaterThanOrEqual(1);
      }
      // Each provider once: the full names of Azure and T Cloud Public appear exactly once.
      expect(flat.split(providerLabel('azure', 'full')).length - 1).toBe(1);
      expect(flat.split(providerLabel('otc', 'full')).length - 1).toBe(1);
    });
  }
});

describe('screen wiring (#4619)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const file of ['AppAssessmentScreen.tsx', 'LzAssessmentScreen.tsx']) {
    it(`${file} builds the CSP(s) label with providerListLabel, not a cut ", " join`, () => {
      const src = readFileSync(join(here, file), 'utf-8');
      expect(src).toContain('const providerLabel = providerListLabel(appLzCatProviders, lzProviderName);');
      expect(src).not.toMatch(/providerLabel = truncateLabel\(appLzCatProviders/);
    });
  }
});
