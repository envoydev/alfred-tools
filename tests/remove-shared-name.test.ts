// A name two listed servers share in one Cursor file: taking the winning one away hands the name to the other, which the
// plan writes and says; and the plan names each server that leaves Cursor. Applied, the three files are read back.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { readRegistration } from '../scripts/core/account.ts';
import { forCursor, readCursor } from '../scripts/cursor/cursor-mcp.ts';
import { readList } from '../scripts/mcps-list/mcps-list.ts';
import { renderPlan } from '../scripts/plan/render.ts';
import { applyIn, cursorFileOf, inWorld, listOf, planReal } from './cursor-only-helpers.ts';
import { present, writeJson } from './helpers.ts';
import type { Answers, CursorWritePlanStep, Plan } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const BOTH = ['claude', 'cursor'];
const CLAUDE = ['claude'];
const CURSOR = ['cursor'];

const applyAll = (w: World, planned: Plan) =>
{
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
};
const install = (w: World, row: string, scope: string, clients: string[], name = 's1') =>
    applyAll(w, planReal(w, { picks: { [row]: { name, scope, ...(row === 'context7' ? { route: 'remote', token: true } : {}) } }, clients }));
const removal = (scope: string, clients?: string[], name = 's1'): Answers => ({ remove: [{ kind: 'mcp', name, scope, ...(clients ? { clients } : {}) }] });

const projectFile = (w: World) => cursorFileOf(w, 'project');
const copyIn = (w: World, name = 's1'): unknown => { const read = readCursor(projectFile(w)); return read.state === 'ok' ? read.servers[name] : undefined; };
const listed = (w: World, scope: string) => readList(listOf(w, 'project'))?.servers.find((server) => server.name === 's1' && server.scope === scope);
const entryFor = (w: World, scope: string) => { const server = present(listed(w, scope), `the ${scope} entry`); return forCursor(server.cursorEntry ?? server.entry); };
const registered = (w: World, scope: string) => Boolean(readRegistration('s1', scope, w.project, w.env));
const cursorStep = (planned: Plan) => planned.steps.find((step): step is CursorWritePlanStep => step.op === 'cursor-write');
const handEdit = (w: World) => writeJson(projectFile(w), { mcpServers: { s1: { command: 'edited' } } });
const removesLines = (planned: Plan) => renderPlan(planned).split('\n').filter((line) => line.startsWith('   removes ') && line.includes(' from Cursor '));

// context7 at Local and memory at Project under one name, both in both apps: Cursor runs the Local one
const twoScopes = (w: World) =>
{
    install(w, 'context7', 'local', BOTH);
    install(w, 'memory', 'project', BOTH);
    assert.deepStrictEqual(copyIn(w), entryFor(w, 'local'));
};

test('two scopes share a name: removing the winner from Cursor writes the other server', async (t) =>
{
    for (const [answer, clients, edited] of [['from Cursor', CURSOR, false], ['both apps', BOTH, true]] as const)
        await t.test(answer, inWorld((w) =>
        {
            twoScopes(w);
            const other = entryFor(w, 'project');
            if (edited) handEdit(w);
            const planned = planReal(w, removal('local', clients.slice()));
            assert.ok(planned.notes.includes(`s1: Cursor now runs the other server of that name, the one at project scope (${projectFile(w)})`), planned.notes.join('\n'));
            assert.deepStrictEqual(removesLines(planned), ['   removes s1 from Cursor at local scope']);
            applyAll(w, planned);
            assert.deepStrictEqual(copyIn(w), other);
            assert.strictEqual(registered(w, 'local'), clients !== BOTH);
            assert.strictEqual(registered(w, 'project'), true);
            assert.deepStrictEqual(listed(w, 'local')?.clients, clients === BOTH ? undefined : CLAUDE);
            assert.deepStrictEqual(listed(w, 'project')?.clients, BOTH);
        }));
});

