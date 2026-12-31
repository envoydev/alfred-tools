import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { alive, world, writeJson } from './helpers.ts';
import { oauthStub, MCP_PATH } from './fake-oauth-http.ts';
import { signInCommand } from '../scripts/sign-in/sign-in.ts';
import { runSignInCommand } from '../scripts/sign-in/command.ts';
import { EventEmitter } from 'node:events';
import { realRun, signIn, signInSpawnArgs, stopClientOnSignal, stopRunningClients } from '../scripts/sign-in/effects.ts';
import { RUN_TIMEOUT_MS } from '../scripts/sign-in/constants.ts';
import { SIGN_IN_CLIENT } from '../scripts/entries/constants.ts';
import { signInMetadataOf } from '../scripts/entries/sign-in.ts';
import { needsUserName } from '../scripts/entries/client-name.ts';
import { cmdArg } from '../scripts/core/claude-cli.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { RunResult, SignInRun } from '../scripts/sign-in/types.ts';
import type { World } from './types.ts';

const URL_OF = 'https://mcp.atlassian.com/v1/mcp';
const CUTOFF = '2026-11-11T23:59:59Z';
// the client line the inline form holds for a URL: nameless, or GitLab's; an Atlassian URL has none - its sign-in runs through the bridge
const namedFor = (url: string) => [SIGN_IN_CLIENT.flag, signInMetadataOf(url)];
const SENTRY_URL = 'https://mcp.sentry.dev/mcp';
const NAMED = namedFor(SENTRY_URL);
// the folder the current form points mcp-remote at: <root>/sign-in (ruling 15)
const homeOf = (root: string) => (root.includes('\\') ? `${root}\\sign-in` : path.posix.join(root, 'sign-in'));
// the current shared sign-in form for a root
// (an Atlassian URL runs through the root's bridge, which adds the client name from .mcps-secrets)
const launchOf = (root: string, url: string) => (needsUserName(url)
    ? { command: 'node', args: [path.join(root, 'mcp-bridge.js'), '--client-name', 'ATLASSIAN_CLIENT_NAME', '--', 'npx', '-y', 'mcp-remote@0.16.0', url] }
    : { command: 'npx', args: ['-y', 'mcp-remote@0.16.0', url, ...namedFor(url)] });
const entryAt = (root: string, url = URL_OF, launch: { command: string; args: string[] } = launchOf(root, url)): ServerEntry =>
    ({ type: 'stdio', ...launch, env: { npm_config_before: CUTOFF, MCP_REMOTE_CONFIG_DIR: homeOf(root) } });
// the file mcp-remote 0.16.0 writes the sign-in to: <config dir>/mcp-remote-v1/<md5 of the URL>_tokens.json (docs/sources.md)
const tokensFileOf = (root: string, url: string) => path.join(homeOf(root), 'mcp-remote-v1', `${crypto.createHash('md5').update(url).digest('hex')}_tokens.json`);
const never: SignInRun = async () => { throw new Error('the client must not start'); };

test('signInCommand builds the client line from the registration', () => {
    const entry = entryAt('/work/shop/.alfred-tools', SENTRY_URL);
    const posix = signInCommand(entry, 'darwin')!;
    assert.strictEqual(posix.command, 'npx');
    assert.deepStrictEqual(posix.args, ['-y', '-p', 'mcp-remote@0.16.0', 'mcp-remote-client', SENTRY_URL, '--auth-timeout', '300', ...NAMED]);
    assert.deepStrictEqual(posix.env, { npm_config_before: CUTOFF, MCP_REMOTE_CONFIG_DIR: '/work/shop/.alfred-tools/sign-in' });

    const winEntry = entryAt('C:\\my work\\.alfred-tools', SENTRY_URL, { command: 'cmd', args: ['/c', 'npx', '-y', 'mcp-remote@0.16.0', SENTRY_URL, ...NAMED] });
    const win = signInCommand(winEntry, 'win32')!;
    assert.strictEqual(win.command, 'cmd');
    assert.deepStrictEqual(win.args, ['/c', 'npx', '-y', '-p', 'mcp-remote@0.16.0', 'mcp-remote-client', SENTRY_URL, '--auth-timeout', '300', ...NAMED]);
    assert.strictEqual(win.env['MCP_REMOTE_CONFIG_DIR'], 'C:\\my work\\.alfred-tools\\sign-in');
    assert.strictEqual(win.env['npm_config_before'], CUTOFF);

    assert.strictEqual(signInCommand({ type: 'http', url: URL_OF }, 'darwin'), null, 'a plain http entry');
    assert.strictEqual(signInCommand({ command: 'npx', args: ['-y', 'mcp-remote@0.16.0', URL_OF] }, 'darwin'), null, 'mcp-remote with no sign-in folder is not the plugin\'s');
});

