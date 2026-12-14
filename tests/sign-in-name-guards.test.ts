// What stops the sign-in-name move of an atlassian entry onto the bridge form: a bridge the move would name in a root other than
// the one it is written in, a name that is only cut characters, a root whose key file git would commit, and a bridge copy edited
// by hand - and the older bridge a move rewrites. The names are synthetic.
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { detect, ctxOf, ptRoot, gitInit } from './fix-helpers.ts';
import { nameBlockOf } from '../scripts/fix/constants.ts';
import { shippedSource } from '../scripts/roots/roots.ts';
import { world, writeJson } from './helpers.ts';
import { run } from './update-helpers.ts';
import { ATLASSIAN_V2, KEY, NAME, bridgeOf, bridged, globalRoot, inline, nameLines, rest, seedAtlassian, userEntry } from './atlassian-name-helpers.ts';
import type { World } from './types.ts';

const ROW = 'sign-in-name';
const GIT = spawnSync('git', ['--version']).status === 0;
const projectEntry = (w: World, entry: unknown) => writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { atlassian: entry } });
const secretsIn = (root: string, text: string) => { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(path.join(root, '.mcps-secrets'), text); };
const registration = (w: World) => detect(ctxOf(w), ROW).found.filter((found) => found.keyName === undefined);

test('an entry whose sign-in sits in another root than the one its bridge is written in is blocked, never left naming a missing bridge', () =>
{
    const w = world();
    try
    {
        secretsIn(ptRoot(w), `${KEY}=${NAME}\n`);
        secretsIn(globalRoot(w), `${KEY}=${NAME}\n`);
        projectEntry(w, inline(ATLASSIAN_V2, globalRoot(w), 'Grace Test'));
        const [found] = registration(w);
        assert.match(found?.blocked ?? '', new RegExp(`sign-in is kept in ${globalRoot(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, not in the project root ${ptRoot(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    }
    finally { w.clean(); }
});

test('a name that is only cut characters is no name: the move stays blocked, as the bridge would refuse it', () =>
{
    const w = world();
    try
    {
        secretsIn(ptRoot(w), `${KEY}=&&&|\n`);
        projectEntry(w, inline(ATLASSIAN_V2, ptRoot(w), 'Grace Test'));
        const [found] = registration(w);
        assert.strictEqual(found?.blocked, nameBlockOf(path.join(ptRoot(w), '.mcps-secrets')));
        secretsIn(ptRoot(w), `${KEY}=${NAME}\n`);
        assert.strictEqual(registration(w)[0]?.blocked, undefined, 'a usable name lifts the block');
    }
    finally { w.clean(); }
});

test('where git would commit the key file both findings are blocked with the root-ignore line, and the user is not told to write there', { skip: !GIT && 'NOT RUN: git is not on PATH' }, () =>
{
    const w = world();
    try
    {
        gitInit(w.project);
        fs.mkdirSync(ptRoot(w), { recursive: true });
        projectEntry(w, inline(ATLASSIAN_V2, ptRoot(w), 'Grace Test'));
        const found = detect(ctxOf(w), ROW).found;
        assert.strictEqual(found.length, 2, 'the move and the name line');
        for (const finding of found)
        {
            assert.match(finding.blocked ?? '', /git would commit .*\.mcps-secrets - run \/alfred-tools:fix \(root-ignore\) first/, finding.found);
            assert.ok(!(finding.blocked ?? '').includes('write your name'), 'no write into a file git would commit');
        }
    }
    finally { w.clean(); }
});

test('a bridge copy edited by hand blocks the move: the entry would name a bridge the update leaves as it is', () =>
{
    const w = world();
    try
    {
        secretsIn(ptRoot(w), `${KEY}=${NAME}\n`);
        fs.writeFileSync(bridgeOf(ptRoot(w)), '// my own bridge\n');
        projectEntry(w, inline(ATLASSIAN_V2, ptRoot(w), 'Grace Test'));
        const [found] = registration(w);
        assert.match(found?.blocked ?? '', /mcp-bridge\.js in .* changed since alfred-tools wrote it - run \/alfred-tools:fix \(helper-stale\) first/);
        fs.rmSync(bridgeOf(ptRoot(w)));
        assert.strictEqual(registration(w)[0]?.blocked, undefined, 'no bridge there yet: the move writes it');
    }
    finally { w.clean(); }
});

test('a root holding bridge 7 gets bridge 8 in the move, and the entry then starts through it', async () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, inline(ATLASSIAN_V2, globalRoot(w), 'Grace Test'));
        fs.writeFileSync(bridgeOf(globalRoot(w)), '// alfred-tools mcp-bridge 7\nmodule.exports = {};\n');
        const applied = await run(w, ['--apply', `upgrade:${ROW}:atlassian~user`, '--no-refresh']);
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(fs.readFileSync(bridgeOf(globalRoot(w)), 'utf8'), shippedSource('bridge'), 'the older bridge is rewritten');
        assert.deepStrictEqual(rest(userEntry(w, 'atlassian')), rest(bridged(ATLASSIAN_V2, globalRoot(w))));
        assert.deepStrictEqual(nameLines(w), [`${KEY}=${NAME}`]);
    }
    finally { w.clean(); }
});