// ---- a workspace member and the folder above ------------------------------------------------------------------------

// a workspace of `folders`, each inside the one before, the first its root
function workspace(w: World, folders: string[]): World[]
{
    let folder = w.project;
    return ['', ...folders].map((name, at) =>
    {
        folder = path.join(folder, name);
        const child = folders[at];
        writeJson(path.join(folder, '.alfred', 'workspace.json'), { ...(at ? { parent: '..' } : { role: 'root' }), ...(child ? { children: [child] } : {}) });
        return { ...w, project: folder };
    });
}

test('a member and its parent share a name: removing the member\'s writes the parent\'s', async (t) =>
{
    const cases: [string, string[], string[] | undefined][] = [['from Cursor', BOTH, CURSOR], ['both apps', BOTH, BOTH], ['a Cursor-only server', CURSOR, undefined]];
    for (const [answer, installed, clients] of cases)
        await t.test(answer, inWorld((w) =>
        {
            const [root, member] = workspace(w, ['child']);
            install(present(root, 'root'), 'memory', 'project', BOTH);
            const child = present(member, 'child');
            install(child, 'context7', 'project', installed);
            const parentCopy = present(copyIn(present(root, 'root')), 'the parent copy');
            const planned = planReal(child, removal('project', clients));
            assert.ok(cursorStep(planned), 'the write is planned');
            assert.ok(planned.notes.includes(`s1: Cursor now runs the other server of that name, the one from ${w.project} (${projectFile(child)})`), planned.notes.join('\n'));
            assert.deepStrictEqual(removesLines(planned), ['   removes s1 from Cursor at project scope']);
            applyAll(child, planned);
            assert.deepStrictEqual(copyIn(child), parentCopy);
            assert.strictEqual(registered(child, 'project'), clients === CURSOR);
            assert.deepStrictEqual(listed(child, 'project')?.clients, clients === CURSOR ? CLAUDE : undefined);
        }));
});

test('a member below falls back to the folder above, its hand-edited copy included', inWorld((w) =>
{
    const [root, mid, leaf] = workspace(w, ['mid', 'leaf']) as [World, World, World];
    install(root, 'memory', 'project', BOTH);
    install(mid, 'context7', 'project', BOTH);
    const rootCopy = present(copyIn(root), 'the root copy');
    handEdit(leaf);
    const planned = planReal(mid, removal('project', CURSOR));
    assert.ok(planned.notes.includes(`s1: Cursor now runs the other server of that name, the one from ${root.project} (${projectFile(leaf)})`), planned.notes.join('\n'));
    applyAll(mid, planned);
    assert.deepStrictEqual(copyIn(leaf), rootCopy);
    assert.deepStrictEqual(copyIn(mid), rootCopy);
}));

// ---- what is not a handover -----------------------------------------------------------------------------------------

test('a server moved to another scope is not handed over: its hand-edited copy is held', inWorld((w) =>
{
    install(w, 'context7', 'local', BOTH);
    handEdit(w);
    const planned = planReal(w, { change: { 'mcp:s1~local': { scope: 'project' } } });
    assert.deepStrictEqual(cursorStep(planned)?.skip, ['s1']);
    assert.ok(!planned.notes.some((note) => note.includes('now runs the other server')), planned.notes.join('\n'));
    assert.deepStrictEqual(removesLines(planned), []);
}));

test('a root folder change hands no name over: a hand-edited copy is held', inWorld((w) =>
{
    twoScopes(w);
    handEdit(w);
    const planned = planReal(w, { rootChange: ['project'], roots: { project: { id: 'named', path: 'tools-root' } } });
    assert.deepStrictEqual(cursorStep(planned)?.skip, ['s1']);
    assert.ok(planned.notes.includes(`s1: Cursor's copy in ${projectFile(w)} was changed by hand - left; run /alfred-tools:fix`), planned.notes.join('\n'));
    assert.ok(!planned.notes.some((note) => note.includes('now runs the other server')), planned.notes.join('\n'));
    assert.deepStrictEqual(removesLines(planned), []);
}));

