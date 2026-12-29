// A copied file's repair counts for the apps of all its users (spec D7, D8): fix's last line names them as update's does.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, inWorld, planReal, rootsOf } from './cursor-only-helpers.ts';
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
