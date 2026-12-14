// The builders the atlassian client-name tests share: the key file as the user leaves it, the sign-in forms (current bridge form,
// an inline name), and one server seeded at Global for both apps in a form an older version left. The names are synthetic.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { accountFile } from '../scripts/core/account.ts';
import { mcpRemotePackage } from '../scripts/entries/sign-in.ts';
import { CLIENT_NAME, SIGN_IN_CLIENT } from '../scripts/entries/constants.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { writeJson, readCursor, readMcpsList, readAccountDoc, serverOf } from './helpers.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { Answers } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

export const ATLASSIAN_V2 = 'https://mcp.atlassian.com/v2/mcp';
export const ATLASSIAN_V1 = 'https://mcp.atlassian.com/v1/mcp';
export const NAME = 'Ada Test';
export const KEY = CLIENT_NAME.keyName;
export const PIN = `${mcpRemotePackage(load()).name}@${mcpRemotePackage(load()).version}`;
export const globalRoot = (w: World) => path.join(w.home, '.alfred-tools');
export const globalList = (w: World) => path.join(globalRoot(w), 'mcps.json');
export const userCursor = (w: World) => path.join(w.home, '.cursor', 'mcp.json');
export const secretsOf = (w: World) => path.join(globalRoot(w), '.mcps-secrets');
export const bridgeOf = (root: string) => path.join(root, 'mcp-bridge.js');
export const userEntry = (w: World, name: string) => serverOf(readAccountDoc(accountFile(w.env)).mcpServers, name);
export const rest = (entry: ServerEntry) => ({ command: entry.command, args: entry.args, env: entry.env });
// npx runs through cmd /c on Windows, as every npx entry
export const launchOf = (args: string[]) => (process.platform === 'win32' ? { command: 'cmd', args: ['/c', 'npx', ...args] } : { command: 'npx', args });
const env = (root: string) => ({ npm_config_before: mcpRemotePackage(load()).cutoff, MCP_REMOTE_CONFIG_DIR: path.join(root, 'sign-in') });

// the key's line as the user left it: filled, or empty, or the file gone
export const fill = (w: World, value: string | null = NAME) => { if (value === null) fs.rmSync(secretsOf(w), { force: true }); else fs.writeFileSync(secretsOf(w), `${KEY}=${value}\n`); };
// the lines of the key file that name the key
export const nameLines = (w: World) => (fs.existsSync(secretsOf(w)) ? fs.readFileSync(secretsOf(w), 'utf8') : '').split('\n').filter((line) => line.startsWith(`${KEY}=`));
// the current form for atlassian: through the root's bridge, no name in the registration
export const bridged = (url: string, root: string): ServerEntry => ({ type: 'stdio', command: 'node', args: [bridgeOf(root), CLIENT_NAME.flag, KEY, '--', 'npx', '-y', PIN, url], env: env(root) });
// a sign-in holding its client inline, with the name given (an empty one too)
export const inline = (url: string, root: string, name: string): ServerEntry => ({ type: 'stdio', ...launchOf(['-y', PIN, url, SIGN_IN_CLIENT.flag, JSON.stringify({ client_name: name, client_uri: 'http://localhost', software_id: '', software_version: '' })]), env: env(root) });

export function install(w: World, answers: Answers): void
{
    const planned = plan(inventory.buildInventory({ project: w.project, env: w.env }), answers, { home: w.home, env: w.env });
    assert.deepStrictEqual(planned.errors, []);
    assert.strictEqual(apply(planned, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
}

// atlassian at Global for the apps given, then its registration, list entry and (for Cursor) its copy set to `entry`, and the name key
// as the user has it: filled, an empty line (''), or no file (null).
export function seedAtlassian(w: World, entry: ServerEntry, value: string | null = NAME, clients: string[] = ['claude', 'cursor']): void
{
    install(w, { clients, picks: { atlassian: { route: 'remote', scope: 'user', token: false } } });
    fill(w, value);
    cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', 'atlassian', JSON.stringify(entry), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    const list = readMcpsList(globalList(w));
    writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, entry } : server)) });
    if (!clients.includes('cursor')) return;
    const cursor = readCursor(userCursor(w));
    writeJson(userCursor(w), { ...cursor, mcpServers: { ...cursor.mcpServers, atlassian: entry } });
}
