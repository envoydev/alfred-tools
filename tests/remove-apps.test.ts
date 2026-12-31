// Remove from one app (spec D6, AC3 and AC5): the targets the command reads, the steps for each of the three answers, what
// a stop leaves in the list, and the copies the other app keeps.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { readRegistration } from '../scripts/core/account.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { forCursor, readCursor } from '../scripts/cursor/cursor-mcp.ts';
import { removeQuestions } from '../scripts/plan/asks-other.ts';
import { isAnswersFile } from '../scripts/plan/files/shapes.ts';
import { applyIn, cursorFileOf, dropsOf, inWorld, listOf, opsOf, planIn, planReal, rootsOf, setUp, stopAtEveryStep, upsertsOf, USER_ENTRY } from './cursor-only-helpers.ts';
import { present, writeJson } from './helpers.ts';
import type { Held } from './cursor-only-helpers.ts';
import type { Answers, Plan } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const catalog = load();
const BOTH = ['claude', 'cursor'];
const CLAUDE = ['claude'];
const CURSOR = ['cursor'];

// the three servers: a hosted keyed one, a shared sign-in and a keyless stdio one
const SERVERS: Record<string, Held> = {
    context7: { row: 'context7', name: 's1', scope: 'project', apps: ['claude', 'cursor'], pick: { route: 'remote', token: true } },
    atlassian: { row: 'atlassian', name: 's1', scope: 'project', apps: ['claude', 'cursor'], pick: { token: false } },
    memory: { row: 'memory', name: 's1', scope: 'project', apps: ['claude', 'cursor'] },
};
const context7 = present(SERVERS['context7'], 'context7');
const in_ = (held: Held, apps: Held['apps']): Held => ({ ...held, apps });

const removal = (held: Pick<Held, 'name' | 'scope'>, clients?: string[]): Answers => ({ remove: [{ kind: 'mcp', name: held.name, scope: held.scope, ...(clients ? { clients } : {}) }] });

test('remove prints its targets, and which picks are in both apps', inWorld((w) =>
{
    const inventory = setUp(w, [in_({ ...context7, name: 'both' }, ['claude', 'cursor']), in_({ ...context7, name: 'code' }, ['claude']), in_({ ...context7, name: 'editor' }, ['cursor'])]);
    const { calls, keys, both } = removeQuestions(inventory, catalog);
    const options = calls.flat().flatMap((question) => question.options);
    const labelOf = (name: string) => present(options.find((option) => option.label.startsWith(`${name} `)), name).label;
    for (const name of ['both', 'code', 'editor']) assert.deepStrictEqual(keys[labelOf(name)], { kind: 'mcp', name, scope: 'project' });
    assert.deepStrictEqual(both, [labelOf('both')]);
    const described = Object.fromEntries(options.map((option) => [option.label.split(' ')[0], option.description]));
    assert.deepStrictEqual([described['both'], described['code'], described['editor']], ['in Claude Code and Cursor, project scope', 'in Claude Code, project scope', 'in Cursor, project scope']);
}));

test('the steps for each answer', async (t) =>
{
    for (const [kind, held] of Object.entries(SERVERS))
    {
        await t.test(`${kind}: from Claude Code`, inWorld((w) =>
        {
            const planned = planIn(w, setUp(w, [held]), removal(held, CLAUDE));
            assert.deepStrictEqual(planned.errors, []);
            assert.deepStrictEqual(opsOf(planned), ['list-write', 'cursor-write', 'mcp-remove', 'list-write']);
        }));
        await t.test(`${kind}: from Cursor`, inWorld((w) =>
        {
            const inventory = setUp(w, [held]);
            const planned = planIn(w, inventory, removal(held, CURSOR));
            assert.deepStrictEqual(planned.errors, []);
            assert.deepStrictEqual(opsOf(planned), ['list-write', 'cursor-write']);
            const { server } = present(upsertsOf(planned)[0], 'the upsert');
            assert.deepStrictEqual(server.clients, CLAUDE);
            assert.deepStrictEqual(server.entry, present(inventory.registrations[0], 'the registration').entry);
        }));
        for (const [answer, clients] of [['both apps', BOTH], ['no clients', undefined]] as const)
            await t.test(`${kind}: ${answer}`, inWorld((w) =>
            {
                const planned = planIn(w, setUp(w, [held]), removal(held, clients?.slice()));
                assert.deepStrictEqual(planned.errors, []);
                assert.deepStrictEqual(opsOf(planned), ['mcp-remove', 'list-write', 'cursor-write']);
            }));
    }
});

