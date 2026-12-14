// The sign-in-name upgrade row (0.13.1, no name since 0.13.3) and the current shared sign-in: one OAuth sign-in for
// Claude Code and Cursor, its client registered with no app name (GitLab, which refuses one, as 'Claude Code'; Atlassian,
// which refuses one too, under the name in .mcps-secrets, through the bridge), never mcp-remote's own 'MCP CLI Proxy'.
// update moves the form of 0.5.0-0.12.x, 0.13.1-0.13.2's 'Claude Code' form, an inline name and the plain http entry
// 0.13.0 wrote for both apps onto it. The names are synthetic.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { accountFile } from '../scripts/core/account.ts';
import { isCurrentSignIn, mcpRemotePackage, signInMetadataOf, signInParts } from '../scripts/entries/sign-in.ts';
import { CLIENT_NAME, SIGN_IN_CLIENT } from '../scripts/entries/constants.ts';
import { signInCommand } from '../scripts/sign-in/sign-in.ts';
import { clientMetadataOf, clientNameLaunch } from '../scripts/copied/mcp-bridge.js';
import { detect, noMachine, ctxOf, logged } from './fix-helpers.ts';

import { applyFixes, makeCtx } from '../scripts/fix/fix.ts';
import { signInNameFix } from '../scripts/fix/sign-in-name.ts';
import { nameBlockOf } from '../scripts/fix/constants.ts';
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
const NAME = 'Ada Test';
const KEY = CLIENT_NAME.keyName;
const secretsOf = (w: World) => path.join(globalRoot(w), '.mcps-secrets');
// the key's line as the user left it: filled, or empty, or the file gone
const fill = (w: World, value: string | null = NAME) => { if (value === null) fs.rmSync(secretsOf(w), { force: true }); else fs.writeFileSync(secretsOf(w), `${KEY}=${value}\n`); };
const secretsText = (w: World) => (fs.existsSync(secretsOf(w)) ? fs.readFileSync(secretsOf(w), 'utf8') : null);
// the lines of the key file that name the key: written by the plugin, they hold no value
const nameLines = (w: World) => (secretsText(w) ?? '').split('\n').filter((line) => line.startsWith(`${KEY}=`));
const bridgeOf = (root: string) => path.join(root, 'mcp-bridge.js');
const env = (root: string) => ({ npm_config_before: mcpRemotePackage(catalog).cutoff, MCP_REMOTE_CONFIG_DIR: path.join(root, 'sign-in') });
// the current form: Atlassian runs through the root's bridge (no client metadata, no name in the registration), the others
// carry their client inline
const current = (url: string, root: string): ServerEntry => (url === URL_OF.atlassian
    ? { type: 'stdio', command: 'node', args: [bridgeOf(root), CLIENT_NAME.flag, KEY, '--', 'npx', '-y', pin, url], env: env(root) }
    : { type: 'stdio', ...launchOf(['-y', pin, url, SIGN_IN_CLIENT.flag, signInMetadataOf(url)]), env: env(root) });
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
// older version left - and the name key as the user has it: filled, an empty line (`'')`, or no file (null).
function seed(w: World, name: keyof typeof URL_OF, entry: ServerEntry, value: string | null = NAME): void
{
    install(w, { clients: ['claude', 'cursor'], picks: { [name]: { route: 'remote', scope: 'user', token: false } } });
    fill(w, value);
    cli.runClaude(['mcp', 'remove', name, '-s', 'user'], { cwd: w.project, env: w.env });
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', name, JSON.stringify(entry), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    const list = readMcpsList(globalList(w));
    writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === name ? { ...server, entry } : server)) });
    const cursor = readCursor(userCursor(w));
    writeJson(userCursor(w), { ...cursor, mcpServers: { ...cursor.mcpServers, [name]: entry } });
}

const rest = (entry: ServerEntry) => ({ command: entry.command, args: entry.args, env: entry.env });