test('an atlassian registration signs in through its bridge, which adds the client name; no name is on the line', () => {
    const bridge = path.join('/work/shop/.alfred-tools', 'mcp-bridge.js');
    const entry = entryAt('/work/shop/.alfred-tools');
    const posix = signInCommand(entry, 'darwin')!;
    assert.strictEqual(posix.command, 'node');
    assert.deepStrictEqual(posix.args, [bridge, '--client-name', 'ATLASSIAN_CLIENT_NAME', '--', 'npx', '-y', '-p', 'mcp-remote@0.16.0', 'mcp-remote-client', URL_OF, '--auth-timeout', '300']);
    assert.strictEqual(signInCommand(entry, 'win32')!.command, 'node', 'the bridge starts npx through cmd on Windows');
    assert.deepStrictEqual(posix.env, { npm_config_before: CUTOFF, MCP_REMOTE_CONFIG_DIR: '/work/shop/.alfred-tools/sign-in' });
    assert.ok(!posix.args.includes(SIGN_IN_CLIENT.flag), 'the metadata flag is the bridge\'s to add');
});

test('sign-in against the fake OAuth server stores tokens and prints none', async () => {
    const w = world();
    const oauth = await oauthStub();
    try
    {
        const url = `${oauth.base}${MCP_PATH}`;
        const root = path.join(w.project, '.alfred-tools');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entryAt(root, url) } });
        const ran: { command: string; args: string[]; env: Record<string, string | undefined> }[] = [];
        const run: SignInRun = async (command, args, options) =>
        {
            ran.push({ command, args, env: options.env });
            fs.mkdirSync(path.dirname(tokensFileOf(root, url)), { recursive: true });
            fs.writeFileSync(tokensFileOf(root, url), JSON.stringify({ access_token: 'tok-123', refresh_token: 'tok-456' }));
            return { status: 0, error: null, signal: null };
        };
        const result = await signIn('atlassian', 'project', { env: w.env, run, project: w.project });
        assert.deepStrictEqual(result, { ok: true, line: 'signed in' });
        assert.strictEqual(ran.length, 1);
        assert.strictEqual(ran[0]!.env['MCP_REMOTE_CONFIG_DIR'], homeOf(root), 'the registration\'s sign-in folder reaches the client');
        assert.ok(ran[0]!.args.includes(url) && ran[0]!.args.includes('mcp-remote-client'));

        const printed: string[] = [];
        const code = await runSignInCommand(['atlassian', 'project'], { env: w.env, run, project: w.project, log: (...lines: string[]) => printed.push(...lines) });
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(printed, ['atlassian: signed in']);
        assert.ok(!printed.join('\n').includes('tok-'), 'no token text is printed');
    }
    finally { await oauth.close(); w.clean(); }
});