test('a Cursor-only server is dropped from the list and Cursor, with no claude call', inWorld((w) =>
{
    const held = in_(context7, ['cursor']);
    setUp(w, [held]);
    const logged = w.writes().length;
    const planned = planReal(w, removal(held));
    assert.deepStrictEqual(opsOf(planned), ['list-write', 'cursor-write']);
    const drop = present(dropsOf(planned)[0], 'the drop');
    assert.deepStrictEqual([drop.key, drop.was?.clients], ['mcp:s1~project', CURSOR]);
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
    assert.deepStrictEqual(w.writes().slice(logged), []);
    assert.ok(!fs.existsSync(listOf(w, 'project')));
    assert.deepStrictEqual(inCursorProject(w), {});
}));

test('an app the server is not in: an Unchanged line and no step', inWorld((w) =>
{
    for (const [apps, clients, app] of [[['claude'], CURSOR, 'Cursor'], [['cursor'], CLAUDE, 'Claude Code']] as const)
    {
        const held = in_(context7, apps.slice());
        const planned = planIn(w, setUp(w, [held]), removal(held, clients.slice()));
        assert.deepStrictEqual(planned.errors, []);
        assert.deepStrictEqual(planned.unchanged, [`remove: 's1' at project scope is not in ${app} - left as it is`]);
        assert.deepStrictEqual(planned.steps, []);
    }
}));

test('apps that are neither Claude Code nor Cursor remove nothing', inWorld((w) =>
{
    const inventory = setUp(w, [context7]);
    for (const clients of [[], ['vscode'], ['claude', 'vscode']])
    {
        const planned = planIn(w, inventory, removal(context7, clients));
        assert.deepStrictEqual(planned.errors, ["remove: 's1' names apps to remove from other than 'claude' and 'cursor' - nothing is removed"]);
        assert.deepStrictEqual(planned.steps, []);
    }
}));

test('a refused Cursor file', async (t) =>
{
    const refusedCases: [string, Held, string[] | undefined][] = [
        ['both apps', context7, BOTH], ['no clients', context7, undefined], ['from Cursor', context7, CURSOR], ['from Claude Code', context7, CLAUDE], ['a Cursor-only server', in_(context7, ['cursor']), undefined],
    ];
    for (const [name, held, clients] of refusedCases)
        await t.test(name, inWorld((w) =>
        {
            const inventory = setUp(w, [held]);
            const file = cursorFileOf(w, 'project');
            fs.writeFileSync(file, 'not json');
            const planned = planIn(w, inventory, removal(held, clients));
            assert.strictEqual(planned.errors.length, 1, planned.errors.join('\n'));
            assert.ok(planned.errors[0]!.includes(file), planned.errors[0]);
            if (clients === CLAUDE) assert.ok(planned.errors[0]!.startsWith("remove: 's1' from Claude Code, kept in Cursor - "), planned.errors[0]);
            assert.deepStrictEqual(planned.steps, []);
            assert.strictEqual(fs.readFileSync(file, 'utf8'), 'not json');
        }));
    await t.test('a Claude-only server is still removed', inWorld((w) =>
    {
        const held = in_(context7, ['claude']);
        const inventory = setUp(w, [held]);
        fs.mkdirSync(path.dirname(cursorFileOf(w, 'project')), { recursive: true });
        fs.writeFileSync(cursorFileOf(w, 'project'), 'not json');
        const planned = planIn(w, inventory, removal(held));
        assert.deepStrictEqual(planned.errors, []);
        assert.deepStrictEqual(opsOf(planned), ['mcp-remove', 'list-write']);
    }));
});

test('a list that cannot be read is named: Cursor keeps what it has', inWorld((w) =>
{
    const inventory = setUp(w, [context7]);
    const file = listOf(w, 'project');
    writeJson(file, { version: 99, servers: [], own: [] });
    present(present(inventory.lists, 'lists').project, 'the list').note = 'a newer list';
    const planned = planIn(w, inventory, removal(context7));
    assert.deepStrictEqual(planned.errors, []);
    assert.ok(planned.notes.some((note) => note.startsWith("remove: 's1' - ") && note.includes(file) && note.includes("Cursor's file is left as it is")), planned.notes.join('\n'));
}));

// ---- applied ------------------------------------------------------------------------------------------------------------

function inCursorProject(w: World) { const read = readCursor(cursorFileOf(w, 'project')); return read.state === 'ok' ? read.servers : {}; }
const mcpServers = (w: World): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8')).mcpServers;
const applyAll = (w: World, planned: Plan) =>
{
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
};

