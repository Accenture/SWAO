// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4549: Pass 06 covers more twelve factors. TF-02 / TF-03 read Dockerfiles,
// Helm charts and Kubernetes manifests anywhere in the source (not only
// Compose and root-level k8s/ or helm/), and TF-06 (VII Port binding), TF-07
// (XII Admin processes) and TF-08 (V Build, release, run) are new.
// Synthetic fixtures only.

import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { tmpdir } from 'os';
import type { PassContext, Signal } from '@swao/core';
import { runTfPass, isDockerHubImage } from './pass-06-tf.js';

const roots: string[] = [];
afterEach(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }); });

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'swao-tf4549-'));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content, 'utf-8');
  }
  return root;
}

interface Run {
  sig: (id: string) => Signal;
  ids: string[];
  /** Factor status by exact Roman numeral key ("VII", not a prefix match). */
  factor: (key: string) => string | undefined;
  factorCount: number;
}

async function run(files: Record<string, string>): Promise<Run> {
  const sourcePath = tree(files);
  const r = await runTfPass({ sourcePath, workspacePath: sourcePath, appId: 'tf', iter: 1, assessedAt: '2026-11-27' } as PassContext);
  const factors = (r.assessment as { factor_scores: Array<{ factor: string; status: string }> }).factor_scores;
  return {
    sig: (id) => r.signals.find((s) => s.id === id)!,
    ids: r.signals.map((s) => s.id),
    factor: (key) => factors.find((f) => f.factor.split(' ')[0] === key)?.status,
    factorCount: factors.length,
  };
}

const DOCKERFILE = [
  'FROM node:20-alpine AS build',
  'WORKDIR /app',
  'COPY . .',
  'RUN npm ci && npm run build',
  'FROM build',
  'EXPOSE 8080',
  'CMD ["node", "dist/index.js"]',
].join('\n');

const JOB = [
  'apiVersion: batch/v1',
  'kind: Job',
  'metadata:',
  '  name: db-migrate',
  'spec:',
  '  template:',
  '    spec:',
  '      containers:',
  '        - name: migrate',
  '          image: "{{ .Values.image.repository }}"',
].join('\n');

const CI = 'name: ci\non: [push]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: docker build -t app .\n';

const FIXTURE: Record<string, string> = {
  'Dockerfile': DOCKERFILE,
  'examples/helm/x/Chart.yaml': 'apiVersion: v2\nname: x\nversion: 0.1.0\n',
  'examples/helm/x/templates/job.yaml': JOB,
  '.github/workflows/ci.yml': CI,
};

describe('#4549: Dockerfile + nested Helm chart with a Job + GitHub workflow', () => {
  it('TF-02 (II) uses the Dockerfile instead of "No Docker Compose found"', async () => {
    const r = await run(FIXTURE);
    const tf02 = r.sig('TF-02');
    expect(tf02.derivation).not.toContain('No Docker Compose found');
    expect(tf02.derivation).toContain('node:20-alpine (Dockerfile:1)');
    expect(tf02.evidence).toEqual(['Dockerfile:1']);
    // node:20-alpine has no registry host: public Docker Hub, partial.
    expect(r.factor('II')).toBe('partial');
    expect(tf02.severity).toBe('medium');
  });

  it('TF-03 (VIII) sees the nested chart (was "unknown"); a Job only is partial', async () => {
    const r = await run(FIXTURE);
    const tf03 = r.sig('TF-03');
    expect(r.factor('VIII')).toBe('partial');
    expect(tf03.evidence).toEqual(expect.arrayContaining(['examples/helm/x/Chart.yaml', 'examples/helm/x/templates/job.yaml:2']));
    expect(tf03.derivation).not.toContain('Cannot assess Factor VIII');
  });

  it('TF-06 (VII Port binding) from the Dockerfile EXPOSE', async () => {
    const r = await run(FIXTURE);
    expect(r.factor('VII')).toBe('pass');
    expect(r.sig('TF-06').evidence).toEqual(['Dockerfile:6']);
    expect(r.sig('TF-06').derivation).toContain('EXPOSE 8080 (Dockerfile:6)');
  });

  it('TF-07 (XII Admin processes) from the Kubernetes Job', async () => {
    const r = await run(FIXTURE);
    expect(r.factor('XII')).toBe('pass');
    expect(r.sig('TF-07').evidence).toEqual(['examples/helm/x/templates/job.yaml:2']);
    expect(r.sig('TF-07').derivation).toContain('Kubernetes Job');
  });

  it('TF-08 (V Build, release, run) from the Dockerfile plus the CI workflow', async () => {
    const r = await run(FIXTURE);
    expect(r.factor('V')).toBe('pass');
    expect(r.sig('TF-08').evidence).toEqual(['Dockerfile:1', '.github/workflows/ci.yml:8']);
    expect(r.sig('TF-08').derivation).toContain('CI pipeline builds a container image');
  });

  it('signal IDs stay TF-01..TF-05 with the new ones appended, eight factors', async () => {
    const r = await run(FIXTURE);
    expect(r.ids.slice(0, 8)).toEqual(['TF-01', 'TF-02', 'TF-03', 'TF-04', 'TF-05', 'TF-06', 'TF-07', 'TF-08']);
    expect(r.factorCount).toBe(8);
  });
});

