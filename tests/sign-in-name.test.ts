// The sign-in-name upgrade row (0.13.1, no name since 0.13.3) and the current shared sign-in: one OAuth sign-in for
// Claude Code and Cursor, its client registered with no app name (GitLab, which refuses one, as 'Claude Code'), never
// mcp-remote's own 'MCP CLI Proxy'. update moves the form of 0.5.0-0.12.x, 0.13.1-0.13.2's 'Claude Code' form and the
// plain http entry 0.13.0 wrote for both apps onto it.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { accountFile } from '../scripts/core/account.ts';
import { isCurrentSignIn, mcpRemotePackage, signInMetadataOf, signInParts } from '../scripts/entries/sign-in.ts';
import { SIGN_IN_CLIENT } from '../scripts/entries/constants.ts';
import { signInCommand } from '../scripts/sign-in/sign-in.ts';
import { clientMetadataOf } from '../scripts/copied/mcp-bridge.js';
import { detect, noMachine } from './fix-helpers.ts';
import { makeCtx } from '../scripts/fix/fix.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { world, writeJson, readCursor, readMcpsList, readAccountDoc, serverOf, listedOf } from './helpers.ts';
import { run } from './update-helpers.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { Answers } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const ROW = 'sign-in-name';
const URL_OF = { atlassian: 'https://mcp.atlassian.com/v2/mcp', sentry: 'https://mcp.sentry.dev/mcp' } as const;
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
// the form 0.13.1-0.13.2 wrote: the client named 'Claude Code', its sign-in in <root>/oauth
const namedForm = (url: string, root: string): ServerEntry => ({ type: 'stdio', ...launchOf(['-y', pin, url, SIGN_IN_CLIENT.flag, '{"client_name":"Claude Code"}']), env: { npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: path.join(root, 'oauth') } });
// the form 0.5.0-0.12.x wrote: no client name, its sign-in in the root itself
const unnamed = (url: string, root: string): ServerEntry => ({ type: 'stdio', ...launchOf(['-y', pin, url]), env: { npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: root } });

function install(w: World, answers: Answers)
{
    const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), answers, { home: w.home, env: w.env });
    assert.deepStrictEqual(p.errors, []);
    assert.strictEqual(apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
}

// One server at Global for both apps, then its registration, list entry and Cursor copy set to `entry` - the state an
// older version left.
function seed(w: World, name: keyof typeof URL_OF, entry: ServerEntry): void
{
    install(w, { clients: ['claude', 'cursor'], picks: { [name]: { route: 'remote', scope: 'user', token: false } } });
    cli.runClaude(['mcp', 'remove', name, '-s', 'user'], { cwd: w.project, env: w.env });
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', name, JSON.stringify(entry), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    const list = readMcpsList(globalList(w));
    writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === name ? { ...server, entry } : server)) });
    const cursor = readCursor(userCursor(w));
    writeJson(userCursor(w), { ...cursor, mcpServers: { ...cursor.mcpServers, [name]: entry } });
}

const rest = (entry: ServerEntry) => ({ command: entry.command, args: entry.args, env: entry.env });

test('a keyless OAuth server set up for both apps registers its client with no app name, from <root>/sign-in', () =>
{
    const w = world();
    try
    {
        install(w, { clients: ['claude', 'cursor'], picks: { atlassian: { route: 'remote', scope: 'user', token: false } } });
        const entry = userEntry(w, 'atlassian');
        assert.deepStrictEqual(rest(entry), rest(current(URL_OF.atlassian, globalRoot(w))));
        const metadata = JSON.parse(String(entry.args?.at(-1)));
        assert.deepStrictEqual(metadata, { client_name: '', client_uri: 'http://localhost', software_id: '', software_version: '' }, 'no name, no MCP link, no software id');
        assert.ok(!/MCP|Claude Code|modelcontextprotocol/.test(JSON.stringify(entry.args)), JSON.stringify(entry.args));
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), rest(entry), 'Cursor runs the same sign-in');
    }
    finally { w.clean(); }
});

test('the sign-in run and the bridge pass the same client metadata to mcp-remote, per URL', () =>
{
    const launch = signInCommand(current(URL_OF.atlassian, '/r'), 'darwin');
    assert.ok(launch);
    assert.deepStrictEqual(launch.args.slice(-2), [SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.nameless], 'the client binary sends no name either, not MCP CLI Client');
    const gitlab = 'https://gitlab.example.test/api/v4/mcp';
    for (const url of [URL_OF.atlassian, URL_OF.sentry, gitlab]) assert.deepStrictEqual(clientMetadataOf(url), [SIGN_IN_CLIENT.flag, signInMetadataOf(url)], url);
    assert.strictEqual(JSON.parse(signInMetadataOf(URL_OF.atlassian)).client_name, '');
    assert.strictEqual(JSON.parse(signInMetadataOf(gitlab)).client_name, SIGN_IN_CLIENT.name, 'GitLab refuses an empty name');
    assert.strictEqual(JSON.parse(SIGN_IN_CLIENT.named).client_uri, 'http://localhost');
});