// ---- the lines of the servers that leave Cursor ---------------------------------------------------------------------

test('the plan names each server that leaves Cursor', async (t) =>
{
    const line = '   removes s1 from Cursor at project scope';
    const cases: [string, string[], Answers, string[]][] = [
        ['from Cursor', BOTH, removal('project', CURSOR), [line]],
        ['both apps', BOTH, removal('project'), [line]],
        ['a Cursor-only server', CURSOR, removal('project'), [line]],
        ['a change to Claude Code only', BOTH, { change: { 'mcp:s1~project': { clients: CLAUDE } } }, [line]],
        ['renamed and Claude Code only', BOTH, { change: { 'mcp:s1~project': { name: 's2', clients: CLAUDE } } }, [line]],
        ['a rename', BOTH, { change: { 'mcp:s1~project': { name: 's2' } } }, []],
        ['a Cursor-only rename', CURSOR, { change: { 'mcp:s1~project': { name: 's2' } } }, []],
        ['both to Cursor only, renamed', BOTH, { change: { 'mcp:s1~project': { name: 's2', clients: CURSOR } } }, []],
        ['Cursor only to both, renamed', CURSOR, { change: { 'mcp:s1~project': { name: 's2', clients: BOTH } } }, []],
        ['a move to Global', BOTH, { change: { 'mcp:s1~project': { scope: 'user' } } }, []],
        ['a Cursor-only move to Global', CURSOR, { change: { 'mcp:s1~project': { scope: 'user' } } }, []],
        ['from Claude Code, which leaves it in Cursor', BOTH, removal('project', CLAUDE), []],
    ];
    for (const [name, installed, answers, lines] of cases)
        await t.test(name, inWorld((w) =>
        {
            install(w, 'context7', 'project', installed);
            const planned = planReal(w, answers);
            assert.deepStrictEqual(removesLines(planned), lines);
            if (lines.length || !cursorStep(planned)) return;
            const step = present(cursorStep(planned), 'the step');
            assert.ok(!('leaves' in step));
            assert.ok(renderPlan(planned).includes(`   writes ${step.file}  (Cursor: the servers set up for it; your own entries kept)\n`));
        }));
});

test('the removal line follows the line of the file it is taken from', inWorld((w) =>
{
    install(w, 'context7', 'project', BOTH);
    const planned = planReal(w, removal('project', CURSOR));
    assert.ok(renderPlan(planned).includes(`   writes ${projectFile(w)}  (Cursor: the servers set up for it; your own entries kept)\n   removes s1 from Cursor at project scope`));
    assert.ok(fs.existsSync(projectFile(w)));
}));

// ---- a Project server a Local one shadows: the folder's own file does not change, the folders below do ----------------

const line = (scope: string) => `   removes s1 from Cursor at ${scope} scope`;
// the folders' Cursor files as their members see them: a root with the two scopes, and `below` under it
function shadowed(w: World, below: string[]): World[]
{
    const folders = workspace(w, below);
    const root = present(folders[0], 'the root');
    twoScopes(root);
    return folders;
}

test('a shadowed Project server leaves the folders below, and the plan names it once', async (t) =>
{
    for (const [answer, clients] of [['from Cursor', CURSOR], ['both apps', BOTH]] as const)
        await t.test(answer, inWorld((w) =>
        {
            const [root, child, grandchild] = shadowed(w, ['child', 'grandchild']) as [World, World, World];
            const ownCopy = copyIn(root);
            assert.deepStrictEqual(copyIn(child), entryFor(root, 'project'));
            const planned = planReal(root, removal('project', clients.slice()));
            assert.deepStrictEqual(removesLines(planned), [line('project')]);
            applyAll(root, planned);
            assert.deepStrictEqual([copyIn(child), copyIn(grandchild)], [undefined, undefined]);
            assert.deepStrictEqual(copyIn(root), ownCopy);
            assert.strictEqual(registered(root, 'project'), clients !== BOTH);
            assert.strictEqual(registered(root, 'local'), true);
            assert.deepStrictEqual(listed(root, 'project')?.clients, clients === BOTH ? undefined : CLAUDE);
            assert.deepStrictEqual(listed(root, 'local')?.clients, BOTH);
        }));
});

