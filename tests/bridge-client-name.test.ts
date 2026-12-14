// mcp-bridge.js, bridge 8 - the client-name mode: `--client-name <KEY_NAME> [<global root>] -- <command> [<args>...]` reads a
// person's name from the .mcps-secrets chain at each start, cleans it, and starts the command with mcp-remote's client
// metadata appended, so the name sits in .mcps-secrets and never in a registration. Names are synthetic ('Ada Test').
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as copiedBridge from '../scripts/copied/mcp-bridge.js';
import type { ClientNameError, ClientNameLaunch } from '../scripts/copied/mcp-bridge.js';
import { cleanedName } from '../scripts/entries/client-name.ts';
import { CLIENT_NAME, SIGN_IN_CLIENT } from '../scripts/entries/constants.ts';
import { put } from './helpers.ts';

const BRIDGE = path.join(import.meta.dirname, '..', 'scripts', 'copied', 'mcp-bridge.js');
const HELPER = path.join(import.meta.dirname, '..', 'scripts', 'copied', 'mcp-headers.js');
const KEY = CLIENT_NAME.keyName;
const NAME = 'Ada Test';
const PIN = 'mcp-remote@0.17.2';
const URL = 'https://mcp.atlassian.com/v2/mcp';
const sec = (dir: string) => path.join(dir, '.mcps-secrets');
const metadataOf = (name: string) => JSON.stringify({ client_name: name, client_uri: 'http://localhost', software_id: '', software_version: '' });

