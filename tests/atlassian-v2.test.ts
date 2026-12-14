// The atlassian-v2 upgrade row (0.13.2): an atlassian server on one of Atlassian's v1 endpoints moves to the catalog's v2
// URL - Claude Code's entry, the list and Cursor's copy, a list entry kept for Cursor alone, and an inherited one named
// with the folder to run update in. A shared sign-in moves to the current form on v2.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { accountFile } from '../scripts/core/account.ts';
import { mcpRemotePackage, signInMetadataOf } from '../scripts/entries/sign-in.ts';
import { SIGN_IN_CLIENT } from '../scripts/entries/constants.ts';
import { v1UrlOf } from '../scripts/fix/atlassian-v2.ts';
import { detect, noMachine } from './fix-helpers.ts';
import { makeCtx } from '../scripts/fix/fix.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { world, writeJson, readCursor, readMcpsList, readAccountDoc, serverOf, listedOf } from './helpers.ts';
import { run } from './update-helpers.ts';
import { ATLASSIAN_V1, ATLASSIAN_V2, bridged, fill, inline, nameLines, seedAtlassian, userEntry as userEntryOf } from './atlassian-name-helpers.ts';
import { nameBlockOf } from '../scripts/fix/constants.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { Answers } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const ROW = 'atlassian-v2';
const V1 = 'https://mcp.atlassian.com/v1/mcp';
const V2 = 'https://mcp.atlassian.com/v2/mcp';
const catalog = load();
const pin = `${mcpRemotePackage(catalog).name}@${mcpRemotePackage(catalog).version}`;
const globalRoot = (w: World) => path.join(w.home, '.alfred-tools');
const globalList = (w: World) => path.join(globalRoot(w), 'mcps.json');
const userCursor = (w: World) => path.join(w.home, '.cursor', 'mcp.json');
const userEntryOrNull = (w: World, name: string) => readAccountDoc(accountFile(w.env)).mcpServers?.[name] ?? null;
const userEntry = (w: World, name: string) => serverOf(readAccountDoc(accountFile(w.env)).mcpServers, name);
// npx runs through cmd /c on Windows, as every npx entry
const launchOf = (args: string[]) => (process.platform === 'win32' ? { command: 'cmd', args: ['/c', 'npx', ...args] } : { command: 'npx', args });
const current = (url: string, root: string): ServerEntry => ({ type: 'stdio', ...launchOf(['-y', pin, url, SIGN_IN_CLIENT.flag, signInMetadataOf(url)]), env: { npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: path.join(root, 'sign-in') } });
const unnamed = (url: string, root: string): ServerEntry => ({ type: 'stdio', ...launchOf(['-y', pin, url]), env: { npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: root } });
const rest = (entry: ServerEntry) => ({ type: entry.type, url: entry.url, command: entry.command, args: entry.args, env: entry.env });

function install(w: World, answers: Answers)
{
    const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), answers, { home: w.home, env: w.env });
    assert.deepStrictEqual(p.errors, []);
    assert.strictEqual(apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
}

// atlassian at Global for the apps given, then its registration, list entry and (for Cursor) its copy set to `entry`.
function seed(w: World, entry: ServerEntry, clients: string[] = ['claude', 'cursor']): void
{
    install(w, { clients, picks: { atlassian: { route: 'remote', scope: 'user', token: false } } });
    cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', 'atlassian', JSON.stringify(entry), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    const list = readMcpsList(globalList(w));
    writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, entry } : server)) });
    if (!clients.includes('cursor')) return;
    const cursor = readCursor(userCursor(w));
    writeJson(userCursor(w), { ...cursor, mcpServers: { ...cursor.mcpServers, atlassian: entry } });
}

