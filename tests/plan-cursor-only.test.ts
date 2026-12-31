// The plan of a server that is, was or becomes set up for Cursor only (spec D3-D5).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as catalogLib from '../scripts/catalog/catalog.ts';
import { recommendedScope, scopesFor } from '../scripts/plan/asks-keys.ts';
import { scopeOf, scopeOrder } from '../scripts/plan/asks-tool.ts';
import { launcherParts } from '../scripts/entries/launcher.ts';
import { signInParts } from '../scripts/entries/sign-in.ts';
import { bridgeParts } from '../scripts/entries/entry.ts';
import { READ_GUARD } from '../scripts/roots/roots.ts';
import * as kept from '../scripts/core/kept.ts';
import { change, cursorFileOf, dropsOf, emptyInventory, inWorld, listOf, listWrites, opsOf, planIn, rootsOf, serverOf, setUp, upsertsOf } from './cursor-only-helpers.ts';
import { registrationOf } from './plan-helpers.ts';
import { present, writeJson } from './helpers.ts';
import type { ScopeLimits, Plan } from '../scripts/plan/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { World } from './types.ts';

const catalog = catalogLib.load();
const rowOf = (id: string) => present(catalog.byId.get(id), id);
const CURSOR: ScopeLimits = { clients: ['cursor'] };
const BOTH = ['claude', 'cursor'] as ('claude' | 'cursor')[];
const limitsNow = (scope: string, clients: string[], keyed = false): ScopeLimits => ({ clients: ['cursor'], now: { scope, clients, keyed } });
const noErrors = (planned: Plan) => assert.deepStrictEqual(planned.errors, []);
const C7 = { row: 'context7', name: 'c7' };
const cursorWrites = (planned: Plan) => planned.steps.flatMap((step) => (step.op === 'cursor-write' ? [step] : []));
const addsOf = (planned: Plan) => planned.steps.flatMap((step) => (step.op === 'mcp-add' ? [step] : []));
const FOUR_OPS = ['list-write', 'cursor-write', 'mcp-remove', 'list-write'];
const TWO_OPS = ['list-write', 'cursor-write'];

// ---- scope (D3) -------------------------------------------------------------------------------------------------------

test('the scopes a Cursor-only server is offered', () =>
{
    assert.deepStrictEqual(scopesFor(rowOf('context7'), 'remote', CURSOR), ['project', 'user']);
    assert.deepStrictEqual(scopesFor(rowOf('context7'), 'remote', limitsNow('local', ['claude'])), ['local', 'project', 'user']);
    assert.deepStrictEqual(scopesFor(rowOf('github'), 'local', CURSOR), ['user']);
    assert.deepStrictEqual(scopesFor(rowOf('context7'), 'local', limitsNow('local', ['claude'], true)), ['project', 'user']);
    assert.deepStrictEqual(scopesFor(rowOf('context7'), 'local', limitsNow('local', ['claude'], false)), ['local', 'project', 'user']);
    assert.deepStrictEqual(scopesFor(rowOf('playwright-chrome'), 'local', limitsNow('local', ['claude'])), ['local', 'project', 'user']);
});

test('a server in both apps keeps its scope family on the way to Cursor only', () =>
{
    const row = rowOf('context7');
    assert.deepStrictEqual(scopesFor(row, 'remote', limitsNow('project', BOTH)), ['project']);
    assert.deepStrictEqual(scopesFor(row, 'remote', limitsNow('local', BOTH)), ['local', 'project']);
    assert.deepStrictEqual(scopesFor(row, 'remote', limitsNow('user', BOTH)), ['user']);
    assert.deepStrictEqual(scopesFor(rowOf('github'), 'local', limitsNow('project', BOTH)), ['user']);
});

