// A Cursor-only change applied end to end, and stopped at every step: .mcp.json, the account file, the list and Cursor's
// file are read back (spec D4, AC1-AC3).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { assertTrue, cursorFileOf, applyIn, cursorHeld, familyOfScope, holds, inWorld, listed, listOf, planReal, registered, rootsOf, stopAtEveryStep, USER_ENTRY } from './cursor-only-helpers.ts';
import { present, writeJson } from './helpers.ts';
import { apply } from '../scripts/apply/run.ts';
import { runFetchJob } from '../scripts/apply/fetch.ts';
import { renderPlan } from '../scripts/plan/render.ts';
import { load } from '../scripts/catalog/catalog.ts';
import type { Answers, PickAnswer, Plan, PlanStep } from '../scripts/plan/types.ts';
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

// ---- after the apply (spec D7, AC8) -----------------------------------------------------------------------------------

const installIn = (picks: Record<string, PickAnswer>): Answers => ({ picks, clients: CURSOR });
// the apply as the command runs it: with a fetch file for the fetch steps
const applyFetching = (w: World, planned: Plan) =>
{
    const lines: string[] = [];
    const report = apply(planned, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: (...parts) => lines.push(parts.join(' ')) });
    return { report, lines, text: lines.join('\n') };
};
const C7 = installIn({ context7: { route: 'remote', name: 'c7' } });
const MEMORY = installIn({ memory: { name: 'mem' } });
const NO_CLAUDE = /Restart Claude Code|\/mcp(?![.\w-])|trust|~\/\.claude\.json/;

test('read-back looks a Cursor-only server up in Cursor\'s file', inWorld((w) =>
{
    const planned = planReal(w, C7);
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
    assert.ok(text.split('\n').includes('  ok  c7 - project scope, remote route, in Cursor'), text);
    writeJson(cursorFileOf(w, 'project'), { mcpServers: {} });
    const gone = applyIn(w, planned, planned.steps.filter((step) => step.op !== 'cursor-write'));
    assert.match(gone.text, /^ {2}MISSING c7 - project scope, .* route, in Cursor$/m);
}));

test('a second install reads back the Cursor-only server it left as it is', inWorld((w) =>
{
    const github: PickAnswer = { route: 'local', name: 'gh' };
    applyAll(w, planReal(w, installIn({ github })));
    const { report, text } = applyIn(w, planReal(w, installIn({ github, memory: { name: 'mem' } })));
    assert.strictEqual(report.failed, null, text);
    assert.match(text, /^ {2}ok {2}gh - user scope, local route, in Cursor$/m);
    assert.match(text, /^ {2}ok {2}mem - project scope, .* route, in Cursor$/m);
}));

test('the apply hands a Cursor-only server\'s fetch on once Cursor holds it', inWorld((w) =>
{
    const planned = planReal(w, MEMORY);
    const { report, lines, text } = applyFetching(w, planned);
    assert.strictEqual(report.failed, null, text);
    assert.deepStrictEqual(report.fetch?.fetch.map((step) => [step.name, step.app, step.scope]), [['mem', 'cursor', 'project']]);
    assert.deepStrictEqual(report.fetch?.apps, CURSOR);
    assert.deepStrictEqual(report.fetch?.check, []);
    assert.ok(lines.at(-1)?.trim().startsWith('After the fetch reports, restart Cursor'), text);
}));

test('a failed cursor-write hands no fetch on', inWorld((w) =>
{
    const planned = planReal(w, MEMORY);
    writeJson(cursorFileOf(w, 'project'), []);
    const { report, text } = applyFetching(w, planned);
    assert.ok(report.failed, text);
    assert.deepStrictEqual(report.fetch?.fetch, []);
}));

test('no line of a Cursor-only plan, apply and fetch sends the user to Claude Code', inWorld(async (w) =>
{
    const planned = planReal(w, installIn({ memory: { name: 'mem' }, context7: { route: 'remote', name: 'c7', token: true }, atlassian: { token: false } }));
    const { report, text } = applyFetching(w, planned);
    assert.strictEqual(report.failed, null, text);
    const lines: string[] = [];
    const job = present(report.fetch, 'the fetch job');
    await runFetchJob(job, { env: w.env, runFetch: () => ({ status: 0 }), start: async () => ({ ok: true, ms: 1 }), log: (...parts) => lines.push(parts.join(' ')) });
    for (const output of [renderPlan(planned), text, lines.join('\n')]) assert.doesNotMatch(output, NO_CLAUDE);
    assert.strictEqual(lines.at(-1)?.trim(), 'Done. Restart Cursor, and approve the server when it asks.');
}));

