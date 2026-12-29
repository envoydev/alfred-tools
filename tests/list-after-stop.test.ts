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

test('adoptedClients ignores Cursor-only servers', () => {
    const inventoryOf = (servers: ListServer[]) => ({ lists: { project: { file: 'mcps.json', servers, own: [] }, global: null } }) as unknown as Inventory;
    const cursorOnly = server(OLD_ENTRY, ['cursor'], { name: 'cursor-only' });
    assert.deepStrictEqual(adoptedClients(inventoryOf([cursorOnly]), 'project'), { clients: ['claude'], mixed: false });
    assert.deepStrictEqual(adoptedClients(inventoryOf([cursorOnly, server(OLD_ENTRY, ['claude', 'cursor'])]), 'project'), { clients: ['claude', 'cursor'], mixed: false });
});
