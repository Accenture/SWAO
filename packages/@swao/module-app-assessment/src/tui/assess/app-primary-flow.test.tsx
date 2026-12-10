// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module, screen tests of the primary landing zone step and the run stop
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4621 (owner guided check 2026-12-05): the Application Assessment screen is
// rendered with a real temporary workspace; the assessment child process is
// mocked at child_process.spawn and the tree kill at @swao/core. Pins:
// set, change and clear of assessment.landing_zone.primary in one session
// with a cancelled run between the rounds (the owner's order), and that
// leaving the run stops the child: treeKillPid with its pid, an
// assess.app.cancelled event, and no output or pass event of the cancelled
// run afterwards (taskkill takes 2 to 3 s on Windows).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render as inkRender, type Instance } from 'ink';
import { EventEmitter } from 'events';
import * as cp from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatPassMarker } from '@swao/core';
import { lzPrimaryOptions, readAppLzPrimaryState } from './lz-primary-step.js';

const h = vi.hoisted(() => ({
  root: null as string | null,
  events: [] as Array<{ code: string; message: string; context?: Record<string, unknown> }>,
  kills: [] as number[],
}));

vi.mock('@swao/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@swao/core')>();
  return {
    ...original,
    findWorkspace: vi.fn(() => h.root),
    LicenseGuard: { load: vi.fn(() => ({ state: { tier: 'enterprise' as const, valid: true, assessmentCount: 0, firstRun: '2026-01-01', fingerprint: 'abc' } })) },
    // The real store reads the user profile; the screen only reads it at mount.
    CredentialStore: class { loadSync(): Record<string, string> { return {}; } set(): Promise<void> { return Promise.resolve(); } },
    logApp: vi.fn((_app: string, _level: string, code: string, message: string, opts?: { context?: Record<string, unknown> }) => {
      h.events.push({ code, message, ...(opts?.context ? { context: opts.context } : {}) });
    }),
    treeKillPid: vi.fn((pid: number) => { h.kills.push(pid); return Promise.resolve(); }),
    findInstalledChromium: vi.fn(() => 'chromium'),
  };
});
vi.mock('child_process', async (importOriginal) => {
  const original = await importOriginal<typeof import('child_process')>();
  return { ...original, spawn: vi.fn() };
});

import { AppAssessmentScreen } from './AppAssessmentScreen.js';

type FakeChild = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; kill: () => void; pid: number };
const children: FakeChild[] = [];
let nextPid = 4621;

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
const REVIEW = 'Start the Application Assessment';
const CTRL_G = String.fromCharCode(7);
/** The frame with its line breaks and indents folded, for wrapped rows. */
const flat = (t: string): string => t.split(NL).map((l) => l.replace(/[│]/g, ' ').trim()).join(' ').split(' ').filter(Boolean).join(' ');

interface Mounted { frame: () => string; press: (k: string) => Promise<void>; unmount: () => void }
const instances: Instance[] = [];
const settle = (ms = 80): Promise<void> => new Promise((r) => setTimeout(r, ms));