test('a keyless OAuth server set up for both apps registers its client with no app name (atlassian: through the bridge, its name in .mcps-secrets), from <root>/sign-in', () =>
{
    const w = world();
    try
    {
        install(w, { clients: ['claude', 'cursor'], picks: { atlassian: { route: 'remote', scope: 'user', token: false }, sentry: { route: 'remote', scope: 'user', token: false } } });
        const entry = userEntry(w, 'atlassian');
        assert.deepStrictEqual(rest(entry), rest(current(URL_OF.atlassian, globalRoot(w))));
        assert.ok(!JSON.stringify(entry).includes(SIGN_IN_CLIENT.flag) && !/client_name/.test(JSON.stringify(entry)), 'no client metadata, so no name, in the registration');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), rest(entry), 'Cursor runs the same sign-in');
        assert.ok(fs.existsSync(bridgeOf(globalRoot(w))) && fs.existsSync(path.join(globalRoot(w), 'mcp-headers.js')), 'the bridge and its helper are copied into the root');
        assert.deepStrictEqual(nameLines(w), [`${KEY}=`], 'the name line is written empty, for the user to fill');
        assert.deepStrictEqual(JSON.parse(String(userEntry(w, 'sentry').args?.at(-1))), { client_name: '', client_uri: 'http://localhost', software_id: '', software_version: '' }, 'sentry stays nameless');
    }
    finally { w.clean(); }
});

test('the sign-in run and the bridge pass the same client metadata to mcp-remote, per URL', () =>
{
    const launch = signInCommand(current(URL_OF.sentry, '/r'), 'darwin');
    assert.ok(launch);
    assert.deepStrictEqual(launch.args.slice(-2), [SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.nameless], 'the client binary sends no name either, not MCP CLI Client');
    const named = signInCommand(current(URL_OF.atlassian, '/r'), 'darwin');
    assert.deepStrictEqual([named?.command, named?.args.slice(0, 4)], ['node', [bridgeOf('/r'), CLIENT_NAME.flag, KEY, '--']], 'an atlassian client starts through the bridge, which adds the name');
    const gitlab = 'https://gitlab.example.test/api/v4/mcp';
    for (const url of [URL_OF.sentry, gitlab]) assert.deepStrictEqual(clientMetadataOf(url), [SIGN_IN_CLIENT.flag, signInMetadataOf(url)], url);
    assert.strictEqual(JSON.parse(signInMetadataOf(URL_OF.sentry)).client_name, '');
    assert.strictEqual(JSON.parse(signInMetadataOf(gitlab)).client_name, SIGN_IN_CLIENT.name, 'GitLab refuses an empty name');
    assert.strictEqual(JSON.parse(SIGN_IN_CLIENT.named).client_uri, 'http://localhost');
});

