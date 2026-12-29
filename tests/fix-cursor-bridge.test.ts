// cursor-bridge: 0.13.9 moved a Cursor-only keyed atlassian to v2 and dropped its Cursor form, so Cursor runs the helper
// entry and connects without the key. The row rebuilds the bridge form in the list, in Cursor's file and in the members'.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, cursorFileOf, inCursor, inWorld, listed, listOf, planReal, rootsOf } from './cursor-only-helpers.ts';
import { fakeRegistry, run } from './update-helpers.ts';
import { ATLASSIAN_V1, ATLASSIAN_V2 } from './atlassian-name-helpers.ts';
import { present, readCursor, serverOf, writeJson } from './helpers.ts';
import { noMachine } from './fix-helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { bridgeFormOf, forCursor } from '../scripts/cursor/cursor-mcp.ts';
import { pinnedVersion } from '../scripts/inventory/fingerprint.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { bumpEntry } from '../scripts/update/offers-plugins.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { World } from './types.ts';

const UPGRADE = 'upgrade:cursor-bridge:atlassian~project';
const REMOTE = 'mcp-remote';
const NO_NEWER = () => fakeRegistry({ [`npm:${REMOTE}`]: [] });

type Scope = 'project' | 'user';
const familyOf = (scope: Scope) => (scope === 'user' ? 'global' : 'project');

const install = (w: World, scope: Scope, token: boolean, clients: string[]) =>
{
    const { report, text } = applyIn(w, planReal(w, { picks: { atlassian: { route: 'remote', scope, token } }, clients }));
    assert.strictEqual(report.failed, null, text);
};
const only = (w: World): ListServer => present(listed(w)[0], 'atlassian');
const copyOf = (w: World, scope: Scope = 'project'): ServerEntry => present(inCursor(w, familyOf(scope))['atlassian'], 'the copy');
const save = (w: World, server: ListServer, scope: Scope = 'project') =>
{
    writeJson(listOf(w, familyOf(scope)), { version: 1, servers: [server], own: [] });
    writeJson(cursorFileOf(w, familyOf(scope)), { mcpServers: { atlassian: forCursor(server.cursorEntry ?? server.entry) } });
};
// The state 0.13.9 left: the list and Cursor's file hold the helper entry, and no Cursor form.
function broken(w: World, scope: Scope = 'project'): { server: ListServer; bridge: ServerEntry }
{
    install(w, scope, true, ['cursor']);
    const { cursorEntry, ...server } = only(w);
    save(w, server, scope);
    return { server, bridge: present(cursorEntry, 'the install\'s bridge form') };
}
const check = async (w: World) => run(w, ['--check', '--no-refresh'], { registry: NO_NEWER() });
const update = async (w: World, id: string) => run(w, ['--apply', id, '--no-refresh'], { registry: NO_NEWER() });
const fix = (w: World, argv: string[]) =>
{
    const lines: string[] = [];
    const code = runFixCommand([...argv, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    return { code, text: lines.join('\n') };
};
const bytes = (w: World, scope: Scope = 'project') => [fs.readFileSync(listOf(w, familyOf(scope)), 'utf8'), fs.readFileSync(cursorFileOf(w, familyOf(scope)), 'utf8')];

async function rebuilds(w: World, scope: Scope, before: ListServer): Promise<string>
{
    const id = `upgrade:cursor-bridge:atlassian~${scope}`;
    const offered = await run(w, ['--check', '--json', '--no-refresh'], { registry: NO_NEWER() });
    assert.ok(offered.text.includes(`"${id}"`), offered.text);
    assert.match((await check(w)).text, /cursor-bridge: .*Cursor connects without the key/);
    const applied = await update(w, id);
    assert.strictEqual(applied.code, 0, applied.text);
    const want = present(bridgeFormOf(before.entry, load()), 'the bridge');
    assert.deepStrictEqual(only(w).entry, before.entry, applied.text);
    assert.deepStrictEqual(only(w).cursorEntry, want);
    assert.deepStrictEqual(copyOf(w, scope), want);
    assert.deepStrictEqual(only(w).clients, ['cursor']);
    return applied.text;
}

test('update gives a Cursor-only keyed atlassian its bridge back, with the bridge and helper in its root, and only Cursor restarts', inWorld(async (w) =>
{
    const { server } = broken(w);
    const root = rootsOf(w).project;
    fs.rmSync(path.join(root, 'mcp-bridge.js'));
    const text = await rebuilds(w, 'project', server);
    assert.ok(fs.existsSync(path.join(root, 'mcp-bridge.js')), 'the bridge');
    assert.ok(fs.existsSync(path.join(root, 'mcp-headers.js')), 'the helper');
    const restart = present(text.split('\n').find((line) => line.startsWith('Restart')), `the restart line in ${text}`);
    assert.match(restart, /Cursor/);
    assert.doesNotMatch(restart, /Claude Code/);
}));

test('a second run of cursor-bridge finds nothing and changes nothing', inWorld(async (w) =>
{
    const { server } = broken(w);
    await rebuilds(w, 'project', server);
    const after = bytes(w);
    assert.doesNotMatch((await check(w)).text, /cursor-bridge/);
    const again = await update(w, 'all');
    assert.strictEqual(again.code, 0, again.text);
    assert.deepStrictEqual(bytes(w), after);
}));

test('cursor-bridge does the same at Global scope', inWorld(async (w) =>
{
    const { server } = broken(w, 'user');
    await rebuilds(w, 'user', server);
}));

test('a Cursor copy edited by hand waits for client-drift and is left as it is', inWorld(async (w) =>
{
    const { server } = broken(w);
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { atlassian: { ...forCursor(server.entry), env: { MINE: '1' } } } });
    const before = bytes(w);
    const offered = await run(w, ['--check', '--json', '--no-refresh'], { registry: NO_NEWER() });
    assert.ok(!offered.text.includes(`"${UPGRADE}"`), offered.text);
    assert.match((await check(w)).text, /atlassian \(project\).*client-drift/);
    const applied = await update(w, 'all');
    assert.strictEqual(applied.code, 0, applied.text);
    const fixed = fix(w, ['--apply', 'cursor-bridge']);
    assert.match(fixed.text, /skipped cursor-bridge.*client-drift/);
    assert.deepStrictEqual(bytes(w), before);
}));

