// Do the tools START? The other matrix files prove a registration is written right; this one launches it. Each local
// row is installed through the real CLI in the throwaway world, its packages fetched by fetch.ts as the command runs it,
// read back from the file the CLI wrote, and started exactly as written - command, args and env, ${VAR} expanded as
// Claude Code expands it - then sent an MCP `initialize` over stdio. A server passes when it answers with its serverInfo
// within Claude Code's 30-second limit. A remote route is sent the same `initialize` over HTTP with no credentials: an
// answer (200, or 401/403 asking for a sign-in) proves the endpoint is there.
//
//   npm run matrix        (slow on a first run: uvx and npx fetch each package into the throwaway home)
//
// A row this OS is not offered, a missing runtime, a Docker daemon that is not running, or no network is NOT RUN, with
// the reason. A token route with no token in the shell starts with a placeholder, as the case says.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import * as catalogLib from '../../scripts/catalog/catalog.ts';
import { plan } from '../../scripts/plan/plan.ts';
import { checkPrereqs } from '../../scripts/prereq/prereq.ts';
import { realMachine } from '../../scripts/core/machine.ts';
import * as roots from '../../scripts/roots/roots.ts';
import * as account from '../../scripts/core/account.ts';
import { launchOf, launcherParts } from '../../scripts/entries/launcher.ts';
import type { McpAddStep } from '../../scripts/plan/types.ts';
import type { Inventory } from '../../scripts/inventory/types.ts';
import type { ServerEntry } from '../../scripts/core/types.ts';
import { Harness } from '../harness.ts';
import { TOKEN_VARS as TOKENS } from '../helpers.ts';
import { keepWritten } from '../proof/matrix-keep.ts';
import * as serenaConfig from '../../scripts/apply/serena-config.ts';
import { NETWORK, START_MS, expand, skipAll, stop, which, fill } from './matrix-helpers.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-start-'));
const h = new Harness({ root });
const catalog = catalogLib.load();
// Claude Code's own limit for a server's first answer (`claude mcp get` reports 'timed out after 30000ms' past it)
const CLAUDE_MS = 30000;
// -> the start limit a session in `account` gets: its settings' env MCP_TIMEOUT, else Claude Code's 30 s
function startLimitMs(account: string): number
{
    try { const held = Number(JSON.parse(fs.readFileSync(path.join(account, 'settings.json'), 'utf8')).env?.MCP_TIMEOUT); return held > 0 ? held : CLAUDE_MS; }
    catch { return CLAUDE_MS; }
}
const INIT = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'alfred-tools-matrix', version: '0' } } };

const children: ChildProcess[] = [];
test.after(() => { children.forEach(stop); keepWritten(root, 'starts'); fs.rmSync(root, { recursive: true, force: true }); });