function world()
{
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-bridge-name-')));
    const root = path.join(dir, 'project', '.alfred-tools');
    const global = path.join(dir, 'global');
    const home = path.join(dir, 'home');
    for (const d of [root, global, home]) fs.mkdirSync(d, { recursive: true });
    fs.copyFileSync(BRIDGE, path.join(root, 'mcp-bridge.js'));
    fs.copyFileSync(HELPER, path.join(root, 'mcp-headers.js'));
    const env = { HOME: home, USERPROFILE: home };
    const launch = (argv: string[], extra: Record<string, string> = {}, platform = 'linux') => copiedBridge.clientNameLaunch(argv, { ...env, ...extra }, { dir: root, platform });
    const run = (argv: string[]) => spawnSync(process.execPath, [path.join(root, 'mcp-bridge.js'), ...argv], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env }, input: '' });
    return { dir, root, global, home, launch, run, clean: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const started = (result: ClientNameLaunch | ClientNameError): ClientNameLaunch =>
{
    if ('error' in result) assert.fail(result.error);
    return result;
};
const refused = (result: ClientNameLaunch | ClientNameError): ClientNameError =>
{
    assert.ok('error' in result, 'the launch was refused');
    return result;
};

test('bridge 8 builds the client metadata from the key and starts the command with it', () => {
    const w = world();
    try
    {
        put(sec(w.root), `${KEY}=${NAME}\n`);
        const launch = started(w.launch([KEY, '--', 'npx', '-y', PIN, URL]));
        assert.strictEqual(launch.command, 'npx');
        assert.deepStrictEqual(launch.args, ['-y', PIN, URL, SIGN_IN_CLIENT.flag, metadataOf(NAME)]);
        assert.strictEqual(launch.keyFile, sec(w.root));
    }
    finally { w.clean(); }
});

test('the key is read beside the bridge first, then in the global root, the first non-empty value winning', () => {
    const w = world();
    try
    {
        put(sec(w.global), `${KEY}=Grace Global\n`);
        const only = started(w.launch([KEY, w.global, '--', 'npx', URL]));
        assert.strictEqual(only.args.at(-1), metadataOf('Grace Global'));
        put(sec(w.root), `${KEY}=\n`);
        assert.strictEqual(started(w.launch([KEY, w.global, '--', 'npx', URL])).args.at(-1), metadataOf('Grace Global'), 'an empty line does not win');
        put(sec(w.root), `${KEY}=${NAME}\n`);
        assert.strictEqual(started(w.launch([KEY, w.global, '--', 'npx', URL])).args.at(-1), metadataOf(NAME));
    }
    finally { w.clean(); }
});

test('a missing, empty or unusable key is refused naming the key and the files, never a value, and nothing starts', () => {
    const w = world();
    try
    {
        const argv = [KEY, w.global, '--', 'npx', '-y', PIN, URL];
        const none = refused(w.launch(argv));
        assert.strictEqual(none.code, 1);
        assert.ok(none.error.includes(KEY) && none.error.includes(sec(w.root)) && none.error.includes(sec(w.global)), none.error);
        put(sec(w.root), `${KEY}=\n`);
        assert.strictEqual(refused(w.launch(argv)).code, 1);
        const unusable = '&|<>^%';
        put(sec(w.root), `${KEY}=${unusable}\n`);
        const cleaned = refused(w.launch(argv));
        assert.strictEqual(cleaned.code, 1);
        assert.ok(cleaned.error.includes(KEY) && !cleaned.error.includes(unusable), cleaned.error);
        const real = w.run(['--client-name', KEY, '--', process.execPath, 'child.js', 'out.txt']);
        assert.strictEqual(real.status, 1);
        assert.match(real.stderr, new RegExp(`^mcp-bridge: .*${KEY}`));
        assert.strictEqual(real.stderr.trim().split('\n').length, 1, 'one line');
    }
    finally { w.clean(); }
});

test('the characters cmd acts on and control characters are dropped, spaces collapse, and no value is printed', () => {
    const w = world();
    try
    {
        put(sec(w.root), `${KEY}=  Ada & "Test" | <Lovelace>  ^%PATH%!HOME!\t\n`);
        const launch = started(w.launch([KEY, '--', 'npx', URL]));
        assert.strictEqual(launch.args.at(-1), metadataOf('Ada Test Lovelace PATHHOME'));
        fs.writeFileSync(path.join(w.dir, 'child.js'), "require('node:fs').writeFileSync(process.argv[2], process.argv.at(-1));\n");
        const ran = w.run(['--client-name', KEY, '--', process.execPath, 'child.js', 'out.txt', URL]);
        assert.strictEqual(ran.status, 0, ran.stderr);
        assert.strictEqual(fs.readFileSync(path.join(w.dir, 'out.txt'), 'utf8'), metadataOf('Ada Test Lovelace PATHHOME'), 'the child got the cleaned metadata');
        assert.strictEqual(ran.stdout + ran.stderr, '', 'the bridge prints nothing');
    }
    finally { w.clean(); }
});

test("the bridge's cleaning rule is the plugin's cleanedName", () => {
    for (const sample of [NAME, '  Ada   Test  ', 'A&B|C<D>E^F%G"H', 'Ada! Test!', '!!!', 'tab\there\u0007bell', '\u009fedge', '   ', '&&&', 'Zoë Müller'])
        assert.strictEqual(copiedBridge.cleanedName(sample), cleanedName(sample), JSON.stringify(sample));
});

test('on win32 npx runs through ComSpec, as the run mode does', () => {
    const w = world();
    try
    {
        put(sec(w.root), `${KEY}=${NAME}\n`);
        const launch = started(w.launch([KEY, '--', 'npx', '-y', PIN, URL], { ComSpec: 'C:\\Windows\\system32\\cmd.exe', PATH: 'C:\\bin' }, 'win32'));
        assert.strictEqual(launch.command, 'C:\\Windows\\system32\\cmd.exe');
        assert.deepStrictEqual(launch.args, ['/d', '/c', 'npx', '-y', PIN, URL, SIGN_IN_CLIENT.flag, metadataOf(NAME)]);
    }
    finally { w.clean(); }
});

test('the child keeps the environment the registration gave it, and the bridge adds nothing to it', () => {
    const w = world();
    try
    {
        put(sec(w.root), `${KEY}=${NAME}\n`);
        const launch = started(w.launch([KEY, '--', 'npx', URL], { MCP_REMOTE_CONFIG_DIR: '/x/sign-in', npm_config_before: '2026-12-08T23:59:59Z' }));
        assert.strictEqual(launch.childEnv['MCP_REMOTE_CONFIG_DIR'], '/x/sign-in');
        assert.strictEqual(launch.childEnv['npm_config_before'], '2026-12-08T23:59:59Z');
        assert.ok(!Object.values(launch.childEnv).includes(NAME));
    }
    finally { w.clean(); }
});

test('a usage error exits 2 before any file is read', () => {
    const w = world();
    try
    {
        const usage = (argv: string[]) => assert.strictEqual(refused(w.launch(argv)).code, 2, argv.join(' '));
        usage([]);
        usage([KEY]);
        usage([KEY, '--']);
        usage(['not a name', '--', 'npx', URL]);
        usage([KEY, 'one', 'two', '--', 'npx', URL]);
        usage([KEY, '--', 'npx', 'a b']);
        usage([KEY, '--', 'npx', URL, SIGN_IN_CLIENT.flag, '{}']);
        usage(['ATLASSIAN_API_TOKEN', '--', 'npx', URL]);
        assert.strictEqual(w.run(['--client-name', KEY]).status, 2);
    }
    finally { w.clean(); }
});

test("the key's name is no credential name and fits the name rule", () => {
    assert.ok(!copiedBridge.CREDENTIAL.test(KEY));
    assert.ok(/^[A-Za-z_][A-Za-z0-9_]*$/.test(KEY));
});