test('sign-in names the exit code of a client that failed, and a client that exited 0 without storing a sign-in', async () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entryAt(root) } });
        const failed = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: async () => ({ status: 3, error: null, signal: null }) });
        assert.strictEqual(failed.ok, false);
        assert.match(failed.line, /exit 3/);
        const empty = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: async () => ({ status: 0, error: null, signal: null }) });
        assert.strictEqual(empty.ok, false);
        assert.match(empty.line, /no sign-in was stored/);
        const timedOut = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: async () => ({ status: null, error: null, signal: 'SIGTERM' }) });
        assert.strictEqual(timedOut.ok, false);
        assert.match(timedOut.line, /stopped by SIGTERM/);
        const spawnFailed = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: async () => ({ status: null, error: new Error('spawn npx ENOENT'), signal: null }) });
        assert.strictEqual(spawnFailed.ok, false);
        assert.match(spawnFailed.line, /spawn npx ENOENT/);
        const printed: string[] = [];
        assert.strictEqual(await runSignInCommand(['atlassian', 'project'], { env: w.env, project: w.project, run: async () => ({ status: 3, error: null, signal: null }), log: (...lines: string[]) => printed.push(...lines) }), 1);
        assert.match(printed.join('\n'), /atlassian: .*exit 3/);
    }
    finally { w.clean(); }
});

test('sign-in refuses a server that is missing or not in the shared sign-in form, and starts nothing', async () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { plain: { type: 'http', url: URL_OF } } });
        const missing = await signIn('nope', 'project', { env: w.env, project: w.project, run: never });
        assert.strictEqual(missing.ok, false);
        assert.match(missing.line, /no server 'nope' at project scope/);
        const plain = await signIn('plain', 'project', { env: w.env, project: w.project, run: never });
        assert.strictEqual(plain.ok, false);
        assert.match(plain.line, /not the shared sign-in/);
        assert.strictEqual(await runSignInCommand(['plain'], { env: w.env, project: w.project, run: never, log: () => {} }), 2, 'a missing scope is a usage error');
        assert.strictEqual(await runSignInCommand(['plain', 'elsewhere'], { env: w.env, project: w.project, run: never, log: () => {} }), 2, 'an unknown scope is a usage error');
    }
    finally { w.clean(); }
});

test('each command runs sign-in.mjs with a timeout of 330000 or more, through Monitor so the link line arrives while it waits', () => {
    for (const command of ['update', 'configure', 'install'])
    {
        const text = fs.readFileSync(path.join(import.meta.dirname, '..', 'commands', `${command}.md`), 'utf8');
        const at = text.indexOf('dist/sign-in.mjs');
        assert.ok(at >= 0, `${command}.md calls sign-in.mjs`);
        // Monitor's `timeout_ms` or the Bash tool's `timeout`: one of them, 330000 or more
        const near = /timeout(?:_ms)?: (\d+)/.exec(text.slice(at, at + 1500));
        assert.ok(near && Number(near[1]) >= 330000, `${command}.md gives the sign-in call a timeout of 330000 or more`);
        const section = text.slice(at, at + 2500);
        assert.match(section, /Monitor tool/, `${command}.md runs sign-in.mjs with the Monitor tool`);
        assert.match(section, /run_in_background: true/, `${command}.md names the Bash background fallback`);
        assert.match(section, /no browser opened/, `${command}.md lists the link line sign-in.mjs prints`);
        assert.match(section, /ssh -L <port>:localhost:<port>/, `${command}.md says how to reach the callback on a remote machine`);
        const allowed = /^allowed-tools:.*$/m.exec(text);
        assert.ok(!allowed || !allowed[0].includes('sign-in.mjs'), `${command}.md does not pre-approve sign-in.mjs`);
    }
});

