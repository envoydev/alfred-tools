// apply/list-after-stop.ts and what a stopped apply leaves on the list (spec D4), and the apps a list's servers share.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { afterStop } from '../scripts/apply/list-after-stop.ts';
import { listWrite } from '../scripts/apply/file-steps.ts';
import { adoptedClients } from '../scripts/plan/lists.ts';
import { stepCtx } from './apply-helpers.ts';
import { world, writeJson } from './helpers.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { Inventory } from '../scripts/inventory/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { ListWriteStep } from '../scripts/plan/types.ts';
import type { ListDrop, ListUpsert } from '../scripts/plan/steps/types.ts';
import type { World } from './types.ts';

const OLD_ENTRY = { type: 'http', url: 'https://mcp.context7.com/mcp' };
const NEW_ENTRY = { type: 'http', url: 'https://mcp.context7.com/mcp/new' };
const BRIDGE_ENTRY = { command: 'node', args: ['bridge.js'] };
const KEY = 'mcp:docs~project';
const server = (entry: ServerEntry, clients: string[], extra: Partial<ListServer> = {}): ListServer => ({ name: 'docs', scope: 'project', row: 'context7', route: 'remote', clients, entry, key: null, ...extra });

test('afterStop: neither app had it - the key leaves the list', () => {
    assert.strictEqual(afterStop(null, null), null);
});

test('afterStop: only Claude Code holds it - its entry, with no Cursor copy', () => {
    assert.deepStrictEqual(afterStop(null, server(NEW_ENTRY, ['claude', 'cursor'], { cursorEntry: BRIDGE_ENTRY })), server(NEW_ENTRY, ['claude']));
});

test('afterStop: only Cursor had it - what was listed, for Cursor', () => {
    assert.deepStrictEqual(afterStop(server(OLD_ENTRY, ['claude', 'cursor']), null), server(OLD_ENTRY, ['cursor']));
});

test('afterStop: both - Claude Code\'s entry, and Cursor\'s old form', () => {
    const claude = server(NEW_ENTRY, ['claude']);
    assert.deepStrictEqual(afterStop(server(OLD_ENTRY, ['cursor']), claude), server(NEW_ENTRY, ['claude', 'cursor'], { cursorEntry: OLD_ENTRY }));
    assert.deepStrictEqual(afterStop(server(OLD_ENTRY, ['cursor'], { cursorEntry: BRIDGE_ENTRY }), claude), server(NEW_ENTRY, ['claude', 'cursor'], { cursorEntry: BRIDGE_ENTRY }));
});

// One list-write run after a stop in a temp world. `listed` is the list before it, null for no list file.
function stopped(w: World, { listed = null, upserts = [], drops = [], cursorWritten = false, applied = [], failure = true }: { listed?: ListServer[] | null; upserts?: ListUpsert[]; drops?: ListDrop[]; cursorWritten?: boolean; applied?: string[]; failure?: boolean })
{
    const file = path.join(w.project, '.alfred-tools', 'mcps.json');
    if (listed) writeJson(file, { version: 1, servers: listed, own: [] });
    const context = stepCtx(w.project, w.env, w.dir);
    for (const key of applied) context.report.appliedKeys.add(key);
    if (cursorWritten) context.report.cursorFiles.add(cursorFileOf(w));
    const step: ListWriteStep = { op: 'list-write', file, family: 'project', upserts, drops, own: null, why: 'x' };
    const result = listWrite(step, context, { failure });
    assert.strictEqual(result.ok, true, result.detail);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).servers : null;
}
const cursorFileOf = (w: World) => path.join(w.project, '.cursor', 'mcp.json');
const upsertOf = (w: World, extra: Partial<ListUpsert> = {}): ListUpsert => ({ server: server(NEW_ENTRY, ['cursor']), after: null, cursorFile: cursorFileOf(w), ...extra });
const inWorld = (run: (w: World) => void) => () =>
{
    const w = world();
    try { run(w); }
    finally { w.clean(); }
};

test('a stopped fresh Cursor-only install leaves no entry', inWorld((w) => {
    const upserts = [upsertOf(w, { was: null })];
    assert.strictEqual(stopped(w, { upserts }), null, 'no list file before, none made');
    // the list an earlier list-write of the same run wrote loses the key again
    assert.strictEqual(stopped(w, { listed: [server(NEW_ENTRY, ['cursor'])], upserts }), null);
}));

test('a stopped change puts the old entry back', inWorld((w) => {
    const listed = [server(NEW_ENTRY, ['cursor'])];
    assert.deepStrictEqual(stopped(w, { listed, upserts: [upsertOf(w, { was: server(OLD_ENTRY, ['cursor']) })] }), [server(OLD_ENTRY, ['cursor'])]);
}));

test('a stopped change of a server Claude Code holds lists its entry and Cursor\'s old form', inWorld((w) => {
    writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { docs: NEW_ENTRY } });
    const upserts = [upsertOf(w, { was: server(OLD_ENTRY, ['cursor']) })];
    assert.deepStrictEqual(stopped(w, { upserts }), [server(NEW_ENTRY, ['claude', 'cursor'], { cursorEntry: OLD_ENTRY })]);
}));

test('a drop whose Cursor file was not written is put back', inWorld((w) => {
    const was = server(OLD_ENTRY, ['cursor']);
    const drops = [{ key: KEY, after: null, was, cursorFile: cursorFileOf(w) }];
    assert.deepStrictEqual(stopped(w, { listed: [was], drops }), [was]);
    assert.deepStrictEqual(stopped(w, { listed: [], drops }), [was], 'put back when an earlier list-write dropped it');
}));