// -> { ok, info?, why?, ms }: the server's own answer to initialize, or what it printed before it gave up
// what a server answered to initialize, and how long it took
interface Started
{
    ok: boolean;
    info?: { name?: string; version?: string };
    why?: string;
    ms: number;
}
function initialize(entry: ServerEntry, cwd: string)
{
    return new Promise<Started>((resolve) =>
    {
        // the harness drops the key variables; a real-token case takes its own back from the shell
        const source = { ...h.env, ...Object.fromEntries(TOKENS.filter((k) => process.env[k]).map((k) => [k, process.env[k]])) };
        const env = { ...source };
        for (const [k, v] of Object.entries(entry.env || {})) env[k] = expand(v, source);
        const args = (entry.args || []).map((a) => expand(a, source));
        const child = spawn(expand(entry.command!, source), args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
        children.push(child);
        let out = '';
        let err = '';
        const t0 = Date.now();
        const done = (r: Omit<Started, 'ms'>) => { clearTimeout(timer); stop(child); resolve({ ...r, ms: Date.now() - t0 }); };
        const timer = setTimeout(() => done({ ok: false, why: `no answer in ${START_MS / 1000}s; stderr: ${err.slice(-400)}` }), START_MS);
        child.on('error', (e) => done({ ok: false, why: e.message }));
        child.on('exit', (code) => done({ ok: false, why: `exited ${code} before answering; stderr: ${err.slice(-600)}` }));
        child.stderr.on('data', (d) => { err += d; });
        child.stdout.on('data', (d) =>
        {
            out += d;
            for (const line of out.split('\n'))
            {
                let msg: { id?: number; result?: { serverInfo?: Started['info'] }; error?: unknown };
                try { msg = JSON.parse(line); } catch { continue; }
                if (msg.id === 1 && msg.result) return done({ ok: true, info: msg.result.serverInfo || {} });
                if (msg.id === 1 && msg.error) return done({ ok: false, why: `initialize error: ${JSON.stringify(msg.error)}` });
            }
        });
        child.stdin.write(`${JSON.stringify(INIT)}\n`);
    });
}

// The local rows, with what each needs before it can start at all.
const LOCAL = [
    { row: 'serena', needs: ['uvx'] },
    { row: 'memory', needs: ['uvx'] },
    { row: 'context7', route: 'local', needs: ['npx'], fakeKey: 'CONTEXT7_API_KEY' },
    // the key is optional: the same launcher starts with no .mcps-secrets at all
    { row: 'context7', route: 'local', needs: ['npx'], fakeKey: 'CONTEXT7_API_KEY', noKeyFile: true },
    { row: 'playwright-chrome', needs: ['npx'] },
    { row: 'appium', needs: ['npx'] },
    { row: 'macos-control', needs: ['uvx'] },
    { row: 'windows-control', needs: ['uvx'] },
    { row: 'sentry', route: 'local', needs: ['npx'], token: 'SENTRY_ACCESS_TOKEN' },
    { row: 'github', route: 'local', needs: ['docker'], token: 'GITHUB_PERSONAL_ACCESS_TOKEN' },
    // no Docker on the machine: the plan takes the route's binary fallback, the vendor's github-mcp-server on PATH
    { row: 'github', route: 'local', needs: ['github-mcp-server'], token: 'GITHUB_PERSONAL_ACCESS_TOKEN', binary: true },
];

for (const c of LOCAL)
{
    const row = catalog.byId.get(c.row)!;
    test(`starts: ${c.row}${c.route ? ` (${c.route})` : ''}${c.binary ? ' binary fallback' : ''}${c.noKeyFile ? ' with no key file' : ''} answers initialize, launched from its registration as read`, { skip: skipAll, timeout: START_MS + 120000 }, async (t) =>
    {
        if (!row.os.includes(process.platform)) return t.skip(`NOT RUN: ${c.row} is offered on ${row.os.join(', ')}, this is ${process.platform}`);
        const missing = c.needs.filter((b) => !which(b));
        if (missing.length) return t.skip(`NOT RUN: ${missing.join(', ')} not on PATH`);
        // the machine facts the install command copies from prereq.ts into its answers (docker: false picks the binary)
        const machine = checkPrereqs([{ row: c.row, route: c.route ?? null }], { platform: process.platform, env: process.env, home: os.homedir(), machine: realMachine() }, catalog).machine;
        if (c.binary && machine.docker !== false) return t.skip('NOT RUN: docker is on PATH, so the plan takes the image route, not the binary fallback');
        // the docker CLI on PATH says nothing of its daemon: a stopped Docker Desktop fails the image fetch
        if (c.needs.includes('docker') && spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 30000 }).status !== 0) return t.skip('NOT RUN: the Docker daemon is not running');
        // the token - the shell's, or the placeholder below - goes where 0.2.0 reads a stdio key: the throwaway global root's .mcps-secrets, removed with the world
        // (the root folder does not exist before the install, so the test makes it before the first write)
        const secrets = path.join(h.home, '.alfred-tools', roots.FILES.secrets);
        const seeded = c.token || (c.fakeKey && !c.noKeyFile);
        if (seeded) fs.mkdirSync(path.dirname(secrets), { recursive: true });
        // the world is shared by the cases: the earlier case's file goes before the no-file case starts
        if (c.noKeyFile) fs.rmSync(secrets, { force: true });
        // a start answers initialize without checking the token (docs/sources.md, measured 2026-12-10: Sentry MCP 0.51.0 and
        // github-mcp-server v2.3.0), so a placeholder built at run time stands in where the shell sets no real one
        const tokenValue = c.token ? process.env[c.token] || ['placeholder', c.row, 'token', 'a1b2c3d4e5f6'].join('-') : null;
        if (c.token && tokenValue) fill(secrets, c.token, tokenValue);
        // a fake value, built at run time: the start proves the launcher reads it, and the account file must never hold it
        const fakeValue = c.fakeKey ? ['fake', c.row, 'value', 'a1b2c3d4e5f6'].join('-') : null;
        if (c.fakeKey && fakeValue && !c.noKeyFile) fill(secrets, c.fakeKey, fakeValue);

        const name = `start-${c.row}${c.binary ? '-bin' : ''}${c.noKeyFile ? '-nokey' : ''}`;
        const p = h.project(name);
        const r = h.run(p, { machine, picks: { [c.row]: { scope: 'local', name, ...(c.route ? { route: c.route } : {}), ...(c.fakeKey ? { token: true } : {}) } } });
        assert.deepStrictEqual(r.plan.errors, []);
        assert.strictEqual(r.report.failed, null, r.text);
        const reg = h.inventory(p).registrations.find((x) => x.name === name && x.scope === 'local');
        assert.ok(reg, 'read back from the account file');
        const keyValue = fakeValue || tokenValue;
        if (keyValue)
        {
            // a keyed stdio route at Local scope is `node <bridge> --run <ENV>=<KEY_NAME> -- <inner launch>`, with no value in it
            assert.notStrictEqual(launcherParts(reg.entry), null, `${c.row}: the registration is a launcher: ${JSON.stringify(reg.entry.args)}`);
            assert.strictEqual(reg.entry.command, 'node');
            assert.ok(!fs.readFileSync(account.accountFile(h.env), 'utf8').includes(keyValue), 'the account file holds no key value');
            if (c.noKeyFile) assert.ok(!fs.existsSync(secrets), 'no key file exists when the launcher starts');
        }
        if (c.binary) assert.deepStrictEqual([launchOf(reg.entry).command, ...(launchOf(reg.entry).args || [])], ['github-mcp-server', 'stdio'], 'the launcher starts the binary');
        if (c.row === 'serena')
        {
            // never open a browser tab on the machine running the matrix (fetch.ts starts it too)
            const a = reg.entry.args!;
            if (a[a.indexOf('--enable-web-dashboard') + 1] !== 'false') return t.skip('NOT RUN: the registration does not turn the web dashboard off, so starting it would open a browser');
        }
        if (c.binary)
        {
            // a binary on PATH has nothing to fetch: apply's own read-back through `claude mcp get` is the status
            assert.strictEqual(r.report.fetchFile, null, `apply wrote a fetch file for a binary:\n${r.text}`);
            assert.match(r.text, new RegExp(`${name}: Status: .*Connected`), r.text);
        }
        else
        {
            // fetch.ts as the command runs it: the fetch, the first start with no 30-second limit, the status
            assert.ok(r.report.fetchFile, `apply wrote no fetch file:\n${r.text}`);
            const f = await h.fetch(r.report.fetchFile);
            if (f.warnings.some((w) => NETWORK.test(w))) return t.skip(`NOT RUN: no network (${f.warnings[0]!.slice(0, 160)})`);
            // a desktop server in a session with no desktop (a service account, an SSH or prlctl session): fetched, never started
            if (f.warnings.some((w) => /No active interactive desktop/.test(w))) return t.skip('NOT RUN: no interactive desktop in this session (the fetch ran)');
            assert.deepStrictEqual(f.warnings, [], f.text);
            t.diagnostic(`${c.row}: ${f.text.split('\n').filter((l) => /ok |skip |: Status/.test(l)).map((l) => l.trim()).join('; ')}`);
            assert.match(f.status[0]!.out, /Connected/, `claude mcp get after fetch.ts: ${f.status[0]!.out}`);
        }
        // then a start as the next session makes it, inside the start limit the session will have
        const got = await initialize(reg.entry, p);
        if (!got.ok && NETWORK.test(got.why!)) return t.skip(`NOT RUN: no network (${got.why!.slice(0, 160)})`);
        assert.ok(got.ok, `${c.row} did not start: ${got.why}`);
        t.diagnostic(`${c.row} on ${process.platform}: ${`${got.info!.name || '?'} ${got.info!.version || ''}`.trim()}, answered in ${(got.ms / 1000).toFixed(1)}s${c.binary ? '' : ' after fetch.ts'}`);
        // the limit Claude Code will use: MCP_TIMEOUT in the throwaway settings, which the install wrote (start-timeout), else 30 s
        const limitMs = startLimitMs(h.account);
        assert.ok(got.ms <= limitMs, `${c.row} answered in ${got.ms} ms, past Claude Code's ${limitMs} ms, even after fetch.ts`);
        h.claude(p, ['mcp', 'remove', name, '-s', 'local']);
    });
}