test('the bridge builds the nameless metadata with the name in it: the same keys, the same order', () =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-name-shape-'));
    try
    {
        fs.writeFileSync(path.join(dir, '.mcps-secrets'), `${KEY}=${NAME}\n`);
        const launch = clientNameLaunch([KEY, '--', 'npx', URL_OF.atlassian], { HOME: dir }, { dir, platform: 'linux' });
        assert.ok(!('error' in launch));
        assert.strictEqual(launch.args.at(-1), JSON.stringify({ ...JSON.parse(SIGN_IN_CLIENT.nameless), client_name: NAME }));
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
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
        assert.match(check.text, /atlassian \(user\) +sign-in-name: its sign-in registers an app name .* it registers as the name you write in \.mcps-secrets as ATLASSIAN_CLIENT_NAME \(Atlassian needs one\) now/);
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
        assert.match(check.text, /atlassian \(user\) +sign-in-name: .*'Claude Code' in 0\.13\.1-0\.13\.2.* it registers as the name you write in \.mcps-secrets as ATLASSIAN_CLIENT_NAME \(Atlassian needs one\) now, from a new sign-in in \S*sign-in[\\/]mcp-remote-v1/);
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

// atlassian's v2 auth server refuses an empty client_name (docs/sources.md, 2026-12-14): any entry that holds its client
// inline - empty, a product's name or a person's - is older now; the name lives in .mcps-secrets, read by the bridge.
const withName = (url: string, root: string, name: string): ServerEntry => ({ type: 'stdio', ...launchOf(['-y', pin, url, SIGN_IN_CLIENT.flag, JSON.stringify({ client_name: name, client_uri: 'http://localhost', software_id: '', software_version: '' })]), env: env(root) });
const noNameAnywhere = (value: unknown, name: string) => assert.ok(!JSON.stringify(value).includes(name), `${name} is in ${JSON.stringify(value)}`);

for (const [what, name] of [['an empty client name', ''], ['the name \'Claude Code\'', 'Claude Code'], ['mcp-remote\'s own \'MCP CLI Proxy\'', 'MCP CLI Proxy'], ['a person\'s name', 'Grace Test']] as const)
{
    test(`update moves an atlassian sign-in holding ${what} inline to the bridge form in Claude Code, the list and Cursor, once the name is in .mcps-secrets`, async () =>
    {
        const w = world();
        try
        {
            seed(w, 'atlassian', withName(URL_OF.atlassian, globalRoot(w), name));
            const check = await run(w, ['--check', '--no-refresh']);
            assert.match(check.text, /atlassian \(user\) +sign-in-name: /);
            const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
            assert.strictEqual(applied.code, 0, applied.text);
            const want = rest(current(URL_OF.atlassian, globalRoot(w)));
            assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), want, 'Claude Code');
            assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
            assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
            for (const where of [userEntry(w, 'atlassian'), listedOf(readMcpsList(globalList(w)), 'atlassian').entry, serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')]) noNameAnywhere(where, 'Grace Test');
            assert.ok(fs.existsSync(bridgeOf(globalRoot(w))), 'the bridge is in the root');
            assert.deepStrictEqual(nameLines(w), [`${KEY}=${NAME}`], 'the name the user wrote is as they left it');
            const again = await run(w, ['--check', '--no-refresh']);
            assert.ok(!again.text.includes(`${ROW}:`), 'a second run finds nothing');
        }
        finally { w.clean(); }
    });
}

test('update leaves the bridge form of an atlassian sign-in alone, with the name filled or not', async () =>
{
    const w = world();
    try
    {
        seed(w, 'atlassian', current(URL_OF.atlassian, globalRoot(w)), '');
        const check = await run(w, ['--check', '--no-refresh']);
        assert.ok(!check.text.includes(`${ROW}:`), check.text);
    }
    finally { w.clean(); }
});

test('with the name line empty the move is blocked with the line to fill, and the working entry is left as it is', async () =>
{
    const w = world();
    try
    {
        const old = withName(URL_OF.atlassian, globalRoot(w), 'Grace Test');
        seed(w, 'atlassian', old, '');
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, new RegExp(`atlassian \\(user\\): .*not applied here: ${nameBlockOf(secretsOf(w)).replace(/[.*+?^${}()|[\]\\<>]/g, '\\$&')}`));
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.notStrictEqual(applied.code, 0, 'a blocked finding is no offer');
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), rest(old), 'the hand-named entry keeps working');
        assert.deepStrictEqual(nameLines(w), [`${KEY}=`], 'the line was there: nothing is written');
    }
    finally { w.clean(); }
});

test('with no name line at all the empty line is written for the user to fill, the entry is left, and the move then waits for the value', async () =>
{
    const w = world();
    try
    {
        const old = withName(URL_OF.atlassian, globalRoot(w), '');
        seed(w, 'atlassian', old, null);
        assert.strictEqual(secretsText(w), null);
        const check = await run(w, ['--check', '--no-refresh']);
        assert.match(check.text, /sign-in name line ATLASSIAN_CLIENT_NAME is not in .*\.mcps-secrets - an empty line is written there/);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        assert.deepStrictEqual(nameLines(w), [`${KEY}=`], 'a name line with no value');
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), rest(old), 'the entry is as it was');
        const again = await run(w, ['--check', '--no-refresh']);
        assert.ok(!/name line ATLASSIAN_CLIENT_NAME is not in/.test(again.text), 'the line is written once');
        assert.match(again.text, /not applied here: write your name as ATLASSIAN_CLIENT_NAME=<name> in /);
        fill(w);
        const done = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(done.code, 0, done.text);
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), rest(current(URL_OF.atlassian, globalRoot(w))));
    }
    finally { w.clean(); }
});