const toV1 = (entry: ServerEntry): ServerEntry => JSON.parse(JSON.stringify(entry).replaceAll(ATLASSIAN_V2, ATLASSIAN_V1));

test('a workspace member\'s older bridge and listed copy get the bridge form; one changed by hand is left and named', inWorld(async (w) =>
{
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a', 'b', 'c'], ignoredChildren: [] });
    const [older, asListed, changed] = ['a', 'b', 'c'].map((name) =>
    {
        writeJson(path.join(w.project, name, '.alfred', 'workspace.json'), { parent: '..' });
        return path.join(w.project, name, '.cursor', 'mcp.json');
    }) as [string, string, string];
    const { server, bridge } = broken(w);
    const v1 = toV1(bridge);
    writeJson(older, { mcpServers: { atlassian: present(bumpEntry(v1, REMOTE, '0.0.1', '2026-01-01T00:00:00Z'), 'the bridge pins mcp-remote') } });
    writeJson(asListed, { mcpServers: { atlassian: forCursor(server.entry) } });
    writeJson(changed, { mcpServers: { atlassian: { ...v1, env: { ...v1.env, MINE: '1' } } } });
    const kept = fs.readFileSync(changed, 'utf8');
    const applied = await update(w, UPGRADE);
    assert.strictEqual(applied.code, 0, applied.text);
    const want = only(w).cursorEntry;
    assert.ok(want, applied.text);
    assert.deepStrictEqual(serverOf(readCursor(older).mcpServers, 'atlassian'), want, applied.text);
    assert.deepStrictEqual(serverOf(readCursor(asListed).mcpServers, 'atlassian'), want, applied.text);
    assert.strictEqual(fs.readFileSync(changed, 'utf8'), kept);
    assert.ok(applied.text.includes(`atlassian: Cursor's copy in ${changed} was changed by hand - left`), applied.text);
}));

