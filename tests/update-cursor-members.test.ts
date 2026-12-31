// update's cursor-pin writes the workspace members' Cursor copies too, and one behind on its pin is brought up with the root's.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { pinnedVersion } from '../scripts/inventory/fingerprint.ts';
import { world, writeJson, readCursor, readMcpsList, serverOf, listedOf, envOf } from './helpers.ts';
import { ago, fakeRegistry, run } from './update-helpers.ts';
import { onceNotes } from '../scripts/update/apply.ts';
import type { Answers } from '../scripts/plan/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const NPM_REMOTE = 'mcp-remote';
const registryWith = (...versions: [string, number][]) => fakeRegistry({ [`npm:${NPM_REMOTE}`]: versions.map(([version, days]) => ({ version, time: ago(days) })) });
const OLD_CUTOFF = '2026-09-01T23:59:59Z';
const NO_NEWER = () => registryWith(['0.16.0', 90]);

function install(w: World, answers: Answers)
{
    const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), answers, { home: w.home, env: w.env });
    assert.deepStrictEqual(p.errors, []);
    assert.strictEqual(apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
}

// a workspace of the project as its root and two members, each member's record naming the root (alfred-code's record), then
// context7 at project scope for both apps: the install writes the root's Cursor file and each member's
function workspaceWithContext7(w: World)
{
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a', 'b'], ignoredChildren: [] });
    const members = ['a', 'b'].map((name) =>
    {
        const folder = path.join(w.project, name);
        writeJson(path.join(folder, '.alfred', 'workspace.json'), { parent: '..' });
        return { folder, file: path.join(folder, '.cursor', 'mcp.json') };
    });
    install(w, { clients: ['claude', 'cursor'], picks: { context7: { route: 'remote', scope: 'project', token: true } } });
    return { rootFile: path.join(w.project, '.cursor', 'mcp.json'), listFile: path.join(w.project, '.alfred-tools', 'mcps.json'), members };
}

const pinOf = (file: string) => pinnedVersion(serverOf(readCursor(file).mcpServers, 'context7'), NPM_REMOTE);
const edit = (file: string, change: (entry: ServerEntry) => void) =>
{
    const doc = readCursor(file);
    change(serverOf(doc.mcpServers, 'context7'));
    writeJson(file, doc);
};
const setPin = (file: string, version: string, cutoff: string) => edit(file, (entry) =>
{
    entry.args = (entry.args ?? []).map((argument) => (argument.startsWith(`${NPM_REMOTE}@`) ? `${NPM_REMOTE}@${version}` : argument));
    envOf(entry)['npm_config_before'] = cutoff;
});

