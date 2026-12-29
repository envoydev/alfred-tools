// Claude Code's copy of a server that ends Cursor only goes only once Cursor's file holds it: a plan that would leave it
// in no app is refused, and the apply keeps the copy when Cursor's file does not hold the server.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { buildInventory } from '../scripts/inventory/inventory.ts';
import { readRegistration } from '../scripts/core/account.ts';
import { readList } from '../scripts/mcps-list/mcps-list.ts';
import { cursorWrite, forCursor, readCursor } from '../scripts/cursor/cursor-mcp.ts';
import { clientDriftDetect, clientDriftSteps } from '../scripts/fix/lists.ts';
import { applyIn, cursorFileOf, inWorld, listOf, planReal, rootsOf } from './cursor-only-helpers.ts';
import { ctxOf } from './fix-helpers.ts';
import { present, writeJson } from './helpers.ts';
import type { Answers, Plan } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const CLAUDE = ['claude'];
const CURSOR = ['cursor'];
const USER_ENTRY = { command: 'mine' };

const install = (name: string, scope: string, clients: string[], row = 'memory'): Answers => ({ picks: { [row]: { name, scope } }, clients });
const toCursor = (...keys: string[]): Answers => ({ change: Object.fromEntries(keys.map((key) => [`mcp:${key}`, { clients: CURSOR }])) });
const applied = (w: World, planned: Plan): void =>
{
    assert.deepStrictEqual(planned.errors, []);
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
};
// nothing that writes a server, or takes one out of an app
const refused = (planned: Plan, error: RegExp): void =>
{
    assert.match(planned.errors.join('\n'), error);
    assert.deepStrictEqual(planned.steps.filter((step) => step.op === 'cursor-write' || step.op.startsWith('mcp-')), []);
};
const registered = (w: World, name: string, scope: string, project = w.project) => Boolean(readRegistration(name, scope, project, w.env));
const writesOf = (planned: Plan) => planned.steps.flatMap((step) => (step.op === 'cursor-write' ? [step] : []));
const removesOf = (planned: Plan) => planned.steps.flatMap((step) => (step.op === 'mcp-remove' ? [step] : []));
const listedAt = (file: string) => (readList(file)?.servers ?? []).map((server) => [server.name, server.scope, server.clients]);
const inFile = (file: string): Record<string, unknown> => { const read = readCursor(file); return read.state === 'ok' ? read.servers : {}; };

// ---- a list the plugin may not write ----------------------------------------------------------------------------------

const BLOCKED = {
    // a later version's list
    newer: { make: (file: string) => writeJson(file, { version: 2, servers: [] }), error: /mcps\.json.*newer.*update alfred-tools, then run the command again/ },
    // a folder at the list's path reads as unreadable on every OS
    unreadable: { make: (file: string) => { fs.rmSync(file, { force: true }); fs.mkdirSync(file, { recursive: true }); }, error: /mcps\.json cannot be read.*check its permissions, then run the command again/ },
};

test('a list that may not be written stops a pick that ends Cursor only', async (t) =>
{
    for (const [state, { make, error }] of Object.entries(BLOCKED))
    {
        await t.test(`${state}: a change`, inWorld((w) =>
        {
            applied(w, planReal(w, install('m', 'project', CLAUDE)));
            make(listOf(w, 'project'));
            refused(plan0(w, toCursor('m~project')), error);
        }));
        await t.test(`${state}: a fresh install`, inWorld((w) =>
        {
            fs.mkdirSync(rootsOf(w).project, { recursive: true });
            make(listOf(w, 'project'));
            refused(plan0(w, install('m', 'project', CURSOR)), error);
        }));
    }
});

// planReal without its assertion that there are no errors
function plan0(w: World, answers: Answers, project = w.project): Plan
{
    return planReal({ ...w, project }, answers, { errors: true });
}

// ---- a workspace member -----------------------------------------------------------------------------------------------

// The folder above lists `m` for both apps; the member's own file exists, holding `held`.
function member(w: World, held: Record<string, unknown>): string
{
    const child = path.join(w.project, 'child');
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['child'] });
    writeJson(path.join(child, '.alfred', 'workspace.json'), { parent: '..' });
    applied(w, planReal(w, install('m', 'project', ['claude', 'cursor'])));
    writeJson(path.join(child, '.cursor', 'mcp.json'), { mcpServers: held });
    return child;
}

// The remedy the error names, run in the member folder: fix finds the copy and Restore writes it.
function restore(w: World, child: string): void
{
    const context = ctxOf(w, { inventory: buildInventory({ project: child, env: w.env }) });
    const finding = present(clientDriftDetect(context).find((found) => found.name === 'm' && found.app === 'cursor'), 'fix finds it in the member folder');
    const steps = clientDriftSteps(finding, context, { [present(finding.driftKey)]: 'restore' });
    for (const step of steps)
    {
        assert.ok(step.op === 'cursor-write');
        assert.strictEqual(cursorWrite(step, { catalog: context.catalog, env: w.env, project: child }).ok, true);
    }
    assert.strictEqual(steps.length, 1);
}