test('the recommended scope, the order and the scope a pick takes', () =>
{
    const github = rowOf('github');
    const context7 = rowOf('context7');
    assert.strictEqual(recommendedScope(context7, 'remote', CURSOR), 'project');
    assert.strictEqual(recommendedScope(github, 'local', CURSOR), 'user');
    assert.strictEqual(scopeOf(github, null, { route: 'local', limits: CURSOR }), 'user');
    assert.strictEqual(scopeOf(context7, 'user', { route: 'remote', limits: CURSOR }), 'user');
    assert.strictEqual(scopeOf(context7, null, { route: 'remote', limits: limitsNow('user', ['cursor']) }), 'user');
    assert.deepStrictEqual(scopeOrder(context7, { route: 'remote', limits: limitsNow('local', ['claude']) }), ['local', 'user', 'project']);
    assert.deepStrictEqual(scopeOrder(context7, { route: 'local', limits: limitsNow('local', ['claude'], true) }), ['user', 'project']);
    assert.deepStrictEqual(scopeOrder(context7, { route: 'remote', limits: limitsNow('user', ['cursor']) }), ['user', 'project']);
    assert.deepStrictEqual(scopeOrder(github, { route: 'local' }), ['local', 'user']);
    // with both apps, or none named, each function answers as before
    assert.deepStrictEqual(scopesFor(github, 'local', { clients: BOTH }), ['local', 'user']);
    assert.strictEqual(scopeOf(github, null, { route: 'local', current: { scope: 'project' } }), 'project');
    assert.strictEqual(scopeOf(context7, null, { route: 'remote' }), 'project');
});

// ---- install ----------------------------------------------------------------------------------------------------------

const installs: [string, { route?: string; token?: boolean }, string][] = [['context7', { route: 'remote' }, 'project'], ['atlassian', { token: false }, 'project'], ['memory', {}, 'project'], ['github', { route: 'local' }, 'user']];

test('install for Cursor only', inWorld((w) =>
{
    for (const [row, pick, scope] of installs)
    {
        const planned = planIn(w, emptyInventory(w), { picks: { [row]: pick }, clients: ['cursor'] });
        noErrors(planned);
        assert.deepStrictEqual(opsOf(planned), TWO_OPS, row);
        const [upsert] = upsertsOf(planned);
        assert.strictEqual(upsertsOf(planned).length, 1, row);
        assert.deepStrictEqual(present(upsert).server.clients, ['cursor'], row);
        assert.strictEqual(present(upsert).was, null, row);
        assert.strictEqual(present(upsert).server.scope, scope, row);
        assert.strictEqual(present(upsert).cursorFile, cursorFileOf(w, scope === 'user' ? 'global' : 'project'), row);
    }
    const planned = planIn(w, emptyInventory(w), { picks: { github: { route: 'local' } }, clients: ['cursor'] });
    assert.ok(launcherParts(present(upsertsOf(planned)[0]).server.entry));
    const names = present(planned.steps.find((step) => step.op === 'ensure-key-name'), 'ensure-key-name');
    assert.ok(names.op === 'ensure-key-name' && names.file.startsWith(rootsOf(w).global));
}));

test('a hosted keyed server gets the bridge as Cursor\'s form', inWorld((w) =>
{
    const planned = planIn(w, emptyInventory(w), { picks: { context7: { route: 'remote' } }, clients: ['cursor'] });
    const { server } = present(upsertsOf(planned)[0]);
    assert.ok(bridgeParts(present(server.cursorEntry)));
    assert.ok(planned.steps.some((step) => step.op === 'write-bridge'));
    assert.ok(planned.steps.some((step) => step.op === 'write-helper'));
}));

test('no line sends the user to Claude Code', inWorld((w) =>
{
    for (const [row, pick] of installs)
    {
        const planned = planIn(w, emptyInventory(w), { picks: { [row]: pick }, clients: ['cursor'] });
        const lines = [...planned.notes, ...planned.reconnect.map((entry) => JSON.stringify(entry)), ...planned.keys.map((entry) => JSON.stringify(entry))];
        for (const line of lines) assert.ok(!/Claude Code|\/mcp\b|trust dialog/.test(line), `${row}: ${line}`);
        assert.deepStrictEqual(planned.reconnect, [], row);
        for (const key of planned.keys) assert.strictEqual(key.kind, 'bridge', row);
    }
}));

