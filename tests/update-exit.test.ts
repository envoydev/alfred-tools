// The update apply's exit code and its last line: a run whose every step is done exits 0, and one that exits 1 names
// what was not done. Every key value is built at run time and compared in process: no test prints one.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { world } from './helpers.ts';
import * as roots from '../scripts/roots/roots.ts';
import { BRIDGE_VERSION } from '../scripts/copied/mcp-bridge.js';
import { run, fakeRegistry, ago } from './update-helpers.ts';
import { seed, ptRoot } from './fix-helpers.ts';
import { GITHUB_KEY, keyValue, plainGithub, secrets } from './launcher-helpers.ts';
import type { World } from './types.ts';

const MCP_REMOTE = '0.16.0';
const bridgeRoute = (bridgeFile: string) => ({ command: 'node', args: [bridgeFile, 'https://mcp.sentry.dev/mcp/{SENTRY_ORG}/{SENTRY_PROJECT?}', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', `mcp-remote@${MCP_REMOTE}`], env: { npm_config_before: '2026-11-11T23:59:59Z' } });
const lastReleaseBridge = () => roots.shippedSource('bridge').replace(/^\/\/ alfred-tools mcp-bridge \d+/, `// alfred-tools mcp-bridge ${BRIDGE_VERSION - 1}`);

// a root with the last release's bridge, a server that runs it, and a plain github key that key-to-launcher moves - a
// move that copies this release's bridge into the root before the bridge's own offer runs
function bridgeTwice(w: World): { bridgeFile: string; key: string }
{
    const key = keyValue();
    secrets(ptRoot(w), { [GITHUB_KEY]: key });
    seed(w, 'github', 'local', plainGithub(key));
    const bridgeFile = path.join(ptRoot(w), roots.FILES.bridge);
    fs.writeFileSync(bridgeFile, lastReleaseBridge());
    seed(w, 'sentry', 'local', bridgeRoute(bridgeFile));
    return { bridgeFile, key };
}

const registry = fakeRegistry({ 'npm:mcp-remote': [{ version: MCP_REMOTE, time: ago(30) }] });

test('a bridge an earlier step of the same run already rewrote is done, and the run exits 0', async () =>
{
    const w = world();
    try
    {
        const { bridgeFile, key } = bridgeTwice(w);
        const check = await run(w, ['--check', '--no-refresh'], { registry });
        assert.match(check.text, /key-to-launcher: /);
        assert.match(check.text, new RegExp(`mcp-bridge\\.js in .* +${BRIDGE_VERSION - 1} -> ${BRIDGE_VERSION}`));
        const applied = await run(w, ['--apply', 'all'], { registry });
        assert.ok(!applied.text.includes(key), 'no key printed');
        assert.strictEqual(applied.code, 0, applied.text);
        assert.match(applied.text, /ok +mcp-bridge\.js in .*: already done by an earlier step in this run/);
        assert.doesNotMatch(applied.text, /^CHECK /m);
        assert.strictEqual(roots.shippedState('bridge', bridgeFile).state, 'same');
    }
    finally { w.clean(); }
});

test('an apply that exits 1 ends with a line naming each offer not done', async () =>
{
    const w = world();
    try
    {
        const applied = await run(w, ['--apply', 'plugin:nothing-here~user'], { registry });
        assert.strictEqual(applied.code, 1, applied.text);
        assert.match(applied.text.split('\n').at(-1) ?? '', /^alfred-tools: 1 not done - plugin:nothing-here~user \(not offered\)$/);
    }
    finally { w.clean(); }
});
