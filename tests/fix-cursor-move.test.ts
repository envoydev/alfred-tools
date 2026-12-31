// atlassian-v2 on a server set up for Cursor only (spec D8): both forms the list holds move to the v2 URL, each keeping the
// rest of itself, a failed Cursor write leaves the list on v1, and a workspace member's copy moves with the list.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, cursorFileOf, inCursor, inWorld, listed, listOf, planReal } from './cursor-only-helpers.ts';
import { ago, fakeRegistry, run } from './update-helpers.ts';
import { ATLASSIAN_V1, ATLASSIAN_V2 } from './atlassian-name-helpers.ts';
import { present, readCursor, serverOf, writeJson } from './helpers.ts';
import { pinnedVersion } from '../scripts/inventory/fingerprint.ts';
import { bumpEntry } from '../scripts/update/offers-plugins.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { World } from './types.ts';

const UPGRADE = 'upgrade:atlassian-v2:atlassian~project';
const REMOTE = 'mcp-remote';
const NEWER = '9999.0.0';
const registry = () => fakeRegistry({ [`npm:${REMOTE}`]: [{ version: '0.0.1', time: ago(60) }, { version: NEWER, time: ago(8) }] });
const NO_NEWER = () => fakeRegistry({ [`npm:${REMOTE}`]: [] });

const toV1 = (entry: ServerEntry): ServerEntry => JSON.parse(JSON.stringify(entry).replaceAll(ATLASSIAN_V2, ATLASSIAN_V1));
const toV2 = (entry: ServerEntry): ServerEntry => JSON.parse(JSON.stringify(entry).replaceAll(ATLASSIAN_V1, ATLASSIAN_V2));
// the bridge copy as an older install and its user left it: an older pin, and a pair of the user's own
const aged = (entry: ServerEntry): ServerEntry =>
{
    const bumped = present(bumpEntry(entry, REMOTE, '0.0.1', '2026-01-01T00:00:00Z'), 'the bridge pins mcp-remote');
    return { ...bumped, env: { ...bumped.env, MINE: '1' } };
};

// A Cursor-only install of atlassian at Project, then the list and Cursor's file set back to v1.
function seed(w: World, token: boolean, change: (server: ListServer) => ListServer): ListServer
{
    const { report, text } = applyIn(w, planReal(w, { picks: { atlassian: { route: 'remote', scope: 'project', token } }, clients: ['cursor'] }));
    assert.strictEqual(report.failed, null, text);
    const server = change(present(listed(w)[0], 'atlassian'));
    writeJson(listOf(w, 'project'), { version: 1, servers: [server], own: [] });
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { atlassian: server.cursorEntry ?? server.entry } });
    return server;
}
const keyed = (server: ListServer): ListServer => ({ ...server, entry: toV1(server.entry), cursorEntry: aged(toV1(present(server.cursorEntry, 'the bridge form'))) });
const only = (w: World): ListServer => present(listed(w)[0], 'atlassian');
const copyOf = (w: World): ServerEntry => present(inCursor(w, 'project')['atlassian'], 'the copy');
const nothingLeft = async (w: World) => assert.doesNotMatch((await run(w, ['--check', '--no-refresh'], { registry: NO_NEWER() })).text, /atlassian-v2/);

test('atlassian-v2 moves both forms of a Cursor-only keyed server, each keeping the rest of itself', inWorld(async (w) =>
{
    const before = seed(w, true, keyed);
    assert.ok(before.entry.headersHelper, 'Claude Code\'s form');
    const applied = await run(w, ['--apply', UPGRADE, '--no-refresh'], { registry: NO_NEWER() });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.deepStrictEqual(only(w).entry, toV2(before.entry), 'Claude Code\'s form on v2');
    assert.deepStrictEqual(only(w).cursorEntry, toV2(present(before.cursorEntry, 'the bridge')), 'the bridge on v2, its pin and the user\'s pair kept');
    assert.deepStrictEqual(copyOf(w), only(w).cursorEntry, 'Cursor runs the bridge');
    assert.deepStrictEqual(only(w).clients, ['cursor']);
    await nothingLeft(w);
}));