test('a second install is unchanged', inWorld((w) =>
{
    const inventory = setUp(w, [{ ...C7, scope: 'project', apps: ['cursor'] }]);
    const planned = planIn(w, inventory, { picks: { context7: { name: 'c7' } }, clients: ['cursor'] });
    noErrors(planned);
    assert.deepStrictEqual(planned.steps, []);
    assert.match(present(planned.unchanged[0]), /already installed at project scope/);
}));

test('the read guard covers a Cursor-only sign-in', inWorld((w) =>
{
    const planned = planIn(w, emptyInventory(w), { picks: { atlassian: { token: false } }, clients: ['cursor'] });
    noErrors(planned);
    assert.ok(signInParts(present(upsertsOf(planned)[0]).server.entry ?? undefined));
    const deny = present(planned.steps.find((step) => step.op === 'deny-read'), 'deny-read');
    assert.ok(deny.op === 'deny-read' && deny.rules.includes(READ_GUARD.signIns));
    assert.ok(!planned.steps.some((step) => step.op === 'settings-env'));
    // and one that leaves Claude Code
    const inventory = setUp(w, [{ row: 'atlassian', name: 'atlassian', scope: 'project', apps: ['claude'], pick: { token: false } }]);
    fs.writeFileSync(path.join(rootsOf(w).project, ['.mcps', 'secrets'].join('-')), 'ATLASSIAN_CLIENT_NAME=Ann\n');
    const leaving = planIn(w, inventory, change('atlassian', 'project', { clients: ['cursor'] }));
    noErrors(leaving);
    assert.ok(leaving.steps.some((step) => step.op === 'deny-read'));
}));

// ---- leaving Claude Code ----------------------------------------------------------------------------------------------

test('Claude Code or both to Cursor only', inWorld((w) =>
{
    for (const apps of [BOTH, ['claude'] as ('claude' | 'cursor')[]])
    {
        const inventory = setUp(w, [{ ...C7, scope: 'project', apps }]);
        const planned = planIn(w, inventory, change('c7', 'project', { clients: ['cursor'] }));
        noErrors(planned);
        assert.deepStrictEqual(opsOf(planned), FOUR_OPS);
        const [first, last] = listWrites(planned);
        const before = present(present(first).upserts[0]);
        assert.deepStrictEqual(before.server.clients, BOTH);
        assert.ok(bridgeParts(present(before.server.cursorEntry)));
        assert.strictEqual(before.server.form, undefined);
        assert.strictEqual(before.was === null, !apps.includes('cursor'));
        const after = present(present(last).upserts[0]);
        assert.deepStrictEqual(after.server.clients, ['cursor']);
        assert.strictEqual(after.after, 'mcp:c7~project');
        assert.ok(!('was' in after));
        assert.strictEqual(after.cursorFile, null);
        assert.strictEqual(present(last).upserts.length, 1);
    }
}));

test('a server no list names yet gets one upsert for its key', inWorld((w) =>
{
    const held = serverOf(w, { ...C7, scope: 'project', apps: ['claude'] });
    const inventory = setUp(w, []);
    inventory.registrations.push(registrationOf('c7', 'project', held.entry, 'context7', 'remote'));
    const planned = planIn(w, inventory, change('c7', 'project', { clients: ['cursor'] }));
    noErrors(planned);
    assert.deepStrictEqual(opsOf(planned), FOUR_OPS);
    assert.strictEqual(present(listWrites(planned)[0]).upserts.filter((upsert) => upsert.server.name === 'c7').length, 1);
}));

test('a rename while leaving Claude Code', inWorld((w) =>
{
    for (const apps of [BOTH, ['claude'] as ('claude' | 'cursor')[]])
    {
        const inventory = setUp(w, [{ ...C7, scope: 'project', apps }]);
        const planned = planIn(w, inventory, change('c7', 'project', { clients: ['cursor'], name: 'docs' }));
        noErrors(planned);
        assert.deepStrictEqual(opsOf(planned), FOUR_OPS);
        const [first, last] = listWrites(planned);
        const upserts = present(first).upserts.map((upsert) => [upsert.server.name, upsert.server.clients.join()]);
        assert.deepStrictEqual(upserts, apps.includes('cursor') ? [['docs', 'cursor'], ['c7', 'claude']] : [['docs', 'cursor']]);
        assert.deepStrictEqual(present(last).upserts, []);
        assert.deepStrictEqual(present(last).drops, [{ key: 'mcp:c7~project', after: 'mcp:c7~project' }]);
    }
}));

