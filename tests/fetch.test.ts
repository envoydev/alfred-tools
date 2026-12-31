import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { world, writeJson, FETCH_NPX as NPX, FETCH_UVX as UVX, stepOf } from './helpers.ts';
import { fetchStep } from '../scripts/entries/names.ts';
import { writeJob, fetchJob, runFetchJob, fetchSpawnArgs, nextLines } from '../scripts/apply/fetch.ts';
import { cmdArg } from '../scripts/core/cmd-line.ts';
import type { CliResult } from '../scripts/core/types.ts';

test('a fetch step fetches exactly what the registration launches, and nothing for a launch with nothing to fetch', () => {
    assert.deepStrictEqual(stepOf('pw', NPX, 'playwright-chrome').argv, ['npm', 'exec', '--yes', '--package', '@playwright/mcp@0.0.83', '--', 'node', '-e', '0']);
    const uvx = stepOf('serena', UVX, 'serena');
    assert.deepStrictEqual(uvx.argv, ['uvx', '--python', '3.13', '--exclude-newer', '2026-10-20', '--from', 'serena-agent@2.1.0', 'serena', '--help'], 'the same python, cut-off and pin; the tool runs nothing but --help');
    assert.strictEqual(uvx.what, 'serena-agent@2.1.0');
    const docker = stepOf('gh', { command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', 'ghcr.io/github/github-mcp-server:v1.2.3'], env: { GITHUB_PERSONAL_ACCESS_TOKEN: '${GITHUB_PERSONAL_ACCESS_TOKEN}' } }, 'github');
    assert.deepStrictEqual(docker.argv, ['docker', 'pull', 'ghcr.io/github/github-mcp-server:v1.2.3']);
    // Windows: cmd /c stays in front, so npx.cmd resolves the way the registration resolves it
    assert.deepStrictEqual(stepOf('pw', { command: 'cmd', args: ['/c', 'npx', ...NPX.args] }).argv.slice(0, 4), ['cmd', '/c', 'npm', 'exec']);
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

test('fetch fetches and then starts each server in turn, from its registration as read, then asks the CLI for each status', async () => {
    const w = world();
    try
    {
        const TOKEN = { command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'], env: { SENTRY_ACCESS_TOKEN: '${PT_UNSET_TOKEN}' } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { pw: NPX, serena: UVX, sentry: TOKEN } });
        const steps = [
            { ...stepOf('pw', NPX, 'playwright-chrome'), scope: 'project' },
            { ...stepOf('serena', UVX, 'serena'), env: { UV_CACHE_DIR: '${PT_TEST_CACHE:-/fallback}' }, scope: 'project' },
            { ...stepOf('sentry', TOKEN, 'sentry'), scope: 'project' },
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
        assert.match((res.skipped[0] ?? ''), /'sentry' not started: \$\{PT_UNSET_TOKEN\} is not set/);
        assert.deepStrictEqual(res.warnings, []);
        assert.deepStrictEqual(res.status.map((s) => s.name), ['pw', 'serena', 'sentry', 'c7'], 'each server once');
        assert.deepStrictEqual(w.calls().filter((a) => a[1] === 'get').map((a) => a[2]), ['pw', 'serena', 'sentry', 'c7']);
        assert.deepStrictEqual(w.writes(), [], 'fetch writes no registration');
    }
    finally { w.clean(); }
});

test('a step with `from` reads its registration from that folder\'s .mcp.json and starts it here, as a child folder\'s session starts a parent\'s server', async () => {
    const w = world();
    try
    {
        const parent = path.dirname(w.project);
        writeJson(path.join(parent, '.mcp.json'), { mcpServers: { pw: NPX } });
        const step = { ...stepOf('pw', NPX, 'playwright-chrome'), scope: 'project', from: parent };
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [step], ['pw']));
        assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).fetch[0].from, parent, 'kept in the file');
        const started: unknown[][] = [];
        const res = await runFetchJob(JSON.parse(fs.readFileSync(file, 'utf8')), {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            start: async (entry, o) => { started.push([entry.args![1], o.cwd]); return { ok: true, ms: 900 }; },
            runCli: (): CliResult => ({ status: 0, stdout: 'Status: ✔ Connected\n', stderr: '', error: null, signal: null }),
            log: () => {},
        });
        assert.deepStrictEqual(started, [['@playwright/mcp@0.0.83', w.project]]);
        assert.deepStrictEqual(res.warnings, []);
    }
    finally { w.clean(); }
});


test('writeJob with append adds to a fetch file already there: its steps stay as written, the checks once each', () => {
    const w = world();
    try
    {
        const file = path.join(w.dir, 'tmp', 'fetch.json');
        const serena = { ...stepOf('serena', UVX, 'serena'), scope: 'user' };
        writeJob(file, fetchJob(w.project, [serena], ['serena']));
        const first = JSON.parse(fs.readFileSync(file, 'utf8'));
        const pw = { ...stepOf('pw', NPX, 'playwright-chrome'), scope: 'project' };
        assert.strictEqual(writeJob(file, fetchJob(w.project, [pw], ['pw', 'serena']), { append: true }), file);
        const both = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.deepStrictEqual(both.fetch[0], first.fetch[0], 'the step already there is not rewritten');
        assert.deepStrictEqual(both.fetch.map((s: { name: string; scope: string; what: string }) => [s.name, s.scope, s.what]), [['serena', 'user', 'serena-agent@2.1.0'], ['pw', 'project', '@playwright/mcp@0.0.83']]);
        assert.deepStrictEqual(both.check, ['serena', 'pw']);
        // with no file there yet, append writes a new one
        const fresh = path.join(w.dir, 'tmp2', 'fetch.json');
        writeJob(fresh, fetchJob(w.project, [pw], ['pw']), { append: true });
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(fresh, 'utf8')).check, ['pw']);
        // a file there that is not a fetch job is replaced, never appended to
        fs.writeFileSync(fresh, '{}\n');
        writeJob(fresh, fetchJob(w.project, [pw], ['pw']), { append: true });
        const replaced = JSON.parse(fs.readFileSync(fresh, 'utf8'));
        assert.deepStrictEqual([replaced.fetch.length, replaced.check], [1, ['pw']]);
    }
    finally { w.clean(); }
});