test('signInSpawnArgs: Windows is one command line read twice (cmdArg\'s two reads), POSIX the plain array', () => {
    const url = 'https://mcp.example.com/v1/mcp?a=1&b=2|c%PATH%';
    const args = ['-y', '-p', 'mcp-remote@0.16.0', 'mcp-remote-client', url, '--auth-timeout', '300'];
    const win = signInSpawnArgs('cmd', ['/c', 'npx', ...args], 'win32');
    assert.deepStrictEqual(win, { file: ['npx', ...args.map(cmdArg)].join(' '), args: [], shell: true });
    assert.ok(!win.file.includes('cmd /c'), 'no inner cmd /c, which would add a third read');
    assert.ok(!/(?<!\^)&/.test(win.file), 'the & of the URL is escaped for the shell');
    assert.deepStrictEqual(signInSpawnArgs('npx', args, 'win32'), { file: ['npx', ...args.map(cmdArg)].join(' '), args: [], shell: true }, 'a bare npx entry gives the same line');
    assert.deepStrictEqual(signInSpawnArgs('npx', args, 'darwin'), { file: 'npx', args, shell: false });
});

test('a timeout of the run itself reads as giving up on the browser, not as spawnSync ETIMEDOUT', async () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entryAt(root) } });
        const error = Object.assign(new Error('spawnSync npx ETIMEDOUT'), { code: 'ETIMEDOUT' });
        const result = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: async () => ({ status: null, error, signal: 'SIGTERM' }) });
        assert.strictEqual(result.ok, false);
        assert.strictEqual(result.line, 'sign-in failed: gave up after 300 s waiting for the browser sign-in');
        assert.ok(RUN_TIMEOUT_MS < 330000, 'the run ends before the Bash tool\'s own timeout, so its failure line is printed');
    }
    finally { w.clean(); }
});

test('a stale tokens file does not turn a failed run into a sign-in', async () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entryAt(root) } });
        fs.mkdirSync(path.dirname(tokensFileOf(root, URL_OF)), { recursive: true });
        fs.writeFileSync(tokensFileOf(root, URL_OF), '{}');
        const result = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: async () => ({ status: 1, error: null, signal: null }) });
        assert.deepStrictEqual(result, { ok: false, line: 'sign-in failed: exit 1' });
    }
    finally { w.clean(); }
});

// What mcp-remote 0.16.0 logs to stderr, as `[<pid>] <text>` (docs/sources.md, mcp-remote-client): the authorize block, then
// either 'Browser opened automatically.' or the could-not-open line. A made-up URL and a made-up token line.
const AUTHORIZE_URL = 'https://auth.example.com/authorize?response_type=code&client_id=abc&state=s1';
const PLEASE = '[4242] Please authorize this client by visiting:';
const COULD_NOT_OPEN = '[4242] Could not open a browser automatically. Please copy and paste the URL above into your browser.';
const OPENED = '[4242] Browser opened automatically.';
const OK: RunResult = { status: 0, error: null, signal: null };

// A runner that feeds the given stderr lines, then stores a sign-in for `url` unless told not to, and ends with `result`.
const feeding = (lines: string[], { root, url = URL_OF, result = OK }: { root?: string; url?: string; result?: RunResult } = {}): SignInRun => async (_command, _args, _options, onStderrLine) =>
{
    for (const line of lines) onStderrLine(line);
    if (root && result.status === 0)
    {
        fs.mkdirSync(path.dirname(tokensFileOf(root, url)), { recursive: true });
        fs.writeFileSync(tokensFileOf(root, url), '{}');
    }
    return result;
};

const withServer = async (body: (context: { w: World; root: string }) => Promise<void>) =>
{
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entryAt(root) } });
        await body({ w, root });
    }
    finally { w.clean(); }
};