test('github from Local to Global while leaving Claude Code', inWorld((w) =>
{
    const global = serverOf(w, { row: 'github', name: 'github', scope: 'user', apps: ['claude'], pick: { route: 'local' } });
    const inventory = setUp(w, [{ ...global, scope: 'local' }]);
    const planned = planIn(w, inventory, change('github', 'local', { clients: ['cursor'] }));
    noErrors(planned);
    const lists = listWrites(planned);
    assert.deepStrictEqual(opsOf(planned), ['list-write', 'cursor-write', 'mcp-remove', 'list-write']);
    assert.strictEqual(present(lists[0]).file, listOf(w, 'global'));
    assert.strictEqual(present(lists[1]).file, listOf(w, 'project'));
    assert.deepStrictEqual(present(lists[1]).drops, [{ key: 'mcp:github~local', after: 'mcp:github~local' }]);
    assert.deepStrictEqual(present(lists[0]).drops, []);
    const note = planned.notes.find((line) => line.includes('from Local to Global scope'));
    assert.match(present(note, 'the scope move is said'), /github: .*Cursor has no private per-project file, so every project gets it/);
    assert.doesNotMatch(present(note), /Claude Code/);
}));

// ---- joining Claude Code ----------------------------------------------------------------------------------------------

test('Cursor only to both', inWorld((w) =>
{
    const cases = [{ answers: {}, from: 'project', key: 'mcp:c7~project' }, { answers: { name: 'docs' }, from: 'project', key: 'mcp:docs~project' }, { answers: { scope: 'user' }, from: 'project', key: 'mcp:c7~user' }, { answers: { scope: 'project' }, from: 'user', key: 'mcp:c7~project' }];
    for (const { answers, from, key } of cases)
    {
        fs.rmSync(rootsOf(w).project, { recursive: true, force: true });
        fs.rmSync(rootsOf(w).global, { recursive: true, force: true });
        const inventory = setUp(w, [{ ...C7, scope: from, apps: ['cursor'] }]);
        const planned = planIn(w, inventory, change('c7', from, { clients: BOTH, ...answers }));
        noErrors(planned);
        assert.strictEqual(addsOf(planned).length, 1, key);
        assert.ok(!planned.steps.some((step) => step.op === 'mcp-remove' || step.op === 'mcp-move'), key);
        const moved = key !== `mcp:c7~${from}`;
        assert.deepStrictEqual(dropsOf(planned).map((drop) => [drop.key, drop.after]), moved ? [[`mcp:c7~${from}`, key]] : [], key);
        for (const drop of dropsOf(planned)) assert.ok(drop.was && drop.cursorFile, key);
        const [upsert] = upsertsOf(planned);
        assert.deepStrictEqual(present(upsert).server.clients, BOTH, key);
        assert.strictEqual(present(upsert).server.row, 'context7', key);
        assert.strictEqual('was' in present(upsert), !moved, key);
        const families = new Set([from, key.split('~')[1]!].map((scope) => (scope === 'user' ? 'global' : 'project')));
        assert.strictEqual(cursorWrites(planned).length, families.size, key);
        if (families.size === 2) assert.strictEqual(present(cursorWrites(planned)[0]).family, key.endsWith('~user') ? 'global' : 'project');
    }
}));

// ---- Cursor only to Cursor only ---------------------------------------------------------------------------------------