test('update offers sign-in-name for a 0.12 sign-in and moves Claude Code, the list and Cursor to the current form', async () =>
{
    const w = world();
    try
    {
        seed(w, 'atlassian', unnamed(URL_OF.atlassian, globalRoot(w)));
        fs.mkdirSync(path.join(globalRoot(w), 'mcp-remote-v1'), { recursive: true });
        assert.ok(signInParts(userEntry(w, 'atlassian')) && !isCurrentSignIn(userEntry(w, 'atlassian')), 'seeded in the 0.12 form');
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +sign-in-name: its sign-in registers an app name .* it registers with no app name now/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(current(URL_OF.atlassian, globalRoot(w)));
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), want, 'Claude Code');
        assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        assert.ok(fs.existsSync(path.join(globalRoot(w), 'mcp-remote-v1')), 'the old sign-in folder is the user\'s: left');
        const again = await run(w, ['--check', '--no-refresh']);
        assert.ok(!again.text.includes(`${ROW}:`), 'a second run finds nothing');
    }
    finally { w.clean(); }
});

test('update moves 0.13.1-0.13.2\'s Claude Code sign-in to a new nameless one in <root>/sign-in, the old folder left', async () =>
{
    const w = world();
    try
    {
        seed(w, 'atlassian', namedForm(URL_OF.atlassian, globalRoot(w)));
        fs.mkdirSync(path.join(globalRoot(w), 'oauth', 'mcp-remote-v1'), { recursive: true });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +sign-in-name: .*'Claude Code' in 0\.13\.1-0\.13\.2.* it registers with no app name now, from a new sign-in in \S*sign-in[\\/]mcp-remote-v1/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(current(URL_OF.atlassian, globalRoot(w)));
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), want, 'Claude Code');
        assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        assert.ok(fs.existsSync(path.join(globalRoot(w), 'oauth', 'mcp-remote-v1')), 'the old sign-in folder is the user\'s: left');
        const again = await run(w, ['--check', '--no-refresh']);
        assert.ok(!again.text.includes(`${ROW}:`), 'a second run finds nothing');
    }
    finally { w.clean(); }
});

test('update moves 0.13.0\'s plain http entry for both apps back onto the one current sign-in', async () =>
{
    const w = world();
    try
    {
        seed(w, 'atlassian', { type: 'http', url: URL_OF.atlassian });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +sign-in-name: each app signs in to it on its own/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(current(URL_OF.atlassian, globalRoot(w)));
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), want, 'Claude Code');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        const again = await run(w, ['--check', '--no-refresh']);
        assert.ok(!again.text.includes(`${ROW}:`), 'a second run finds nothing');
    }
    finally { w.clean(); }
});

test('sign-in-name leaves the current form, a Claude Code-only http entry and a hand-made mcp-remote entry alone', async () =>
{
    const w = world();
    try
    {
        install(w, { clients: ['claude', 'cursor'], picks: { atlassian: { route: 'remote', scope: 'user', token: false } } });
        install(w, { clients: ['claude'], picks: { sentry: { route: 'remote', scope: 'user', token: false } } });
        assert.strictEqual(cli.runClaude(['mcp', 'add-json', 'mine', JSON.stringify({ command: 'npx', args: ['-y', 'mcp-remote@0.16.0', URL_OF.sentry] }), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
        const check = await run(w, ['--check', '--no-refresh']);
        assert.ok(!check.text.includes(`${ROW}:`), check.text);
    }
    finally { w.clean(); }
});

test('sign-in-name moves a 0.12 list entry kept for Cursor alone: the list and Cursor\'s copy, no Claude Code registration', async () =>
{
    const w = world();
    try
    {
        seed(w, 'atlassian', unnamed(URL_OF.atlassian, globalRoot(w)));
        cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
        const list = readMcpsList(globalList(w));
        writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, clients: ['cursor'] } : server)) });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\) +sign-in-name: kept for Cursor alone, its sign-in registers an app name/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(current(URL_OF.atlassian, globalRoot(w)));
        assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        assert.ok(!userEntryOrNull(w, 'atlassian'), 'no Claude Code registration is added');
    }
    finally { w.clean(); }
});

test('sign-in-name waits while Cursor\'s copy was edited by hand: the move would leave Cursor on the old client', async () =>
{
    const w = world();
    try
    {
        const old = unnamed(URL_OF.atlassian, globalRoot(w));
        seed(w, 'atlassian', old);
        const cursor = readCursor(userCursor(w));
        writeJson(userCursor(w), { ...cursor, mcpServers: { ...cursor.mcpServers, atlassian: { ...old, env: { ...old.env, EXTRA: 'mine' } } } });
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /atlassian \(user\): its sign-in registers an app name .*not applied here: client-drift is open on it, so the move waits for that answer/);
    }
    finally { w.clean(); }
});

test('sign-in-name names an inherited 0.12 sign-in and the folder to run update in', () =>
{
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: unnamed(URL_OF.atlassian, path.join(w.project, '.alfred-tools')) } });
        const child = path.join(w.project, 'C');
        fs.mkdirSync(child);
        const found = detect(makeCtx({ inventory: inventory.buildInventory({ project: child, env: w.env }), env: w.env, machine: noMachine() }), ROW).found;
        assert.deepStrictEqual(found.map((f) => [f.name, f.scope, f.blocked]), [['atlassian', 'inherited', 'run /alfred-tools:update in ..']]);
    }
    finally { w.clean(); }
});
