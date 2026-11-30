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


// #4542: the Host and Origin guard of local HTTP servers (MCP over HTTP, publication editor),
// moved from @swao/module-mcp (#3464, Design 116 S-07, REQ-19) so the public editor can use it.

/**
 * #3464 (Design 116 S-07, REQ-19): normalises a `host[:port]` authority to
 * `hostname:port` (lower case, IPv6 in brackets, default port 80 for http and
 * 443 for https). Returns undefined for a malformed value.
 */
export function normaliseAuthority(authority: string, defaultPort = '80'): string | undefined {
  const a = authority.trim().toLowerCase();
  if (!a) return undefined;
  let hostname: string;
  let port: string;
  if (a.startsWith('[')) {
    const end = a.indexOf(']');
    if (end < 0) return undefined;
    hostname = a.slice(0, end + 1);
    const rest = a.slice(end + 1);
    if (rest === '') port = defaultPort;
    else if (rest.startsWith(':')) port = rest.slice(1);
    else return undefined;
  } else {
    const parts = a.split(':');
    if (parts.length > 2) return undefined;
    hostname = parts[0];
    port = parts.length === 2 ? parts[1] : defaultPort;
  }
  if (!hostname || !/^\d{1,5}$/.test(port)) return undefined;
  return `${hostname}:${Number(port)}`;
}

/** Formats an address for an allow-list entry (`[::1]` for IPv6). */
function authorityHost(address: string): string {
  return address.includes(':') && !address.startsWith('[') ? `[${address}]` : address;
}

/**
 * #3464: the Host / Origin allow-list for a bound port: `localhost`,
 * `127.0.0.1` and `[::1]`, whatever `--host` says (SWAO Chat uses localhost,
 * tests 127.0.0.1, Claude Code localhost), plus any extra bound address.
 */
export function buildHostAllowList(port: number, extraAddresses: ReadonlyArray<string> = []): Set<string> {
  const out = new Set<string>();
  for (const h of ['localhost', '127.0.0.1', '[::1]', ...extraAddresses.map(authorityHost)]) {
    const n = normaliseAuthority(`${h}:${port}`);
    if (n) out.add(n);
  }
  return out;
}

export type OriginCheck = { ok: true } | { ok: false; reason: string };

/**
 * #3464 (REQ-19): rejects a request whose Host header is missing or not in the
 * allow-list (DNS rebinding), or whose Origin header is present and names a
 * host and port outside the allow-list (a web page in the operator's browser).
 * Requests without Origin (native clients) pass.
 */
export function checkRequestOrigin(
  headers: { host?: string; origin?: string | string[] },
  allowList: ReadonlySet<string>,
): OriginCheck {
  const host = headers.host;
  if (!host) return { ok: false, reason: 'missing Host header' };
  const h = normaliseAuthority(host);
  if (!h || !allowList.has(h)) return { ok: false, reason: `Host ${JSON.stringify(host)} is not allowed` };
  const originHeader = headers.origin;
  if (originHeader === undefined) return { ok: true };
  const origin = Array.isArray(originHeader) ? originHeader.join(',') : originHeader;
  let url: URL;
  try { url = new URL(origin); } catch { return { ok: false, reason: `Origin ${JSON.stringify(origin)} is not allowed` }; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: `Origin ${JSON.stringify(origin)} is not allowed` };
  const o = normaliseAuthority(`${url.hostname}${url.port ? `:${url.port}` : ''}`, url.protocol === 'https:' ? '443' : '80');
  if (!o || !allowList.has(o)) return { ok: false, reason: `Origin ${JSON.stringify(origin)} is not allowed` };
  return { ok: true };
}
