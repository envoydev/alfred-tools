import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { world, writeJson, tempOf, serenaFolderLine, alive } from './helpers.ts';
import { fetchStep } from '../scripts/entries/names.ts';
import { writeJob, fetchJob, runFetchJob, realStart, fetchSpawnArgs } from '../scripts/apply/fetch.ts';
import { cmdArg } from '../scripts/core/cmd-line.ts';
import type { CliResult } from '../scripts/core/types.ts';

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'fetch.ts');
const NPX = { command: 'npx', args: ['-y', '@playwright/mcp@0.0.83', '--browser', 'chrome', '--user-data-dir', '/p/a'] };
const UVX = { command: 'uvx', args: ['--python', '3.13', '--exclude-newer', '2026-10-20', '--from', 'serena-agent@2.1.0', 'serena', 'start-mcp-server', '--context', 'claude-code'] };

test('a fetch step fetches exactly what the registration launches, and nothing for a launch with nothing to fetch', () => {
    assert.deepStrictEqual(fetchStep('pw', NPX, 'playwright-chrome')!.argv, ['npm', 'exec', '--yes', '--package', '@playwright/mcp@0.0.83', '--', 'node', '-e', '0']);
    const uvx = fetchStep('serena', UVX, 'serena')!;
    assert.deepStrictEqual(uvx.argv, ['uvx', '--python', '3.13', '--exclude-newer', '2026-10-20', '--from', 'serena-agent@2.1.0', 'serena', '--help'], 'the same python, cut-off and pin; the tool runs nothing but --help');
    assert.strictEqual(uvx.what, 'serena-agent@2.1.0');
    const docker = fetchStep('gh', { command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', 'ghcr.io/github/github-mcp-server:v1.2.3'], env: { GITHUB_PERSONAL_ACCESS_TOKEN: '${GITHUB_PERSONAL_ACCESS_TOKEN}' } }, 'github')!;
    assert.deepStrictEqual(docker.argv, ['docker', 'pull', 'ghcr.io/github/github-mcp-server:v1.2.3']);
    // Windows: cmd /c stays in front, so npx.cmd resolves the way the registration resolves it
    assert.deepStrictEqual(fetchStep('pw', { command: 'cmd', args: ['/c', 'npx', ...NPX.args] })!.argv.slice(0, 4), ['cmd', '/c', 'npm', 'exec']);
    assert.strictEqual(fetchStep('c7', { type: 'http', url: 'https://mcp.context7.com/mcp' }), null, 'a hosted URL');
    assert.strictEqual(fetchStep('ls', { command: 'csharp-ls' }), null, 'a binary');
});

test('a uvx launch with no --from fetches the tool it names, and its step names that tool, not an option', () => {
    const step = fetchStep('fetch', { command: 'uvx', args: ['--python', '3.13', 'mcp-server-fetch'] });
    assert.ok(step, 'a uvx launch has a fetch step');
    assert.deepStrictEqual(step.argv, ['uvx', '--python', '3.13', 'mcp-server-fetch', '--help']);
    assert.strictEqual(step.what, 'mcp-server-fetch');
});

test('a change that keeps the package fetches nothing; a new pin, a new python or a new cut-off is fetched', () => {
    const moved = { ...NPX, args: NPX.args.map((a) => (a === '/p/a' ? '/h/b' : a)) };
    assert.strictEqual(fetchStep('pw', moved, 'playwright-chrome', NPX), null, 'a location change');
    assert.ok(fetchStep('pw', { ...NPX, args: NPX.args.map((a) => a.replace('0.0.83', '0.0.90')) }, 'playwright-chrome', NPX), 'a new pin');
    assert.ok(fetchStep('serena', { ...UVX, args: UVX.args.map((a) => (a === '3.13' ? '3.12' : a)) }, 'serena', UVX), 'a python request');
    assert.ok(fetchStep('serena', { ...UVX, args: UVX.args.map((a) => (a === '2026-10-20' ? '2026-10-27' : a)) }, 'serena', UVX), 'a cut-off');
    assert.ok(fetchStep('pw', NPX, 'playwright-chrome', { type: 'http', url: 'https://x/mcp' }), 'a hosted route that becomes a local one');
});

test('fetch.js fetches and then starts each server in turn, from its registration as read, then asks the CLI for each status', async () => {
    const w = world();
    try
    {
        const TOKEN = { command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'], env: { SENTRY_ACCESS_TOKEN: '${PT_UNSET_TOKEN}' } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { pw: NPX, serena: UVX, sentry: TOKEN } });
        const steps = [
            { ...fetchStep('pw', NPX, 'playwright-chrome')!, scope: 'project' },
            { ...fetchStep('serena', UVX, 'serena')!, env: { UV_CACHE_DIR: '${PT_TEST_CACHE:-/fallback}' }, scope: 'project' },
            { ...fetchStep('sentry', TOKEN, 'sentry')!, scope: 'project' },
        ];
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, steps, ['pw', 'serena', 'sentry', 'c7', 'pw']));
        const order: unknown[][] = [];
        const env: NodeJS.ProcessEnv = { ...w.env, PT_TEST_CACHE: '/set' };
        delete env.PT_UNSET_TOKEN;
        const res = await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env,
            runFetch: (argv: string[], o: { cwd: string; env: NodeJS.ProcessEnv }) => { order.push(['fetch', argv[0], o.env.UV_CACHE_DIR, o.cwd]); return { status: 0 }; },
            start: async (entry, o) => { order.push(['start', entry.command, o.cwd]); return { ok: true, ms: 1200 }; },
            log: () => {},
        });
        assert.deepStrictEqual(order, [
            ['fetch', 'npm', w.env.UV_CACHE_DIR, w.project], ['start', 'npx', w.project],
            ['fetch', 'uvx', '/set', w.project], ['start', 'uvx', w.project],
            ['fetch', 'npm', w.env.UV_CACHE_DIR, w.project],
        ], 'one at a time, each fetch then its start, ${VAR} expanded; a start that needs an unset variable is left out');
        assert.deepStrictEqual(res.started, ['pw', 'serena']);
        assert.match(res.skipped[0]!, /'sentry' not started: \$\{PT_UNSET_TOKEN\} is not set/);
        assert.deepStrictEqual(res.warnings, []);
        assert.deepStrictEqual(res.status.map((s) => s.name), ['pw', 'serena', 'sentry', 'c7'], 'each server once');
        assert.deepStrictEqual(w.calls().filter((a) => a[1] === 'get').map((a) => a[2]), ['pw', 'serena', 'sentry', 'c7']);
        assert.deepStrictEqual(w.writes(), [], 'fetch.js writes no registration');
    }
    finally { w.clean(); }
});

