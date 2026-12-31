// The app update's last line names after it refreshes a file or moves a server to a new way to pass data (spec D8):
// Cursor where only servers set up for Cursor use it, both where a Claude Code server does too.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, inWorld, listed, planReal, rootsOf } from './cursor-only-helpers.ts';
import { ctxOf, seed } from './fix-helpers.ts';
import { GITHUB_KEY, globalRoot, keyValue, plainGithub, secrets, tmpOf } from './launcher-helpers.ts';
import { fakeRegistry, installPlain, run } from './update-helpers.ts';
import { present } from './helpers.ts';
import { applyFixes } from '../scripts/fix/fix.ts';
import * as cli from '../scripts/core/claude-cli.ts';
import * as roots from '../scripts/roots/roots.ts';
import { CURSOR_RESTART, CURSOR_RESTART_AFTER_FETCH } from '../scripts/plan/constants.ts';
import type { PickAnswer } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const CLAUDE_TEXT = 'Restart Claude Code (or run /reload-plugins for plugins) so the updated servers and plugins load.';
const BOTH_TEXTS = `${CLAUDE_TEXT} ${CURSOR_RESTART}`;
const registry = fakeRegistry({ 'npm:mcp-remote': [] });
const restartLines = (text: string) => text.split('\n').filter((line) => /restart (claude|cursor)/i.test(line));

function install(w: World, row: string, pick: PickAnswer): void
{
    const { report, text } = applyIn(w, planReal(w, { picks: { [row]: pick }, clients: ['cursor'] }));
    assert.strictEqual(report.failed, null, text);
}
// a copied file taken back a version, as an older install left it
function makeOld(kind: 'bridge' | 'serenaContext', file: string): void
{
    fs.writeFileSync(file, roots.shippedSource(kind).replace(/^(.*?)\d+/, '$10'));
    assert.strictEqual(roots.shippedState(kind, file).state, 'lower');
}
async function update(w: World, id: string): Promise<{ checked: string; applied: string }>
{
    const checked = await run(w, ['--check', '--no-refresh'], { registry });
    const applied = await run(w, ['--apply', id], { registry });
    assert.strictEqual(applied.code, 0, applied.text);
    return { checked: checked.text, applied: applied.text };
}

test('a refreshed bridge only a Cursor-only server uses: Cursor in the offer and the last line', inWorld(async (w) =>
{
    install(w, 'context7', { route: 'remote', scope: 'project' });
    const bridge = path.join(rootsOf(w).project, roots.FILES.bridge);
    makeOld('bridge', bridge);
    const { checked, applied } = await update(w, `bridge:${bridge}`);
    assert.match(checked, /mcp-bridge\.js in .*\(Cursor\)/);
    assert.deepStrictEqual(restartLines(applied), [CURSOR_RESTART]);
}));

test('a refreshed bridge a Claude Code server uses too: both apps in the last line', inWorld(async (w) =>
{
    install(w, 'context7', { route: 'remote', scope: 'project' });
    const bridge = path.join(rootsOf(w).project, roots.FILES.bridge);
    seed(w, 'sentry', 'local', { command: 'node', args: [bridge, 'https://mcp.sentry.dev/mcp', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.0.1'] });
    makeOld('bridge', bridge);
    const { checked, applied } = await update(w, `bridge:${bridge}`);
    assert.doesNotMatch(checked, /mcp-bridge\.js in .*\(Cursor\)/);
    assert.deepStrictEqual(restartLines(applied), [BOTH_TEXTS]);
}));

const contextFileOf = (w: World): string =>
{
    const args = present(listed(w)[0], 'serena').entry.args ?? [];
    return String(args[args.indexOf('--context') + 1]);
};

test('a refreshed serena context only a Cursor-only serena uses: Cursor in the offer and the last line', inWorld(async (w) =>
{
    install(w, 'serena', { scope: 'project' });
    const file = contextFileOf(w);
    makeOld('serenaContext', file);
    const { checked, applied } = await update(w, `context:${file}`);
    assert.match(checked, /serena-context\.yml in .*\(Cursor\)/);
    assert.deepStrictEqual(restartLines(applied), [CURSOR_RESTART]);
}));

test('a refreshed serena context a Claude Code serena uses too: both apps in the last line', inWorld(async (w) =>
{
    install(w, 'serena', { scope: 'project' });
    const file = contextFileOf(w);
    seed(w, 'serena-two', 'local', present(listed(w)[0], 'serena').entry);
    makeOld('serenaContext', file);
    const { applied } = await update(w, `context:${file}`);
    assert.deepStrictEqual(restartLines(applied), [BOTH_TEXTS]);
}));

// a github server in the plain form at Global, then Claude Code's copy dropped: the list entry is Cursor's alone
function cursorOnlyGithub(w: World): string
{
    const key = keyValue();
    secrets(globalRoot(w), { [GITHUB_KEY]: key });
    installPlain(w, 'github', 'user', plainGithub(key));
    assert.strictEqual(cli.runClaude(['mcp', 'remove', 'github', '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    assert.strictEqual(applyFixes(ctxOf(w), ['none'], { tmp: tmpOf(w), log: () => {}, input: { 'drift:claude:github~user': 'drop' } }).failed, null);
    assert.deepStrictEqual(present(listed(w)[0], 'github').clients, ['cursor']);
    return key;
}

test('an upgrade of a Cursor-only server: Cursor in the last line', inWorld(async (w) =>
{
    const key = cursorOnlyGithub(w);
    const { applied } = await update(w, 'upgrade:key-to-launcher:github~user');
    assert.deepStrictEqual(restartLines(applied), [CURSOR_RESTART]);
    assert.ok(!applied.includes(key));
}));

test('an upgrade of a Cursor-only server beside a Claude Code one: both apps in the last line', inWorld(async (w) =>
{
    const key = cursorOnlyGithub(w);
    seed(w, 'github-two', 'user', plainGithub(key));
    const { applied } = await update(w, 'upgrade:key-to-launcher:github~user,upgrade:key-to-launcher:github-two~user');
    // the Claude Code copy's launch is fetched, so both sentences wait for the fetch
    assert.deepStrictEqual(restartLines(applied), [`${CLAUDE_TEXT.slice(0, -1)} - after the fetch reports. ${CURSOR_RESTART_AFTER_FETCH}`]);
    assert.ok(!applied.includes(key));
}));