test('sign-in prints the link once, on the could-not-open line, and still waits for the sign-in', async () =>
{
    await withServer(async ({ w, root }) =>
    {
        const printed: string[] = [];
        const lines = ['[4242] Using config dir: x', PLEASE, AUTHORIZE_URL, COULD_NOT_OPEN, '[4242] Waiting for authorization...'];
        const seen: string[] = [];
        const run: SignInRun = async (command, args, options, onStderrLine) =>
        {
            for (const line of lines) { onStderrLine(line); seen.push(`${line}|${printed.length}`); }
            return feeding([], { root })(command, args, options, onStderrLine);
        };
        const result = await signIn('atlassian', 'project', { env: w.env, project: w.project, run, print: (line) => printed.push(line) });
        assert.deepStrictEqual(printed, [`atlassian: no browser opened - open this link to sign in: ${AUTHORIZE_URL}`]);
        assert.deepStrictEqual(result, { ok: true, line: 'signed in' }, 'the wait goes on to the success rule');
        assert.ok(seen.find((entry) => entry.startsWith(AUTHORIZE_URL))!.endsWith('|0'), 'nothing is printed before the could-not-open line');
        assert.ok(seen.find((entry) => entry.startsWith(COULD_NOT_OPEN))!.endsWith('|1'), 'the line is printed at once on it');
    });
});

test('sign-in takes the link without the pid prefix and after a prefixed marker', async () =>
{
    await withServer(async ({ w, root }) =>
    {
        const printed: string[] = [];
        await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding([PLEASE, `[4242] ${AUTHORIZE_URL}`, COULD_NOT_OPEN], { root }) });
        assert.deepStrictEqual(printed, [`atlassian: no browser opened - open this link to sign in: ${AUTHORIZE_URL}`]);
    });
});

test('sign-in prints nothing when the browser opened', async () =>
{
    await withServer(async ({ w, root }) =>
    {
        const printed: string[] = [];
        const result = await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding([PLEASE, AUTHORIZE_URL, OPENED], { root }) });
        assert.deepStrictEqual(printed, []);
        assert.strictEqual(result.ok, true);
    });
});

test('sign-in never prints a link that is not https or does not parse', async () =>
{
    for (const bad of ['http://auth.example.com/authorize', 'javascript:alert(1)', 'file:///etc/passwd', 'not a url', '', 'tok-123 https://auth.example.com/x'])
    {
        await withServer(async ({ w, root }) =>
        {
            const printed: string[] = [];
            await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding([PLEASE, bad, COULD_NOT_OPEN], { root }) });
            assert.deepStrictEqual(printed, [], `printed for ${JSON.stringify(bad)}`);
        });
    }
});

test('sign-in remembers only the first link, and only the line right after the marker', async () =>
{
    await withServer(async ({ w, root }) =>
    {
        const printed: string[] = [];
        const other = 'https://elsewhere.example.com/authorize';
        const lines = ['https://early.example.com/not-after-marker', PLEASE, AUTHORIZE_URL, PLEASE, other, COULD_NOT_OPEN, COULD_NOT_OPEN];
        await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding(lines, { root }) });
        assert.deepStrictEqual(printed, [`atlassian: no browser opened - open this link to sign in: ${AUTHORIZE_URL}`], 'one line, the first link');
    });
});

test('no other stderr text reaches the output', async () =>
{
    await withServer(async ({ w, root }) =>
    {
        const printed: string[] = [];
        const lines = ['[4242] token: tok-123', PLEASE, AUTHORIZE_URL, '[4242] access_token=tok-123 refresh_token=tok-456', COULD_NOT_OPEN, 'Error: tok-123', '[4242] Authorization code: tok-123'];
        const code = await runSignInCommand(['atlassian', 'project'], { env: w.env, project: w.project, run: feeding(lines, { root }), log: (...out: string[]) => printed.push(...out) });
        assert.strictEqual(code, 0);
        assert.deepStrictEqual(printed, [`atlassian: no browser opened - open this link to sign in: ${AUTHORIZE_URL}`, 'atlassian: signed in']);
        assert.ok(!printed.join('\n').includes('tok-'), 'no stderr text but the link');
    });
});