test('removing a shared sign-in from Claude Code offers no sign-in and starts nothing', inWorld((w) =>
{
    writeJson(path.join(w.project, '.mcp.json'), { mcpServers: {} });
    for (const root of Object.values(rootsOf(w)))
    {
        fs.mkdirSync(root, { recursive: true });
        fs.writeFileSync(path.join(root, ['.mcps', 'secrets'].join('-')), 'ATLASSIAN_CLIENT_NAME=Ann\n');
    }
    applyAll(w, planReal(w, { picks: { atlassian: { name: 's1', token: false } }, clients: BOTH }));
    const planned = planReal(w, { remove: [{ kind: 'mcp', name: 's1', scope: 'project', clients: CLAUDE }] });
    assert.deepStrictEqual(planned.oauth, []);
    assert.deepStrictEqual(planned.steps.filter((step) => step.op === 'fetch'), []);
    assert.doesNotMatch(renderPlan(planned), /^OAuth: /m);
    const { report, text } = applyFetching(w, planned);
    assert.strictEqual(report.failed, null, text);
    assert.deepStrictEqual(report.fetch?.fetch, []);
    // Claude Code held it until now: it restarts to drop it. Cursor's copy was right already
    assert.match(text, /Restart Claude Code/);
    assert.doesNotMatch(text, /restart Cursor/i);
}));

// ---- the entry read back is Cursor's own ------------------------------------------------------------------------------

const OWN = { command: 'mine' };
const readBackOf = (text: string): string[] => text.split('\n').filter((line) => line.endsWith(', in Cursor'));
const MISSING_C = ['  MISSING c - project scope, ? route, in Cursor'];
const failing = (w: World): PlanStep =>
{
    fs.writeFileSync(path.join(w.dir, 'blocker'), '');
    return { op: 'ensure-dir', path: path.join(w.dir, 'blocker', 'below'), why: 'fails' };
};
// the plan's steps with a failing one in front of the Cursor write
const failingBeforeCursor = (w: World, planned: Plan): PlanStep[] =>
{
    const at = planned.steps.findIndex((step) => step.op === 'cursor-write');
    return planned.steps.toSpliced(at, 0, failing(w));
};

test('a user\'s own entry under the name reads back as missing', inWorld((w) =>
{
    applyAll(w, planReal(w, { picks: { context7: { route: 'remote', name: 'c' } }, clients: CLAUDE }));
    const planned = planReal(w, { change: { 'mcp:c~project': { clients: CURSOR, route: 'local' } } });
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { c: OWN } });
    const { report, text } = applyIn(w, planned);
    assert.match(report.failed?.detail ?? '', /c would not be written/, text);
    assert.deepStrictEqual(readBackOf(text), MISSING_C, text);
}));

test('a replaced entry that was never written reads back as missing', inWorld((w) =>
{
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { c: OWN } });
    const answers: Answers = { picks: { context7: { route: 'remote', name: 'c' } }, clients: CURSOR, cursorNames: { [`c@${cursorFileOf(w, 'project')}`]: 'replace' } };
    const planned = planReal(w, answers);
    const { report, text } = applyIn(w, planned, failingBeforeCursor(w, planned));
    assert.ok(report.failed, text);
    assert.deepStrictEqual(readBackOf(text), MISSING_C, text);
}));

test('the route printed is the one Cursor\'s file holds', inWorld((w) =>
{
    applyAll(w, planReal(w, { picks: { context7: { route: 'remote', name: 'c' } }, clients: CURSOR }));
    const planned = planReal(w, { change: { 'mcp:c~project': { route: 'local' } } });
    const { report, text } = applyIn(w, planned, failingBeforeCursor(w, planned));
    assert.ok(report.failed, text);
    assert.deepStrictEqual(readBackOf(text), ['  ok  c - project scope, remote route, in Cursor'], text);
}));

test('a plan file whose expected server names no row still reads back', inWorld((w) =>
{
    const planned = planReal(w, C7);
    const expect = planned.expect.map(({ row: _row, ...rest }) => rest);
    const report = apply({ ...planned, expect }, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {}, fetchFile: false });
    assert.deepStrictEqual(report.readback.map((entry) => [entry.found, entry.route]), [[true, 'remote']]);
}));