test('--apply all moves a Cursor-only keyed server to v2 and then its pin', inWorld(async (w) =>
{
    seed(w, true, keyed);
    const applied = await run(w, ['--apply', 'all', '--no-refresh'], { registry: registry() });
    assert.strictEqual(applied.code, 0, applied.text);
    const copy = copyOf(w);
    assert.strictEqual(pinnedVersion(copy, REMOTE), NEWER, applied.text);
    assert.ok(copy.args?.includes(ATLASSIAN_V2), JSON.stringify(copy));
    assert.strictEqual(copy.env?.['MINE'], '1');
    assert.deepStrictEqual(only(w).cursorEntry, copy);
    await nothingLeft(w);
}));

test('a shared sign-in kept with two forms moves to the one form the list gives it, as Cursor ran it', inWorld(async (w) =>
{
    const before = seed(w, false, (server) =>
    {
        const entry = toV1(server.entry);
        return { ...server, entry, cursorEntry: { ...entry, env: { ...entry.env, MINE: '1' } } };
    });
    const applied = await run(w, ['--apply', UPGRADE, '--no-refresh'], { registry: NO_NEWER() });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(only(w).cursorEntry, undefined);
    assert.deepStrictEqual(only(w).entry, toV2(present(before.cursorEntry, 'what Cursor ran')));
    assert.deepStrictEqual(copyOf(w), only(w).entry);
    await nothingLeft(w);
}));

test('a failed Cursor write of atlassian-v2 leaves the list as it was', inWorld(async (w) =>
{
    const before = seed(w, true, keyed);
    const file = fs.readFileSync(cursorFileOf(w, 'project'), 'utf8');
    // the writer's temporary file cannot be written over a folder, on every OS
    fs.mkdirSync(`${cursorFileOf(w, 'project')}.${process.pid}.tmp`);
    const applied = await run(w, ['--apply', UPGRADE, '--no-refresh'], { registry: NO_NEWER() });
    assert.strictEqual(applied.code, 1, applied.text);
    assert.strictEqual(fs.readFileSync(cursorFileOf(w, 'project'), 'utf8'), file);
    assert.deepStrictEqual(only(w), before);
}));

// the project as a workspace root with three members, then the server seeded: the install writes each member's Cursor file
function workspace(w: World)
{
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a', 'b', 'c'], ignoredChildren: [] });
    const [same, changed, removed] = ['a', 'b', 'c'].map((name) =>
    {
        writeJson(path.join(w.project, name, '.alfred', 'workspace.json'), { parent: '..' });
        return path.join(w.project, name, '.cursor', 'mcp.json');
    }) as [string, string, string];
    const server = seed(w, true, keyed);
    const held = present(server.cursorEntry, 'the bridge');
    writeJson(same, { mcpServers: { atlassian: held } });
    writeJson(changed, { mcpServers: { atlassian: { ...held, env: { ...held.env, THEIRS: '1' } } } });
    writeJson(removed, { mcpServers: {} });
    return { same, changed, removed };
}
const memberCopy = (file: string): ServerEntry => serverOf(readCursor(file).mcpServers, 'atlassian');

test('a member\'s copy moves to v2 with the list; one changed or removed by hand is left and named', inWorld(async (w) =>
{
    const { same, changed, removed } = workspace(w);
    const kept = [fs.readFileSync(changed, 'utf8'), fs.readFileSync(removed, 'utf8')];
    const applied = await run(w, ['--apply', UPGRADE, '--no-refresh'], { registry: NO_NEWER() });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.deepStrictEqual(memberCopy(same), only(w).cursorEntry, applied.text);
    assert.deepStrictEqual([fs.readFileSync(changed, 'utf8'), fs.readFileSync(removed, 'utf8')], kept);
    assert.ok(applied.text.includes(`atlassian: Cursor's copy in ${changed} was changed by hand - left`), applied.text);
    assert.ok(applied.text.includes(`atlassian is on the list for Cursor but not in ${removed} - left`), applied.text);
}));

test('a pin move after atlassian-v2 in the same run moves the member too', inWorld(async (w) =>
{
    const { same } = workspace(w);
    const applied = await run(w, ['--apply', `${UPGRADE},cursor-pin:atlassian~project`, '--no-refresh'], { registry: registry() });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(pinnedVersion(memberCopy(same), REMOTE), NEWER, applied.text);
    assert.deepStrictEqual(memberCopy(same), only(w).cursorEntry);
}));
