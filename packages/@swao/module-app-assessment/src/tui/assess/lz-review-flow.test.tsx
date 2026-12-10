// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module, screen tests of the LZ Catalog Review step
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4623 (parity with #4620, Design 126 section 4.4): the LZ Catalog Assessment
// opens a Review step after the primary landing zone step; only its Enter
// starts the run. The screen is rendered with a real temporary workspace; the
// assessment child is mocked at child_process.spawn and the tree kill at
// @swao/core (as app-primary-flow.test.tsx). No LLM connector is configured,
// so Enter on the Review starts the run directly (no preflight ping).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render as inkRender, type Instance } from 'ink';
import { EventEmitter } from 'events';
import * as cp from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lzPrimaryOptions, readAppLzPrimaryState } from './lz-primary-step.js';

const h = vi.hoisted(() => ({
  root: null as string | null,
  events: [] as Array<{ code: string; message: string; context?: Record<string, unknown> }>,
  kills: [] as number[],
  connectors: [] as Array<Record<string, unknown>>,
}));

vi.mock('@swao/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@swao/core')>();
  return {
    ...original,
    findWorkspace: vi.fn(() => h.root),
    LicenseGuard: { load: vi.fn(() => ({ state: { tier: 'enterprise' as const, valid: true, assessmentCount: 0, firstRun: '2026-01-01', fingerprint: 'abc' } })) },
    CredentialStore: class { loadSync(): Record<string, string> { return {}; } set(): Promise<void> { return Promise.resolve(); } },
    logApp: vi.fn((_app: string, _level: string, code: string, message: string, opts?: { context?: Record<string, unknown> }) => {
      h.events.push({ code, message, ...(opts?.context ? { context: opts.context } : {}) });
    }),
    treeKillPid: vi.fn((pid: number) => { h.kills.push(pid); return Promise.resolve(); }),
  };
});
// #4623: the connector list of the preflight check (empty unless a test sets one).
vi.mock('@swao/module-llm-providers', async (importOriginal) => {
  const original = await importOriginal<typeof import('@swao/module-llm-providers')>();
  return { ...original, listLocalConnectors: vi.fn(() => h.connectors) };
});
vi.mock('child_process', async (importOriginal) => {
  const original = await importOriginal<typeof import('child_process')>();
  return { ...original, spawn: vi.fn() };
});

import { LzAssessmentScreen } from './LzAssessmentScreen.js';

type FakeChild = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; kill: () => void; pid: number };
const children: FakeChild[] = [];
let nextPid = 4623;

class FakeStdout extends EventEmitter {
  columns = 120;
  rows = 60;
  last = '';
  write = (frame: string): boolean => { this.last = frame; return true; };
}
class FakeStdin extends EventEmitter {
  isTTY = true;
  private data: string | null = null;
  write = (d: string): void => { this.data = d; this.emit('readable'); this.emit('data', d); };
  read = (): string | null => { const d = this.data; this.data = null; return d; };
  setEncoding(): void { /* no-op */ }
  setRawMode(): void { /* no-op */ }
  resume(): void { /* no-op */ }
  pause(): void { /* no-op */ }
  ref(): void { /* no-op */ }
  unref(): void { /* no-op */ }
}

const ESC_CHAR = String.fromCharCode(27);
const NL = String.fromCharCode(10);
const ANSI = new RegExp(`${ESC_CHAR}[[][0-9;]*m`, 'g');
const ENTER = String.fromCharCode(13);
const DOWN = `${ESC_CHAR}[B`;
const LEFT = `${ESC_CHAR}[D`;
const CTRL_G = String.fromCharCode(7);
const REVIEW = 'Start the LZ Catalog Assessment';
const PRIMARY = 'Primary now:';
const flat = (t: string): string => t.split(NL).map((l) => l.replace(/[│]/g, ' ').trim()).join(' ').split(' ').filter(Boolean).join(' ');

