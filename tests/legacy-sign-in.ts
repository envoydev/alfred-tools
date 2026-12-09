// The shared sign-in form alfred-tools 0.5.0-0.12.x wrote for a keyless OAuth server set up for both apps: mcp-remote at
// the catalog's pin, its sign-in kept in the root (MCP_REMOTE_CONFIG_DIR). 0.13.0 writes it no more; the tests seed it to
// show what reads it and what moves it (sign-in-direct).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { mcpRemotePackage } from '../scripts/entries/sign-in.ts';
import { writeJson, readCursor, readMcpsList } from './helpers.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { Catalog } from '../scripts/catalog/types.ts';
import type { World } from './types.ts';

export const OAUTH_URL = { atlassian: 'https://mcp.atlassian.com/v2/mcp', sentry: 'https://mcp.sentry.dev/mcp' } as const;
export const globalRoot = (w: World): string => path.join(w.home, '.alfred-tools');

export function signInFormOf(url: string, root: string, catalog: Catalog, context: { platform?: string | undefined }): ServerEntry
{
    const packageSpec = mcpRemotePackage(catalog);
    const args = ['-y', `${packageSpec.name}@${packageSpec.version}`, url];
    const launch = context.platform === 'win32' ? { command: 'cmd', args: ['/c', 'npx', ...args] } : { command: 'npx', args };
    return { type: 'stdio', ...launch, env: { npm_config_before: packageSpec.cutoff, MCP_REMOTE_CONFIG_DIR: root } };
}

// The state 0.12.x left for a keyless server set up for both apps at Global: the mcp-remote form in the account file, the
// list and Cursor's file, and its sign-in folder in the global root. -> the form seeded
export function seedShared(w: World, name: keyof typeof OAUTH_URL): ServerEntry
{
    const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), { clients: ['claude', 'cursor'], picks: { [name]: { route: 'remote', scope: 'user', token: false } } }, { home: w.home, env: w.env });
    assert.deepStrictEqual(p.errors, []);
    assert.strictEqual(apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
    const shared = signInFormOf(OAUTH_URL[name], globalRoot(w), load(), { platform: process.platform });
    cli.runClaude(['mcp', 'remove', name, '-s', 'user'], { cwd: w.project, env: w.env });
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', name, JSON.stringify(shared), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    const listFile = path.join(globalRoot(w), 'mcps.json');
    const list = readMcpsList(listFile);
    writeJson(listFile, { ...list, servers: list.servers.map((server) => (server.name === name ? { ...server, entry: shared } : server)) });
    const cursorFile = path.join(w.home, '.cursor', 'mcp.json');
    const cursor = readCursor(cursorFile);
    writeJson(cursorFile, { ...cursor, mcpServers: { ...cursor.mcpServers, [name]: shared } });
    fs.mkdirSync(path.join(globalRoot(w), 'mcp-remote-v1'), { recursive: true });
    return shared;
}
