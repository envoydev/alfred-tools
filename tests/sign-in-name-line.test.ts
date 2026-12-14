// The name line of an installed atlassian: update offers the empty ATLASSIAN_CLIENT_NAME= line in the family root's .mcps-secrets
// for every installed atlassian that matches the catalog's row - whatever its route and form, in Claude Code or in a list entry
// kept for Cursor alone - wherever the root's key chain holds no such line, applies it in one run, and finds nothing after.
// The names are synthetic.
import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import { detect, ctxOf, ptRoot, gitInit, logged } from './fix-helpers.ts';
import { world, writeJson, readMcpsList, helperCmd } from './helpers.ts';
import { applyFixes } from '../scripts/fix/fix.ts';
import * as existing from '../scripts/inventory/existing.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { run } from './update-helpers.ts';
import { ATLASSIAN_V2, KEY, bridged, fill, globalList, globalRoot, inline, nameLines, rest, secretsOf, seedAtlassian, userEntry } from './atlassian-name-helpers.ts';
import type { World } from './types.ts';

const ROW = 'sign-in-name';
const GIT = spawnSync('git', ['--version']).status === 0;
const LINE = /sign-in name line ATLASSIAN_CLIENT_NAME is not in .*\.mcps-secrets - an empty line is written there/;
const lineFindings = (w: World) => detect(ctxOf(w), ROW).found.filter((found) => found.keyName !== undefined);

// the line is offered, applied by update in one run, and the next check finds nothing about it
async function offeredAppliedGone(w: World, id = `upgrade:${ROW}:atlassian~user`): Promise<void>
{
    assert.match((await run(w, ['--check', '--no-refresh'])).text, LINE);
    const applied = await run(w, ['--apply', id, '--no-refresh']);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.ok(!/Restart Claude Code/.test(applied.text), 'a key file line changes no registration: no restart line');
    assert.deepStrictEqual(nameLines(w), [`${KEY}=`], 'an empty line, for the user to fill');
    assert.ok(!LINE.test((await run(w, ['--check', '--no-refresh'])).text), 'a second check finds nothing');
}

test('the current bridge form with the name line deleted is offered the empty line, applied once, and gone on the next check', async () =>
{
    const w = world();
    try
    {
        const entry = bridged(ATLASSIAN_V2, globalRoot(w));
        seedAtlassian(w, entry, null);
        const [found] = lineFindings(w);
        assert.strictEqual(found?.file, secretsOf(w), 'a global-scope server: the global root\'s file');
        assert.strictEqual(found?.blocked, undefined);
        await offeredAppliedGone(w);
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), rest(entry), 'the registration is as it was');
    }
    finally { w.clean(); }
});

test('a plain http atlassian for Claude Code alone is offered the line, and the text says what reads it', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, { type: 'http', url: ATLASSIAN_V2 }, null, ['claude']);
        assert.match(lineFindings(w)[0]?.found ?? '', /used when atlassian signs in through the shared sign-in/);
        await offeredAppliedGone(w);
        assert.deepStrictEqual(userEntry(w, 'atlassian'), { type: 'http', url: ATLASSIAN_V2 }, 'the plain entry is left as it is');
    }
    finally { w.clean(); }
});

test('a keyed atlassian (its token through the helper) is offered the line', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, { type: 'http', url: ATLASSIAN_V2, headersHelper: helperCmd(path.join(globalRoot(w), 'mcp-headers.js'), 'ATLASSIAN_API_TOKEN', 'Basic') }, null, ['claude']);
        await offeredAppliedGone(w);
    }
    finally { w.clean(); }
});

test('a list entry kept for Cursor alone is offered the line', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, bridged(ATLASSIAN_V2, globalRoot(w)), null);
        cli.runClaude(['mcp', 'remove', 'atlassian', '-s', 'user'], { cwd: w.project, env: w.env });
        const list = readMcpsList(globalList(w));
        writeJson(globalList(w), { ...list, servers: list.servers.map((server) => (server.name === 'atlassian' ? { ...server, clients: ['cursor'] } : server)) });
        await offeredAppliedGone(w);
    }
    finally { w.clean(); }
});

test('a name line already there, empty or filled, is no finding', () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, bridged(ATLASSIAN_V2, globalRoot(w)), '');
        assert.deepStrictEqual(lineFindings(w), [], 'an empty line');
        fill(w);
        assert.deepStrictEqual(lineFindings(w), [], 'a filled line');
    }
    finally { w.clean(); }
});

test('two atlassian servers in one root share one finding', () =>
{
    const w = world();
    try
    {
        fs.mkdirSync(ptRoot(w), { recursive: true });
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: { type: 'http', url: ATLASSIAN_V2 }, 'atlassian-work': { type: 'http', url: ATLASSIAN_V2 } } });
        assert.strictEqual(lineFindings(w).length, 1);
    }
    finally { w.clean(); }
});

test('where git would commit the key file the line finding is blocked with the root-ignore line', { skip: !GIT && 'NOT RUN: git is not on PATH' }, () =>
{
    const w = world();
    try
    {
        gitInit(w.project);
        fs.mkdirSync(ptRoot(w), { recursive: true });
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: { type: 'http', url: ATLASSIAN_V2 } } });
        const [found] = lineFindings(w);
        assert.match(found?.blocked ?? '', /git would commit .*\.mcps-secrets - run \/alfred-tools:fix \(root-ignore\) first/);
    }
    finally { w.clean(); }
});

test('no atlassian installed, or a server of the user\'s own that is named atlassian, is no finding', () =>
{
    const w = world();
    try
    {
        assert.deepStrictEqual(lineFindings(w), []);
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: { type: 'http', url: 'https://mcp.example.test/mcp' } } });
        assert.deepStrictEqual(lineFindings(w), [], 'it matches no catalog row: the user\'s');
    }
    finally { w.clean(); }
});