describe('#4549: evidence widening keeps the old verdicts', () => {
  it('a Deployment with an HPA anywhere in the tree is a VIII pass with file:line', async () => {
    const r = await run({
      'deploy/k8s/app/deployment.yaml': 'apiVersion: apps/v1\nkind: Deployment\nspec:\n  replicas: 3\n',
      'deploy/k8s/app/hpa.yaml': 'apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\n',
    });
    expect(r.factor('VIII')).toBe('pass');
    expect(r.sig('TF-03').evidence).toEqual(expect.arrayContaining(['deploy/k8s/app/hpa.yaml:2', 'deploy/k8s/app/deployment.yaml:4', 'deploy/k8s/app/deployment.yaml:2']));
  });

  it('Compose without Kubernetes is still a VIII fail (high), II from Compose unchanged', async () => {
    const r = await run({ 'docker-compose.yml': 'services:\n  db:\n    image: postgres:16\n', 'Dockerfile': DOCKERFILE });
    expect(r.factor('VIII')).toBe('fail');
    expect(r.sig('TF-03').severity).toBe('high');
    expect(r.sig('TF-02').derivation).toBe('Docker Compose references public docker.io images. For sovereign deployment, images must be mirrored to a sovereign container registry. Factor II partially satisfied.');
  });

  it('a Dockerfile from a private registry is a II pass', async () => {
    const r = await run({ 'svc/Dockerfile': 'FROM registry.example.eu/base/node:20\nEXPOSE 3000\n' });
    expect(r.factor('II')).toBe('pass');
    expect(r.sig('TF-02').evidence).toEqual(['svc/Dockerfile:1']);
    // Dockerfile without CI: V partial.
    expect(r.factor('V')).toBe('partial');
  });

  it('an empty tree leaves II, VII, VIII, XII and V unknown (no false fail)', async () => {
    const r = await run({ 'README.md': '# app\n' });
    for (const k of ['II', 'VII', 'VIII', 'XII', 'V']) expect(r.factor(k)).toBe('unknown');
    expect(r.sig('TF-06').evidence).toEqual([]);
  });

  it('VII from a listen port read from the environment, XII from a migrate script', async () => {
    const r = await run({
      'package.json': JSON.stringify({ name: 'api', scripts: { start: 'node .', 'db:migrate': 'prisma migrate deploy' } }, null, 2),
      'src/server.ts': 'import express from "express";\nconst app = express();\napp.listen(Number(process.env.PORT ?? 3000));\n',
    });
    expect(r.factor('VII')).toBe('pass');
    expect(r.sig('TF-06').evidence).toEqual(['src/server.ts:3']);
    expect(r.factor('XII')).toBe('pass');
    expect(r.sig('TF-07').evidence).toEqual(['package.json:5']);
  });

  it('isDockerHubImage: bare names and docker.io are Docker Hub, a registry host is not', () => {
    expect(isDockerHubImage('node:20')).toBe(true);
    expect(isDockerHubImage('library/postgres')).toBe(true);
    expect(isDockerHubImage('docker.io/library/nginx')).toBe(true);
    expect(isDockerHubImage('registry.example.eu/base/node:20')).toBe(false);
    expect(isDockerHubImage('localhost:5000/app')).toBe(false);
  });
});