// the project as a workspace root with these members, then the broken state: the install writes each member's Cursor file
function workspaceOf(w: World, names: string[])
{
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: names, ignoredChildren: [] });
    const files = names.map((name) =>
    {
        writeJson(path.join(w.project, name, '.alfred', 'workspace.json'), { parent: '..' });
        return path.join(w.project, name, '.cursor', 'mcp.json');
    });
    return { files, ...broken(w) };
}
const at = (entry: ServerEntry, version: string, date: string): ServerEntry => present(bumpEntry(entry, REMOTE, version, `${date}T00:00:00Z`), 'the bridge pins mcp-remote');
const holding = (file: string, entry: ServerEntry) => writeJson(file, { mcpServers: { atlassian: entry } });
const heldIn = (file: string): ServerEntry => serverOf(readCursor(file).mcpServers, 'atlassian');

test('a member at the catalog\'s pin with another cut-off is rebuilt with the catalog\'s', inWorld(async (w) =>
{
    const { files, bridge } = workspaceOf(w, ['a']);
    const [member] = files as [string];
    holding(member, { ...toV1(bridge), env: { ...bridge.env, npm_config_before: '2026-10-27T23:59:59Z' } });
    const applied = await update(w, UPGRADE);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.deepStrictEqual(only(w).cursorEntry, bridge, applied.text);
    assert.deepStrictEqual(heldIn(member), bridge, applied.text);
}));

test('members on newer pins all end on the newest, which the list and the root take; one changed by hand is left and decides nothing', inWorld(async (w) =>
{
    const { files, bridge } = workspaceOf(w, ['a', 'b', 'c', 'd']);
    const [older, newest, edited, unbounded] = files as [string, string, string, string];
    const top = at(bridge, '9999.2.0', '2026-10-28');
    holding(older, toV1(at(bridge, '9999.1.0', '2026-10-27')));
    holding(newest, toV1(top));
    const mine = at(bridge, '9999.9.0', '2026-10-29');
    holding(edited, { ...mine, env: { ...mine.env, MINE: '1' } });
    holding(unbounded, { ...at(bridge, '9999.8.0', '2026-10-29'), env: {} });
    const kept = [fs.readFileSync(edited, 'utf8'), fs.readFileSync(unbounded, 'utf8')];
    const applied = await update(w, UPGRADE);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.deepStrictEqual(only(w).cursorEntry, top, applied.text);
    assert.strictEqual(pinnedVersion(copyOf(w), REMOTE), '9999.2.0');
    for (const file of [older, newest]) assert.deepStrictEqual(heldIn(file), top, applied.text);
    assert.deepStrictEqual(copyOf(w), top);
    assert.deepStrictEqual([fs.readFileSync(edited, 'utf8'), fs.readFileSync(unbounded, 'utf8')], kept);
    for (const file of [edited, unbounded]) assert.ok(applied.text.includes(`atlassian: Cursor's copy in ${file} was changed by hand - left`), applied.text);
    const after = [...bytes(w), ...files.map((file) => fs.readFileSync(file, 'utf8'))];
    assert.strictEqual((await update(w, 'all')).code, 0);
    assert.deepStrictEqual([...bytes(w), ...files.map((file) => fs.readFileSync(file, 'utf8'))], after);
}));