test('a drop whose Cursor file was written, or with no failure, is made', inWorld((w) => {
    const was = server(OLD_ENTRY, ['cursor']);
    const drops = [{ key: KEY, after: null, was, cursorFile: cursorFileOf(w) }];
    assert.strictEqual(stopped(w, { listed: [was], drops, cursorWritten: true }), null);
    assert.strictEqual(stopped(w, { listed: [was], drops, failure: false }), null);
}));

test('a Cursor file that was written keeps the new entry', inWorld((w) => {
    const upserts = [upsertOf(w, { was: server(OLD_ENTRY, ['cursor']) })];
    assert.deepStrictEqual(stopped(w, { upserts, cursorWritten: true }), [server(NEW_ENTRY, ['cursor'])]);
}));

test('was with no Cursor file changes nothing', inWorld((w) => {
    const upserts = [upsertOf(w, { was: server(OLD_ENTRY, ['cursor']), cursorFile: null })];
    assert.deepStrictEqual(stopped(w, { upserts }), [server(NEW_ENTRY, ['cursor'])]);
}));

test('an upsert with after and an entry keeps the entry given', inWorld((w) => {
    const upserts = [upsertOf(w, { after: KEY })];
    assert.deepStrictEqual(stopped(w, { upserts, applied: [KEY], cursorWritten: true, failure: false }), [server(NEW_ENTRY, ['cursor'])]);
}));

// A fake GitHub key built at run time, and github's local entry: plain (the key in its env) or the launcher (a name only).
const FAKE_KEY = ['ghp', 'z'.repeat(36)].join('_');
const KEY_VARIABLE = 'GITHUB_PERSONAL_ACCESS_TOKEN';
const DOCKER_ARGS = ['run', '-i', '--rm', '-e', KEY_VARIABLE, 'ghcr.io/github/github-mcp-server:v2.3.0', 'stdio'];
const plainGithub = { command: 'docker', args: DOCKER_ARGS, env: { [KEY_VARIABLE]: FAKE_KEY } };
const github = (extra: Partial<ListServer> = {}): ListServer => server(OLD_ENTRY, ['cursor'], { row: 'github', route: 'local', key: 'MY_OWN_NAME', ...extra });
const holds = (w: World, entry: ServerEntry) => writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { docs: entry } });
function onlyServer(w: World, run: Parameters<typeof stopped>[1]): ListServer
{
    const servers = stopped(w, run) as ListServer[];
    assert.strictEqual(servers.length, 1);
    assert.ok(!JSON.stringify(servers).includes(FAKE_KEY), 'no key value in the list');
    return servers[0]!;
}

test('after a stop, an upsert keeps the listed key name when nothing else names it', inWorld((w) => {
    holds(w, plainGithub);
    const planned = github({ clients: ['claude', 'cursor'] });
    for (const was of [null, github()])
        assert.strictEqual(onlyServer(w, { upserts: [upsertOf(w, { server: planned, was })] }).key, 'MY_OWN_NAME');
    // the listed name wins over the one the plan gives the server
    assert.strictEqual(onlyServer(w, { upserts: [upsertOf(w, { server: { ...planned, key: 'PLANNED_NAME' }, was: github() })] }).key, 'MY_OWN_NAME');
}));

test('after a stop, a drop put back keeps the listed key name', inWorld((w) => {
    holds(w, plainGithub);
    const drops = [{ key: KEY, after: null, was: github(), cursorFile: cursorFileOf(w) }];
    assert.strictEqual(onlyServer(w, { listed: [github()], drops }).key, 'MY_OWN_NAME');
}));

test('after a stop, a launcher\'s own key name wins over the listed one', inWorld((w) => {
    holds(w, { command: 'node', args: [path.join(w.dir, 'mcp-bridge.js'), '--run', `${KEY_VARIABLE}=LAUNCHER_NAME`, '--', 'docker', ...DOCKER_ARGS] });
    assert.strictEqual(onlyServer(w, { upserts: [upsertOf(w, { server: github(), was: github() })] }).key, 'LAUNCHER_NAME');
    assert.strictEqual(onlyServer(w, { listed: [github()], drops: [{ key: KEY, after: null, was: github(), cursorFile: cursorFileOf(w) }] }).key, 'LAUNCHER_NAME');
}));

test('after a stop, the row and route are the ones of the entry Claude Code holds', inWorld((w) => {
    holds(w, plainGithub);
    const listedServer = onlyServer(w, { upserts: [upsertOf(w, { server: github({ route: 'remote' }), was: null })] });
    assert.deepStrictEqual([listedServer.row, listedServer.route], ['github', 'local']);
}));

test('adoptedClients ignores Cursor-only servers', () => {
    const inventoryOf = (servers: ListServer[]) => ({ lists: { project: { file: 'mcps.json', servers, own: [] }, global: null } }) as unknown as Inventory;
    const cursorOnly = server(OLD_ENTRY, ['cursor'], { name: 'cursor-only' });
    assert.deepStrictEqual(adoptedClients(inventoryOf([cursorOnly]), 'project'), { clients: ['claude'], mixed: false });
    assert.deepStrictEqual(adoptedClients(inventoryOf([cursorOnly, server(OLD_ENTRY, ['claude', 'cursor'])]), 'project'), { clients: ['claude', 'cursor'], mixed: false });
});