// The Part B gate (spec S1, S2): the plugin writes a minimal serena_config.yml - projects, base_modes and
// project_serena_folder_location - before serena's first start. Serena must accept it, fill what is missing, keep the key
// and keep the project's data under its home, never in <project>/.serena. The config's text is never printed (auth_secret).
test('starts: serena-project-folder - serena keeps a project\'s data in its home from a minimal config', { skip: skipAll, timeout: START_MS + 240000 }, async (t) =>
{
    const row = catalog.byId.get('serena')!;
    if (!row.os.includes(process.platform)) return t.skip(`NOT RUN: serena is offered on ${row.os.join(', ')}, this is ${process.platform}`);
    if (!which('uvx')) return t.skip('NOT RUN: uvx not on PATH');
    const p = h.project('start-serena-project-folder');
    const name = 'start-serena-project-folder';
    const r = h.run(p, { picks: { serena: { scope: 'project', name } } });
    assert.deepStrictEqual(r.plan.errors, []);
    assert.strictEqual(r.report.failed, null, r.text);
    const reg = h.inventory(p).registrations.find((x) => x.name === name && x.scope === 'project');
    assert.ok(reg, 'read back from .mcp.json');
    const a = reg.entry.args!;
    if (a[a.indexOf('--enable-web-dashboard') + 1] !== 'false') return t.skip('NOT RUN: the registration does not turn the web dashboard off, so starting it would open a browser');
    const home = reg.entry.env && reg.entry.env.SERENA_HOME;
    assert.ok(home, 'the registration names SERENA_HOME');
    const file = serenaConfig.configOf(home);
    // the minimal file is there before serena has started once
    assert.strictEqual(serenaConfig.folderState(file, home), 'same', 'the plugin wrote the key before the first start');
    assert.ok(!fs.existsSync(path.join(p, '.serena')), 'nothing in the project before the first start');

    assert.ok(r.report.fetchFile, `apply wrote no fetch file:\n${r.text}`);
    const f = await h.fetch(r.report.fetchFile);
    if (f.warnings.some((w) => NETWORK.test(w))) return t.skip(`NOT RUN: no network (${f.warnings[0]!.slice(0, 160)})`);
    assert.deepStrictEqual(f.warnings, [], f.text);
    t.diagnostic(`fetch: ${f.text.split('\n').filter((l) => /ok |skip /.test(l) && !/auth_secret/.test(l)).map((l) => l.trim()).join('; ')}`);
    // a start as the next session makes it: the project is found from the working folder
    const got = await initialize(reg.entry, p);
    if (!got.ok && NETWORK.test(got.why!)) return t.skip(`NOT RUN: no network (${got.why!.slice(0, 160)})`);
    assert.ok(got.ok, `serena did not start from the minimal config: ${got.why}`);

    const projectYml = path.join(home, 'projects', path.basename(p), 'project.yml');
    t.diagnostic(`serena home projects: ${fs.existsSync(path.join(home, 'projects')) ? fs.readdirSync(path.join(home, 'projects')).join(', ') : '(none)'}; in-project .serena: ${fs.existsSync(path.join(p, '.serena'))}; key: ${serenaConfig.folderState(file, home)}`);
    // S1: serena filled the keys the minimal file lacked (booleans only - the text holds auth_secret)
    const saved = fs.readFileSync(file, 'utf8');
    t.diagnostic(`serena saved the config with ${saved.split('\n').length} lines; auth_secret key: ${/^auth_secret\s*:/m.test(saved)}; projects key: ${/^projects\s*:/m.test(saved)}`);
    assert.ok(/^auth_secret\s*:/m.test(saved) && saved.split('\n').length > 3, 'serena did not fill the keys the minimal file lacked');
    assert.ok(fs.existsSync(projectYml), `serena wrote no ${projectYml}`);
    assert.ok(!fs.existsSync(path.join(p, '.serena')), 'serena wrote <project>/.serena');
    assert.strictEqual(serenaConfig.folderState(file, home), 'same', 'serena dropped or changed project_serena_folder_location');
    h.claude(p, ['mcp', 'remove', name, '-s', 'project']);
});

