// The sign-in-direct upgrade row (0.13.0): a keyless OAuth server that 0.5.0-0.12.x set up for both apps ran mcp-remote
// in front of it, with its sign-in kept in the root. mcp-remote signed in as its own OAuth client, whose name the service
// showed beside the user's. update moves Claude Code's registration, the list entry and Cursor's copy back to plain http,
// and each app signs in on its own.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { accountFile } from '../scripts/core/account.ts';
import { signInParts } from '../scripts/entries/sign-in.ts';
import { OAUTH_URL, globalRoot, seedShared, signInFormOf } from './legacy-sign-in.ts';
import { detect, noMachine } from './fix-helpers.ts';
import { makeCtx } from '../scripts/fix/fix.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { world, writeJson, readCursor, readMcpsList, readAccountDoc, serverOf, listedOf } from './helpers.ts';
import { run } from './update-helpers.ts';
import type { Answers } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const ROW = 'sign-in-direct';
const catalog = load();
const userEntryOrNull = (w: World, name: string) => readAccountDoc(accountFile(w.env)).mcpServers?.[name] ?? null;
const fixCtxOf = (w: World) => makeCtx({ inventory: inventory.buildInventory({ project: w.project, env: w.env }), env: w.env, machine: noMachine() });
const globalList = (w: World) => path.join(globalRoot(w), 'mcps.json');
const userCursor = (w: World) => path.join(w.home, '.cursor', 'mcp.json');
const userEntry = (w: World, name: string) => serverOf(readAccountDoc(accountFile(w.env)).mcpServers, name);

function install(w: World, answers: Answers)
{
    const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), answers, { home: w.home, env: w.env });
    assert.deepStrictEqual(p.errors, []);
    assert.strictEqual(apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
}

test('update offers sign-in-direct for a 0.12 shared sign-in and moves Claude Code, the list and Cursor to plain http', async () =>
{
    const w = world();
    try
    {
        seedShared(w, 'atlassian');
        assert.ok(signInParts(userEntry(w, 'atlassian')), 'seeded in the 0.12 form');
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +sign-in-direct: mcp-remote in front of it signs in as its own OAuth client/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const http = { type: 'http', url: OAUTH_URL.atlassian };
        assert.deepStrictEqual(userEntry(w, 'atlassian'), http, 'Claude Code');
        assert.deepStrictEqual(listedOf(readMcpsList(globalList(w)), 'atlassian').entry, http, 'the list');
        assert.deepStrictEqual(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian'), http, 'Cursor');
        assert.ok(fs.existsSync(path.join(globalRoot(w), 'mcp-remote-v1')), 'the old sign-in folder is the user\'s: left');
        const again = await run(w, ['--check', '--no-refresh']);
        assert.ok(!again.text.includes(`${ROW}:`), 'a second run finds nothing');
    }
    finally { w.clean(); }
});

test('sign-in-direct leaves an http entry, a keyed bridge and a hand-made mcp-remote entry alone', async () =>
{
    const w = world();
    try
    {
        install(w, { clients: ['claude', 'cursor'], picks: { atlassian: { route: 'remote', scope: 'user', token: false } } });
        assert.strictEqual(cli.runClaude(['mcp', 'add-json', 'mine', JSON.stringify({ command: 'npx', args: ['-y', 'mcp-remote@0.16.0', OAUTH_URL.sentry] }), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
        const check = await run(w, ['--check', '--no-refresh']);
        assert.ok(!check.text.includes(`${ROW}:`), check.text);
    }
    finally { w.clean(); }
});

test('sign-in-direct moves a list entry kept for Cursor alone: the list and Cursor\'s copy become plain http', async () =>
{
    const w = world();
    try
    {
        seedShared(w, 'atlassian');
        cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
        const list = readMcpsList(globalList(w));
        writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, clients: ['cursor'] } : server)) });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +sign-in-direct: kept for Cursor alone, mcp-remote in front of it/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const http = { type: 'http', url: OAUTH_URL.atlassian };
        assert.deepStrictEqual(listedOf(readMcpsList(globalList(w)), 'atlassian').entry, http, 'the list');
        assert.deepStrictEqual(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian'), http, 'Cursor');
        assert.ok(!userEntryOrNull(w, 'atlassian'), 'no Claude Code registration is added');
    }
    finally { w.clean(); }
});

test('sign-in-direct waits while Cursor\'s copy was edited by hand: the move would leave Cursor on mcp-remote', async () =>
{
    const w = world();
    try
    {
        const shared = seedShared(w, 'atlassian');
        const cursor = readCursor(userCursor(w));
        writeJson(userCursor(w), { ...cursor, mcpServers: { ...cursor.mcpServers, atlassian: { ...shared, env: { ...shared.env, EXTRA: 'mine' } } } });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\): mcp-remote in front of it .*not applied here: client-drift is open on it, so the move waits for that answer/);
    }
    finally { w.clean(); }
});

test('sign-in-direct names the mcp-remote options plain http cannot carry', async () =>
{
    const w = world();
    try
    {
        const shared = seedShared(w, 'atlassian');
        const extra = { ...shared, args: [...shared.args!, '--transport', 'http-only'], env: { ...shared.env, NODE_OPTIONS: '--no-warnings' } };
        cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
        assert.strictEqual(cli.runClaude(['mcp', 'add-json', 'atlassian', JSON.stringify(extra), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
        const found = detect(fixCtxOf(w), ROW).found;
        assert.strictEqual(found.length, 1, JSON.stringify(found));
        assert.match(found[0]!.found, /; it drops --transport http-only and NODE_OPTIONS, which plain http cannot carry$/);
    }
    finally { w.clean(); }
});

test('sign-in-direct names an inherited old-form server and the folder to run update in', () =>
{
    const w = world();
    try
    {
        const shared = signInFormOf(OAUTH_URL.atlassian, path.join(w.project, '.alfred-tools'), catalog, { platform: process.platform });
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: shared } });
        const child = path.join(w.project, 'C');
        fs.mkdirSync(child);
        const found = detect(makeCtx({ inventory: inventory.buildInventory({ project: child, env: w.env }), env: w.env, machine: noMachine() }), ROW).found;
        assert.deepStrictEqual(found.map((f) => [f.name, f.scope, f.blocked]), [['atlassian', 'inherited', 'run /alfred-tools:update in ..']]);
    }
    finally { w.clean(); }
});