interface Mounted { frame: () => string; press: (k: string) => Promise<void>; unmount: () => void }
const instances: Instance[] = [];
const settle = (ms = 80): Promise<void> => new Promise((r) => setTimeout(r, ms));

function mount(): Mounted {
  const stdout = new FakeStdout();
  const stdin = new FakeStdin();
  const scaffold = {
    imports: () => undefined, ingestion: () => undefined, source: () => undefined, landingZoneStubs: () => undefined,
    appYmlTemplate: () => '',
    lzCatalogueHint: { entries: [
      { provider: 'stackit', name: 'STACKIT', regions: [{ id: 'eu01', display: 'Germany', country: 'DE' }] },
      { provider: 'otc', name: 'Open Telekom Cloud', regions: [{ id: 'eu-de', display: 'Germany', country: 'DE' }] },
    ] },
    lenses: [],
    resolveSetupLzTargets: () => ({ targets: ['stackit:eu01', 'otc:eu-de'], resolved: [], source: 'app:demo' }),
  };
  const inst = inkRender(<LzAssessmentScreen onBack={() => undefined} version="1.7.2" scaffold={scaffold as never} />, {
    stdout: stdout as unknown as NodeJS.WriteStream,
    stderr: new FakeStdout() as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false,
  });
  instances.push(inst);
  return {
    frame: () => stdout.last.replace(ANSI, ''),
    press: async (k: string) => { stdin.write(k); await settle(); },
    unmount: () => inst.unmount(),
  };
}

const tmp: string[] = [];
let ws = '';
const yml = (): string => readFileSync(join(ws, 'apps', 'demo', '.swao.yml'), 'utf-8');