test('a step with `from` reads its registration from that folder\'s .mcp.json and starts it here, as a child folder\'s session starts a parent\'s server', async () => {
    const w = world();
    try
    {
        const parent = path.dirname(w.project);
        writeJson(path.join(parent, '.mcp.json'), { mcpServers: { pw: NPX } });
        const step = { ...fetchStep('pw', NPX, 'playwright-chrome')!, scope: 'project', from: parent };
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [step], ['pw']));
        assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).fetch[0].from, parent, 'kept in the file');
        const started: unknown[][] = [];
        const res = await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            start: async (entry, o) => { started.push([entry.args![1], o.cwd]); return { ok: true, ms: 900 }; },
            runCli: () => ({ status: 0, stdout: 'Status: ✔ Connected\n' }) as CliResult,
            log: () => {},
        });
        assert.deepStrictEqual(started, [['@playwright/mcp@0.0.83', w.project]]);
        assert.deepStrictEqual(res.warnings, []);
    }
    finally { w.clean(); }
});

test('the CLI form: a real first start is answered and stopped; a failed fetch or start is a warning that changes nothing (exit 1); a bad file exits 2', () => {
    const w = world();
    try
    {
        const server = (mode: string) => ({ command: process.execPath, args: [path.join(import.meta.dirname, 'fake-mcp-server.ts'), mode] });
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { pw: server('answer'), bad: server('exit') } });
        const pw = { ...fetchStep('pw', NPX, 'playwright-chrome')!, scope: 'project' };
        const bad = { ...fetchStep('bad', UVX, 'serena')!, name: 'bad', scope: 'project' };
        const okFile = writeJob(path.join(w.dir, 'ok.json'), fetchJob(w.project, [pw], ['pw']));
        const ok = spawnSync(process.execPath, [SCRIPT, okFile], { encoding: 'utf8', env: w.env, timeout: 60000 });
        assert.strictEqual(ok.status, 0, `${ok.stdout}${ok.stderr}`);
        assert.deepStrictEqual(w.fetches().map((f) => f.runtime), ['npm'], 'the runtime on PATH, the fake one here');
        assert.match(ok.stdout, /1\. ok {5}@playwright\/mcp@0\.0\.83 is in the cache/);
        assert.match(ok.stdout, /1\. ok {5}'pw' answered its first start in \d+\.\ds/);
        assert.match(ok.stdout, /Done\. Restart Claude Code now/);
        const badFile = writeJob(path.join(w.dir, 'bad.json'), fetchJob(w.project, [pw, bad], ['pw', 'bad']));
        const r = spawnSync(process.execPath, [SCRIPT, badFile], { encoding: 'utf8', env: { ...w.env, FAKE_RUNTIME_FAIL: 'npm' }, timeout: 60000 });
        assert.strictEqual(r.status, 1);
        assert.match(r.stdout, /1\. warn {3}could not fetch @playwright\/mcp@0\.0\.83 for 'pw' \(exit 1: npm: fake failure\) - the registration stays/);
        assert.doesNotMatch(r.stdout, /starting 'pw'/, 'nothing fetched, nothing started');
        assert.match(r.stdout, /2\. ok {5}serena-agent@2\.1\.0 is in the cache/, 'the next one still runs');
        assert.match(r.stdout, /2\. warn {3}'bad' did not answer its first start \(exited 3 before answering: fake server: cannot start\)/);
        assert.match(r.stdout, /Done, with 2 warnings\./);
        assert.deepStrictEqual(w.writes(), []);
        writeJson(path.join(w.dir, 'other.json'), { version: 9 });
        assert.strictEqual(spawnSync(process.execPath, [SCRIPT, path.join(w.dir, 'other.json')], { encoding: 'utf8', env: w.env }).status, 2);
        assert.strictEqual(spawnSync(process.execPath, [SCRIPT, path.join(w.dir, 'missing.json')], { encoding: 'utf8', env: w.env }).status, 2);
    }
    finally { w.clean(); }
});

