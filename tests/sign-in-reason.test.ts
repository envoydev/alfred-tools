// A sign-in that fails names why: the last error lines the client wrote to stderr, never a stack line or a URL's query.
import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { world, writeJson } from './helpers.ts';
import { signIn } from '../scripts/sign-in/effects.ts';
import { reasonLineOf } from '../scripts/sign-in/sign-in.ts';
import { runSignInCommand } from '../scripts/sign-in/command.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { RunResult, SignInRun } from '../scripts/sign-in/types.ts';

const URL_OF = 'https://mcp.atlassian.com/v2/mcp';
const REJECTED = 'Connection error: RegistrationRejectedError: Dynamic Client Registration rejected (HTTP 400): {"error":"invalid_client","error_description":"Could not create dynamic client"}';
const STACK = ['    at async registerClient (file:///x/mcp-remote/dist/chunk.js:10:5)', '    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)'];
const FAILED: RunResult = { status: 1, error: null, signal: null };
const feeding = (lines: string[], result: RunResult = FAILED): SignInRun => async (_command, _args, _options, onStderrLine) =>
{
    for (const line of lines) onStderrLine(line);
    return result;
};
const entryAt = (root: string): ServerEntry =>
    ({ type: 'stdio', command: 'node', args: [path.join(root, 'mcp-bridge.js'), '--client-name', 'ATLASSIAN_CLIENT_NAME', '--', 'npx', '-y', 'mcp-remote@0.16.0', URL_OF], env: { npm_config_before: '2026-11-11T23:59:59Z', MCP_REMOTE_CONFIG_DIR: path.join(root, 'sign-in') } });

async function failing(lines: string[], result: RunResult = FAILED)
{
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entryAt(path.join(w.project, '.alfred-tools')) } });
        return await signIn('atlassian', 'project', { env: w.env, project: w.project, run: feeding(lines, result) });
    }
    finally { w.clean(); }
}

test('a failed exit names the registration error the client printed, with no stack line', async () =>
{
    const result = await failing(['[4242] Using config dir: x', `[4242] ${REJECTED}`, ...STACK]);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.line, `sign-in failed: exit 1 - ${REJECTED}`);
    assert.ok(!result.line.includes(' at async'), result.line);
});

test('a failed exit names the last three matching lines at most, each cut to 300 characters', async () =>
{
    const result = await failing(['first error', 'second failed', `third invalid ${'x'.repeat(400)}`, 'fourth refused', 'a quiet line']);
    assert.strictEqual(result.line, `sign-in failed: exit 1 - second failed | third invalid ${'x'.repeat(300 - 'third invalid '.length)} | fourth refused`);
});

test('a reason line keeps no URL query: no state, code or token', async () =>
{
    const result = await failing(['[4242] Authorization failed at https://auth.example.test/authorize?state=s-1&code=c-2&token=t-3 and then stopped']);
    assert.strictEqual(result.line, 'sign-in failed: exit 1 - Authorization failed at https://auth.example.test/authorize and then stopped');
    assert.ok(!/s-1|c-2|t-3/.test(result.line), result.line);
});

test('a reason line keeps no secret that is not in a URL query: code, state, a token, a secret, a password', () =>
{
    assert.strictEqual(reasonLineOf('[1] Error: callback failed code=X1&code_verifier=Y2'), 'Error: callback failed code=<redacted>');
    assert.strictEqual(reasonLineOf('Error: bad response {"access_token":"x3","expires_in":3600}'), 'Error: bad response {"access_token=<redacted>');
    assert.strictEqual(reasonLineOf('invalid request: STATE: s4 and Client_Secret = z5'), 'invalid request: STATE=<redacted> and Client_Secret=<redacted>');
    assert.strictEqual(reasonLineOf("error password='p6'"), 'error password=<redacted>');
    assert.strictEqual(reasonLineOf('failed: the code was refused'), 'failed: the code was refused', 'a word alone is no secret');
    assert.strictEqual(reasonLineOf('error: invalid_client code_verifier: v7'), 'error: invalid_client code_verifier=<redacted>');
});

test('a failed exit with no matching line, a timeout and a signal read as before', async () =>
{
    assert.strictEqual((await failing(['[4242] Using config dir: x', ...STACK])).line, 'sign-in failed: exit 1');
    const stopped = await failing([REJECTED], { status: null, error: null, signal: 'SIGTERM' });
    assert.match(stopped.line, /^sign-in failed: the client was stopped by SIGTERM/);
    assert.ok(!stopped.line.includes('invalid_client'), stopped.line);
});

test('the command prints the reason beside the name of the server', async () =>
{
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entryAt(path.join(w.project, '.alfred-tools')) } });
        const printed: string[] = [];
        const code = await runSignInCommand(['atlassian', 'project'], { env: w.env, project: w.project, run: feeding([REJECTED]), log: (...lines: string[]) => printed.push(...lines) });
        assert.strictEqual(code, 1);
        assert.deepStrictEqual(printed, [`atlassian: sign-in failed: exit 1 - ${REJECTED}`]);
    }
    finally { w.clean(); }
});

test('reasonLineOf takes an error line only', () =>
{
    assert.strictEqual(reasonLineOf('[12] Error: it broke'), 'Error: it broke');
    assert.strictEqual(reasonLineOf('[12]     at x (y.js:1:1)'), null);
    assert.strictEqual(reasonLineOf('   at x (y.js:1:1) error'), null);
    assert.strictEqual(reasonLineOf('Using config dir: x'), null);
    assert.strictEqual(reasonLineOf('error\u001b[31m red'), 'error[31m red', 'a control character is dropped');
});

test("the bridge's one line about a missing client name is a reason, naming the key and the file", async () =>
{
    const line = 'mcp-bridge: no value for ATLASSIAN_CLIENT_NAME in /r/.mcps-secrets, /g/.mcps-secrets';
    assert.strictEqual(reasonLineOf(line), line);
    assert.strictEqual((await failing([line])).line, `sign-in failed: exit 1 - ${line}`);
    assert.strictEqual(reasonLineOf('mcp-bridge: ATLASSIAN_CLIENT_NAME in /r/.mcps-secrets holds no usable name - write your name there'), 'mcp-bridge: ATLASSIAN_CLIENT_NAME in /r/.mcps-secrets holds no usable name - write your name there');
});