function mount(onBack: () => void = () => undefined): Mounted {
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
  const inst = inkRender(<AppAssessmentScreen onBack={onBack} version="1.7.2" scaffold={scaffold as never} />, {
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
const codes = (): string[] => h.events.map((e) => e.code);
const out = (...lines: string[]): Buffer => Buffer.from(lines.map((l) => l + NL).join(''));

beforeEach(() => {
  children.length = 0;
  h.events.length = 0;
  h.kills.length = 0;
  vi.mocked(cp.spawn).mockImplementation((() => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn(), pid: nextPid++ }) as FakeChild;
    children.push(child);
    return child;
  }) as unknown as typeof cp.spawn);
  ws = mkdtempSync(join(tmpdir(), 'swao-app-primary-'));
  tmp.push(ws);
  writeFileSync(join(ws, '.swao.yml'), 'name: demo' + NL);
  mkdirSync(join(ws, 'apps', 'demo'), { recursive: true });
  writeFileSync(join(ws, 'apps', 'demo', '.swao.yml'), [
    'app_id: demo',
    'assessment:',
    '  landing_zone:',
    '    # targets of the set-up',
    '    targets:',
    '      - stackit:eu01',
    '      - otc:eu-de',
    '',
  ].join(NL));
  h.root = ws;
});
afterEach(async () => {
  for (const i of instances.splice(0)) i.unmount();
  await settle(); // the effect cleanups of the unmount run after it
  h.root = null;
  for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Waits until the frame shows `text` (renders are asynchronous; the machine may be busy). */
async function until(m: Mounted, text: string, absent = false): Promise<void> {
  for (let i = 0; i < 100 && m.frame().includes(text) === absent; i++) await settle(30);
  if (absent) expect(m.frame()).not.toContain(text);
  else expect(m.frame()).toContain(text);
}

/** Presses a key and waits for the frame of the next step. */
async function step(m: Mounted, key: string, next: string): Promise<void> {
  await m.press(key);
  await until(m, next);
}

/** From the app picker to the provider step of Target LZ (every step confirmed with Enter). */
async function toProviders(m: Mounted): Promise<void> {
  await until(m, 'Manage apps');
  // The first mount attaches the key listeners after the first frame: repeat Enter until the app is taken.
  for (let i = 0; i < 20 && m.frame().includes('Manage apps'); i++) await m.press(ENTER);
  await until(m, 'Credentials for this app');
  await step(m, ENTER, 'Ingestion folder');
  await step(m, ENTER, 'No community frameworks');
  await step(m, ENTER, 'Select passes to run');
  await step(m, ENTER, 'Run options:');
  await step(m, ENTER, 'Cloud provider(s)');
}

/** Providers and regions (both preselected from the set-up targets) to the primary step. */
async function toPrimary(m: Mounted): Promise<void> {
  await step(m, ENTER, 'Target region(s)');
  await step(m, ENTER, 'Primary now:');
}

/** Moves the cursor to the option whose label starts with `label` (the option order of lz-primary-step.ts) and confirms it. */
async function choosePrimary(m: Mounted, label: string): Promise<void> {
  const options = lzPrimaryOptions(['stackit:eu01', 'otc:eu-de'], readAppLzPrimaryState(ws, 'demo'));
  const idx = options.findIndex((o) => o.label.startsWith(label));
  expect(idx, `option "${label}" in ${options.map((o) => o.label).join(' | ')}`).toBeGreaterThan(0);
  for (let i = 0; i < idx; i++) await m.press(DOWN);
  await until(m, `❯ ${label}`);
  await step(m, ENTER, REVIEW); // #4620: saving the primary opens the Review step, not the run
}

/** Enter on the Review step starts the run. */
async function startRun(m: Mounted): Promise<void> {
  await step(m, ENTER, 'Esc cancel');
}

/**
 * Esc on the run screen, then Enter on "Cancel the run?": back on the step that opened the Review,
 * the primary step here (owner decision 2026-12-06), so Esc, Enter, Enter never starts a new run.
 */
async function cancelRun(m: Mounted): Promise<void> {
  await step(m, ESC_CHAR, 'Cancel the run?');
  await step(m, ENTER, 'Primary now:');
}

describe('#4621 primary landing zone: set, change and clear in one session', () => {
  it('writes each choice, also after cancelled runs, and logs assess.lz.primary.saved', async () => {
    const m = mount();
    await toProviders(m);

    // Round 1: set. Saving does not start the run (#4620).
    await toPrimary(m);
    await choosePrimary(m, 'Mark stackit:eu01');
    expect(yml()).toContain('primary: stackit:eu01');
    expect(children).toHaveLength(0);
    await startRun(m);
    expect(children).toHaveLength(1);
    await cancelRun(m);

    // Round 2 (after a cancelled run): the cancel lands on the primary step, change.
    await until(m, 'Primary now: stackit:eu01');
    await choosePrimary(m, 'Mark otc:eu-de');
    expect(yml()).toContain('primary: otc:eu-de');
    await startRun(m);
    expect(children).toHaveLength(2);
    await cancelRun(m);

    // Round 3 (after a cancelled run): clear.
    await until(m, 'Primary now: otc:eu-de');
    await choosePrimary(m, 'Clear the primary landing zone (otc:eu-de)');
    expect(yml()).not.toContain('primary:');
    // Only the key goes; the targets and their comment stay.
    expect(yml()).toContain('# targets of the set-up');
    expect(yml()).toContain(['      - stackit:eu01', '      - otc:eu-de'].join(NL));

    const saved = h.events.filter((e) => e.code === 'assess.lz.primary.saved').map((e) => e.message);
    expect(saved).toEqual([
      'Primary landing zone set to stackit:eu01',
      'Primary landing zone set to otc:eu-de',
      'Primary landing zone cleared',
    ]);
    expect(h.kills).toEqual([children[0]!.pid, children[1]!.pid]);
  });
});

describe('#4621 leaving the run stops the child process', () => {
  const RUN = '2026-12-05T16:38:51.039Z';
  const marker = (kind: 'start' | 'done'): string => formatPassMarker(kind === 'start'
    ? { kind, num: '05', key: 'sbom', name: 'sbom_cve', pass_id: 'p05', run_id: RUN }
    : { kind, num: '05', key: 'sbom', name: 'sbom_cve', pass_id: 'p05', run_id: RUN, status: 'ok', duration_ms: 2080, signals: 2 });

  it('Esc and Enter kill the child tree; its late output and close change nothing', async () => {
    const m = mount();
    await toProviders(m);
    await toPrimary(m);
    await step(m, ENTER, REVIEW); // keep: nothing written
    await startRun(m);
    const child = children[0]!;
    child.stdout.emit('data', out('[info] Running Pass 01, inventory...'));
    await until(m, 'Running Pass 01');

    await cancelRun(m);
    expect(h.kills).toEqual([child.pid]);
    const cancelled = h.events.find((e) => e.code === 'assess.app.cancelled');
    expect(cancelled?.context).toMatchObject({ pid: child.pid });
    const afterCancel = h.events.length;

    // The child ends 2 to 3 s later (taskkill); what it writes until then is dropped.
    child.stdout.emit('data', out(marker('start'), '[info] Running Pass 05, sbom_cve...', marker('done')));
    child.stderr.emit('data', out('[error] Pass sbom failed: killed'));
    child.emit('close', 1);
    await settle();
    const late = h.events.slice(afterCancel).map((e) => e.code);
    expect(late).toEqual(['assess.app.complete']);
    expect(m.frame()).toContain('Primary now:');
    expect(m.frame()).not.toContain('Pass 05');

    // The next run starts on an empty output, not on the cancelled run's lines.
    await step(m, ENTER, REVIEW); // keep
    await startRun(m);
    expect(children).toHaveLength(2);
    expect(m.frame()).not.toContain('Running Pass 01');
    expect(m.frame()).not.toContain('sbom');
  });

  it('leaving the screen during the run kills the child tree', async () => {
    const m = mount();
    await toProviders(m);
    await toPrimary(m);
    await step(m, ENTER, REVIEW);
    await startRun(m);
    expect(children).toHaveLength(1);
    m.unmount();
    await settle();
    expect(h.kills).toEqual([children[0]!.pid]);
    expect(codes()).toContain('assess.app.cancelled');
  });

  it('a run that ended by itself is not killed when the screen moves on', async () => {
    const m = mount();
    await toProviders(m);
    await toPrimary(m);
    await step(m, ENTER, REVIEW);
    await startRun(m);
    children[0]!.emit('close', 1);
    await until(m, 'Esc cancel', true); // the failed-run finish screen
    m.unmount();
    await settle();
    expect(h.kills).toEqual([]);
    expect(codes()).not.toContain('assess.app.cancelled');
  });
});

describe('#4620 Review step before the run', () => {
  it('Enter on the primary step opens the Review; only its Enter starts the run; back and abort', async () => {
    const m = mount();
    await toProviders(m);
    await toPrimary(m);
    await step(m, ENTER, REVIEW); // keep
    expect(children).toHaveLength(0);
    const f = flat(m.frame());
    expect(f).toContain('● Review');
    expect(f).toContain('Application demo');
    expect(f).toContain('Targets stackit:eu01, otc:eu-de');
    expect(f).toContain('Primary none selected');
    expect(f).toContain('Estimated cost no estimate (no earlier run of this app with LLM calls)');
    // Owner decision 2026-12-06: the key hint says what Enter does on this step.
    expect(f).toContain('Enter start the run ← back Esc abort');

    await step(m, LEFT, 'Primary now:'); // back to the step that opened the Review
    await step(m, ENTER, REVIEW);
    await step(m, ESC_CHAR, 'Abort the assessment?');
    expect(children).toHaveLength(0);
    await step(m, ESC_CHAR, REVIEW); // stay
    await startRun(m);
    expect(children).toHaveLength(1);
  });

  it('Enter waits while the guidance box is open, with the reason shown (Design 126 section 7.8)', async () => {
    const m = mount();
    await toProviders(m);
    await toPrimary(m);
    await step(m, ENTER, REVIEW);
    await step(m, CTRL_G, 'Start waits while the guidance is open');
    await m.press(ENTER);
    await settle();
    expect(children).toHaveLength(0);
    expect(flat(m.frame())).toContain('Ctrl+G close guidance');
    await m.press(CTRL_G);
    await until(m, 'Start waits while the guidance is open', true);
    await startRun(m);
    expect(children).toHaveLength(1);
  });

  it('skipping the Target LZ step opens the Review without targets; back returns to the providers', async () => {
    const m = mount();
    await toProviders(m);
    for (let i = 0; i < 3; i++) await m.press(DOWN); // STACKIT, OTC, market scan, Skip this step
    await until(m, 'Skip this step   (Ctrl+G'); // the guidance box follows the cursor
    await step(m, ENTER, REVIEW);
    expect(flat(m.frame())).toContain('Targets none (no landing-zone fit in this run)');
    expect(flat(m.frame())).not.toContain('Primary none selected');
    await step(m, LEFT, 'Cloud provider(s)');
    expect(children).toHaveLength(0);
  });

  it('shows the measured cost of an earlier run of the app with the same model', async () => {
    writeFileSync(join(ws, '.swao.yml'), ['name: demo', 'providers:', '  llm:', '    type: anthropic', '    model: claude-sonnet-5-5', ''].join(NL));
    const run = join(ws, 'apps', 'demo', 'wsp', 'runs', '2026-11-27T08-05-11');
    mkdirSync(run, { recursive: true });
    writeFileSync(join(run, 'run-manifest.json'), JSON.stringify({
      llm: { provider: 'anthropic', model: 'claude-sonnet-5-5', total_cost_usd: 3.817 },
      pass_stats: [
        { pass: 'context_ingestion', llm_calls: 1, tokens_in: 32956, tokens_out: 15934, cost_usd: 0.338 },
        { pass: 'compliance_evaluation', llm_calls: 58, tokens_in: 803273, tokens_out: 212398, cost_usd: 3.7305 },
      ],
    }));
    const m = mount();
    await toProviders(m);
    await toPrimary(m);
    await step(m, ENTER, REVIEW);
    const f = flat(m.frame());
    expect(f).toContain('LLM anthropic / claude-sonnet-5-5');
    expect(f).toContain('about 4.069 USD, measured in run 2026-11-27T08-05-11 (59 LLM calls)');
  });
});
