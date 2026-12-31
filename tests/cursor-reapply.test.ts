// The same plan applied a second time: Cursor already holds each server as planned, so the write is not stopped and the
// list keeps the server.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { applyIn, cursorFileOf, familyOfScope, inCursor, inWorld, listOf, planReal } from './cursor-only-helpers.ts';
import { present, writeJson } from './helpers.ts';
import { readList } from '../scripts/mcps-list/mcps-list.ts';
import type { Plan } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const CURSOR = ['cursor'];
const listedAt = (w: World, scope: string) => (readList(listOf(w, familyOfScope(scope)))?.servers ?? []).map((server) => [server.name, server.scope, server.clients]);
const applied = (w: World, planned: Plan, label = 'apply') =>
{
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, `${label}: ${text}`);
};
const twice = (w: World, planned: Plan, scope: string) =>
{
    applied(w, planned);
    const listed = listedAt(w, scope);
    applied(w, planned, 'the second apply');
    assert.deepStrictEqual(listedAt(w, scope), listed);
    assert.ok(Object.hasOwn(inCursor(w, familyOfScope(scope)), 'm'));
};
const install = (w: World, scope: string, clients: string[]) => planReal(w, { picks: { memory: { name: 'm', scope } }, clients });

for (const scope of ['project', 'user'])
    test(`a fresh Cursor-only install applies a second time: ${scope}`, inWorld((w) => { twice(w, install(w, scope, CURSOR), scope); }));

test('a move to Cursor only applies again after its remove failed', inWorld((w) =>
{
    applied(w, install(w, 'project', ['claude']));
    const planned = planReal(w, { change: { 'mcp:m~project': { clients: CURSOR } } });
    const { report, text } = applyIn({ ...w, env: { ...w.env, FAKE_CLAUDE_FAIL: 'mcp remove' } }, planned);
    assert.strictEqual(report.failed?.op, 'mcp-remove', text);
    applied(w, planned, 'the second apply');
    assert.deepStrictEqual(listedAt(w, 'project'), [['m', 'project', CURSOR]]);
}));

test('a home-folder server moved from Global to Project applies a second time', inWorld((w) =>
{
    const home = { ...w, project: w.home };
    applied(home, install(home, 'user', CURSOR));
    twice(home, planReal(home, { change: { 'mcp:m~user': { scope: 'project' } } }), 'project');
}));

// Claude Code's own move cannot run twice: it stops first, and the list keeps the server
test('a home-folder server in both apps keeps its list entry when its move is applied again', inWorld((w) =>
{
    const home = { ...w, project: w.home };
    applied(home, install(home, 'user', ['claude', 'cursor']));
    const planned = planReal(home, { change: { 'mcp:m~user': { scope: 'project' } } });
    applied(home, planned);
    const listed = listedAt(home, 'project');
    const { report, text } = applyIn(home, planned);
    assert.strictEqual(report.failed?.op, 'mcp-move', text);
    assert.deepStrictEqual(listedAt(home, 'project'), listed);
}));

test('an entry of the user\'s own under the name still stops the write', inWorld((w) =>
{
    applied(w, install(w, 'project', ['claude']));
    const planned = planReal(w, { change: { 'mcp:m~project': { clients: CURSOR } } });
    const own = { command: 'mine' };
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { m: own } });
    const before = fs.readFileSync(cursorFileOf(w, 'project'), 'utf8');
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(present(report.failed, text).op, 'cursor-write', text);
    assert.strictEqual(fs.readFileSync(cursorFileOf(w, 'project'), 'utf8'), before);
}));

test('a home-folder server takes a new route with its move from Global to Project', inWorld((w) =>
{
    const home = { ...w, project: w.home };
    applied(home, planReal(home, { picks: { context7: { route: 'remote', name: 'm', scope: 'user' } }, clients: CURSOR }));
    twice(home, planReal(home, { change: { 'mcp:m~user': { scope: 'project', route: 'local' } } }), 'project');
}));