test('a folder below a shadowed middle one falls back to the root\'s server', inWorld((w) =>
{
    const [root, mid, leaf] = workspace(w, ['mid', 'leaf']) as [World, World, World];
    install(root, 'memory', 'project', BOTH);
    const rootCopy = present(copyIn(root), 'the root copy');
    install(mid, 'context7', 'local', BOTH);
    install(mid, 'memory', 'project', BOTH);
    assert.deepStrictEqual(copyIn(leaf), entryFor(mid, 'project'));
    const planned = planReal(mid, removal('project', CURSOR));
    assert.deepStrictEqual(removesLines(planned), [line('project')]);
    assert.ok(planned.notes.includes(`s1: Cursor now runs the other server of that name, the one from ${root.project} (${projectFile(leaf)})`), planned.notes.join('\n'));
    applyAll(mid, planned);
    assert.deepStrictEqual(copyIn(leaf), rootCopy);
    assert.deepStrictEqual(copyIn(mid), entryFor(mid, 'local'));
    assert.deepStrictEqual(listed(mid, 'project')?.clients, CLAUDE);
}));

test('a shadowed Project server moved to Global leaves the folder below, with no removal line', inWorld((w) =>
{
    const [root, child] = shadowed(w, ['child']) as [World, World];
    const planned = planReal(root, { change: { 'mcp:s1~project': { scope: 'user' } } });
    assert.deepStrictEqual(removesLines(planned), []);
    applyAll(root, planned);
    assert.strictEqual(copyIn(child), undefined);
    assert.deepStrictEqual(copyIn(root), entryFor(root, 'local'));
    assert.deepStrictEqual([registered(root, 'project'), registered(root, 'user')], [false, true]);
    const global = readCursor(cursorFileOf(root, 'global'));
    assert.ok(global.state === 'ok' && global.servers['s1']);
}));

test('both scopes removed together: the plan names each, and every file loses the name', async (t) =>
{
    for (const [answer, clients] of [['from Cursor', CURSOR], ['both apps', BOTH]] as const)
        await t.test(answer, inWorld((w) =>
        {
            const [root, child] = shadowed(w, ['child']) as [World, World];
            const planned = planReal(root, { remove: ['local', 'project'].flatMap((scope) => removal(scope, clients.slice()).remove ?? []) });
            assert.deepStrictEqual(removesLines(planned), [line('local'), line('project')]);
            applyAll(root, planned);
            assert.deepStrictEqual([copyIn(root), copyIn(child)], [undefined, undefined]);
            for (const scope of ['local', 'project']) assert.strictEqual(registered(root, scope), clients !== BOTH);
        }));
});

test('with no folder below, a shadowed Project server is in no Cursor file: no line, no write', inWorld((w) =>
{
    twoScopes(w);
    const planned = planReal(w, removal('project', CURSOR));
    assert.deepStrictEqual(removesLines(planned), []);
    assert.strictEqual(cursorStep(planned), undefined);
}));

test('a folder below keeps the hand-edited copy of its own server', inWorld((w) =>
{
    const [root, child] = workspace(w, ['child']) as [World, World];
    install(child, 'context7', 'project', BOTH);
    twoScopes(root);
    handEdit(child);
    const planned = planReal(root, removal('project', CURSOR));
    assert.deepStrictEqual(removesLines(planned), []);
    applyAll(root, planned);
    assert.deepStrictEqual(copyIn(child), { command: 'edited' });
}));