const NOT_HELD = /m: Cursor's copy of 'm' in .*child.*mcp\.json is missing or was edited by hand.*\/alfred-tools:fix here and answer Restore/s;

test('a member folder whose Cursor file lacks the server keeps its own', inWorld((w) =>
{
    const child = member(w, {});
    const inChild = { ...w, project: child };
    applied(w, planReal(inChild, install('m', 'project', CLAUDE)));
    refused(plan0(w, toCursor('m~project'), child), NOT_HELD);
    assert.ok(registered(w, 'm', 'project', child));
    restore(w, child);
    applied(w, planReal(inChild, toCursor('m~project')));
    assert.ok(Object.hasOwn(inFile(path.join(child, '.cursor', 'mcp.json')), 'm'));
    assert.ok(!registered(w, 'm', 'project', child));
}));

test('a member folder whose Cursor file has a hand-edited copy takes no Cursor-only install', inWorld((w) =>
{
    const child = member(w, { m: USER_ENTRY });
    refused(plan0(w, install('m', 'project', CURSOR), child), NOT_HELD);
    restore(w, child);
    applied(w, planReal({ ...w, project: child }, install('m', 'project', CURSOR)));
}));

// ---- the home folder: one list, one Cursor file -----------------------------------------------------------------------

const homeOf = (w: World): World => ({ ...w, project: w.home });
const ONE_AT_A_TIME = /Project and Global share .*mcps\.json.*one server at a time/;

test('the home folder takes one change at a time', inWorld((w) =>
{
    const home = homeOf(w);
    applied(w, planReal(home, install('m', 'project', CLAUDE)));
    applied(w, planReal(home, install('u', 'user', CLAUDE)));
    refused(plan0(w, toCursor('m~project', 'u~user'), w.home), ONE_AT_A_TIME);
    refused(plan0(w, { ...toCursor('m~project'), ...install('u2', 'user', CLAUDE, 'playwright-chrome') }, w.home), ONE_AT_A_TIME);
    refused(plan0(w, { ...toCursor('u~user'), ...install('p2', 'project', CLAUDE, 'playwright-chrome') }, w.home), ONE_AT_A_TIME);
    for (const [name, scope] of [['m', 'project'], ['u', 'user']] as const)
    {
        applied(w, planReal(home, toCursor(`${name}~${scope}`)));
        assert.ok(Object.hasOwn(inFile(cursorFileOf(w, 'global')), name), name);
        assert.ok(!registered(w, name, scope, w.home), name);
    }
    assert.ok(Object.hasOwn(inFile(cursorFileOf(w, 'global')), 'm'));
}));

// ---- the apply --------------------------------------------------------------------------------------------------------

// A Claude Code server planned to Cursor only; `own` puts the user's own entry under its name after the plan.
function planned(w: World): Plan
{
    applied(w, planReal(w, install('m', 'project', CLAUDE)));
    return planReal(w, toCursor('m~project'));
}
const own = (w: World): void => writeJson(cursorFileOf(w, 'project'), { mcpServers: { m: USER_ENTRY } });

test('the plan names what Cursor must take before the remove', inWorld((w) =>
{
    const plan = planned(w);
    const file = cursorFileOf(w, 'project');
    assert.deepStrictEqual(writesOf(plan).map((step) => step.mustWrite), [['m']]);
    const holds = present(present(removesOf(plan)[0]).cursorHolds, 'the remove names what Cursor holds');
    assert.deepStrictEqual([holds.file, holds.name], [file, 'm']);
    applied(w, plan);
    assert.deepStrictEqual(forCursor(holds.entry), inFile(file)['m']);
}));

test('the user\'s own entry written after the plan stops the write, and Claude Code keeps the server', inWorld((w) =>
{
    const plan = planned(w);
    own(w);
    const { report, text } = applyIn(w, plan);
    assert.strictEqual(report.failed?.op, 'cursor-write', text);
    assert.match(text, /m.*plan again/);
    assert.ok(registered(w, 'm', 'project'));
    assert.deepStrictEqual(inFile(cursorFileOf(w, 'project')), { m: USER_ENTRY });
    assert.deepStrictEqual(listedAt(listOf(w, 'project')), [['m', 'project', CLAUDE]]);
}));

test('the remove fails when this run did not write Cursor\'s file', inWorld((w) =>
{
    const plan = planned(w);
    const { report, text } = applyIn(w, plan, plan.steps.filter((step) => step.op !== 'cursor-write'));
    assert.strictEqual(report.failed?.op, 'mcp-remove', text);
    assert.match(text, /was not written by this run.*'m' at project scope was kept/);
    assert.ok(registered(w, 'm', 'project'));
}));

test('the remove fails when Cursor\'s file does not hold the planned entry', inWorld((w) =>
{
    const plan = planned(w);
    own(w);
    for (const step of writesOf(plan)) delete step.mustWrite;
    const { report, text } = applyIn(w, plan);
    assert.strictEqual(report.failed?.op, 'mcp-remove', text);
    assert.match(text, /does not hold 'm' as planned.*was kept/);
    assert.ok(registered(w, 'm', 'project'));
}));