test('a timeout after a link was seen adds the link to the failure line; without a link the line is as before', async () =>
{
    await withServer(async ({ w }) =>
    {
        const error = Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' });
        const timedOut: RunResult = { status: null, error, signal: 'SIGTERM' };
        const printed: string[] = [];
        const withLink = await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding([PLEASE, AUTHORIZE_URL, COULD_NOT_OPEN], { result: timedOut }) });
        assert.deepStrictEqual(withLink, { ok: false, line: `sign-in failed: gave up after 300 s waiting for the browser sign-in - the link was ${AUTHORIZE_URL}; run it again and open the link it prints` });
        const noLink = await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding(['[4242] Using config dir: x'], { result: timedOut }) });
        assert.deepStrictEqual(noLink, { ok: false, line: 'sign-in failed: gave up after 300 s waiting for the browser sign-in' });
        assert.deepStrictEqual(printed.length, 1, 'only the could-not-open run printed a line');
    });
});

const POSIX_ONLY = process.platform === 'win32' && 'NOT RUN: the real run is proved on POSIX here; the Windows route is spawnArgs\' own tests';

test('realRun hands the client\'s stderr over line by line, drops its stdout, and returns its exit code', { skip: POSIX_ONLY }, async () =>
{
    const lines: string[] = [];
    const script = 'console.log("tool list tok-123"); console.error("first"); console.error("[7] second"); process.exitCode = 3;';
    const result = await realRun(process.execPath, ['-e', script], { cwd: process.cwd(), env: process.env, timeoutMs: 30000 }, (line) => lines.push(line));
    assert.deepStrictEqual(result, { status: 3, signal: null, error: null });
    assert.deepStrictEqual(lines, ['first', '[7] second']);
});

test('realRun stops a client that outlasts the timeout and says so with ETIMEDOUT', { skip: POSIX_ONLY }, async () =>
{
    const result = await realRun(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: process.cwd(), env: process.env, timeoutMs: 300 }, () => {});
    assert.strictEqual(result.status, null);
    assert.strictEqual(result.signal, 'SIGTERM');
    assert.ok(result.error && 'code' in result.error);
    assert.strictEqual(result.error.code, 'ETIMEDOUT');
});

test('realRun reports a client that cannot start', { skip: POSIX_ONLY }, async () =>
{
    const result = await realRun('alfred-tools-no-such-client', [], { cwd: process.cwd(), env: process.env, timeoutMs: 30000 }, () => {});
    assert.ok(result.error, 'a spawn error');
});

test('sign-in reads the stderr as mcp-remote writes it: one log call with embedded newlines, then the could-not-open line', async () =>
{
    await withServer(async ({ w, root }) =>
    {
        const printed: string[] = [];
        const lines = [...`[4242] \nPlease authorize this client by visiting:\n${AUTHORIZE_URL}\n`.split('\n'), COULD_NOT_OPEN];
        await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding(lines, { root }) });
        assert.deepStrictEqual(printed, [`atlassian: no browser opened - open this link to sign in: ${AUTHORIZE_URL}`]);
    });
});

test('sign-in prints a long authorize link as the client wrote it, never a re-encoded one, and never one with a control character', async () =>
{
    const long = `https://auth.example.com/authorize?state=${'a'.repeat(6000)}&scope=a b`.replace(' ', '%20');
    const raw = 'https://auth.example.com/a b/\u00e9?x=\u00fc';
    for (const [link, expected] of [[long, long], ['https://auth.example.com/\u00e9?q=1', 'https://auth.example.com/\u00e9?q=1'], ['https://auth.example.com/x\u001b[31m', null], [raw, null]] as const)
    {
        await withServer(async ({ w, root }) =>
        {
            const printed: string[] = [];
            await signIn('atlassian', 'project', { env: w.env, project: w.project, print: (line) => printed.push(line), run: feeding([PLEASE, link, COULD_NOT_OPEN], { root }) });
            assert.deepStrictEqual(printed, expected === null ? [] : [`atlassian: no browser opened - open this link to sign in: ${expected}`]);
        });
    }
});