test('a member that lists atlassian itself keeps its pin, which decides nothing for the root', inWorld(async (w) =>
{
    const { files, server, bridge } = workspaceOf(w, ['a']);
    const [member] = files as [string];
    const own = at(bridge, '9999.1.0', '2026-10-27');
    writeJson(path.join(w.project, 'a', '.alfred-tools', 'mcps.json'), { version: 1, servers: [{ ...server, cursorEntry: own }], own: [] });
    holding(member, own);
    const applied = await update(w, UPGRADE);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.deepStrictEqual(only(w).cursorEntry, bridge, applied.text);
    assert.deepStrictEqual(heldIn(member), own, applied.text);
}));

// a renamed folder is project-moved's first (tests/fix-moved-project-held.test.ts): a copy keeps the helper elsewhere
test('a copied project whose entry names the original\'s helper blocks cursor-bridge: the bridge would not be beside it', inWorld((w) =>
{
    broken(w);
    const moved = { ...w, project: `${w.project}-copy` };
    fs.cpSync(w.project, moved.project, { recursive: true });
    const before = bytes(moved);
    const fixed = fix(moved, ['--apply', 'cursor-bridge']);
    assert.match(fixed.text, /skipped cursor-bridge.*remove it with \/alfred-tools:configure, then add it again with \/alfred-tools:install/);
    assert.deepStrictEqual(bytes(moved), before);
    // the route the text names: remove, then a fresh install under the same name and scope
    const removed = applyIn(moved, planReal(moved, { remove: [{ kind: 'mcp', name: 'atlassian', scope: 'project' }] }));
    assert.strictEqual(removed.report.failed, null, removed.text);
    install(moved, 'project', true, ['cursor']);
    for (const file of bytes(moved))
    {
        assert.ok(file.includes(path.join(rootsOf(moved).project, 'mcp-bridge.js').replaceAll('\\', '\\\\')), file);
        assert.ok(!file.includes(path.join(rootsOf(w).project, 'mcp-').replaceAll('\\', '\\\\')), file);
    }
}));

test('a Cursor file with a comment skips cursor-bridge with its reason and leaves the list', inWorld(async (w) =>
{
    broken(w);
    const file = cursorFileOf(w, 'project');
    fs.writeFileSync(file, `// mine\n${fs.readFileSync(file, 'utf8')}`);
    fs.rmSync(path.join(rootsOf(w).project, 'mcp-bridge.js'));
    const before = bytes(w);
    const fixed = fix(w, ['--apply', 'cursor-bridge']);
    assert.ok(fixed.text.includes(`skipped cursor-bridge on atlassian (project): atlassian (project): ${file}`), fixed.text);
    assert.deepStrictEqual(bytes(w), before);
    assert.ok(!fs.existsSync(path.join(rootsOf(w).project, 'mcp-bridge.js')), 'nothing is written');
}));

for (const [label, token, clients] of [['a Cursor-only keyed atlassian', true, ['cursor']], ['one in both apps', true, ['claude', 'cursor']], ['one on the shared sign-in', false, ['cursor']]] as const)
    test(`cursor-bridge finds nothing on a healthy setup: ${label}`, inWorld((w) =>
    {
        install(w, 'project', token, [...clients]);
        const detected = fix(w, ['--detect']);
        assert.strictEqual(detected.code, 0, detected.text);
        assert.doesNotMatch(detected.text, /cursor-bridge/);
    }));

test('a v1 entry with no Cursor form is atlassian-v2\'s first, then cursor-bridge\'s', inWorld(async (w) =>
{
    const { server } = broken(w);
    save(w, { ...server, entry: toV1(server.entry) });
    const first = fix(w, ['--detect']);
    assert.match(first.text, /atlassian-v2/);
    assert.doesNotMatch(first.text, /cursor-bridge/);
    const applied = await update(w, 'upgrade:atlassian-v2:atlassian~project');
    assert.strictEqual(applied.code, 0, applied.text);
    assert.match(fix(w, ['--detect']).text, /cursor-bridge/);
}));