test('v1UrlOf reads the v1 endpoints in each form, and nothing else', () => {
    assert.strictEqual(v1UrlOf({ type: 'http', url: V1 }), V1);
    assert.strictEqual(v1UrlOf({ type: 'http', url: 'https://mcp.atlassian.com/v1/mcp/authv2' }), 'https://mcp.atlassian.com/v1/mcp/authv2');
    assert.strictEqual(v1UrlOf({ type: 'sse', url: 'https://mcp.atlassian.com/v1/sse' }), 'https://mcp.atlassian.com/v1/sse');
    assert.strictEqual(v1UrlOf(current(V1, '/r')), V1);
    assert.strictEqual(v1UrlOf({ type: 'http', url: V2 }), null);
    assert.strictEqual(v1UrlOf({ type: 'http', url: 'https://example.com/v1/mcp' }), null);
});

test('update moves a Claude Code-only v1 entry to v2, and a second run finds nothing', async () =>
{
    const w = world();
    try
    {
        seed(w, { type: 'http', url: V1 }, ['claude']);
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +atlassian-v2: it uses Atlassian's v1 endpoint https:\/\/mcp\.atlassian\.com\/v1\/mcp/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(userEntry(w, 'atlassian').url, V2);
        assert.strictEqual(listedOf(readMcpsList(globalList(w)), 'atlassian').entry.url, V2, 'the list');
        const again = await run(w, ['--check', '--no-refresh']);
        assert.ok(!again.text.includes(`${ROW}:`), 'a second run finds nothing');
    }
    finally { w.clean(); }
});

test('update moves a shared sign-in on v1 to the bridge form on v2 in Claude Code, the list and Cursor, where the name is in .mcps-secrets', async () =>
{
    const w = world();
    try
    {
        seed(w, current(V1, globalRoot(w)));
        fill(w);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(bridged(V2, globalRoot(w)));
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), want, 'Claude Code');
        assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
    }
    finally { w.clean(); }
});

