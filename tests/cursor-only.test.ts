import test from 'node:test';
import assert from 'node:assert';
import * as catalogLib from '../scripts/catalog/catalog.ts';
import { appsOf, managedServers } from '../scripts/inventory/cursor-only.ts';
import { installedOf, targetOf } from '../scripts/inventory/inventory.ts';
import { renderTable } from '../scripts/inventory/table.ts';
import { removeQuestions } from '../scripts/plan/asks-other.ts';
import { changeQuestions } from '../scripts/plan/asks-tool.ts';
import { pickQuestions } from '../scripts/plan/asks-picks.ts';
import { plan } from '../scripts/plan/plan.ts';
import { MAC, PROJECT_LIST_FILE, changeOf, inventoryFor, planOptions, registrationOf, usedRoots } from './plan-helpers.ts';
import type { InvList, Inventory } from '../scripts/inventory/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { Question } from '../scripts/plan/types.ts';

const catalog = catalogLib.load();
const ENTRY = { type: 'http', url: 'https://mcp.context7.com/mcp' };
const listed = (over: Partial<ListServer> = {}): ListServer => ({ name: 'c7', scope: 'project', row: 'context7', route: 'remote', clients: ['cursor'], entry: ENTRY, key: null, ...over });
const listOf = (server: ListServer, over: Partial<InvList> = {}): InvList => ({ file: PROJECT_LIST_FILE, servers: [server], own: [], ...over });
const inventoryWith = (list: InvList, extra: Partial<Inventory> = {}): Inventory => inventoryFor(MAC, { pluginServers: [], lists: { project: list, global: null }, roots: usedRoots(null), ...extra });
const labelsOf = (calls: Question[][]): string[] => calls.flat().flatMap((question) => question.options.map((option) => option.label));

test('a Cursor-only server is read as installed', () =>
{
    const inventory = inventoryWith(listOf(listed()));
    const managed = managedServers(inventory);
    assert.deepStrictEqual(managed, [{ name: 'c7', scope: 'project', rowId: 'context7', route: 'remote', own: false, alfredRetired: false, choice: null, cursorOnly: true, entry: ENTRY }]);
    assert.deepStrictEqual(inventory.registrations, []);
    assert.deepStrictEqual(appsOf(inventory, managed[0]!), ['cursor']);
    assert.deepStrictEqual(targetOf(inventory, 'mcp:c7~project')?.item, managed[0]);
    assert.deepStrictEqual(installedOf(inventory, 'context7'), [{ kind: 'mcp', name: 'c7', scope: 'project', route: 'remote', entry: ENTRY, cursorOnly: true }]);
});

test('a listed server with a registration is not Cursor-only', () =>
{
    const inventory = inventoryWith(listOf(listed()), { registrations: [registrationOf('c7', 'project', ENTRY, 'context7', 'remote')] });
    const managed = managedServers(inventory);
    assert.strictEqual(managed.length, 1);
    assert.strictEqual(managed[0]!.cursorOnly, undefined);
    assert.deepStrictEqual(appsOf(inventory, managed[0]!), ['claude', 'cursor']);
});

test('an unusable list or a server with no row adds nothing', () =>
{
    for (const list of [listOf(listed(), { note: 'unreadable', state: 'bad' }), listOf(listed(), { old: '/work/shop/.alfred-tools/own.json' }), listOf(listed({ row: null }))])
        assert.deepStrictEqual(managedServers(inventoryWith(list)), []);
});

test('the table and the picks name the app', () =>
{
    const inventory = inventoryWith(listOf(listed()));
    assert.ok(renderTable(inventory, catalog).includes('c7 [remote, Cursor only]'));
    for (const calls of [changeQuestions(inventory, catalog).calls, removeQuestions(inventory, catalog).calls])
        assert.match(labelsOf(calls).find((label) => label.startsWith('c7 ')) ?? '', /- Cursor only$/);
    assert.ok(!labelsOf(pickQuestions(inventory, catalog)).some((label) => /context7/i.test(label)));
});

test('a listed server whose catalog row is gone is offered nowhere', () =>
{
    const inventory = inventoryWith(listOf(listed({ row: 'no-such-row' })));
    assert.ok(!/\bc7\b/.test(renderTable(inventory, catalog)));
    for (const calls of [changeQuestions(inventory, catalog).calls, removeQuestions(inventory, catalog).calls])
        assert.ok(!labelsOf(calls).some((label) => /\bc7\b/.test(label)));
    const planned = plan(inventory, changeOf({ name: 'c7', scope: 'project' }, { scope: 'user' }), planOptions('/Users/me'));
    assert.deepStrictEqual(planned.errors, ["change: 'c7' is in Cursor's list under a tool the catalog no longer has - left alone"]);
    assert.deepStrictEqual(planned.steps, []);
});

test('one list read for both families gives each Cursor-only server once', () =>
{
    const list = listOf(listed());
    const inventory = inventoryWith(list, { lists: { project: list, global: list } });
    assert.strictEqual(managedServers(inventory).length, 1);
    assert.strictEqual(renderTable(inventory, catalog).split('c7 [remote, Cursor only]').length - 1, 1);
    assert.strictEqual(labelsOf(changeQuestions(inventory, catalog).calls).filter((label) => label.startsWith('c7 ')).length, 1);
});

test('the install pick says a server installed for every project is set up for Cursor only', () =>
{
    const inventory = inventoryFor(MAC, { pluginServers: [], lists: { project: null, global: listOf(listed({ scope: 'user' })) }, roots: usedRoots(null) });
    assert.ok(labelsOf(pickQuestions(inventory, catalog)).includes('context7 (installed for every project as c7, for Cursor only)'));
    const both = { ...inventory, registrations: [registrationOf('context7', 'user', ENTRY, 'context7', 'remote')] };
    assert.ok(labelsOf(pickQuestions(both, catalog)).includes('context7 (installed for every project as context7; installed for every project as c7, for Cursor only)'));
});