beforeEach(() => {
  children.length = 0;
  h.events.length = 0;
  h.kills.length = 0;
  h.connectors.length = 0;
  vi.mocked(cp.spawn).mockImplementation((() => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn(), pid: nextPid++ }) as FakeChild;
    children.push(child);
    return child;
  }) as unknown as typeof cp.spawn);
  ws = mkdtempSync(join(tmpdir(), 'swao-lz-review-'));
  tmp.push(ws);
  writeFileSync(join(ws, '.swao.yml'), 'name: demo' + NL);
  mkdirSync(join(ws, 'apps', 'demo'), { recursive: true });
  writeFileSync(join(ws, 'apps', 'demo', '.swao.yml'), [
    'app_id: demo',
    'assessment:',
    '  landing_zone:',
    '    targets:',
    '      - stackit:eu01',
    '      - otc:eu-de',
    '',
  ].join(NL));
  h.root = ws;
});
afterEach(async () => {
  for (const i of instances.splice(0)) i.unmount();
  await settle();
  h.root = null;
  for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function until(m: Mounted, text: string, absent = false): Promise<void> {
  for (let i = 0; i < 100 && m.frame().includes(text) === absent; i++) await settle(30);
  if (absent) expect(m.frame()).not.toContain(text);
  else expect(m.frame(), m.frame()).toContain(text);
}

async function step(m: Mounted, key: string, next: string): Promise<void> {
  await m.press(key);
  await until(m, next);
}

/** From the app picker to the primary step (every step confirmed with Enter, targets preselected from the set-up). */
async function toPrimary(m: Mounted): Promise<void> {
  await until(m, 'demo');
  // The first mount attaches the key listeners after the first frame: repeat Enter until the app is taken.
  for (let i = 0; i < 20 && !m.frame().includes('Repository URL'); i++) await m.press(ENTER);
  await until(m, 'Repository URL');
  await step(m, ENTER, 'Cloud provider(s)');
  await step(m, ENTER, 'Sovereignty frameworks');
  await step(m, ENTER, 'Target region(s)');
  await step(m, ENTER, PRIMARY);
}

async function startRun(m: Mounted): Promise<void> {
  await step(m, ENTER, 'Esc cancel');
}

describe('#4623 LZ Catalog Review step before the run', () => {
  it('Enter on the primary step opens the Review; only its Enter starts the run; back and abort', async () => {
    const m = mount();
    await toPrimary(m);
    await step(m, ENTER, REVIEW); // keep: nothing written
    expect(children).toHaveLength(0);
    const f = flat(m.frame());
    expect(f).toContain('● Review');
    expect(f).toContain('Application demo');
    expect(f).toContain('Targets stackit:eu01, otc:eu-de');
    expect(f).toContain('Primary none selected');
    expect(f).toContain('Frameworks none (catalogue sovereignty only)');
    expect(f).toContain('LLM no LLM call (the catalogue fit is deterministic)');
    expect(f).toContain('Enter start the run ← back Esc abort');

    await step(m, LEFT, PRIMARY); // back to the step that opened the Review
    await step(m, ENTER, REVIEW);
    await step(m, ESC_CHAR, 'Abort the assessment?');
    expect(children).toHaveLength(0);
    await step(m, ESC_CHAR, REVIEW); // stay
    await startRun(m);
    expect(children).toHaveLength(1);
    expect(vi.mocked(cp.spawn).mock.calls[0]![1]).toEqual(expect.arrayContaining(['--type', 'landing-zone', '--lz-cat-targets', 'stackit:eu01,otc:eu-de']));
  });

  it('saving the primary and starting the run are separate; a cancelled run returns to the primary step', async () => {
    const m = mount();
    await toPrimary(m);
    const options = lzPrimaryOptions(['stackit:eu01', 'otc:eu-de'], readAppLzPrimaryState(ws, 'demo'));
    const idx = options.findIndex((o) => o.label.startsWith('Mark otc:eu-de'));
    expect(idx).toBeGreaterThan(0);
    for (let i = 0; i < idx; i++) await m.press(DOWN);
    await until(m, '❯ Mark otc:eu-de');
    await step(m, ENTER, REVIEW);
    expect(yml()).toContain('primary: otc:eu-de');
    expect(children).toHaveLength(0);
    expect(flat(m.frame())).toContain('Primary otc:eu-de');

    await startRun(m);
    expect(children).toHaveLength(1);
    await step(m, ESC_CHAR, 'Cancel the run?');
    await step(m, ENTER, PRIMARY); // the step that opened the Review, so Esc, Enter, Enter never starts a new run
    expect(h.kills).toEqual([children[0]!.pid]);
    await step(m, ENTER, REVIEW);
    expect(children).toHaveLength(1);
  });

  it('with an LLM connector configured, the Review names the connector check that runs before the run', async () => {
    writeFileSync(join(ws, '.swao.yml'), ['name: demo', 'providers:', '  llm:', '    connector: test-gateway', '    model: test-model', ''].join(NL));
    h.connectors.push({ id: 'test-gateway', name: 'Test gateway', credentialKey: undefined, envVar: undefined, baseUrl: 'http://127.0.0.1:9', protocol: 'openai', defaultModel: 'test-model' });
    const m = mount();
    await toPrimary(m);
    await step(m, ENTER, REVIEW);
    const f = flat(m.frame());
    expect(f).toContain('the connector check before it sends one short request');
    expect(f).toContain('a connector check sends one short request to test-gateway / test-model first');
    expect(children).toHaveLength(0);
  });

  it('the Review reads Enter with the guidance open: the run makes no LLM call (Design 126 section 7.8)', async () => {
    const m = mount();
    await toPrimary(m);
    await step(m, ENTER, REVIEW);
    await m.press(CTRL_G);
    for (let i = 0; i < 100 && !flat(m.frame()).includes('a connector check sends one short request before the run starts'); i++) await settle(30);
    expect(flat(m.frame())).toContain('framework gates without an LLM');
    expect(m.frame()).not.toContain('Start waits while the guidance is open');
    await startRun(m);
    expect(children).toHaveLength(1);
  });
});