test('every route offered for Cursor only reads back with its own route', async (t) =>
{
    const offered = load().tools.flatMap((row) => (row.os.includes(process.platform) ? Object.keys(row.routes).map((route) => ({ row: row.id, route })) : []));
    const read: string[] = [];
    for (const { row, route } of offered)
        await t.test(`${row} ${route}`, inWorld((w) =>
        {
            const planned = planReal(w, { picks: { [row]: { route, name: 'c' } }, clients: CURSOR }, { errors: true });
            if (planned.errors.length) return;
            const { report, text } = applyIn(w, planned);
            assert.strictEqual(report.failed, null, text);
            assert.deepStrictEqual(readBackOf(text), [`  ok  c - ${planned.expect[0]?.scope} scope, ${route} route, in Cursor`], text);
            read.push(`${row} ${route}`);
        }));
    // the four forms are among them: a hosted keyed one, a shared sign-in, a keyless stdio and a launcher
    for (const form of ['context7 remote', 'atlassian remote', 'memory local', 'github local']) assert.ok(read.includes(form), `${form} was not read back: ${read.join(', ')}`);
});

// ---- the restart line: only for what changed -------------------------------------------------------------------------

const APPROVE = 'Restart Cursor, and approve the server when it asks.';
const PLAIN = 'Restart Cursor.';
const lastLines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter((line) => /restart (Cursor|Claude Code)/i.test(line) && !/^(Note|key):/.test(line));
const applied = (w: World, answers: Answers): string[] =>
{
    const { report, text } = applyIn(w, planReal(w, answers));
    assert.strictEqual(report.failed, null, text);
    return lastLines(text);
};
const GITHUB_REMOTE: Answers = { picks: { context7: { route: 'remote', name: 's1' } }, clients: BOTH };
const removeFrom = (name: string, clients?: string[]): Answers => ({ remove: [{ kind: 'mcp', name, scope: 'project', ...(clients ? { clients } : {}) }] });

test('From Claude Code with a Cursor copy the write changes asks for both restarts', inWorld((w) =>
{
    applyAll(w, planReal(w, { picks: { context7: { route: 'local', name: 's1' } }, clients: BOTH }));
    const file = cursorFileOf(w, 'project');
    // an older pin under an older cut-off: behind the list, which the write brings up
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/context7-mcp@[\d.]+/, 'context7-mcp@0.0.1').replace(/\d{4}-\d\d-\d\dT23:59:59Z/, '2026-01-01T23:59:59Z'));
    const lines = applied(w, removeFrom('s1', CLAUDE));
    assert.strictEqual(lines.length, 1, lines.join('\n'));
    assert.match(lines[0] ?? '', /^Restart Claude Code.* Restart Cursor, and approve the server when it asks\.$/);
}));

test('From Cursor asks for a plain Cursor restart', inWorld((w) =>
{
    applyAll(w, planReal(w, GITHUB_REMOTE));
    assert.deepStrictEqual(applied(w, removeFrom('s1', CURSOR)), [PLAIN]);
}));

test('removing a Cursor-only server asks for a plain Cursor restart', inWorld((w) =>
{
    applyAll(w, planReal(w, C7));
    assert.deepStrictEqual(applied(w, removeFrom('c7')), [PLAIN]);
}));

test('a second run that finds everything in place asks for no restart', inWorld((w) =>
{
    const planned = planReal(w, C7);
    applyAll(w, planned);
    // planned again, the server is installed and nothing runs; the Cursor write run again finds its file as it left it
    assert.deepStrictEqual(planReal(w, C7).steps, []);
    const again = planned.steps.flatMap((step) => (step.op === 'cursor-write' ? [{ ...step, before: ['c7'] }] : []));
    assert.strictEqual(again.length, 1);
    const { report, text } = applyIn(w, planned, again);
    assert.strictEqual(report.failed, null, text);
    assert.match(text, /already holds these servers/);
    assert.deepStrictEqual(lastLines(text), [], text);
}));

test('a run that adds one server and removes another asks for the approval', inWorld((w) =>
{
    applyAll(w, planReal(w, C7));
    assert.deepStrictEqual(applied(w, { ...MEMORY, ...removeFrom('c7') }), [APPROVE]);
}));
