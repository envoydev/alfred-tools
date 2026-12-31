// A copied file's repair counts for the apps of all its users (spec D7, D8): fix's last line names them as update's does.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, inWorld, planReal, rootsOf } from './cursor-only-helpers.ts';
import { fakeRegistry, run } from './update-helpers.ts';
import { noMachine, seed } from './fix-helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import * as roots from '../scripts/roots/roots.ts';
import { CURSOR_RESTART } from '../scripts/plan/constants.ts';
import type { World } from './types.ts';

const CLAUDE_TEXT = 'Restart Claude Code so the repaired registrations and the language server start fresh.';
const bridgeOf = (w: World): string => path.join(rootsOf(w).project, roots.FILES.bridge);
const restartLines = (text: string) => text.split('\n').filter((line) => /restart (claude|cursor)/i.test(line));
// a bridge registration of Claude Code's: sentry's hosted server, or a server of the user's own on the same bridge
const sentry = (w: World) => ({ command: 'node', args: [bridgeOf(w), 'https://mcp.sentry.dev/mcp/{SENTRY_ORG}/{SENTRY_PROJECT?}', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.0.1'] });
const ownServer = (w: World) => ({ command: 'node', args: [bridgeOf(w), 'https://example.com/mcp', 'EXAMPLE_TOKEN', 'Bearer', 'mcp-remote@0.0.1'] });

function cursorOnlyContext7(w: World): void
{
    const { report, text } = applyIn(w, planReal(w, { picks: { context7: { route: 'remote', scope: 'project' } }, clients: ['cursor'] }));
    assert.strictEqual(report.failed, null, text);
}
function fixStaleBridge(w: World): string
{
    fs.writeFileSync(bridgeOf(w), roots.shippedSource('bridge').replace(/^(.*?)\d+/, '$10'));
    const lines: string[] = [];
    const code = runFixCommand(['--apply', 'helper-stale', '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    assert.strictEqual(code, 0, lines.join('\n'));
    assert.strictEqual(fs.readFileSync(bridgeOf(w), 'utf8'), roots.shippedSource('bridge'));
    return lines.join('\n');
}

test('a bridge a Claude Code server and a Cursor-only one use: both apps', inWorld((w) =>
{
    cursorOnlyContext7(w);
    seed(w, 'sentry', 'local', sentry(w));
    assert.deepStrictEqual(restartLines(fixStaleBridge(w)), [`${CLAUDE_TEXT} ${CURSOR_RESTART}`]);
}));

test('a bridge the user\'s own server and a Cursor-only one use: both apps', inWorld((w) =>
{
    cursorOnlyContext7(w);
    seed(w, 'mine', 'local', ownServer(w));
    assert.deepStrictEqual(restartLines(fixStaleBridge(w)), [`${CLAUDE_TEXT} ${CURSOR_RESTART}`]);
}));

test('a bridge only Claude Code servers use: Claude Code alone', inWorld((w) =>
{
    fs.mkdirSync(rootsOf(w).project, { recursive: true });
    fs.writeFileSync(path.join(rootsOf(w).project, roots.FILES.helper), roots.helperSource());
    seed(w, 'sentry', 'local', sentry(w));
    assert.deepStrictEqual(restartLines(fixStaleBridge(w)), [CLAUDE_TEXT]);
}));

// a helper Claude Code only connects through (headersHelper) is run at each connect; Cursor's bridge requires it at its start
const helperOf = (w: World): string => path.join(rootsOf(w).project, roots.FILES.helper);
const UPDATE_TEXT = 'Restart Claude Code (or run /reload-plugins for plugins) so the updated servers and plugins load.';
function claudeSentry(w: World): void
{
    const { report, text } = applyIn(w, planReal(w, { picks: { sentry: { route: 'remote', scope: 'project', token: true } }, clients: ['claude'] }));
    assert.strictEqual(report.failed, null, text);
}
const staleHelper = (w: World): void => fs.writeFileSync(helperOf(w), roots.helperSource().replace(/^(.*?)\d+/, '$10'));
function fixLines(w: World, id: 'helper-missing' | 'helper-stale'): string[]
{
    if (id === 'helper-missing') fs.rmSync(helperOf(w));
    else staleHelper(w);
    const lines: string[] = [];
    const code = runFixCommand(['--apply', id, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    assert.strictEqual(code, 0, lines.join('\n'));
    assert.strictEqual(fs.readFileSync(helperOf(w), 'utf8'), roots.helperSource());
    return restartLines(lines.join('\n'));
}
async function updateLines(w: World): Promise<string[]>
{
    staleHelper(w);
    const applied = await run(w, ['--apply', `helper:${helperOf(w)}`], { registry: fakeRegistry({}) });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(fs.readFileSync(helperOf(w), 'utf8'), roots.helperSource());
    return restartLines(applied.text);
}

const worlds: [string, (w: World) => void, string[], string[]][] = [
    ['Claude Code connects through the helper, a Cursor-only server starts with it', (w) => { claudeSentry(w); cursorOnlyContext7(w); }, [CURSOR_RESTART], [CURSOR_RESTART]],
    ['a Claude Code server runs the bridge itself beside them', (w) => { claudeSentry(w); cursorOnlyContext7(w); seed(w, 'mine', 'local', ownServer(w)); }, [`${CLAUDE_TEXT} ${CURSOR_RESTART}`], [`${UPDATE_TEXT} ${CURSOR_RESTART}`]],
    ['Claude Code alone connects through the helper', claudeSentry, [], []],
];
for (const [world, setUp, fixed, updated] of worlds)
{
    for (const id of ['helper-missing', 'helper-stale'] as const)
        test(`${id}, ${world}`, inWorld((w) => { setUp(w); assert.deepStrictEqual(fixLines(w, id), fixed); }));
    test(`update's stale helper, ${world}`, inWorld(async (w) => { setUp(w); assert.deepStrictEqual(await updateLines(w), updated); }));
}