test('Cursor only to Cursor only', inWorld((w) =>
{
    const cases = [
        { row: 'context7', name: 'c7', from: 'project', answers: { route: 'local' } },
        { row: 'context7', name: 'c7', from: 'project', answers: { name: 'docs' } },
        { row: 'context7', name: 'c7', from: 'project', answers: { scope: 'user' } },
        { row: 'context7', name: 'c7', from: 'user', answers: { scope: 'project' } },
        { row: 'memory', name: 'memory', from: 'project', answers: { location: { side: 'account' } } },
    ];
    for (const { row, name, from, answers } of cases)
    {
        fs.rmSync(rootsOf(w).project, { recursive: true, force: true });
        fs.rmSync(rootsOf(w).global, { recursive: true, force: true });
        const inventory = setUp(w, [{ row, name, scope: from, apps: ['cursor'] }]);
        const planned = planIn(w, inventory, change(name, from, answers));
        noErrors(planned);
        assert.ok(!planned.steps.some((step) => step.op.startsWith('mcp-')), JSON.stringify(answers));
        const to = 'scope' in answers ? answers.scope : from;
        const moved = to !== from || 'name' in answers;
        assert.deepStrictEqual(dropsOf(planned).map((drop) => drop.key), moved ? [`mcp:${name}~${from}`] : [], JSON.stringify(answers));
        const upsert = present(upsertsOf(planned)[0]);
        assert.deepStrictEqual(upsert.server.clients, ['cursor']);
        assert.strictEqual(upsert.was === null, moved);
        if (to !== from)
        {
            const gaining = to === 'user' ? 'global' : 'project';
            assert.strictEqual(present(listWrites(planned)[0]).family, gaining);
            assert.strictEqual(present(cursorWrites(planned)[0]).family, gaining);
            assert.strictEqual(listWrites(planned).length, 2);
            assert.strictEqual(cursorWrites(planned).length, 2);
        }
    }
    const inventory = setUp(w, [{ ...C7, scope: 'project', apps: ['cursor'] }]);
    const same = planIn(w, inventory, change('c7', 'project', {}));
    noErrors(same);
    assert.deepStrictEqual(same.steps, []);
}));

test('a root change moves a Cursor-only server', inWorld((w) =>
{
    const next = path.join(w.project, 'tools-root');
    for (const held of [{ row: 'serena', name: 'serena' }, { row: 'context7', name: 'c7' }])
    {
        fs.rmSync(rootsOf(w).project, { recursive: true, force: true });
        const server = serverOf(w, { ...held, scope: 'project', apps: ['cursor'] });
        // serena's context moves with the root only for a serena on an alfred-code home
        if (held.row === 'serena') server.entry = { ...server.entry, env: { ...server.entry.env, SERENA_HOME: path.join(w.project, '.alfred', 'serena', 'home') } };
        const inventory = setUp(w, [server]);
        fs.writeFileSync(path.join(rootsOf(w).project, 'serena-context.yml'), 'x\n');
        const planned = planIn(w, inventory, { rootChange: ['project'], roots: { project: { id: 'named', path: 'tools-root' } } });
        noErrors(planned);
        assert.ok(!planned.steps.some((step) => step.op.startsWith('mcp-')));
        const upsert = present(upsertsOf(planned)[0], held.name);
        assert.ok(JSON.stringify(upsert.server.entry).includes(next), held.name);
        if (held.row === 'serena') assert.ok(planned.steps.some((step) => step.op === 'move-root-file' && step.from.endsWith('serena-context.yml')));
    }
}));

test('was is set where the list could go wrong', inWorld((w) =>
{
    const inventory = setUp(w, [{ ...C7, scope: 'project', apps: BOTH }]);
    const renamed = planIn(w, inventory, change('c7', 'project', { name: 'docs' }));
    noErrors(renamed);
    for (const item of [...upsertsOf(renamed), ...dropsOf(renamed)]) assert.ok(!('was' in item));
    const claudeOnly = planIn(w, inventory, change('c7', 'project', { clients: ['claude'] }));
    noErrors(claudeOnly);
    assert.deepStrictEqual(present(upsertsOf(claudeOnly)[0]).was?.clients, BOTH);
    assert.strictEqual(present(upsertsOf(claudeOnly)[0]).cursorFile, cursorFileOf(w, 'project'));
    const removed = planIn(w, inventory, { remove: [{ kind: 'mcp', name: 'c7', scope: 'project' }] });
    assert.deepStrictEqual(present(dropsOf(removed)[0]).was?.clients, BOTH);
    assert.strictEqual(present(dropsOf(removed)[0]).cursorFile, cursorFileOf(w, 'project'));
    const moved = planIn(w, inventory, change('c7', 'project', { name: 'docs', clients: ['claude'] }));
    noErrors(moved);
    assert.ok(present(dropsOf(moved)[0]).was);
    assert.ok(!('was' in present(upsertsOf(moved)[0])));
}));