test('a bridge entry fetches its mcp-remote pin with its cut-off', () => {
    const env = { npm_config_before: '2026-11-11T23:59:59Z' };
    const tail = ['https://mcp.sentry.dev/mcp/{SENTRY_ORG}', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.16.0'];
    const posix = stepOf('sentry', { command: 'node', args: ['/work/shop/.alfred-tools/mcp-bridge.js', ...tail], env }, 'sentry');
    assert.deepStrictEqual(posix.argv, ['npm', 'exec', '--yes', '--package', 'mcp-remote@0.16.0', '--', 'node', '-e', '0']);
    assert.strictEqual(posix.what, 'mcp-remote@0.16.0');
    assert.deepStrictEqual(posix.env, env);
    const win = stepOf('sentry', { command: 'node', args: ['C:\\work\\shop\\.alfred-tools\\mcp-bridge.js', ...tail], env }, 'sentry');
    assert.deepStrictEqual(win.argv.slice(0, 4), ['cmd', '/c', 'npm', 'exec']);
});

test('the fetch job fetches a bridge\'s mcp-remote but never starts the bridge', async () => {
    const w = world();
    try
    {
        const BRIDGE = { command: 'node', args: [path.join(w.project, '.alfred-tools', 'mcp-bridge.js'), 'https://mcp.sentry.dev/mcp/{SENTRY_ORG}', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.16.0'], env: { npm_config_before: '2026-11-11T23:59:59Z' } };
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { sentry: BRIDGE } });
        const file = writeJob(path.join(w.dir, 'tmp', 'fetch.json'), fetchJob(w.project, [{ ...stepOf('sentry', BRIDGE, 'sentry'), scope: 'project' }], []));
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
        const step = stepOf('atlassian', SIGNIN, 'atlassian');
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
        assert.match((res.skipped[0] ?? ''), /^'atlassian' not started: its first start opens the sign-in/);
        assert.ok((res.skipped[0] ?? '').includes('dist/sign-in.mjs atlassian project'), 'the skip line names the sign-in command with the server and its scope');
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
    const uvxArgv = stepOf('serena', { command: 'uvx', args: ['--from', 'git+https://example.com/acme/serena@v1', 'serena', 'start-mcp-server'] }, 'serena').argv;
    assert.deepStrictEqual(fetchSpawnArgs(uvxArgv, 'win32'), { file: 'uvx ^"--from^" ^"git+https://example.com/acme/serena@v1^" ^"serena^" ^"--help^"', args: [], shell: true });
    assert.deepStrictEqual(fetchSpawnArgs(['docker', 'pull', 'ghcr.io/acme/tool:v1'], 'win32'), { file: 'docker ^"pull^" ^"ghcr.io/acme/tool:v1^"', args: [], shell: true });
    assert.deepStrictEqual(fetchSpawnArgs(['cmd', '/c', 'uvx', '--help'], 'win32'), { file: 'uvx ^"--help^"', args: [], shell: true });
    assert.deepStrictEqual(fetchSpawnArgs(argv, 'darwin'), { file: 'npx', args: ['-y', 'a b@1'], shell: false });
    assert.deepStrictEqual(fetchSpawnArgs(['uvx', '--help'], 'linux'), { file: 'uvx', args: ['--help'], shell: false });
    // the caller's shim value, from the file the name resolved to, wins over the name: a Volta npm.exe is one level
    assert.deepStrictEqual(fetchSpawnArgs(['npm', 'exec', 'a&b'], 'win32', false), { file: 'npm ^"exec^" ^"a^&b^"', args: [], shell: true });
});

// ---- a server set up for Cursor only (spec D7) ------------------------------------------------------------------------

test('the next-fetch lines leave the status part out when no Claude Code server is checked', () => {
    const step = { ...stepOf('pw', NPX, 'playwright-chrome'), scope: 'project', app: 'cursor' as const };
    assert.strictEqual(nextLines('/t/fetch.json', fetchJob('/p', [step], [], ['cursor']))[1], '  fetches @playwright/mcp@0.0.83 and starts each once');
    assert.strictEqual(nextLines('/t/fetch.json', fetchJob('/p', [step], ['a', 'b']))[1], '  fetches @playwright/mcp@0.0.83 and starts each once, then reports the status of a, b (claude mcp get)');
});

test('a step for Cursor starts the entry in Cursor\'s file and ends on Cursor\'s restart line', async () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.cursor', 'mcp.json'), { mcpServers: { pw: NPX } });
        const step = { ...stepOf('pw', NPX, 'playwright-chrome'), scope: 'project', app: 'cursor' as const };
        const job = fetchJob(w.project, [step], [], ['cursor']);
        const started: unknown[][] = [];
        const lines: string[] = [];
        const res = await runFetchJob(job, {
            env: w.env,
            runFetch: () => ({ status: 0 }),
            start: async (entry, o) => { started.push([entry.args![1], o.cwd]); return { ok: true, ms: 900 }; },
            log: (...parts) => lines.push(parts.join(' ')),
        });
        assert.deepStrictEqual(started, [['@playwright/mcp@0.0.83', w.project]]);
        assert.deepStrictEqual(res.warnings, []);
        assert.strictEqual(lines.at(-1)?.trim(), 'Done. Restart Cursor, and approve the server when it asks.');
        assert.deepStrictEqual(w.calls(), []);
    }
    finally { w.clean(); }
});

test('a job with no apps ends on Claude Code\'s line, and appending joins the two lists of apps', async () => {
    const w = world();
    try
    {
        const lines: string[] = [];
        await runFetchJob({ version: 1, project: w.project, fetch: [], check: [] }, { env: w.env, log: (...parts) => lines.push(parts.join(' ')) });
        assert.strictEqual(lines.at(-1)?.trim(), 'Done. Restart Claude Code now so the registrations load.');
        const file = path.join(w.dir, 'tmp', 'fetch.json');
        writeJob(file, fetchJob(w.project, [], [], ['cursor']));
        writeJob(file, fetchJob(w.project, [], []), { append: true });
        const joined = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.deepStrictEqual([...joined.apps].sort(), ['claude', 'cursor']);
        lines.length = 0;
        await runFetchJob(joined, { env: w.env, log: (...parts) => lines.push(parts.join(' ')) });
        assert.strictEqual(lines.at(-1)?.trim(), 'Done. Restart Claude Code now so the registrations load. Restart Cursor, and approve the server when it asks.');
    }
    finally { w.clean(); }
});
