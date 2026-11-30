// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  LLM providers module -- STACKIT AI Model Serving connector (#4552)
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4552: the bundled STACKIT AI Model Serving profile. Pins the documented
// endpoint shape (base URL .../v1, chat route /v1/chat/completions, list route
// GET /models under /v1, bearer token) and drives the profile against a local
// OpenAI-compatible server, so the request SWAO sends is the documented one.
// A live call against STACKIT needs a project token and is not part of CI.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { getConnector, listConnectors, resolveBundledConnectorsDir } from './connector-loader.js';
import { discoverModels, discoveryUrl } from './discovery.js';
import { openAiChatCompletionsUrl } from './connector-fetch.js';
import { createProviderFromConnector } from './resolve.js';

const ID = 'stackit-ai-model-serving';
const DOC_BASE = 'https://api.openai-compat.model-serving.eu01.onstackit.cloud';
const TOKEN_ENV = 'SWAO_STACKIT_AI_MODEL_SERVING_TOKEN';
const ENV_KEYS = [TOKEN_ENV, 'SWAO_LLM_DISCOVERY', 'HTTPS_PROXY', 'HTTP_PROXY', 'https_proxy', 'http_proxy', 'NO_PROXY', 'no_proxy', 'SWAO_LLM_ENV'];

function bundledFile(): string {
  const dir = resolveBundledConnectorsDir();
  if (!dir) throw new Error('bundled llm-gateway dir not found');
  return join(dir, `${ID}.yaml`);
}

describe('STACKIT AI Model Serving profile (#4552)', () => {
  const dir = resolveBundledConnectorsDir();
  const loaded = listConnectors(dir ? { overrideDir: dir } : {}).connectors.find((c) => c.file.connector.id === ID);

  it('loads as a bundled openai-chat connector with bearer auth and no key material', () => {
    expect(loaded).toBeDefined();
    const c = loaded!.file.connector;
    expect(c.protocol).toBe('openai-chat');
    expect(c.base_url).toBe(DOC_BASE);
    expect(c.auth).toMatchObject({ header: 'Authorization', scheme: 'bearer', env_var: TOKEN_ENV });
    expect(c.meta?.source).toBe('bundled');
    // Prices are contract-specific: no zero stub that would read as free.
    expect(c.cost_per_token).toBeUndefined();
  });

  it('resolves the documented chat and model-list routes', () => {
    const c = loaded!.file.connector;
    expect(openAiChatCompletionsUrl(c.base_url)).toBe(`${DOC_BASE}/v1/chat/completions`);
    expect(discoveryUrl(c)).toBe(`${DOC_BASE}/v1/models`);
  });

  it('carries the sourced sovereignty facts and cites the STACKIT docs', () => {
    const s = loaded!.file.connector.sovereignty;
    expect(s?.data_residency).toMatch(/^DE /);
    expect(s?.zero_retention).toBe('unknown'); // contractual property (Design 063), not a provider statement
    expect(s?.notes).toMatch(/30\s+days/);
    const text = readFileSync(bundledFile(), 'utf-8');
    expect(text).toContain('https://docs.stackit.cloud/products/data-and-ai/ai-model-serving/faq/');
    expect(text).toContain('https://docs.stackit.cloud/platform/regions/');
  });
});

describe('STACKIT AI Model Serving profile against an OpenAI-compatible server (#4552)', () => {
  let server: Server | undefined;
  let workspaceRoot: string;
  const saved: Record<string, string | undefined> = {};
  const seen: Array<{ method?: string; url?: string; auth?: string; body: string }> = [];
  // Built at runtime so no token-shaped literal is committed.
  const token = ['test', 'stackit', 'token'].join('-');

  beforeEach(() => {
    for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
    process.env[TOKEN_ENV] = token;
    workspaceRoot = mkdtempSync(join(tmpdir(), 'swao-stackit-'));
    seen.length = 0;
  });

  afterEach(async () => {
    if (server) { await new Promise<void>((r) => server!.close(() => r())); server = undefined; }
    rmSync(workspaceRoot, { recursive: true, force: true });
    for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });

  async function serveAndLoad() {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      let body = '';
      req.on('data', (c) => { body += String(c); });
      req.on('end', () => {
        seen.push({ method: req.method, url: req.url, auth: req.headers['authorization'], body });
        res.writeHead(200, { 'content-type': 'application/json' });
        if (req.url === '/v1/models') {
          res.end(JSON.stringify({ object: 'list', data: [{ id: 'openai/gpt-oss-120b', object: 'model' }] }));
        } else {
          res.end(JSON.stringify({ id: 'c1', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: 'pong' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
        }
      });
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
    const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const gw = join(workspaceRoot, 'wsp', 'inputs', 'llm-gateway');
    mkdirSync(gw, { recursive: true });
    writeFileSync(join(gw, `${ID}.yaml`), readFileSync(bundledFile(), 'utf-8').replace(DOC_BASE, local));
    const c = getConnector(ID, { workspaceRoot });
    if (!c) throw new Error('connector not loaded');
    return c;
  }

  it('lists models with GET /v1/models and the bearer token', async () => {
    const r = await discoverModels(await serveAndLoad());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.models.map((m) => m.id)).toContain('openai/gpt-oss-120b');
    expect(seen[0]).toMatchObject({ method: 'GET', url: '/v1/models', auth: `Bearer ${token}` });
  });

  it('sends a chat completion to POST /v1/chat/completions with the default model', async () => {
    const { provider } = createProviderFromConnector(await serveAndLoad(), {});
    expect(await provider.complete('ping')).toBe('pong');
    const call = seen.find((s) => s.url === '/v1/chat/completions');
    expect(call).toMatchObject({ method: 'POST', auth: `Bearer ${token}` });
    expect(JSON.parse(call!.body).model).toBe('openai/gpt-oss-120b');
  });
});