// ---- the checks (D5) --------------------------------------------------------------------------------------------------

const errorOf = (planned: Plan, pattern: RegExp) =>
{
    assert.match(planned.errors.join('\n'), pattern);
    assert.deepStrictEqual(opsOf(planned), []);
};

test('a refused Cursor file stops a change that takes Cursor off', async (t) =>
{
    const broken: [string, (file: string, w: World) => void][] = [
        ['a link', (file, w) => { writeJson(path.join(w.dir, 'target.json'), { mcpServers: {} }); fs.rmSync(file); fs.symlinkSync(path.join(w.dir, 'target.json'), file); }],
        ['not JSON', (file) => fs.writeFileSync(file, '{ // no\n')],
        ['no mcpServers', (file) => fs.writeFileSync(file, '{}\n')],
    ];
    for (const [what, spoil] of broken)
        await t.test(what, { skip: what === 'a link' && process.platform === 'win32' }, inWorld((w) =>
        {
            for (const apps of [BOTH, ['cursor'] as ('claude' | 'cursor')[]])
            {
                const inventory = setUp(w, [{ ...C7, scope: 'project', apps }]);
                spoil(cursorFileOf(w, 'project'), w);
                errorOf(planIn(w, inventory, change('c7', 'project', { clients: ['claude'] })), /mcp\.json .*correct the file/);
                fs.rmSync(cursorFileOf(w, 'project'));
            }
            // a Cursor-only server Claude Code gains under another name would leave the list while Cursor still runs it
            const only = setUp(w, [{ ...C7, scope: 'project', apps: ['cursor'] }]);
            spoil(cursorFileOf(w, 'project'), w);
            errorOf(planIn(w, only, change('c7', 'project', { clients: BOTH, name: 'docs' })), /correct the file/);
            const both = setUp(w, [{ ...C7, scope: 'project', apps: BOTH }]);
            spoil(cursorFileOf(w, 'project'), w);
            const rerouted = planIn(w, both, change('c7', 'project', { route: 'local' }));
            noErrors(rerouted);
            assert.match(rerouted.notes.join('\n'), /not written; Claude Code is/);
            const claude = setUp(w, [{ ...C7, scope: 'project', apps: ['claude'] }]);
            fs.rmSync(cursorFileOf(w, 'project'), { force: true });
            fs.writeFileSync(cursorFileOf(w, 'project'), '{}\n');
            const added = planIn(w, claude, change('c7', 'project', { clients: BOTH }));
            noErrors(added);
        }));
});