test('sign-in-name finds an atlassian entry holding its name inline, blocked where the key has no value, and writes nothing then', () =>
{
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        const inline = withName(URL_OF.atlassian, root, 'Grace Test');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: inline, sentry: withName(URL_OF.sentry, root, 'Not Nameless') } });
        const context = ctxOf(w);
        const found = detect(context, ROW).found;
        const reg = found.filter((f) => f.keyName === undefined);
        assert.deepStrictEqual(reg.map((f) => [f.name, f.blocked]), [['atlassian', nameBlockOf(path.join(root, '.mcps-secrets'))], ['sentry', undefined]]);
        assert.deepStrictEqual(found.filter((f) => f.keyName !== undefined).map((f) => [f.name, f.keyName, f.blocked]), [['atlassian', KEY, undefined]], 'one name-line finding, which is not blocked');
        const logs = logged();
        const result = applyFixes(context, [ROW], { log: logs.log });
        assert.ok(result.applied.every((finding) => finding.name !== 'atlassian' || finding.keyName !== undefined), logs.text());
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8')).mcpServers.atlassian, inline, 'the inline entry is as it was');
    }
    finally { w.clean(); }
});

test('sign-in-name rewrites an inline atlassian entry to the bridge form where the key is filled, and finds neither a bridged atlassian, GitLab\'s Claude Code nor sentry\'s empty name', () =>
{
    const w = world();
    try
    {
        const gitlab = 'https://gitlab.com/api/v4/mcp';
        const root = path.join(w.project, '.alfred-tools');
        fs.mkdirSync(root, { recursive: true });
        fs.writeFileSync(path.join(root, '.mcps-secrets'), `${KEY}=${NAME}\n`);
        const inline = withName(URL_OF.atlassian, root, 'Grace Test');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: inline, sentry: current(URL_OF.sentry, root), gitlab: { ...current(gitlab, root), args: ['-y', pin, gitlab, SIGN_IN_CLIENT.flag, SIGN_IN_CLIENT.named] } } });
        const context = ctxOf(w);
        const found = detect(context, ROW).found;
        assert.deepStrictEqual(found.map((f) => [f.name, f.blocked]), [['atlassian', undefined]], 'the key is filled: not blocked, and no name-line finding');
        const fixed = signInNameFix(inline, found[0]!, context);
        assert.deepStrictEqual(rest(fixed), rest(current(URL_OF.atlassian, root)));
        noNameAnywhere(fixed, 'Grace Test');
        assert.deepStrictEqual(detect(ctxOf(w), ROW).found.length, 1);
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: current(URL_OF.atlassian, root) } });
        assert.deepStrictEqual(detect(ctxOf(w), ROW).found, [], 'the bridge form is current');
    }
    finally { w.clean(); }
});

test('a list entry kept for Cursor alone moves to the bridge form with the bridge written, where the name is filled, and waits where it is not', async () =>
{
    const w = world();
    try
    {
        seed(w, 'atlassian', withName(URL_OF.atlassian, globalRoot(w), 'Grace Test'), '');
        cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
        const list = readMcpsList(globalList(w));
        writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, clients: ['cursor'] } : server)) });
        fs.rmSync(bridgeOf(globalRoot(w)), { force: true });
        const waiting = await run(w, ['--check', '--no-refresh']);
        assert.match(waiting.text, /not applied here: write your name as ATLASSIAN_CLIENT_NAME=<name> in /);
        fill(w);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        const want = rest(current(URL_OF.atlassian, globalRoot(w)));
        assert.deepStrictEqual(rest(listedOf(readMcpsList(globalList(w)), 'atlassian').entry), want, 'the list');
        assert.deepStrictEqual(rest(serverOf(readCursor(userCursor(w)).mcpServers, 'atlassian')), want, 'Cursor');
        assert.ok(fs.existsSync(bridgeOf(globalRoot(w))), 'the bridge Cursor will run is written');
        noNameAnywhere([readMcpsList(globalList(w)), readCursor(userCursor(w))], 'Grace Test');
    }
    finally { w.clean(); }
});