const POSIX = process.platform === 'win32' && 'NOT RUN: process groups are POSIX';
const until = async (condition: () => boolean, ms: number) => { const end = Date.now() + ms; while (!condition() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 50)); };
const GRANDCHILD = 'const g = require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 8000)"], { stdio: ["ignore", "ignore", "inherit"] });';

test('realRun does not wait for a grandchild that keeps stderr open after the client exited', { skip: POSIX }, async () =>
{
    const startedAt = Date.now();
    const result = await realRun(process.execPath, ['-e', `${GRANDCHILD} console.error("done"); process.exit(0);`], { cwd: process.cwd(), env: process.env, timeoutMs: 30000 }, () => {});
    assert.strictEqual(result.status, 0);
    assert.ok(Date.now() - startedAt < 6000, `the run ended ${Date.now() - startedAt} ms after the client, not at the grandchild's end`);
});

test('realRun stops the whole client, a grandchild too, when the timeout is reached', { skip: POSIX }, async () =>
{
    const lines: string[] = [];
    const result = await realRun(process.execPath, ['-e', `${GRANDCHILD} console.error(g.pid); setInterval(() => {}, 1000);`], { cwd: process.cwd(), env: process.env, timeoutMs: 1500 }, (line) => lines.push(line));
    assert.ok(result.error && 'code' in result.error);
    assert.strictEqual(result.error.code, 'ETIMEDOUT');
    const grandchild = Number(lines[0]);
    assert.ok(grandchild > 0);
    await until(() => !alive(grandchild), 3000);
    assert.ok(!alive(grandchild), 'the grandchild was stopped with the client');
});

test('stopRunningClients stops a client that is running', { skip: POSIX }, async () =>
{
    // realRun adds the client to the running set as it spawns it, so the stop needs no wait
    const running = realRun(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: process.cwd(), env: process.env, timeoutMs: 30000 }, () => {});
    stopRunningClients();
    const result = await running;
    assert.strictEqual(result.signal, 'SIGTERM');
    assert.strictEqual(result.error, null, 'stopped by stopRunningClients, not by the timeout');
});

test('an interrupt or a terminate stops the client and exits non-zero', async () =>
{
    for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]] as const)
    {
        const target = new EventEmitter();
        const exits: number[] = [];
        let stopped = 0;
        stopClientOnSignal(target, (exitCode) => exits.push(exitCode), () => { stopped++; });
        target.emit(signal);
        assert.strictEqual(stopped, 1, `${signal} stops the client`);
        assert.deepStrictEqual(exits, [code], `${signal} exits ${code}`);
    }
});

test('sign-in refuses the unnamed form of 0.12 or earlier: its saved client would keep mcp-remote\'s own name', async () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: { type: 'stdio', command: 'npx', args: ['-y', 'mcp-remote@0.16.0', URL_OF], env: { npm_config_before: CUTOFF, MCP_REMOTE_CONFIG_DIR: root } } } });
        const result = await signIn('atlassian', 'project', { env: w.env, run: never, project: w.project });
        assert.strictEqual(result.ok, false);
        assert.match(result.line, /run \/alfred-tools:update first \(sign-in-name\)/);
    }
    finally { w.clean(); }
});

test('with no registration, sign-in starts the shared form Cursor\'s file holds', async () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        const missing = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: never });
        assert.deepStrictEqual(missing, { ok: false, line: 'no server \'atlassian\' at project scope' });
        writeJson(path.join(w.project, '.cursor', 'mcp.json'), { mcpServers: { atlassian: entryAt(root) } });
        const ran: string[][] = [];
        const result = await signIn('atlassian', 'project', { env: w.env, project: w.project, run: async (_command, args) => { ran.push(args); return { status: 3, error: null, signal: null }; } });
        assert.strictEqual(ran.length, 1);
        assert.ok(ran[0]?.includes('mcp-remote-client') && ran[0].includes(URL_OF), String(ran[0]));
        assert.match(result.line, /exit 3/);
    }
    finally { w.clean(); }
});