test('the CLI form exits 2 on a fetch file that holds JSON but no fetch job object', () => {
    const w = world();
    try
    {
        for (const text of ['null', '7', '[]'])
        {
            const file = path.join(w.dir, 'odd.json');
            fs.writeFileSync(file, `${text}\n`);
            const r = spawnSync(process.execPath, [SCRIPT, file], { encoding: 'utf8', env: w.env });
            assert.strictEqual(r.status, 2, `${text}: ${r.stderr}`);
            assert.match(r.stderr, /is not a fetch file of version/, text);
        }
    }
    finally { w.clean(); }
});

test('a first start that never answers is stopped at its limit, with everything it started', async () => {
    const w = world();
    try
    {
        const marker = path.join(w.dir, 'child.pid');
        // a server that starts a child of its own and never answers
        const entry = { command: process.execPath, args: ['-e', `const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});require('fs').writeFileSync(${JSON.stringify(marker)},String(c.pid));setInterval(()=>{},1000)`] };
        const s = await realStart(entry, { cwd: w.project, env: w.env, ms: 1500 });
        assert.strictEqual(s.ok, false);
        assert.match(s.why!, /no answer in 1\.5s/);
        const pid = Number(fs.readFileSync(marker, 'utf8'));
        for (let i = 0; i < 20 && alive(pid); i++) await new Promise((r) => setTimeout(r, 100));
        assert.strictEqual(alive(pid), false, 'the server\'s own child is gone too');
    }
    finally { w.clean(); }
});

