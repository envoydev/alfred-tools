// A Cursor-only change applied end to end, and stopped at every step: .mcp.json, the account file, the list and Cursor's
// file are read back (spec D4, AC1-AC3).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { assertTrue, cursorFileOf, applyIn, cursorHeld, familyOfScope, holds, inWorld, listed, listOf, planReal, registered, rootsOf, stopAtEveryStep, USER_ENTRY } from './cursor-only-helpers.ts';
import { present, writeJson } from './helpers.ts';
import type { Answers, PickAnswer, Plan } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const FAMILIES = ['project', 'global'] as const;
const applyAll = (w: World, planned: Plan) =>
{
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
};

interface Server
{
    row: string;
    pick: PickAnswer;
    scope: string; // the scope it is installed at
}
const SERVERS = {
    hosted: { row: 'context7', pick: { route: 'remote' }, scope: 'project' },
    signIn: { row: 'atlassian', pick: { token: false }, scope: 'project' },
    keyless: { row: 'memory', pick: {}, scope: 'project' },
    keyed: { row: 'github', pick: { route: 'local' }, scope: 'user' },
} satisfies Record<string, Server>;

interface Case
{
    server: Server;
    from: { clients: string[]; scope?: string } | null; // null: nothing is installed
    unlisted?: boolean; // the list is removed after the setup, so no list names the registration
    to: PickAnswer & { clients: string[] };
}

// The world as it is before the change: the user's own server in each of the files, then the server installed.
function setUp(w: World, { server, from, unlisted }: Case): void
{
    writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { mine: USER_ENTRY } });
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { mine: USER_ENTRY } });
    for (const root of Object.values(rootsOf(w)))
    {
        fs.mkdirSync(root, { recursive: true });
        fs.writeFileSync(path.join(root, ['.mcps', 'secrets'].join('-')), 'ATLASSIAN_CLIENT_NAME=Ann\n');
    }
    if (!from) return;
    applyAll(w, planReal(w, { picks: { [server.row]: { ...server.pick, name: 's1', scope: from.scope ?? server.scope } }, clients: from.clients }));
    if (unlisted) for (const family of FAMILIES) fs.rmSync(listOf(w, family), { force: true });
}

const changeFor = ({ server, from, to }: Case): Answers =>
    (from ? { change: { [`mcp:s1~${from.scope ?? server.scope}`]: to } } : { picks: { [server.row]: { ...server.pick, name: 's1', ...(to.scope ? { scope: to.scope } : {}) } }, clients: to.clients });

const account = (world: World): string => { try { return fs.readFileSync(path.join(world.account, '.claude.json'), 'utf8'); } catch { return ''; } };

// ---- AC1, AC2 ---------------------------------------------------------------------------------------------------------

const BOTH = ['claude', 'cursor'];
const CURSOR = ['cursor'];
const CLAUDE = ['claude'];

const casesFor = (server: Server): Record<string, Case> =>
{
    const other = server.scope === 'user' ? 'project' : 'user';
    const stdioKey = server.row === 'github';
    const cases: Record<string, Case> = {
        install: { server, from: null, to: { clients: CURSOR } },
        'both to Cursor only': { server, from: { clients: BOTH }, to: { clients: CURSOR } },
        'Claude Code to Cursor only': { server, from: { clients: CLAUDE }, to: { clients: CURSOR } },
        'both to Cursor only, renamed': { server, from: { clients: BOTH }, to: { clients: CURSOR, name: 's2' } },
        'unlisted to Cursor only': { server, from: { clients: CLAUDE }, unlisted: true, to: { clients: CURSOR } },
        'Cursor only renamed': { server, from: { clients: CURSOR }, to: { clients: CURSOR, name: 's2' } },
        'Cursor only to both': { server, from: { clients: CURSOR }, to: { clients: BOTH } },
        'Cursor only to both, renamed': { server, from: { clients: CURSOR }, to: { clients: BOTH, name: 's2' } },
        'Cursor only to Claude Code': { server, from: { clients: CURSOR }, to: { clients: CLAUDE } },
    };
    // a keyed stdio route reaches Cursor at Global only
    if (stdioKey)
    {
        cases['Local to Cursor only at Global'] = { server, from: { clients: CLAUDE, scope: 'local' }, to: { clients: CURSOR } };
        return cases;
    }
    for (const [from, to] of [[server.scope, other], [other, server.scope]] as const)
    {
        cases[`Cursor only from ${from} to ${to}`] = { server, from: { clients: CURSOR, scope: from }, to: { clients: CURSOR, scope: to } };
        cases[`Cursor only to both from ${from} to ${to}`] = { server, from: { clients: CURSOR, scope: from }, to: { clients: BOTH, scope: to } };
    }
    return cases;
};

