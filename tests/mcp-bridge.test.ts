// mcp-bridge.js - the bridge a hosted route of runtime 'bridge' registers (0.4.0): it fills the URL template from
// .mcps-secrets at each start and runs a pinned mcp-remote through npx, the key in mcp-remote's environment only.
// Each process case copies the bridge and the helper into a throwaway root and runs it with PATH led by this file's own
// `npx` shim (tests/fake-runtime.ts), which logs its argv and a SHA-256 of the key, never the key.
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { alive, put } from './helpers.ts';
import * as copiedBridge from '../scripts/copied/mcp-bridge.js';
import * as copiedHelper from '../scripts/copied/mcp-headers.js';

const BRIDGE = path.join(import.meta.dirname, '..', 'scripts', 'copied', 'mcp-bridge.js');
const HELPER = path.join(import.meta.dirname, '..', 'scripts', 'copied', 'mcp-headers.js');
// The copied files stay CommonJS: a test that loads one by its path loads it through a require.
const RUNTIME = path.join(import.meta.dirname, 'fake-runtime.ts');
const T = 'https://mcp.sentry.dev/mcp/{SENTRY_ORG}/{SENTRY_PROJECT?}';
const LOCAL = 'http://127.0.0.1:9/mcp/{SENTRY_ORG}/{SENTRY_PROJECT?}';
const KEY = 'pt-key-7q';
const K = 'SENTRY_ACCESS_TOKEN';
const PKG = 'mcp-remote@0.16.0';
const ARGS_TAIL = ['--header', 'Authorization:${PT_BRIDGE_AUTH}', '--transport', 'http-only', '--static-oauth-client-metadata', '{"client_name":"","client_uri":"http://localhost","software_id":"","software_version":""}'];
const sha = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const sec = (dir: string) => path.join(dir, '.mcps-secrets');