test('a first start that prints a JSON line that is no object reads on, and takes the answer after it', async () => {
    const w = world();
    try
    {
        const entry = { command: process.execPath, args: ['-e', `process.stdout.write('null\\n7\\n');process.stdin.once('data',()=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:1,result:{}})+'\\n'));setInterval(()=>{},1000)`] };
        const s = await realStart(entry, { cwd: w.project, env: w.env, ms: 10000 });
        assert.strictEqual(s.ok, true, s.why ?? '');
    }
    finally { w.clean(); }
});

test('fetch removes <tmp> when it ends', () => {
    const w = world();
    try
    {
        const t = tempOf(w);
        const dir = t.made();
        const file = writeJob(path.join(dir, 'fetch.json'), fetchJob(w.project, [], []));
        const r = spawnSync(process.execPath, [SCRIPT, file], { encoding: 'utf8', env: t.env, timeout: 60000 });
        assert.strictEqual(r.status, 0, r.stdout + r.stderr);
        assert.ok(!fs.existsSync(dir), 'the folder the command shared is gone');
        // a fetch file in a folder this plugin did not make: left, and said
        const mine = writeJob(path.join(w.dir, 'mine', 'fetch.json'), fetchJob(w.project, [], []));
        const k = spawnSync(process.execPath, [SCRIPT, mine], { encoding: 'utf8', env: t.env, timeout: 60000 });
        assert.strictEqual(k.status, 0, k.stdout + k.stderr);
        assert.ok(fs.existsSync(mine));
        assert.match(k.stdout, /left as it is/);
    }
    finally { w.clean(); }
});

test('the fake server logs its tag and working folder when it starts, and only when asked', () => {
    const w = world();
    try
    {
        const log = path.join(w.dir, 'starts.log');
        const fake = path.join(import.meta.dirname, 'fake-mcp-server.ts');
        const init = `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`;
        const r = spawnSync(process.execPath, [fake, 'answer', '--log', log, '--tag', 'p-api'], { cwd: w.dir, input: init, encoding: 'utf8', timeout: 5000 });
        assert.match(r.stdout, /"serverInfo"/, 'it still answers initialize');
        assert.strictEqual(r.status, 0, 'it exits when its stdin closes');
        assert.deepStrictEqual(fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), [{ tag: 'p-api', cwd: fs.realpathSync(w.dir) }]);
        spawnSync(process.execPath, [fake, 'answer'], { cwd: w.dir, input: init, encoding: 'utf8', timeout: 1500 });
        assert.strictEqual(fs.readFileSync(log, 'utf8').trim().split('\n').length, 1, 'no --log, no line');
    }
    finally { w.clean(); }
});