const plainAt = (w: World, scope: 'project' | 'local') => cli.runClaude(['mcp', 'add-json', 'atlassian-here', JSON.stringify({ type: 'http', url: ATLASSIAN_V2 }), '-s', scope], { cwd: w.project, env: w.env });
const global = (w: World) => fs.mkdirSync(globalRoot(w), { recursive: true });

test('the name line finding says what waits for it: a move says to run update, the bridge form to restart the server, plain http where it is used', () =>
{
    const w = world();
    try
    {
        fs.mkdirSync(ptRoot(w), { recursive: true });
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: inline(ATLASSIAN_V2, ptRoot(w), 'Grace Test') } });
        const move = lineFindings(w)[0]?.found ?? '';
        assert.match(move, /write your name after it, then run \/alfred-tools:update/);
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: bridged(ATLASSIAN_V2, ptRoot(w)) } });
        const bridge = lineFindings(w)[0]?.found ?? '';
        assert.match(bridge, /the bridge reads it at each start, so restart the server after you write it/);
        assert.ok(!bridge.includes('/alfred-tools:update'), bridge);
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: { type: 'http', url: ATLASSIAN_V2 } } });
        const plain = lineFindings(w)[0]?.found ?? '';
        assert.match(plain, /used when atlassian signs in through the shared sign-in/);
        assert.ok(!plain.includes('/alfred-tools:update'), plain);
    }
    finally { w.clean(); }
});

test('a local-scope atlassian is offered the line in the project root\'s file', () =>
{
    const w = world();
    try
    {
        fs.mkdirSync(ptRoot(w), { recursive: true });
        assert.strictEqual(plainAt(w, 'local').status, 0);
        const found = lineFindings(w);
        assert.deepStrictEqual(found.map((finding) => finding.file), [path.join(ptRoot(w), '.mcps-secrets')]);
    }
    finally { w.clean(); }
});

test('no local-scope finding where the global root\'s file, later in its chain, already holds the line', () =>
{
    const w = world();
    try
    {
        fs.mkdirSync(ptRoot(w), { recursive: true });
        global(w);
        fs.writeFileSync(secretsOf(w), `${KEY}=\n`);
        assert.strictEqual(plainAt(w, 'local').status, 0);
        assert.deepStrictEqual(lineFindings(w), []);
    }
    finally { w.clean(); }
});

test('a local and a user-scope atlassian in one project give one finding: the global file, which the local chain reads too', () =>
{
    const w = world();
    try
    {
        fs.mkdirSync(ptRoot(w), { recursive: true });
        seedAtlassian(w, bridged(ATLASSIAN_V2, globalRoot(w)), null);
        assert.strictEqual(plainAt(w, 'local').status, 0);
        assert.deepStrictEqual(lineFindings(w).map((finding) => finding.file), [secretsOf(w)]);
    }
    finally { w.clean(); }
});

test('a plain or keyed atlassian whose root folder is not there yet is no finding, and no folder is made', () =>
{
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: { type: 'http', url: ATLASSIAN_V2 } } });
        assert.deepStrictEqual(lineFindings(w), []);
        applyFixes(ctxOf(w), [ROW], { log: () => {} });
        assert.ok(!fs.existsSync(ptRoot(w)), 'no root folder just to hold the line');
    }
    finally { w.clean(); }
});

test('a sign-in form with no root folder yet makes the root with its .gitignore, and git then ignores .mcps-secrets', { skip: !GIT && 'NOT RUN: git is not on PATH' }, () =>
{
    const w = world();
    try
    {
        gitInit(w.project);
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: bridged(ATLASSIAN_V2, ptRoot(w)) } });
        const [found] = lineFindings(w);
        assert.strictEqual(found?.blocked, undefined);
        const logs = logged();
        const result = applyFixes(ctxOf(w), [ROW], { log: logs.log });
        assert.strictEqual(result.failed, null, logs.text());
        assert.ok(fs.existsSync(path.join(ptRoot(w), '.gitignore')), 'the new root gets its .gitignore');
        assert.strictEqual(spawnSync('git', ['check-ignore', '-q', path.join(ptRoot(w), '.mcps-secrets')], { cwd: w.project }).status, 0, 'git ignores the key file');
        assert.deepStrictEqual(fs.readFileSync(path.join(ptRoot(w), '.mcps-secrets'), 'utf8').split('\n').filter((line) => line.startsWith(`${KEY}=`)), [`${KEY}=`]);
    }
    finally { w.clean(); }
});

test('fix --apply writes the line with no restart line, and a second detect finds nothing', () =>
{
    const w = world();
    try
    {
        fs.mkdirSync(ptRoot(w), { recursive: true });
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: bridged(ATLASSIAN_V2, ptRoot(w)) } });
        const logs = logged();
        const result = applyFixes(ctxOf(w), [ROW], { log: logs.log });
        assert.strictEqual(result.applied.length, 1, logs.text());
        assert.ok(!/Restart Claude Code/.test(logs.text()), logs.text());
        assert.deepStrictEqual(lineFindings(w), []);
    }
    finally { w.clean(); }
});

test('an atlassian the user left on their own is no finding', () =>
{
    const w = world();
    try
    {
        const entry = bridged(ATLASSIAN_V2, globalRoot(w));
        seedAtlassian(w, entry, null);
        const list = readMcpsList(globalList(w));
        writeJson(globalList(w), { ...list, own: [...list.own, { name: 'atlassian', scope: 'user', choice: 'own', fingerprint: existing.fingerprintOf(entry, load()) }] });
        assert.deepStrictEqual(lineFindings(w), []);
    }
    finally { w.clean(); }
});
