// A stub HTTP MCP server on 127.0.0.1, in the calling process: it answers initialize and tools/list, and records per
// request the path, the JSON-RPC method and whether the `Authorization` header equals the expected value - never the
// value itself. Used by the matrix's hosted cases, tests/probes/headers-helper.ts and tests/fake-oauth-http.ts.
import http from 'node:http';
import { execFile } from 'node:child_process';
import * as catalogLib from '../scripts/catalog/catalog.ts';
import type { Env } from '../scripts/core/types.ts';
import type { Catalog, CatalogRow } from '../scripts/catalog/types.ts';

// one request the stub saw
export interface Seen
{
    path: string | undefined;
    rpc: string | null;
    auth: 'none' | 'expected' | 'other';
}
export interface Stub
{
    server: http.Server;
    port: number;
    seen: Seen[];
    close: () => Promise<void>;
}
// the part of a JSON-RPC message a stub reads
export interface RpcMessage
{
    method?: string;
    id?: unknown;
    params?: { protocolVersion?: string };
}

// A stub MCP endpoint's answer to one JSON-RPC message, as the server `name` that holds `tools`: 202 and no body to a
// notification, else the result of initialize or tools/list, and an empty result to any other method.
export function answerRpc(res: http.ServerResponse, message: RpcMessage, name: string, tools: unknown[]): void
{
    if (message.method && message.id === undefined) { res.writeHead(202); res.end(); return; }
    let result: Record<string, unknown> = {};
    if (message.method === 'initialize') result = { protocolVersion: (message.params && message.params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name, version: '0.0.1' } };
    if (message.method === 'tools/list') result = { tools };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
}

// `expected`: the whole header value a request must carry to count as 'expected'. `status`: 401 answers every POST with 401 and
// `WWW-Authenticate: Bearer` (a key the server refused), 403 with 403 (gitlab's answer to a legacy token), any other
// status with that status.
export function stub({ expected, status = null }: { expected: string | undefined; status?: number | null }): Promise<Stub>
{
    const seen: Seen[] = [];
    const server = http.createServer((req, res) =>
    {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', (): void | http.ServerResponse =>
        {
            let message: RpcMessage = {};
            try { message = JSON.parse(body); }
            catch { /* not JSON */ }
            const authorization = req.headers.authorization;
            seen.push({ path: req.url, rpc: message.method || null, auth: authorization === undefined ? 'none' : authorization === expected ? 'expected' : 'other' });
            if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
            if (status) { res.writeHead(status, status === 401 ? { 'www-authenticate': 'Bearer' } : {}); return res.end(); }
            answerRpc(res, message, 'probe', []);
        });
    });
    return new Promise((resolve, reject) => server.listen(0, '127.0.0.1', () =>
    {
        const address = server.address();
        if (address === null || typeof address === 'string') { reject(new Error('the stub has no port')); return; }
        resolve({ server, port: address.port, seen, close: () => new Promise<void>((done) => server.close(() => done())) });
    }));
}

// `claude` without blocking this process, so the stub can answer while it runs
export function claude(cwd: string, argv: string[], env: Env, timeout = 90000): Promise<{ status: number; out: string }>
{
    return new Promise((resolve) =>
    {
        execFile('claude', argv, { cwd, env, encoding: 'utf8', timeout }, (err, stdout, stderr) =>
            resolve({ status: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: `${stdout || ''}${stderr || ''}` }));
    });
}

// What the stub saw on the last initialize of one `claude mcp get <name>` in `cwd` - the connection the server keeps:
// 'expected', 'other', 'none' or 'no request'. The first get in a fresh world was seen to connect twice, first without
// the helper's header and then with it, the second followed by tools/list (2.1.322, 2026-11-10); `inits` lists each.
export async function authOnGet(s: Stub, cwd: string, name: string, env: Env)
{
    const seenBefore = s.seen.length;
    const res = await claude(cwd, ['mcp', 'get', name], env);
    const inits = s.seen.slice(seenBefore).filter((x) => x.rpc === 'initialize').map((x) => x.auth);
    return { auth: inits.length ? inits[inits.length - 1] : 'no request', inits, status: (res.out.split('\n').find((l) => /Status:/.test(l)) || '').trim(), exit: res.status };
}

// A copy of the catalog, `edit` applied to its raw rows
export function catalogWith(edit: (raw: Catalog) => void): Catalog
{
    const catalog = catalogLib.load();
    const raw = JSON.parse(JSON.stringify({ ...catalog, reserved: [...catalog.reserved], byId: undefined }));
    edit(raw);
    return { ...raw, reserved: new Set(raw.reserved), byId: new Map(raw.tools.map((r: CatalogRow) => [r.id, r])) };
}

// The catalog with github's hosted route pointed at a stub: its URL and the fingerprint the inventory matches it by
export const stubCatalog = (port: number) => catalogWith((raw) =>
{
    const remote = raw.tools.find((r) => r.id === 'github')?.routes.remote;
    if (!remote) throw new Error('github has no remote route');
    remote.url = `http://127.0.0.1:${port}/mcp/`;
    remote.fingerprints = [{ host: '127.0.0.1', pathPrefix: '/mcp' }];
});

// The catalog with sentry's bridge route pointed at a stub (0.4.0): its URL template - http on 127.0.0.1, which
// mcp-bridge.js and mcp-remote take - and the fingerprint the inventory matches it by
export const stubBridgeCatalog = (port: number) => catalogWith((raw) =>
{
    const bridge = raw.tools.find((r) => r.id === 'sentry')?.routes.bridge;
    if (!bridge) throw new Error('sentry has no bridge route');
    bridge.url = `http://127.0.0.1:${port}/mcp/{SENTRY_ORG}/{SENTRY_PROJECT?}`;
    bridge.fingerprints = [{ bridge: `127.0.0.1:${port}/mcp/` }];
});