test('each D5 case is an error and plans no step for the pick', async (t) =>
{
    await t.test('git would commit the sign-in folder', inWorld((w) =>
    {
        assert.strictEqual(spawnSync('git', ['init', '-q', w.project]).status, 0);
        fs.mkdirSync(rootsOf(w).project, { recursive: true });
        errorOf(planIn(w, emptyInventory(w), { picks: { atlassian: { token: false } }, clients: ['cursor'] }), /\/alfred-tools:fix \(root-ignore\)/);
    }));
    await t.test('an existing Atlassian server with no name', inWorld((w) =>
    {
        const http = { type: 'http', url: 'https://mcp.atlassian.com/v2/mcp' };
        const inventory = setUp(w, []);
        inventory.registrations.push(registrationOf('atlassian', 'project', http, 'atlassian', 'remote'));
        errorOf(planIn(w, inventory, change('atlassian', 'project', { clients: ['cursor'] })), /ATLASSIAN_CLIENT_NAME=<your name> in .*\.mcps-secrets/);
    }));
    await t.test('headers the bridge has no place for', inWorld((w) =>
    {
        const held = serverOf(w, { ...C7, scope: 'project', apps: ['claude'] });
        const inventory = setUp(w, [{ ...held, entry: { ...held.entry, headers: { 'X-Mine': 'yes' } } }]);
        errorOf(planIn(w, inventory, change('c7', 'project', { clients: ['cursor'] })), /X-Mine.*remove the header/);
    }));
    await t.test('a keyed stdio server named at Project or Local', inWorld((w) =>
    {
        for (const scope of ['project', 'local'])
        {
            errorOf(planIn(w, emptyInventory(w), { picks: { github: { route: 'local', scope } }, clients: ['cursor'] }), /pick Global scope/);
            errorOf(planIn(w, emptyInventory(w), { picks: { context7: { route: 'local', scope, token: true } }, clients: ['cursor'] }), /pick Global scope/);
        }
    }));
    await t.test('Local for a new Cursor-only server', inWorld((w) =>
    {
        errorOf(planIn(w, emptyInventory(w), { picks: { memory: { scope: 'local' } }, clients: ['cursor'] }), /Project or Global/);
    }));
    await t.test('Cursor\'s copy is missing or edited by hand', inWorld((w) =>
    {
        for (const apps of [BOTH, ['cursor'] as ('claude' | 'cursor')[]])
        {
            const inventory = setUp(w, [{ ...C7, scope: 'project', apps }]);
            const answers = change('c7', 'project', apps.length === 2 ? { clients: ['cursor'] } : { name: 'docs' });
            writeJson(cursorFileOf(w, 'project'), { mcpServers: { c7: { command: 'mine' } } });
            errorOf(planIn(w, inventory, answers), /\/alfred-tools:fix/);
            writeJson(cursorFileOf(w, 'project'), { mcpServers: {} });
            errorOf(planIn(w, inventory, answers), /\/alfred-tools:fix/);
            fs.rmSync(cursorFileOf(w, 'project'));
            errorOf(planIn(w, inventory, answers), /\/alfred-tools:fix/);
        }
    }));
    await t.test('two Cursor-only servers change scope in opposite directions', inWorld((w) =>
    {
        const inventory = setUp(w, [{ ...C7, scope: 'project', apps: ['cursor'] }, { row: 'memory', name: 'memory', scope: 'user', apps: ['cursor'] }]);
        errorOf(planIn(w, inventory, { change: { 'mcp:c7~project': { scope: 'user' }, 'mcp:memory~user': { scope: 'project' } } }), /opposite directions.*configure one/);
    }));
    await t.test('both apps to Cursor only in the other family', inWorld((w) =>
    {
        const inventory = setUp(w, [{ ...C7, scope: 'project', apps: BOTH }]);
        errorOf(planIn(w, inventory, change('c7', 'project', { clients: ['cursor'], scope: 'user' })), /change the apps first/);
        // the route picked with it has Global only
        const github = serverOf(w, { row: 'github', name: 'github', scope: 'user', apps: BOTH, pick: { route: 'remote' } });
        const hosted = setUp(w, [{ ...github, scope: 'project' }]);
        errorOf(planIn(w, hosted, change('github', 'project', { clients: ['cursor'], route: 'local' })), /change the apps first/);
    }));
});

test('a name another Cursor server of the family has is refused', inWorld((w) =>
{
    const rename = /give this one another name/;
    const pair = setUp(w, [{ ...C7, scope: 'local', apps: BOTH }, { ...C7, scope: 'project', apps: BOTH }]);
    errorOf(planIn(w, pair, change('c7', 'project', { clients: ['cursor'] })), rename);
    noErrors(planIn(w, pair, change('c7', 'project', { clients: ['cursor'], name: 'docs' })));
    noErrors(planIn(w, pair, change('c7', 'project', { route: 'local' })));
    // a Cursor-only server renamed, or moved, onto such a name
    fs.rmSync(rootsOf(w).project, { recursive: true, force: true });
    const renamed = setUp(w, [{ ...C7, scope: 'local', apps: BOTH }, { row: 'context7', name: 'docs', scope: 'project', apps: ['cursor'] }]);
    errorOf(planIn(w, renamed, change('docs', 'project', { name: 'c7' })), rename);
    noErrors(planIn(w, renamed, change('docs', 'project', { name: 'docs2' })));
    fs.rmSync(rootsOf(w).project, { recursive: true, force: true });
    const moved = setUp(w, [{ ...C7, scope: 'local', apps: BOTH }, { row: 'context7', name: 'c7', scope: 'user', apps: ['cursor'] }]);
    errorOf(planIn(w, moved, change('c7', 'user', { scope: 'project' })), rename);
    // a new Local one for both apps beside a Cursor-only Project one
    fs.rmSync(rootsOf(w).project, { recursive: true, force: true });
    fs.rmSync(rootsOf(w).global, { recursive: true, force: true });
    const beside = setUp(w, [{ ...C7, scope: 'project', apps: ['cursor'] }]);
    errorOf(planIn(w, beside, { picks: { context7: { name: 'c7', scope: 'local' } }, clients: BOTH }), rename);
    noErrors(planIn(w, beside, { picks: { context7: { name: 'docs', scope: 'local' } }, clients: BOTH }));
}));