test('a 0.12 sign-in on v1 takes both moves in one run: the bridge form with the name in .mcps-secrets, and on v2', async () =>
{
    const w = world();
    try
    {
        seed(w, unnamed(V1, globalRoot(w)));
        fs.writeFileSync(path.join(globalRoot(w), '.mcps-secrets'), 'ATLASSIAN_CLIENT_NAME=Ada Test\n');
        const applied = await run(w, ['--apply', `upgrade:sign-in-name:atlassian~user,upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = { type: 'stdio', command: 'node', args: [path.join(globalRoot(w), 'mcp-bridge.js'), '--client-name', 'ATLASSIAN_CLIENT_NAME', '--', 'npx', '-y', pin, V2], env: { npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: path.join(globalRoot(w), 'sign-in') } };
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), { ...want, url: undefined });
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), { ...want, url: undefined }, 'Cursor');
    }
    finally { w.clean(); }
});

test('atlassian-v2 alone keeps a v1 sign-in that holds its name inline in its own form, so it keeps starting until sign-in-name moves it', async () =>
{
    const w = world();
    try
    {
        const inline: ServerEntry = { ...current(V1, globalRoot(w)), args: ['-y', pin, V1, SIGN_IN_CLIENT.flag, '{"client_name":"Grace Test","client_uri":"http://localhost","software_id":"","software_version":""}'] };
        seed(w, process.platform === 'win32' ? { ...inline, command: 'cmd', args: ['/c', 'npx', ...(inline.args ?? [])] } : inline);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const e = userEntry(w, 'atlassian');
        assert.ok(e.args?.includes(V2) && !e.args?.includes(V1), JSON.stringify(e.args));
        assert.ok(e.args?.some((a) => a.includes('Grace Test')), 'its own name still starts it');
        assert.notStrictEqual(e.command, 'node', 'not moved onto a bridge with no name behind it');
    }
    finally { w.clean(); }
});

test('atlassian-v2 leaves a v2 entry and another server alone', async () =>
{
    const w = world();
    try
    {
        install(w, { clients: ['claude', 'cursor'], picks: { atlassian: { route: 'remote', scope: 'user', token: false }, sentry: { route: 'remote', scope: 'user', token: false } } });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.ok(!check.text.includes(`${ROW}:`), check.text);
    }
    finally { w.clean(); }
});

test('atlassian-v2 moves a v1 list entry kept for Cursor alone: the list and Cursor\'s copy, no Claude Code registration', async () =>
{
    const w = world();
    try
    {
        seed(w, current(V1, globalRoot(w)));
        fill(w);
        cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
        const list = readMcpsList(globalList(w));
        writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, clients: ['cursor'] } : server)) });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +atlassian-v2: kept for Cursor alone, it uses Atlassian's v1 endpoint/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(bridged(V2, globalRoot(w)));
        assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        assert.ok(!userEntryOrNull(w, 'atlassian'), 'no Claude Code registration is added');
    }
    finally { w.clean(); }
});

test('atlassian-v2 names an inherited v1 server and the folder to run update in', () =>
{
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: { type: 'http', url: V1 } } });
        const child = path.join(w.project, 'C');
        fs.mkdirSync(child);
        const found = detect(makeCtx({ inventory: inventory.buildInventory({ project: child, env: w.env }), env: w.env, machine: noMachine() }), ROW).found;
        assert.deepStrictEqual(found.map((f) => [f.name, f.scope, f.blocked]), [['atlassian', 'inherited', 'run /alfred-tools:update in ..']]);
    }
    finally { w.clean(); }
});

for (const [what, name] of [['an empty client name', ''], ['the name \'Claude Code\'', 'Claude Code'], ['mcp-remote\'s own \'MCP CLI Proxy\'', 'MCP CLI Proxy']] as const)
{
    test(`atlassian-v2 holds a v1 sign-in with ${what} inline while the name key has no value: v2 refuses it, so the finding is blocked and nothing is written`, async () =>
    {
        const w = world();
        try
        {
            const old = inline(ATLASSIAN_V1, globalRoot(w), name);
            seedAtlassian(w, old, '');
            const check = await run(w, ['--check', '--no-refresh']);
            assert.match(check.text, new RegExp(`atlassian \\(user\\): it uses Atlassian's v1 endpoint.*not applied here: ${nameBlockOf(path.join(globalRoot(w), '.mcps-secrets')).replace(/[.*+?^${}()|[\]\\<>]/g, '\\$&')}`));
            const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
            assert.notStrictEqual(applied.code, 0, 'a blocked finding is no offer');
            assert.deepStrictEqual(rest(userEntryOf(w, 'atlassian')), rest(old), 'the entry is as it was');
        }
        finally { w.clean(); }
    });
}

test('atlassian-v2 moves a v1 sign-in with an empty inline name to the bridge form on v2 once the name is in .mcps-secrets', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, inline(ATLASSIAN_V1, globalRoot(w), ''), '');
        fill(w);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(bridged(ATLASSIAN_V2, globalRoot(w)));
        assert.deepStrictEqual(rest(userEntryOf(w, 'atlassian')), want, 'Claude Code');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        assert.ok(fs.existsSync(path.join(globalRoot(w), 'mcp-bridge.js')), 'the bridge it names is there');
        assert.strictEqual(nameLines(w).length, 1);
    }
    finally { w.clean(); }
});

test('atlassian-v2 moves a v1 list entry kept for Cursor alone with an empty inline name to the bridge form on v2 and writes the bridge, once the name is filled', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, inline(ATLASSIAN_V1, globalRoot(w), ''), '');
        cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
        const list = readMcpsList(globalList(w));
        writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, clients: ['cursor'] } : server)) });
        fs.rmSync(path.join(globalRoot(w), 'mcp-bridge.js'), { force: true });
        const waiting = await run(w, ['--check', '--no-refresh']);
        assert.match(waiting.text, /atlassian \(user\): kept for Cursor alone, it uses Atlassian's v1 endpoint.*not applied here: write your name as ATLASSIAN_CLIENT_NAME=<name> in /);
        fill(w);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(bridged(ATLASSIAN_V2, globalRoot(w)));
        assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        assert.ok(fs.existsSync(path.join(globalRoot(w), 'mcp-bridge.js')), 'the bridge Cursor will run is written');
    }
    finally { w.clean(); }
});