test('update moves the pin in the root\'s Cursor file and in each workspace member\'s, one behind included', async () =>
{
    const w = world();
    try
    {
        const { rootFile, listFile, members } = workspaceWithContext7(w);
        const [memberA, memberB] = members;
        assert.ok(memberA && memberB);
        const installed = pinOf(rootFile);
        assert.ok(installed, 'the install pinned mcp-remote in the root file');
        assert.strictEqual(pinOf(memberA.file), installed, 'the install wrote the member');
        // member a drifted behind the root (older pin, older cut-off)
        setPin(memberA.file, '0.16.0', OLD_CUTOFF);
        const checked = await run(w, ['--check', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.match(checked.text, /context7 \(project, Cursor\)\s+\S+ -> 0\.18\.0/);
        const applied = await run(w, ['--apply', 'cursor-pin:context7~project', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(pinOf(rootFile), '0.18.0', 'the root');
        assert.strictEqual(pinOf(memberA.file), '0.18.0', 'the member that was behind');
        assert.strictEqual(pinOf(memberB.file), '0.18.0', 'the member that was in step');
        assert.strictEqual(pinnedVersion(listedOf(readMcpsList(listFile), 'context7').cursorEntry ?? {}, NPM_REMOTE), '0.18.0', 'the list');
        for (const file of [rootFile, memberA.file, memberB.file]) assert.match(applied.text, new RegExp(`${NPM_REMOTE} \\S+ -> 0\\.18\\.0 \\(read back from ${file.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}\\)`), `read back and reported: ${file}`);
    }
    finally { w.clean(); }
});

test('update leaves a workspace member\'s copy changed by hand as it is, names it, and still moves the others', async () =>
{
    const w = world();
    try
    {
        const { rootFile, members } = workspaceWithContext7(w);
        const [memberA, memberB] = members;
        assert.ok(memberA && memberB);
        edit(memberA.file, (entry) => { envOf(entry)['MINE'] = '1'; });
        const before = fs.readFileSync(memberA.file, 'utf8');
        const applied = await run(w, ['--apply', 'cursor-pin:context7~project', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(pinOf(rootFile), '0.18.0');
        assert.strictEqual(pinOf(memberB.file), '0.18.0');
        assert.strictEqual(fs.readFileSync(memberA.file, 'utf8'), before, 'the hand-changed copy is untouched');
        assert.ok(applied.text.includes(`context7: Cursor's copy in ${memberA.file} was changed by hand - left; run /alfred-tools:fix`), `the note names the member's file: ${applied.text}`);
    }
    finally { w.clean(); }
});

test('update\'s pin move leaves another server\'s copy changed by hand in a member\'s file', async () =>
{
    const w = world();
    try
    {
        const { members } = workspaceWithContext7(w);
        const [memberA] = members;
        assert.ok(memberA);
        install(w, { clients: ['claude', 'cursor'], picks: { memory: { scope: 'project' } } });
        const doc = readCursor(memberA.file);
        envOf(serverOf(doc.mcpServers, 'memory'))['MINE'] = '1';
        writeJson(memberA.file, doc);
        const applied = await run(w, ['--apply', 'cursor-pin:context7~project', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(pinOf(memberA.file), '0.18.0');
        assert.strictEqual(envOf(serverOf(readCursor(memberA.file).mcpServers, 'memory'))['MINE'], '1');
    }
    finally { w.clean(); }
});

test('update\'s pin move leaves another server\'s copy that is only behind in a member\'s file, and its own sync moves it', async () =>
{
    const w = world();
    try
    {
        const { rootFile, members } = workspaceWithContext7(w);
        const [memberA] = members;
        assert.ok(memberA);
        install(w, { clients: ['claude', 'cursor'], picks: { sentry: { route: 'remote', scope: 'project', token: true } } });
        const doc = readCursor(memberA.file);
        const sentry = serverOf(doc.mcpServers, 'sentry');
        sentry.args = (sentry.args ?? []).map((argument) => (argument.startsWith(`${NPM_REMOTE}@`) ? `${NPM_REMOTE}@0.16.0` : argument));
        envOf(sentry)['npm_config_before'] = OLD_CUTOFF;
        writeJson(memberA.file, doc);
        const sentryPin = () => pinnedVersion(serverOf(readCursor(memberA.file).mcpServers, 'sentry'), NPM_REMOTE);
        const installed = pinnedVersion(serverOf(readCursor(rootFile).mcpServers, 'sentry'), NPM_REMOTE);
        const applied = await run(w, ['--apply', 'cursor-pin:context7~project', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(pinOf(memberA.file), '0.18.0');
        assert.strictEqual(sentryPin(), '0.16.0', 'sentry was not picked');
        const synced = await run(w, ['--apply', `cursor-sync:sentry~project:${memberA.folder}`, '--no-refresh'], { registry: NO_NEWER() });
        assert.strictEqual(synced.code, 0, synced.text);
        assert.strictEqual(sentryPin(), installed, 'its own sync brings it up');
    }
    finally { w.clean(); }
});

test('a note line is printed once in an update run, however many steps raise it', async () =>
{
    const w = world();
    try
    {
        const { members } = workspaceWithContext7(w);
        const [memberA] = members;
        assert.ok(memberA);
        edit(memberA.file, (entry) => { envOf(entry)['MINE'] = '1'; });
        // the same offer twice raises the same note in two steps of one run
        const applied = await run(w, ['--apply', 'cursor-pin:context7~project,cursor-pin:context7~project', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.strictEqual(applied.code, 0, applied.text);
        const notes = applied.text.split('\n').filter((line) => line.startsWith('note   '));
        assert.strictEqual(new Set(notes).size, notes.length, `no note line twice: ${notes.join('\n')}`);
        assert.strictEqual(notes.filter((line) => line.includes(memberA.file)).length, 1, 'the member\'s note once, though two steps raise it');
    }
    finally { w.clean(); }
});

test('update does not recreate a workspace member\'s Cursor file that was removed by hand', async () =>
{
    const w = world();
    try
    {
        const { rootFile, members } = workspaceWithContext7(w);
        const [memberA, memberB] = members;
        assert.ok(memberA && memberB);
        fs.rmSync(path.dirname(memberA.file), { recursive: true });
        const applied = await run(w, ['--apply', 'cursor-pin:context7~project', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(pinOf(rootFile), '0.18.0');
        assert.strictEqual(pinOf(memberB.file), '0.18.0');
        assert.ok(!fs.existsSync(memberA.file), 'the removed file stays removed');
        assert.ok(!fs.existsSync(path.dirname(memberA.file)), 'and so does its folder');
    }
    finally { w.clean(); }
});

test('update reads back a member whose own list holds the same name as its own, and does not fail the offer for it', async () =>
{
    const w = world();
    try
    {
        const { rootFile, listFile, members } = workspaceWithContext7(w);
        const [memberA, memberB] = members;
        assert.ok(memberA && memberB);
        // member a lists context7 itself, at a pin of its own: its list, nearest first, wins over the root's
        const own = listedOf(readMcpsList(listFile), 'context7');
        const ownCursorEntry: ServerEntry = JSON.parse(JSON.stringify(own.cursorEntry));
        ownCursorEntry.args = (ownCursorEntry.args ?? []).map((argument) => (argument.startsWith(`${NPM_REMOTE}@`) ? `${NPM_REMOTE}@0.15.0` : argument));
        writeJson(path.join(memberA.folder, '.alfred-tools', 'mcps.json'), { version: 1, servers: [{ ...own, cursorEntry: ownCursorEntry }], own: [] });
        setPin(memberA.file, '0.15.0', envOf(ownCursorEntry)['npm_config_before'] ?? OLD_CUTOFF);
        const applied = await run(w, ['--apply', 'cursor-pin:context7~project', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(pinOf(rootFile), '0.18.0');
        assert.strictEqual(pinOf(memberB.file), '0.18.0');
        assert.strictEqual(pinOf(memberA.file), '0.15.0', 'a member\'s own pin is its own');
        assert.ok(!new RegExp(`CHECK .*read back from ${memberA.file.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}`).test(applied.text), applied.text);
    }
    finally { w.clean(); }
});

// a member that lags the list - list and root on one pin, a member on an older one - is offered
// its own sync with no newer release to move to
const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

test('update offers a lagging workspace member its sync with no newer release, writes it and reads it back; others are left', async () =>
{
    const w = world();
    try
    {
        const { rootFile, members } = workspaceWithContext7(w);
        const [memberA, memberB] = members;
        assert.ok(memberA && memberB);
        const installed = pinOf(rootFile);
        assert.ok(installed);
        setPin(memberA.file, '0.16.0', OLD_CUTOFF);
        edit(memberB.file, (entry) => { envOf(entry)['MINE'] = '1'; });
        const heldB = fs.readFileSync(memberB.file, 'utf8');
        const checked = await run(w, ['--check', '--no-refresh'], { registry: NO_NEWER() });
        assert.match(checked.text, new RegExp(`context7 \\(project, Cursor, a\\)\\s+0\\.16\\.0 -> ${escaped(installed)}`), checked.text);
        assert.ok(!/context7 \(project, Cursor, b\)/.test(checked.text), 'a hand-changed member is not offered');
        assert.match(checked.text, new RegExp(`context7 \\(project\\): Cursor's copy in ${escaped(memberB.file)} differs from the list - not checked; run /alfred-tools:fix in ${escaped(path.dirname(path.dirname(memberB.file)))}`));
        const applied = await run(w, ['--apply', `cursor-sync:context7~project:${memberA.folder}`, '--no-refresh'], { registry: NO_NEWER() });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.strictEqual(pinOf(memberA.file), installed, 'the lagging member is in step');
        assert.strictEqual(pinOf(rootFile), installed, 'the root is as it was');
        assert.strictEqual(fs.readFileSync(memberB.file, 'utf8'), heldB, 'the hand-changed member is untouched');
        assert.match(applied.text, new RegExp(`ok .* context7 \\(project, Cursor, a\\): mcp-remote 0\\.16\\.0 -> ${escaped(installed)} \\(read back from ${escaped(memberA.file)}\\)`), applied.text);
        const again = await run(w, ['--check', '--no-refresh'], { registry: NO_NEWER() });
        assert.ok(!/context7 \(project, Cursor, a\)/.test(again.text), 'a second check offers nothing');
    }
    finally { w.clean(); }
});

test('update offers no member sync beside a pin move that writes the members anyway', async () =>
{
    const w = world();
    try
    {
        const { members } = workspaceWithContext7(w);
        const [memberA] = members;
        assert.ok(memberA);
        setPin(memberA.file, '0.16.0', OLD_CUTOFF);
        const checked = await run(w, ['--check', '--no-refresh'], { registry: registryWith(['0.16.0', 90], ['0.18.0', 8]) });
        assert.match(checked.text, /context7 \(project, Cursor\)\s+\S+ -> 0\.18\.0/);
        assert.ok(!/context7 \(project, Cursor, a\)/.test(checked.text), checked.text);
    }
    finally { w.clean(); }
});

test('onceNotes prints each note line once in first-seen order and leaves every other line alone', () =>
{
    const printed: string[][] = [];
    const log = onceNotes((...lines: string[]) => printed.push(lines));
    for (const line of ['note   a', 'ok     x', 'note   b', 'note   a', 'ok     x', 'note   b']) log(line);
    log('', 'RECHECK');
    log('', 'RECHECK');
    assert.deepStrictEqual(printed, [['note   a'], ['ok     x'], ['note   b'], ['ok     x'], ['', 'RECHECK'], ['', 'RECHECK']]);
});