test('writeJob with append adds to a fetch file already there: its steps stay as written, the checks once each', () => {
    const w = world();
    try
    {
        const file = path.join(w.dir, 'tmp', 'fetch.json');
        const serena = { ...fetchStep('serena', UVX, 'serena')!, scope: 'user' };
        writeJob(file, fetchJob(w.project, [serena], ['serena']));
        const first = JSON.parse(fs.readFileSync(file, 'utf8'));
        const pw = { ...fetchStep('pw', NPX, 'playwright-chrome')!, scope: 'project' };
        assert.strictEqual(writeJob(file, fetchJob(w.project, [pw], ['pw', 'serena']), { append: true }), file);
        const both = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.deepStrictEqual(both.fetch[0], first.fetch[0], 'the step already there is not rewritten');
        assert.deepStrictEqual(both.fetch.map((s: { name: string; scope: string; what: string }) => [s.name, s.scope, s.what]), [['serena', 'user', 'serena-agent@2.1.0'], ['pw', 'project', '@playwright/mcp@0.0.83']]);
        assert.deepStrictEqual(both.check, ['serena', 'pw']);
        // with no file there yet, append writes a new one
        const fresh = path.join(w.dir, 'tmp2', 'fetch.json');
        writeJob(fresh, fetchJob(w.project, [pw], ['pw']), { append: true });
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(fresh, 'utf8')).check, ['pw']);
    }
    finally { w.clean(); }
});

test('a bridge entry fetches its mcp-remote pin with its cut-off', () => {
    const env = { npm_config_before: '2026-11-11T23:59:59Z' };
    const tail = ['https://mcp.sentry.dev/mcp/{SENTRY_ORG}', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.16.0'];
    const posix = fetchStep('sentry', { command: 'node', args: ['/work/shop/.alfred-tools/mcp-bridge.js', ...tail], env }, 'sentry')!;
    assert.deepStrictEqual(posix.argv, ['npm', 'exec', '--yes', '--package', 'mcp-remote@0.16.0', '--', 'node', '-e', '0']);
    assert.strictEqual(posix.what, 'mcp-remote@0.16.0');
    assert.deepStrictEqual(posix.env, env);
    const win = fetchStep('sentry', { command: 'node', args: ['C:\\work\\shop\\.alfred-tools\\mcp-bridge.js', ...tail], env }, 'sentry')!;
    assert.deepStrictEqual(win.argv.slice(0, 4), ['cmd', '/c', 'npm', 'exec']);
});

test('the fetch job fetches a bridge\'s mcp-remote but never starts the bridge', async () => {
    const w = world();
    try
    {
        const BRIDGE = { command: 'node', args: [path.join(w.project, '.alfred-tools', 'mcp-bridge.js'), 'https://mcp.sentry.dev/mcp/{SENTRY_ORG}', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.16.0'], env: { npm_config_before: '2026-11-11T23:59:59Z' } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { sentry: BRIDGE } });
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [{ ...fetchStep('sentry', BRIDGE, 'sentry')!, scope: 'project' }], []));
        const started: unknown[] = [];
        const lines: string[] = [];
        const res = await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            start: async (entry) => { started.push(entry); return { ok: true, ms: 1 }; },
            log: (...a) => lines.push(a.join(' ')),
        });
        assert.deepStrictEqual(res.fetched, ['mcp-remote@0.16.0']);
        assert.deepStrictEqual(started, []);
        assert.deepStrictEqual(res.skipped, ["'sentry' not started: a bridge has no first-run work beyond its package"]);
    }
    finally { w.clean(); }
});

test('fetch fetches mcp-remote for a shared sign-in entry and does not start it', async () => {
    const w = world();
    try
    {
        const SIGNIN = { type: 'stdio', command: 'npx', args: ['-y', 'mcp-remote@0.16.0', 'https://mcp.atlassian.com/v1/mcp'], env: { npm_config_before: '2026-11-11T23:59:59Z', MCP_REMOTE_CONFIG_DIR: path.join(w.project, '.alfred-tools') } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: SIGNIN } });
        const step = fetchStep('atlassian', SIGNIN, 'atlassian')!;
        assert.strictEqual(step.what, 'mcp-remote@0.16.0');
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [{ ...step, scope: 'project' }], []));
        const started: unknown[] = [];
        const res = await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            start: async (entry) => { started.push(entry); return { ok: true, ms: 1 }; },
            log: () => {},
        });
        assert.deepStrictEqual(res.fetched, ['mcp-remote@0.16.0']);
        assert.deepStrictEqual(started, []);
        assert.strictEqual(res.skipped.length, 1);
        assert.match(res.skipped[0]!, /^'atlassian' not started: its first start opens the sign-in/);
        assert.ok(res.skipped[0]!.includes('dist/sign-in.mjs atlassian project'), 'the skip line names the sign-in command with the server and its scope');
    }
    finally { w.clean(); }
});