test('a server with its key written in is refused', inWorld((w) =>
{
    const written = { command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', 'ghcr.io/github/github-mcp-server'], env: { GITHUB_PERSONAL_ACCESS_TOKEN: kept.MARKER } };
    const inventory = setUp(w, []);
    inventory.registrations.push(registrationOf('github', 'user', written, 'github', 'local'));
    errorOf(planIn(w, inventory, change('github', 'user', { clients: ['cursor'] })), /\/alfred-tools:fix \(key-to-launcher\)/);
    const listed: ListServer = { name: 'github', scope: 'user', row: 'github', route: 'local', clients: ['cursor'], entry: written, key: 'GITHUB_PERSONAL_ACCESS_TOKEN' };
    const only = setUp(w, [listed]);
    for (const answers of [{ name: 'gh' }, { clients: BOTH }, { scope: 'local' }])
        assert.match(planIn(w, only, change('github', 'user', answers)).errors.join('\n'), /key-to-launcher|Global/);
}));

test('keep on a taken name leaves the pick out', inWorld((w) =>
{
    const file = cursorFileOf(w, 'project');
    writeJson(file, { mcpServers: { c7: { command: 'mine' } } });
    const answers = { picks: { context7: { name: 'c7' } }, clients: ['cursor'] };
    const keep = planIn(w, emptyInventory(w), { ...answers, cursorNames: { [`c7@${file}`]: 'keep' } });
    noErrors(keep);
    assert.deepStrictEqual(opsOf(keep), []);
    assert.match(keep.unchanged.join('\n'), /Cursor's entry stays as it is/);
    const unanswered = planIn(w, emptyInventory(w), answers);
    assert.match(unanswered.errors.join('\n'), new RegExp(`already has c7 - answer cursor-name-c7@`));
    assert.strictEqual(present(unanswered.cursorNames).length, 1);
    const replace = planIn(w, emptyInventory(w), { ...answers, cursorNames: { [`c7@${file}`]: 'replace' } });
    noErrors(replace);
    assert.deepStrictEqual(present(cursorWrites(replace)[0]).replace, ['c7']);
}));

test('a hand-made Claude Code copy counts', inWorld((w) =>
{
    const inventory = setUp(w, [{ ...C7, scope: 'project', apps: ['cursor'] }]);
    inventory.registrations.push(registrationOf('c7', 'project', present(inventory.lists?.project?.servers[0]).entry, 'context7', 'remote'));
    const planned = planIn(w, inventory, change('c7', 'project', { clients: ['cursor'] }));
    noErrors(planned);
    assert.deepStrictEqual(opsOf(planned), FOUR_OPS);
}));

test('no note says which copy Claude Code uses', inWorld((w) =>
{
    const inventory = setUp(w, [{ ...C7, scope: 'user', apps: ['claude'] }]);
    const install = planIn(w, inventory, { picks: { context7: { name: 'c7', scope: 'project' } }, clients: ['cursor'] });
    noErrors(install);
    assert.ok(!install.notes.join('\n').includes('nearer one wins'));
    const listed = setUp(w, [{ ...C7, scope: 'project', apps: ['cursor'] }]);
    const added = planIn(w, listed, { picks: { context7: { name: 'c7', scope: 'user' } }, clients: BOTH });
    assert.ok(!added.notes.join('\n').includes('nearer one wins'));
}));