// The user's own server in both apps' files, then the server installed by a real apply.
function install(w: World, held: Held): void
{
    writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { mine: USER_ENTRY } });
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { mine: USER_ENTRY } });
    for (const root of Object.values(rootsOf(w)))
    {
        fs.mkdirSync(root, { recursive: true });
        fs.writeFileSync(path.join(root, ['.mcps', 'secrets'].join('-')), 'ATLASSIAN_CLIENT_NAME=Ann\n');
    }
    applyAll(w, planReal(w, { picks: { [held.row]: { ...held.pick, name: held.name, scope: held.scope } }, clients: held.apps }));
}

const ANSWERS: [string, string[]][] = [['both apps', BOTH], ['from Claude Code', CLAUDE], ['from Cursor', CURSOR]];

test('applied: the other app and the user keep what they had', async (t) =>
{
    for (const [kind, held] of Object.entries(SERVERS))
        for (const [answer, clients] of ANSWERS)
            await t.test(`${kind}: ${answer}`, inWorld((w) =>
            {
                install(w, held);
                const registration = () => readRegistration('s1', 'project', w.project, w.env);
                const claudeBefore = present(registration(), 'the registration');
                const cursorBefore = present(inCursorProject(w)['s1'], "Cursor's copy");
                applyAll(w, planReal(w, removal(held, clients)));
                assert.deepStrictEqual(registration() ?? null, clients.includes('claude') ? null : claudeBefore);
                assert.deepStrictEqual(inCursorProject(w)['s1'] ?? null, clients.includes('cursor') ? null : cursorBefore);
                assert.deepStrictEqual(mcpServers(w)['mine'], USER_ENTRY);
                assert.deepStrictEqual(inCursorProject(w)['mine'], USER_ENTRY);
                const listed = JSON.parse(fs.existsSync(listOf(w, 'project')) ? fs.readFileSync(listOf(w, 'project'), 'utf8') : '{"servers":[]}').servers;
                if (clients === BOTH) assert.deepStrictEqual(listed, []);
                else assert.deepStrictEqual(listed.map((server: { clients: string[] }) => server.clients), [clients === CLAUDE ? CURSOR : CLAUDE]);
                if (clients !== CURSOR) return;
                assert.deepStrictEqual(forCursor(listed[0].entry), forCursor(claudeBefore));
            }));
});

// ---- a stop -------------------------------------------------------------------------------------------------------------

test('a stop at each step leaves the list true', async (t) =>
{
    const stopped: [string, Held, string[], boolean][] = [];
    for (const [kind, held] of Object.entries(SERVERS))
        for (const [answer, clients] of ANSWERS) stopped.push([`${kind}: ${answer}`, held, clients, clients !== BOTH]);
    stopped.push(['a Cursor-only server', in_(context7, ['cursor']), BOTH, false]);
    for (const [name, held, clients, keeps] of stopped)
        await t.test(name, inWorld((w) =>
        {
            install(w, held);
            stopAtEveryStep(w, planReal(w, removal(held, clients)), name, keeps);
        }));
});

// one question covers all picks, so one plan holds every kind of removal at once
test('several picks under one answer: each stop leaves the list true', async (t) =>
{
    for (const second of [BOTH, CLAUDE, CURSOR] as Held['apps'][])
        for (const [answer, clients] of ANSWERS)
            await t.test(`a server in both and one in ${second.join(' and ')}: ${answer}`, inWorld((w) =>
            {
                install(w, context7);
                const held: Held = { row: 'memory', name: 's2', scope: 'project', apps: second };
                applyAll(w, planReal(w, { picks: { memory: { name: held.name, scope: held.scope } }, clients: held.apps }));
                const remove = [context7, held].flatMap((pick) => removal(pick, clients).remove ?? []);
                const planned = planReal(w, { remove });
                const saved = `${w.dir}-whole`;
                fs.cpSync(w.dir, saved, { recursive: true });
                applyAll(w, planned);
                const appsNow = (name: string) => [readRegistration(name, 'project', w.project, w.env) ? 'claude' : '', inCursorProject(w)[name] ? 'cursor' : ''].filter(Boolean).join();
                assert.deepStrictEqual(['s1', 's2'].map(appsNow), [context7, held].map((pick) => pick.apps.filter((app) => !clients.includes(app)).join()));
                fs.rmSync(w.dir, { recursive: true, force: true });
                fs.renameSync(saved, w.dir);
                stopAtEveryStep(w, planned, answer, false);
            }));
});

test('an answers file whose remove entry holds apps that are no list of names is refused', () =>
{
    const answers = (clients: unknown) => ({ remove: [{ kind: 'mcp', name: 's1', scope: 'project', clients }] });
    assert.deepStrictEqual([undefined, CURSOR, 'cursor', [1]].map((clients) => isAnswersFile(answers(clients))), [true, true, false, false]);
    assert.ok(!isAnswersFile({ remove: 's1' }));
});
