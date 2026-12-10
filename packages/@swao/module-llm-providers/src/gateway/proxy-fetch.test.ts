import { describe, it, expect, afterEach } from 'vitest';
import { createProxyAwareFetch } from './connector-fetch.js';
import { buildFetchDispatcher } from '../open-llm-provider.js';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { connect, type AddressInfo, type Socket } from 'node:net';

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe('proxy-aware research fetch (#3369)', () => {
  it('returns a callable fetch', () => {
    expect(typeof createProxyAwareFetch()).toBe('function');
  });

  it('buildFetchDispatcher yields a dispatcher when HTTPS_PROXY is set for an external host', () => {
    process.env['HTTPS_PROXY'] = 'http://proxy.example:3128';
    delete process.env['NO_PROXY'];
    expect(buildFetchDispatcher({ targetUrl: 'https://services.nvd.nist.gov/' })).toBeDefined();
  });

  it('buildFetchDispatcher bypasses the proxy for a NO_PROXY host', () => {
    process.env['HTTPS_PROXY'] = 'http://proxy.example:3128';
    process.env['NO_PROXY'] = '.corp.example';
    expect(buildFetchDispatcher({ targetUrl: 'https://gateway.corp.example/' })).toBeUndefined();
  });

  it('no proxy configured yields no dispatcher', () => {
    for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NODE_TLS_REJECT_UNAUTHORIZED']) delete process.env[k];
    expect(buildFetchDispatcher({ targetUrl: 'https://services.nvd.nist.gov/' })).toBeUndefined();
  });
});

// #3369: end to end through a mock forward proxy. The proxy accepts both an
// absolute-URI request and a CONNECT tunnel (undici may use either for an
// http:// target) and forwards to a local feed server, so the test needs no
// network and asserts which host the research request asked the proxy for.
describe('proxy-aware research fetch through a mock proxy (#3369)', () => {
  const PROXY_ENV = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy', 'NODE_TLS_REJECT_UNAUTHORIZED'];
  const servers: Server[] = [];
  const sockets: Socket[] = [];
  afterEach(async () => {
    for (const s of sockets.splice(0)) s.destroy();
    await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => { s.closeAllConnections?.(); s.close(() => r()); })));
  });

  async function listen(server: Server): Promise<number> {
    servers.push(server);
    server.on('connection', (s) => sockets.push(s));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    return (server.address() as AddressInfo).port;
  }

  async function setup(): Promise<{ feedPort: number; proxyPort: number; seen: string[] }> {
    const feedPort = await listen(createServer((_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"feed":"ok"}'); }));
    const seen: string[] = [];
    const proxy = createServer((req, res) => {
      seen.push(`GET ${new URL(req.url ?? '/').host}`);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"feed":"via-proxy"}');
    });
    proxy.on('connect', (req: IncomingMessage, client: Socket) => {
      seen.push(`CONNECT ${req.url ?? ''}`);
      const upstream = connect(feedPort, '127.0.0.1', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.pipe(client); client.pipe(upstream);
      });
      sockets.push(upstream);
      upstream.on('error', () => client.destroy());
      client.on('error', () => upstream.destroy());
    });
    const proxyPort = await listen(proxy);
    return { feedPort, proxyPort, seen };
  }

  function clearProxyEnv(): void { for (const k of PROXY_ENV) delete process.env[k]; }

  it('sends an external research request through HTTPS_PROXY', async () => {
    const { proxyPort, seen } = await setup();
    clearProxyEnv();
    process.env['HTTPS_PROXY'] = `http://127.0.0.1:${proxyPort}`;
    const resp = await createProxyAwareFetch()('http://feeds.research.example.test/api/feed.json');
    expect(resp.ok).toBe(true);
    await resp.text();
    expect(seen.length).toBe(1);
    expect(seen[0]).toMatch(/^(GET|CONNECT) feeds\.research\.example\.test(:80)?$/);
  });

  it('honours a lower-case https_proxy (the usual spelling on Linux)', async () => {
    const { proxyPort, seen } = await setup();
    clearProxyEnv();
    process.env['https_proxy'] = `http://127.0.0.1:${proxyPort}`;
    const resp = await createProxyAwareFetch()('http://feeds.research.example.test/api/feed.json');
    expect(resp.ok).toBe(true);
    await resp.text();
    expect(seen.length).toBe(1);
  });

  it('goes direct for a NO_PROXY host; the proxy sees nothing', async () => {
    const { feedPort, proxyPort, seen } = await setup();
    clearProxyEnv();
    process.env['HTTPS_PROXY'] = `http://127.0.0.1:${proxyPort}`;
    process.env['NO_PROXY'] = '127.0.0.1,.corp.example';
    const resp = await createProxyAwareFetch()(`http://127.0.0.1:${feedPort}/feed.json`);
    expect(await resp.text()).toBe('{"feed":"ok"}');
    expect(seen).toEqual([]);
  });
});
