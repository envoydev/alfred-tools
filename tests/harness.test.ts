// Step 7 check: the harness runs the REAL claude CLI in a throwaway world and leaves the real account byte-identical.
// Skipped (not failed) when no claude CLI is on PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as cli from '../scripts/core/claude-cli.ts';
import * as account from '../scripts/core/account.ts';
import { pythonRequest } from '../scripts/entries/platform.ts';
import { Harness, isolationCheck } from './harness.ts';
import { noMachine } from './fix-helpers.ts';
import { makeCtx, detectAll, applyFixes } from '../scripts/fix/fix.ts';
import type { ServerEntry } from '../scripts/core/types.ts';

const skip = cli.available() ? false : 'no claude CLI on PATH';
const roots: string[] = [];
const root = () => { const r = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-harness-')); roots.push(r); return r; };
test.after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }); });

// The real claude saves its credential through macOS `security`. Under a throwaway HOME there is no default keychain,
// and that save opened the system's 'Keychain Not Found' dialog on the user's screen (2026-11-19).
test('macOS: a child of the throwaway world reaches the keychain stub, so no Keychain Not Found dialog opens', { skip: process.platform === 'darwin' ? false : 'macOS only' }, () =>
{
    const h = new Harness({ root: root() });
    const found = spawnSync('/bin/sh', ['-c', 'command -v security'], { env: h.env, encoding: 'utf8' }).stdout.trim();
    // checked before any call, so the real tool never runs here with a throwaway HOME
    assert.ok(found.startsWith(h.root + path.sep), `security resolves to ${found}`);
    assert.strictEqual(spawnSync(found, ['find-generic-password', '-a', 'dev', '-s', 'probe', '-w'], { env: h.env }).status, 44, 'a lookup finds nothing');
    assert.strictEqual(spawnSync(found, ['add-generic-password', '-a', 'dev', '-s', 'probe', '-w', 'secret'], { env: h.env }).status, 1, 'a save fails, as a Cancel would');
});

test('isolation: the CLI writes in the throwaway account and the real one is byte-identical', { skip }, () =>
{
    const h = new Harness({ root: root() });
    const r = isolationCheck(h);
    assert.ok(r.ok, r.lines.join('\n'));
});

test('the real CLI treats an empty or {} .mcp.json as fresh and refuses a malformed one untouched', { skip }, () =>
{
    const h = new Harness({ root: root() });
    for (const [name, content, ok] of [['empty', '', true], ['blank', '  \n', true], ['obj', '{}', true], ['bad', '{ nope', false]] as [string, string, boolean][])
    {
        const p = h.project(`mcp-${name}`);
        const file = path.join(p, '.mcp.json');
        fs.writeFileSync(file, content);
        const r = h.claude(p, ['mcp', 'add-json', 'probe', JSON.stringify({ command: 'echo', args: ['x'] }), '-s', 'project']);
        assert.equal(r.status === 0, ok, `${name}: exit ${r.status}`);
        if (ok) assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers.probe, name);
        else assert.equal(fs.readFileSync(file, 'utf8'), content, 'a malformed file is left as it was');
    }
    assert.ok(h.realUntouched().ok);
});

test('the fix engine against the REAL CLI: detect, apply as one replace, read back, a second run finds nothing, the real account untouched', { skip }, () =>
{
    const h = new Harness({ root: root() });
    const project = h.project('fix-real');
    const theirs = { command: 'uvx', args: ['--from', 'serena-agent@2.0.0', 'serena', 'start-mcp-server', '--verbose'], env: { SERENA_HOME: path.join(h.home, 'serena-home') } };
    const own = { command: 'node', args: ['mine.js'] };
    for (const [name, entry] of [['serena', theirs], ['my-own-server', own]] as [string, ServerEntry][])
        assert.strictEqual(h.claude(project, ['mcp', 'add-json', name, JSON.stringify(entry), '-s', 'user']).status, 0);
    const machine = noMachine({ nodeVersion: process.versions.node });
    const ctx = () => makeCtx({ inventory: h.inventory(project), env: h.env, machine });
    const found = detectAll(ctx()).found;
    // and the 0.4.x install moves onto the list
    assert.deepStrictEqual(found.map((f) => f.id).sort(), ['list-import', 'serena-context', 'serena-project-folder', 'serena-telemetry', 'start-timeout', 'uvx-python']);
    const lines: string[] = [];
    const res = applyFixes(ctx(), ['all'], { tmp: path.join(h.root, 'tmp'), log: (...a) => lines.push(a.join(' ')) });
    assert.strictEqual(res.failed, null, lines.join('\n'));
    const now = account.readAccount(h.env, project).user;
    const serena = now['serena'];
    assert.ok(serena?.args && serena.env, 'serena is registered with its args and env');
    // the row's minor, as this machine takes it: on Windows ARM64 the x64 build (windows-arm-python)
    const c = ctx();
    const route = c.catalog.byId.get('serena')?.routes['local'];
    assert.ok(route, 'serena has a local route');
    assert.deepStrictEqual(serena.args.slice(0, 2), ['--python', pythonRequest(route, c, c.rules)]);
    assert.ok(serena.args.includes('serena-agent@2.0.0') && serena.args.includes('--verbose'), 'the user\'s pin and arg survive the real CLI round trip');
    assert.strictEqual(serena.env['SERENA_USAGE_REPORTING'], 'false');
    assert.deepStrictEqual(now['my-own-server'], own);
    assert.deepStrictEqual(detectAll(ctx()).found, []);
    const list = JSON.parse(fs.readFileSync(path.join(h.home, '.alfred-tools', 'mcps.json'), 'utf8'));
    assert.deepStrictEqual(list.servers.map((s: { name: string; scope: string; entry: ServerEntry }) => [s.name, s.scope, s.entry.args?.[0]]), [['serena', 'user', '--python']], 'the list holds the repaired entry, as the real CLI reads it back');
    assert.ok(h.realUntouched().ok);
});

test('realUntouched names a real file whose hash moved, so the isolation check can fail', () =>
{
    const h = new Harness({ root: root() });
    const [first] = Object.keys(h.before);
    assert.ok(first);
    h.before = { ...h.before, [first]: 'not-this-hash' };
    assert.deepStrictEqual(h.realUntouched(), { ok: false, changed: [first] });
});

test('a project whose git init fails stops the harness with the reason, never hands back a folder that is no repository', { skip: (process.platform === 'win32' || process.getuid?.() === 0) && 'NOT RUN: a read-only folder needs POSIX and a user that is not root' }, () =>
{
    const h = new Harness({ root: root() });
    const locked = path.join(h.projects, 'locked');
    fs.mkdirSync(locked);
    fs.chmodSync(locked, 0o555);
    try { assert.throws(() => h.project('locked'), /harness: git init failed/); }
    finally { fs.chmodSync(locked, 0o755); }
});