function world()
{
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-bridge-')));
    const project = path.join(dir, 'project');
    const root = path.join(project, '.alfred-tools');
    const global = path.join(dir, 'global');
    const home = path.join(dir, 'home');
    const bin = path.join(dir, 'bin');
    for (const d of [root, global, home, bin]) fs.mkdirSync(d, { recursive: true });
    fs.copyFileSync(BRIDGE, path.join(root, 'mcp-bridge.js'));
    fs.copyFileSync(HELPER, path.join(root, 'mcp-headers.js'));
    // only an npx shim: the shared fake world has none, so no other test's starts change
    const shim = path.join(bin, process.platform === 'win32' ? 'npx.cmd' : 'npx');
    if (process.platform === 'win32') fs.writeFileSync(shim, `@echo off\r\nnode "${RUNTIME}" npx %*\r\n`);
    else { fs.writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${RUNTIME}" npx "$@"\n`); fs.chmodSync(shim, 0o755); }
    const log = path.join(dir, 'npx.jsonl');
    const env = (extra: NodeJS.ProcessEnv = {}) => ({ ...process.env, HOME: home, USERPROFILE: home, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_RUNTIME_LOG: log, ...extra });
    const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    const run = (argv: string[], extra?: NodeJS.ProcessEnv) => spawnSync(process.execPath, [path.join(root, 'mcp-bridge.js'), ...argv], { cwd: project, encoding: 'utf8', env: env(extra), input: '' });
    return { dir, project, root, global, home, log, env, calls, run, clean: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// A launch, or a filled URL, that must succeed; and the error of one that must be refused. The other outcome fails the
// test with what it returned.
function started<Start extends object>(result: Start | { error: string }): Start
{
    if ('error' in result) assert.fail(String(result.error));
    return result;
}
function refusal(result: object): string
{
    assert.ok('error' in result && typeof result.error === 'string', `not refused: ${JSON.stringify(result)}`);
    return result.error;
}

test('templateNames reads required and a last optional segment, and refuses the rest', () => {
    const { templateNames } = copiedBridge;
    assert.deepStrictEqual(templateNames(T), [{ name: 'SENTRY_ORG', optional: false }, { name: 'SENTRY_PROJECT', optional: true }]);
    assert.deepStrictEqual(templateNames('https://mcp.sentry.dev/mcp/{SENTRY_ORG}'), [{ name: 'SENTRY_ORG', optional: false }]);
    for (const bad of ['https://h/mcp/{A?}/{B}', 'https://h/mcp/x{A}', 'https://h/mcp/{A}?q=1', 'https://h/mcp/{A}#f', 'https://{A}/mcp', 'https://h/mcp/{1A}', 'https://h/mcp/{A}/{A}'])
        assert.strictEqual(templateNames(bad), null, bad);
});

test('fillTemplate drops an empty optional segment and refuses a value that is not a slug', () => {
    const { fillTemplate } = copiedBridge;
    assert.deepStrictEqual(fillTemplate(T, { SENTRY_ORG: 'acme', SENTRY_PROJECT: 'web' }), { url: 'https://mcp.sentry.dev/mcp/acme/web' });
    assert.deepStrictEqual(fillTemplate(T, { SENTRY_ORG: 'acme', SENTRY_PROJECT: '' }), { url: 'https://mcp.sentry.dev/mcp/acme' });
    assert.deepStrictEqual(fillTemplate(T, { SENTRY_ORG: 'acme' }), { url: 'https://mcp.sentry.dev/mcp/acme' });
    const none = fillTemplate(T, {});
    assert.ok(refusal(none).includes('SENTRY_ORG'), JSON.stringify(none));
    for (const bad of ['acme&calc', '../x', 'a b', '-x'])
    {
        const r = fillTemplate(T, { SENTRY_ORG: bad });
        assert.ok(refusal(r).includes('SENTRY_ORG'), `${bad}: ${JSON.stringify(r)}`);
        assert.ok(!refusal(r).includes(bad), `the value stays out of the error: ${refusal(r)}`);
    }
});

test('launch reads each name from the chain: the key from the global root, the slug beside the bridge', () => {
    const w = world();
    try
    {
        put(sec(w.root), 'SENTRY_ORG=acme\n');
        put(sec(w.global), `${K}=${KEY}\n`);
        const r = started(copiedBridge.launch([T, K, 'Sentry-Bearer', PKG, w.global], { HOME: w.home }, { dir: w.root, platform: 'darwin' }));
        assert.strictEqual(r.url, 'https://mcp.sentry.dev/mcp/acme');
        assert.strictEqual(r.auth, `Sentry-Bearer ${KEY}`);
        assert.strictEqual(r.keyName, K);
        assert.strictEqual(r.keyFile, sec(w.global));
        assert.strictEqual(r.command, 'npx');
        assert.deepStrictEqual(r.args, ['-y', PKG, r.url, ...ARGS_TAIL]);
        assert.strictEqual(r.childEnv['PT_BRIDGE_AUTH'], `Sentry-Bearer ${KEY}`);
        assert.ok(r.args.every((a: string) => !a.includes(KEY)), 'no arg holds the key');
        const win = started(copiedBridge.launch([T, K, 'Sentry-Bearer', PKG, w.global], { HOME: w.home, ComSpec: 'C:\\Windows\\system32\\cmd.exe' }, { dir: w.root, platform: 'win32' }));
        assert.strictEqual(win.command, 'C:\\Windows\\system32\\cmd.exe');
        assert.deepStrictEqual(win.args, ['/d', '/c', 'npx', '-y', PKG, 'https://mcp.sentry.dev/mcp/acme', ...ARGS_TAIL]);
    }
    finally { w.clean(); }
});

test('an optional name left empty in the nearest file that has it ends the search: the whole organization', () => {
    const w = world();
    const at = () => started(copiedBridge.launch([T, K, 'Sentry-Bearer', PKG, w.global], { HOME: w.home }, { dir: w.root, platform: 'darwin' }));
    try
    {
        // the README's 'leave it empty for the whole organization', with another project's slug in the global root
        put(sec(w.root), 'SENTRY_ORG=acme\nSENTRY_PROJECT=\n');
        put(sec(w.global), `${K}=${KEY}\nSENTRY_PROJECT=other-web\n`);
        assert.strictEqual(at().url, 'https://mcp.sentry.dev/mcp/acme');
        // a file without the line does not end it
        put(sec(w.root), 'SENTRY_ORG=acme\n');
        assert.strictEqual(at().url, 'https://mcp.sentry.dev/mcp/acme/other-web');
        // a required name, like the key, takes the first non-empty value
        put(sec(w.root), 'SENTRY_ORG=\nSENTRY_PROJECT=\n');
        put(sec(w.global), `${K}=${KEY}\nSENTRY_ORG=beta\nSENTRY_PROJECT=other-web\n`);
        assert.strictEqual(at().url, 'https://mcp.sentry.dev/mcp/beta');
    }
    finally { w.clean(); }
});

test('launch refuses http to a host that is not loopback', () => {
    const w = world();
    try
    {
        put(sec(w.root), `SENTRY_ORG=acme\n${K}=${KEY}\n`);
        const at = (t: string) => copiedBridge.launch([t, K, 'Sentry-Bearer', PKG], { HOME: w.home }, { dir: w.root, platform: 'darwin' });
        assert.ok(refusal(at('http://example.com/mcp/{SENTRY_ORG}')), 'a remote host over http');
        assert.ok(refusal(at('http://[::1]/mcp/{SENTRY_ORG}')), 'mcp-remote takes only 127.0.0.1 and localhost');
        const ok = started(at('http://127.0.0.1:9/mcp/{SENTRY_ORG}'));
        assert.strictEqual(ok.url, 'http://127.0.0.1:9/mcp/acme');
    }
    finally { w.clean(); }
});

test('launch refuses a URL name that is the key or a credential name, before reading any file', () => {
    const w = world();
    try
    {
        // no file at all: the refusal comes before any read
        const at = (t: string) => copiedBridge.launch([t, K, 'Sentry-Bearer', PKG], { HOME: w.home }, { dir: w.root, platform: 'darwin' });
        assert.strictEqual(refusal(at(`https://mcp.sentry.dev/mcp/{${K}}`)), `${K} in the URL template names a key - a key never goes in a URL`);
        assert.strictEqual(refusal(at('https://mcp.sentry.dev/mcp/{MY_API_KEY}')), 'MY_API_KEY in the URL template names a key - a key never goes in a URL');
        const plain = at('https://mcp.sentry.dev/mcp/{SENTRY_ORG}');
        assert.ok(!('error' in plain) || !/names a key/.test(plain.error), 'a plain name is not refused as a key');
    }
    finally { w.clean(); }
});

test('the bridge starts mcp-remote with the key in its env only', () => {
    const w = world();
    try
    {
        put(sec(w.root), `SENTRY_ORG=acme\nSENTRY_PROJECT=web\n${K}=${KEY}\n`);
        const r = w.run([LOCAL, K, 'Sentry-Bearer', PKG]);
        assert.strictEqual(r.status, 0, r.stderr);
        const calls = w.calls();
        assert.strictEqual(calls.length, 1);
        assert.deepStrictEqual(calls[0].argv, ['-y', PKG, 'http://127.0.0.1:9/mcp/acme/web', ...ARGS_TAIL]);
        assert.strictEqual(calls[0].authSha256, sha(`Sentry-Bearer ${KEY}`));
        for (const text of [r.stdout, r.stderr, fs.readFileSync(w.log, 'utf8'), ...calls[0].argv]) assert.ok(!text.includes(KEY), 'the key is nowhere but the env');
    }
    finally { w.clean(); }
});

test('a missing key exits 1 before npx starts, naming the files', () => {
    const w = world();
    try
    {
        put(sec(w.root), 'SENTRY_ORG=acme\n');
        const r = w.run([T, K, 'Sentry-Bearer', PKG]);
        assert.strictEqual(r.status, 1);
        const lines = r.stderr.trim().split('\n');
        assert.strictEqual(lines.length, 1, r.stderr);
        assert.ok(String(lines[0]).startsWith(`mcp-bridge: no value for ${K} in ${sec(w.root)}, `), String(lines[0]));
        assert.deepStrictEqual(w.calls(), [], 'npx never ran');
    }
    finally { w.clean(); }
});

test('a bridge beside helper 3, or with no helper, exits 1 naming /alfred-tools:fix', () => {
    const w = world();
    try
    {
        put(sec(w.root), `SENTRY_ORG=acme\n${K}=${KEY}\n`);
        fs.writeFileSync(path.join(w.root, 'mcp-headers.js'), "'use strict';\nmodule.exports = { HELPER_VERSION: 3 };\n");
        const r = w.run([T, K, 'Sentry-Bearer', PKG]);
        assert.strictEqual(r.status, 1);
        assert.strictEqual(r.stderr.trim(), 'mcp-bridge: mcp-headers.js beside it is helper 3 - the bridge needs 4; run /alfred-tools:fix');
        fs.rmSync(path.join(w.root, 'mcp-headers.js'));
        const gone = w.run([T, K, 'Sentry-Bearer', PKG]);
        assert.strictEqual(gone.status, 1);
        assert.strictEqual(gone.stderr.trim(), 'mcp-bridge: mcp-headers.js beside it is helper missing - the bridge needs 4; run /alfred-tools:fix');
        assert.deepStrictEqual(w.calls(), []);
    }
    finally { w.clean(); }
});

test('a bad value, or a usage error, exits 1 with one line naming no value', () => {
    const w = world();
    try
    {
        put(sec(w.root), `SENTRY_ORG=acme&calc\n${K}=${KEY}\n`);
        const bad = w.run([T, K, 'Sentry-Bearer', PKG]);
        assert.strictEqual(bad.status, 1);
        assert.strictEqual(bad.stderr.trim(), `mcp-bridge: SENTRY_ORG in ${sec(w.root)} is not a plain name (letters, digits, _ . -)`);
        const usage = w.run([T, K]);
        assert.strictEqual(usage.status, 1);
        assert.strictEqual(usage.stderr.trim(), 'mcp-bridge: usage: node mcp-bridge.js <url template> <KEY_NAME> <SCHEME> <package@version> [<root>] [--header NAME=VAR | --header NAME:value]...');
        assert.deepStrictEqual(w.calls(), []);
    }
    finally { w.clean(); }
});

test('a URL value equal to the key exits 1 before npx, naming the variable and never the value', () => {
    const w = world();
    try
    {
        // a key that is a valid slug, pasted under a URL name too, would reach mcp-remote's argv and its log
        put(sec(w.root), `${K}=${KEY}\nSENTRY_ORG=acme\nSENTRY_PROJECT=${KEY}\n`);
        const r = w.run([T, K, 'Sentry-Bearer', PKG]);
        assert.strictEqual(r.status, 1);
        assert.strictEqual(r.stderr.trim(), `mcp-bridge: SENTRY_PROJECT in ${sec(w.root)} holds the key's value - a key never goes in a URL`);
        assert.ok(!r.stderr.includes(KEY) && !r.stdout.includes(KEY));
        assert.deepStrictEqual(w.calls(), []);
    }
    finally { w.clean(); }
});

const SQ = 'https://mcp.example.dev/mcp/{SENTRY_ORG}';
const ORG_PAIR = ['--header', 'SONARQUBE_ORG=SONARQUBE_ORG'];
// what helper 5 exports, and so all the bridge may call on a helper beside it
type HelperFive = Pick<typeof copiedHelper, 'HELPER_VERSION' | 'valueIn' | 'readDotenv' | 'authValue' | 'chainOf'>;
const launchWith = (w: ReturnType<typeof world>, pairs: string[], extra: Record<string, string> = {}, helperStub?: HelperFive) =>
    copiedBridge.launch([SQ, K, 'Sentry-Bearer', PKG, w.global, ...pairs], { HOME: w.home, ...extra }, { dir: w.root, platform: 'darwin', ...(helperStub ? { helper: helperStub as typeof copiedHelper } : {}) });

test('a =pair reaches mcp-remote through the env only', () => {
    const w = world();
    try
    {
        put(sec(w.root), 'SENTRY_ORG=acme\nSONARQUBE_ORG=orgval\n');
        put(sec(w.global), `${K}=${KEY}\n`);
        const r = started(launchWith(w, ORG_PAIR));
        assert.deepStrictEqual(r.args, ['-y', PKG, r.url, '--header', 'Authorization:${PT_BRIDGE_AUTH}', '--header', 'SONARQUBE_ORG:${PT_BRIDGE_H1}', '--transport', 'http-only', '--static-oauth-client-metadata', '{"client_name":"","client_uri":"http://localhost","software_id":"","software_version":""}']);
        assert.strictEqual(r.childEnv['PT_BRIDGE_H1'], 'orgval');
        assert.ok(r.args.every((a: string) => !a.includes('orgval') && !a.includes(KEY)), 'no arg holds a value');
        // numbered from 1 in the order the pairs appear
        put(sec(w.root), 'SENTRY_ORG=acme\nSONARQUBE_ORG=orgval\nX_OTHER=second\n');
        const two = started(launchWith(w, [...ORG_PAIR, '--header', 'X-Other=X_OTHER']));
        assert.deepStrictEqual(two.args.slice(5, 9), ['--header', 'SONARQUBE_ORG:${PT_BRIDGE_H1}', '--header', 'X-Other:${PT_BRIDGE_H2}']);
        assert.strictEqual(two.childEnv['PT_BRIDGE_H2'], 'second');
    }
    finally { w.clean(); }
});

test('a :pair goes in argv', () => {
    const w = world();
    try
    {
        put(sec(w.root), 'SENTRY_ORG=acme\n');
        put(sec(w.global), `${K}=${KEY}\n`);
        const r = started(launchWith(w, ['--header', 'SONARQUBE_READ_ONLY:true', '--header', 'SONARQUBE_TOOLSETS:issues,projects']));
        assert.deepStrictEqual(r.args.slice(5, 9), ['--header', 'SONARQUBE_READ_ONLY:true', '--header', 'SONARQUBE_TOOLSETS:issues,projects']);
        assert.ok(!Object.keys(r.childEnv).some((n) => n.startsWith('PT_BRIDGE_H')), 'a fixed value needs no env');
    }
    finally { w.clean(); }
});

test('an empty =pair is left out and takes no number', () => {
    const w = world();
    try
    {
        put(sec(w.global), `${K}=${KEY}\nX_OTHER=second\n`);
        // the line empty, then the line absent
        for (const text of ['SENTRY_ORG=acme\nSONARQUBE_ORG=\n', 'SENTRY_ORG=acme\n'])
        {
            put(sec(w.root), text);
            const r = started(launchWith(w, [...ORG_PAIR, '--header', 'X-Other=X_OTHER']));
            assert.deepStrictEqual(r.args.slice(5, 7), ['--header', 'X-Other:${PT_BRIDGE_H1}']);
            assert.ok(!r.args.some((a: string) => a.startsWith('SONARQUBE_ORG')), 'no SONARQUBE_ORG header');
            assert.strictEqual(r.childEnv['PT_BRIDGE_H1'], 'second');
            assert.ok(!('PT_BRIDGE_H2' in r.childEnv));
        }
    }
    finally { w.clean(); }
});

test('a VAR equal to the key name is refused', () => {
    const w = world();
    try
    {
        put(sec(w.root), 'SENTRY_ORG=acme\n');
        put(sec(w.global), `${K}=${KEY}\n`);
        const r = launchWith(w, ['--header', `X-Token=${K}`]);
        assert.ok(refusal(r).includes(K), JSON.stringify(r));
        assert.ok(!refusal(r).includes(KEY), 'the value stays out of the error');
    }
    finally { w.clean(); }
});

test('a value equal to the key is refused, naming the VAR and never the value', () => {
    const w = world();
    try
    {
        put(sec(w.root), `SENTRY_ORG=acme\nSONARQUBE_ORG=${KEY}\n`);
        put(sec(w.global), `${K}=${KEY}\n`);
        const r = launchWith(w, ORG_PAIR);
        assert.ok(refusal(r).includes('SONARQUBE_ORG'), JSON.stringify(r));
        assert.ok(!refusal(r).includes(KEY), 'the value stays out of the error');
    }
    finally { w.clean(); }
});

test('a bad pair, or a second root, is a usage error', () => {
    const w = world();
    try
    {
        put(sec(w.root), 'SENTRY_ORG=acme\n');
        put(sec(w.global), `${K}=${KEY}\n`);
        for (const bad of [['--header'], ['--header', 'Authorization=SONARQUBE_ORG'], ['--header', 'authorization:x'], ['--header', 'X=1BAD'], ['--header', 'X:a b'], ['--header', 'X'], [w.root]])
            assert.ok(refusal(launchWith(w, bad)).startsWith('usage: node mcp-bridge.js'), JSON.stringify(bad));
    }
    finally { w.clean(); }
});

test('it runs beside helper 5', () => {
    const w = world();
    try
    {
        put(sec(w.root), 'SENTRY_ORG=acme\nSONARQUBE_ORG=orgval\n');
        put(sec(w.global), `${K}=${KEY}\n`);
        const { valueIn, readDotenv, authValue, chainOf } = copiedHelper;
        const r = started(launchWith(w, [...ORG_PAIR, '--header', 'SONARQUBE_READ_ONLY:true'], {}, { HELPER_VERSION: 5, valueIn, readDotenv, authValue, chainOf }));
        assert.strictEqual(r.childEnv['PT_BRIDGE_H1'], 'orgval');
        // and as a process, with the helper file in the root carrying number 5
        const copy = fs.readFileSync(HELPER, 'utf8').replace(/HELPER_VERSION = \d+;/, 'HELPER_VERSION = 5;');
        fs.writeFileSync(path.join(w.root, 'mcp-headers.js'), copy);
        const run = w.run([LOCAL, K, 'Sentry-Bearer', PKG, w.global, ...ORG_PAIR, '--header', 'SONARQUBE_READ_ONLY:true']);
        assert.strictEqual(run.status, 0, run.stderr);
        assert.deepStrictEqual(w.calls()[0].argv, ['-y', PKG, 'http://127.0.0.1:9/mcp/acme', '--header', 'Authorization:${PT_BRIDGE_AUTH}', '--header', 'SONARQUBE_ORG:${PT_BRIDGE_H1}', '--header', 'SONARQUBE_READ_ONLY:true', '--transport', 'http-only', '--static-oauth-client-metadata', '{"client_name":"","client_uri":"http://localhost","software_id":"","software_version":""}']);
    }
    finally { w.clean(); }
});

const waitFor = async <T>(check: () => T, ms = 5000) =>
{
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = check(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); }
    return null;
};

test('SIGTERM to the bridge, or its stdin closing, ends mcp-remote and the bridge', { skip: process.platform === 'win32' }, async () => {
    const w = world();
    try
    {
        put(sec(w.root), `SENTRY_ORG=acme\n${K}=${KEY}\n`);
        const start = () =>
        {
            const p = spawn(process.execPath, [path.join(w.root, 'mcp-bridge.js'), LOCAL, K, 'Sentry-Bearer', PKG], { cwd: w.project, env: w.env({ FAKE_RUNTIME_WAIT: '1' }), stdio: ['pipe', 'ignore', 'ignore'] });
            const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null; at: number }>((resolve) => p.on('exit', (code, signal) => resolve({ code, signal, at: Date.now() })));
            return { p, exited };
        };
        const a = start();
        const first = await waitFor(() => w.calls()[0]);
        assert.ok(first, 'mcp-remote started');
        const sent = Date.now();
        a.p.kill('SIGTERM');
        const ea = await a.exited;
        assert.ok(ea.at - sent < 2000, 'the bridge exits within 2 s');
        assert.ok(await waitFor(() => !alive(first.pid), 2000), 'mcp-remote is gone');

        const b = start();
        const second = await waitFor(() => w.calls()[1]);
        assert.ok(second, 'mcp-remote started again');
        b.p.stdin.end();
        const eb = await b.exited;
        assert.strictEqual(eb.code, 0, 'the child saw its stdin end and exited 0, and so did the bridge');
        assert.ok(await waitFor(() => !alive(second.pid), 2000));
    }
    finally { w.clean(); }
});

test('a root under a type-module package.json runs with its own commonjs package.json', () => {
    const w = world();
    try
    {
        put(sec(w.root), `SENTRY_ORG=acme\n${K}=${KEY}\n`);
        put(path.join(w.project, 'package.json'), '{ "type": "module" }\n');
        const esm = w.run([LOCAL, K, 'Sentry-Bearer', PKG]);
        assert.notStrictEqual(esm.status, 0, 'loaded as ESM, the CommonJS bridge fails');
        assert.deepStrictEqual(w.calls(), [], 'before npx');
        put(path.join(w.root, 'package.json'), '{"type":"commonjs"}\n');
        const cjs = w.run([LOCAL, K, 'Sentry-Bearer', PKG]);
        assert.strictEqual(cjs.status, 0, cjs.stderr);
        assert.strictEqual(w.calls().length, 1);
    }
    finally { w.clean(); }
});

test('the bridge requires only node: modules and ./mcp-headers.js, and its CREDENTIAL pattern takes a key name, not a URL name', () => {
    const src = fs.readFileSync(BRIDGE, 'utf8');
    assert.match(src.split(/\r?\n/)[0]!, /^\/\/ alfred-tools mcp-bridge 7$/, 'the first line, CRLF or LF (roots.ts SHIPPED_LINE reads both)');
    const reqs = [...src.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]);
    assert.ok(reqs.length && reqs.every((r) => r!.startsWith('node:') || r === './mcp-headers.js'), reqs.join(', '));
    const b = copiedBridge;
    assert.strictEqual(b.BRIDGE_VERSION, 7);
    assert.strictEqual(b.NEEDS_HELPER, 4);
    assert.ok(b.CREDENTIAL.test('MY_API_KEY') && !b.CREDENTIAL.test('SENTRY_ORG'));
    assert.strictEqual(copiedHelper.HELPER_VERSION, 7);
});