test('fetch empties base_modes after serena\'s first start', async () => {
    const w = world();
    try
    {
        const home = path.join(w.project, '.alfred-tools', 'serena');
        const S = { command: 'uvx', args: [...UVX.args], env: { SERENA_HOME: home } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { serena: S } });
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [{ ...fetchStep('serena', S, 'serena')!, scope: 'project' }], []));
        const lines: string[] = [];
        const res = await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            // serena writes its config at its first start
            start: async (entry) => { fs.mkdirSync(entry.env!.SERENA_HOME!, { recursive: true }); fs.writeFileSync(path.join(entry.env!.SERENA_HOME!, 'serena_config.yml'), 'base_modes:\n- interactive\n- editing\nauth_secret: s3cr3t-fixture\n'); return { ok: true, ms: 1 }; },
            log: (...a) => lines.push(a.join(' ')),
        });
        assert.deepStrictEqual(res.started, ['serena']);
        assert.strictEqual(fs.readFileSync(path.join(home, 'serena_config.yml'), 'utf8'), `base_modes: []\nauth_secret: s3cr3t-fixture\n${serenaFolderLine(home)}\n`);
        assert.ok(lines.some((l) => l.includes(`set base_modes: [] in ${path.join(home, 'serena_config.yml')}`)), lines.join('\n'));
        assert.ok(!lines.join('\n').includes('s3cr3t'));
    }
    finally { w.clean(); }
});

test('after serena\'s first start the folder key is checked', async () => {
    const w = world();
    try
    {
        const home = path.join(w.project, '.alfred-tools', 'serena');
        const S = { command: 'uvx', args: [...UVX.args], env: { SERENA_HOME: home } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { serena: S } });
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [{ ...fetchStep('serena', S, 'serena')!, scope: 'project' }], []));
        // the install wrote the minimal file; serena's first start saves its own without the key
        fs.mkdirSync(home, { recursive: true });
        fs.writeFileSync(path.join(home, 'serena_config.yml'), `projects: []\nbase_modes: []\n${serenaFolderLine(home)}\n`);
        const lines: string[] = [];
        await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            start: async (entry) => { fs.writeFileSync(path.join(entry.env!.SERENA_HOME!, 'serena_config.yml'), 'projects: []\nauth_secret: s3cr3t-fixture\n'); return { ok: true, ms: 1 }; },
            log: (...a) => lines.push(a.join(' ')),
        });
        const config = fs.readFileSync(path.join(home, 'serena_config.yml'), 'utf8');
        assert.ok(config.includes(serenaFolderLine(home)), config);
        assert.ok(lines.some((l) => l.includes('dropped project_serena_folder_location') && l.includes(`serena: project folders set to ${home}/projects`)), lines.join('\n'));
        assert.ok(!lines.join('\n').includes('s3cr3t'));
        // a key serena kept is not announced again
        const kept: string[] = [];
        await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), { env: w.env, runFetch: () => ({ status: 0 }), start: async () => ({ ok: true, ms: 1 }), log: (...a) => kept.push(a.join(' ')) });
        assert.ok(!kept.some((l) => l.includes('project folders set')), kept.join('\n'));
    }
    finally { w.clean(); }
});