for (const [kind, server] of Object.entries(SERVERS))
    test(`each change ends with the three files as answered: ${kind}`, async (t) =>
    {
        for (const [name, one] of Object.entries(casesFor(server)))
            await t.test(name, inWorld((w) =>
            {
                setUp(w, one);
                const mcpBefore = fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8');
                const accountBefore = account(w);
                const logged = w.writes().length;
                applyAll(w, planReal(w, changeFor(one)));
                assertTrue(w, name);
                const name2 = one.to.name ?? 's1';
                const scope = one.to.scope ?? (server.row === 'github' && one.to.clients.join() === 'cursor' ? 'user' : one.from?.scope ?? server.scope);
                const mine = listed(w).filter((entry) => entry.row === server.row);
                assert.deepStrictEqual(mine.map((entry) => [entry.name, entry.scope, entry.clients.join()]), [[name2, scope, one.to.clients.join()]], name);
                assert.deepStrictEqual(registered(w), one.to.clients.includes('claude') ? [`${name2}~${scope}`] : [], name);
                assert.deepStrictEqual(cursorHeld(w), one.to.clients.includes('cursor') ? [`${name2}~${familyOfScope(scope)}`] : [], name);
                if (one.from === null || (one.from.clients === CURSOR && one.to.clients === CURSOR))
                {
                    assert.strictEqual(fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8'), mcpBefore);
                    assert.strictEqual(account(w), accountBefore);
                    assert.deepStrictEqual(w.writes().slice(logged), []);
                }
            }));
    });

// ---- AC3 --------------------------------------------------------------------------------------------------------------

// One world, set up and planned once: it is put back as it was before each apply.
const stopEveryStep = (one: Case, label: string): Promise<void> => inWorld((w) =>
{
    setUp(w, one);
    const before = holds(w);
    stopAtEveryStep(w, planReal(w, changeFor(one)), label, before);
})();

const STOPPED: [string, Server, string[]][] = [
    ['hosted keyed', SERVERS.hosted, ['install', 'both to Cursor only', 'Claude Code to Cursor only', 'both to Cursor only, renamed', 'unlisted to Cursor only', 'Cursor only renamed', 'Cursor only to both', 'Cursor only to both, renamed', 'Cursor only from project to user', 'Cursor only to both from user to project']],
    ['sign-in', SERVERS.signIn, ['both to Cursor only', 'Claude Code to Cursor only', 'Cursor only to Claude Code']],
    ['keyed stdio', SERVERS.keyed, ['Local to Cursor only at Global']],
];

for (const [kind, server, names] of STOPPED)
    test(`a stop at each step leaves the list true: ${kind}`, async (t) =>
    {
        for (const name of names) await t.test(name, () => stopEveryStep(present(casesFor(server)[name], name), name));
    });

const bothToClaude: [string, Case][] = [
    ['hosted keyed', { server: SERVERS.hosted, from: { clients: BOTH }, to: { clients: CLAUDE } }],
    ['sign-in', { server: SERVERS.signIn, from: { clients: BOTH }, to: { clients: CLAUDE } }],
    ['renamed', { server: SERVERS.hosted, from: { clients: BOTH }, to: { clients: CLAUDE, name: 's2' } }],
];

test('a stop at each step leaves the list true: both to Claude Code only', async (t) =>
{
    for (const [name, one] of bothToClaude) await t.test(name, () => stopEveryStep(one, name));
});

test('a stopped root change makes no list at the new root before the old one moved', inWorld((w) =>
{
    const one: Case = { server: SERVERS.keyless, from: { clients: CURSOR }, to: { clients: CURSOR } };
    setUp(w, one);
    const next = path.join(w.project, 'tools-root');
    const planned = planReal(w, { rootChange: ['project'], roots: { project: { id: 'named', path: 'tools-root' } } });
    const blocker = path.join(w.dir, 'blocker');
    fs.writeFileSync(blocker, '');
    const { report, text } = applyIn(w, planned, [{ op: 'ensure-dir', path: path.join(blocker, 'below'), why: 'fails' }, ...planned.steps]);
    assert.ok(report.failed, text);
    assert.ok(!fs.existsSync(path.join(next, 'mcps.json')));
    assertTrue(w, 'the old list stays');
}));