// A fetch that threw: the reason to skip when the network is down, or null for any other failure - a malformed URL, a
// TLS error - which fails the case. fetch puts the network's own error in `cause`.
const offline = (caught: unknown): string | null =>
{
    const cause = caught instanceof Error && caught.cause instanceof Error ? caught.cause : caught;
    if (cause instanceof Error && cause.name === 'TimeoutError') return cause.message;
    const why = cause instanceof Error ? cause.message : String(cause);
    return NETWORK.test(why) ? why : null;
};

// The remote routes: the endpoint as the plan builds it, sent initialize with no credentials.
for (const id of catalog.tools.filter((r) => r.kind === 'mcp' && r.routes.remote).map((r) => r.id))
{
    test(`answers: ${id} (remote) - the endpoint takes an MCP initialize`, { skip: skipAll, timeout: 60000 }, async (t) =>
    {
        const inventory: Inventory = { version: 1, os: process.platform, arch: process.arch, project: root, cli: { ok: true, version: null }, unreadable: [], registrations: [], plugins: [], pluginServers: [], marketplaces: [], alfredCodeEnabled: false, sources: {} };
        const pl = plan(inventory, { picks: { [id]: { route: 'remote', scope: 'local' } } }, { home: h.home, env: {} });
        const add = pl.steps.find((s): s is McpAddStep => s.op === 'mcp-add');
        assert.ok(add && add.entry.url, JSON.stringify(pl.errors));
        let res;
        try
        {
            res = await fetch(add.entry.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(INIT), signal: AbortSignal.timeout(30000) });
        }
        catch (caught) { const why = offline(caught); if (why === null) throw caught; return t.skip(`NOT RUN: no network (${why})`); }
        assert.ok([200, 401, 403].includes(res.status), `${add.entry.url} answered HTTP ${res.status}`);
        t.diagnostic(`${id}: ${add.entry.url} -> HTTP ${res.status}${res.status === 200 ? '' : ' (sign-in required, as the route expects)'}`);
    });
}

test('a fetch error that is not the network fails a remote case: a malformed URL is no skip', async () =>
{
    const caught = await fetch('http://[not-a-host', { method: 'POST' }).then(() => null, (error: unknown) => error);
    assert.ok(caught, 'the malformed URL was fetched');
    assert.strictEqual(offline(caught), null);
    assert.match(offline(new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND mcp.example.com') })) ?? '', /ENOTFOUND/);
});

test('the real account is untouched by the start checks', { skip: skipAll }, () =>
{
    const real = h.realUntouched();
    assert.ok(real.ok, `real account changed: ${real.changed.join(', ')}`);
});