test('when serena\'s first start leaves another folder value the log names the value it replaced, and no other config content', async () => {
    const w = world();
    try
    {
        const home = path.join(w.project, '.alfred-tools', 'serena');
        const S = { command: 'uvx', args: [...UVX.args], env: { SERENA_HOME: home } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { serena: S } });
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [{ ...fetchStep('serena', S, 'serena')!, scope: 'project' }], []));
        fs.mkdirSync(home, { recursive: true });
        fs.writeFileSync(path.join(home, 'serena_config.yml'), `projects: []\nbase_modes: []\n${serenaFolderLine(home)}\n`);
        const lines: string[] = [];
        await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            start: async (entry) => { fs.writeFileSync(path.join(entry.env!.SERENA_HOME!, 'serena_config.yml'), "projects: []\nauth_secret: s3cr3t-fixture\nproject_serena_folder_location: '/elsewhere/serena-projects'\n"); return { ok: true, ms: 1 }; },
            log: (...a) => lines.push(a.join(' ')),
        });
        const text = lines.join('\n');
        assert.ok(lines.some((l) => l.includes('project_serena_folder_location') && l.includes('/elsewhere/serena-projects') && l.includes(`serena: project folders set to ${home}/projects`)), text);
        assert.ok(!text.includes('s3cr3t'), 'no other config content is printed');
        assert.ok(fs.readFileSync(path.join(home, 'serena_config.yml'), 'utf8').includes(serenaFolderLine(home)));
    }
    finally { w.clean(); }
});

test('Windows passes one quoted command line', () => {
    const argv = ['npx', '-y', 'a b@1'];
    assert.deepStrictEqual(fetchSpawnArgs(argv, 'win32'), { file: ['npx', ...argv.slice(1).map(cmdArg)].join(' '), args: [], shell: true });
    // a `&`, `|` or `%` stays inert through both cmd reads: caret-escaped twice
    assert.deepStrictEqual(fetchSpawnArgs(['npm', 'exec', '--package', 'a&b|c%d@1'], 'win32'), { file: 'npm ^^^"exec^^^" ^^^"--package^^^" ^^^"a^^^&b^^^|c^^^%d@1^^^"', args: [], shell: true });
    // the `cmd /c` fetchStep puts in front on Windows would add a third read: dropped
    assert.deepStrictEqual(fetchSpawnArgs(['cmd', '/c', 'npm', 'exec', '--yes'], 'win32'), { file: 'npm ^^^"exec^^^" ^^^"--yes^^^"', args: [], shell: true });
    // fetchStep's uvx and docker argvs are real .exe programs, which get one cmd read: one caret level, never the shim's two
    const uvxArgv = fetchStep('serena', { command: 'uvx', args: ['--from', 'git+https://example.com/acme/serena@v1', 'serena', 'start-mcp-server'] }, 'serena')!.argv;
    assert.deepStrictEqual(fetchSpawnArgs(uvxArgv, 'win32'), { file: 'uvx ^"--from^" ^"git+https://example.com/acme/serena@v1^" ^"serena^" ^"--help^"', args: [], shell: true });
    assert.deepStrictEqual(fetchSpawnArgs(['docker', 'pull', 'ghcr.io/acme/tool:v1'], 'win32'), { file: 'docker ^"pull^" ^"ghcr.io/acme/tool:v1^"', args: [], shell: true });
    assert.deepStrictEqual(fetchSpawnArgs(['cmd', '/c', 'uvx', '--help'], 'win32'), { file: 'uvx ^"--help^"', args: [], shell: true });
    assert.deepStrictEqual(fetchSpawnArgs(argv, 'darwin'), { file: 'npx', args: ['-y', 'a b@1'], shell: false });
    assert.deepStrictEqual(fetchSpawnArgs(['uvx', '--help'], 'linux'), { file: 'uvx', args: ['--help'], shell: false });
    // the caller's shim value, from the file the name resolved to, wins over the name: a Volta npm.exe is one level
    assert.deepStrictEqual(fetchSpawnArgs(['npm', 'exec', 'a&b'], 'win32', false), { file: 'npm ^"exec^" ^"a^&b^"', args: [], shell: true });
});
