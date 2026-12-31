// The builders tests/plan-cursor-only.test.ts and tests/apply-cursor-only.test.ts share: a world's roots, its two lists
// and Cursor files with real copies, and the entries the planner itself builds for a server.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { buildInventory } from '../scripts/inventory/inventory.ts';
import { forCursor, readCursor } from '../scripts/cursor/cursor-mcp.ts';
import { readRegistration } from '../scripts/core/account.ts';
import { readList } from '../scripts/mcps-list/mcps-list.ts';
import { load } from '../scripts/catalog/catalog.ts';
import * as kept from '../scripts/core/kept.ts';
import { inventoryFor, planOptions, registrationOf, usedRoots } from './plan-helpers.ts';
import { present, world, writeJson } from './helpers.ts';
import type { Inventory, InvRegistration } from '../scripts/inventory/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { Family } from '../scripts/roots/types.ts';
import type { Answers, ListDrop, ListUpsert, ListWriteStep, PickAnswer, Plan, PlanStep } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

export const rootsOf = (w: World): Record<Family, string> => ({ project: path.join(w.project, '.alfred-tools'), global: path.join(w.home, '.alfred-tools') });
export const listOf = (w: World, family: Family): string => path.join(rootsOf(w)[family], 'mcps.json');
export const cursorFileOf = (w: World, family: Family): string => path.join(family === 'global' ? w.home : w.project, '.cursor', 'mcp.json');
export const familyOfScope = (scope: string): Family => (scope === 'user' ? 'global' : 'project');

// A server in both apps at Project scope that holds a value of the user's own, seeded as fix's Keep wrote it before
// 8804466. Keep now refuses to copy a new secret into the committed .mcp.json there, and a machine that ran an earlier
// version still holds this state: the value in Cursor's copy and, for a one-form server, in Claude Code's registration;
// the marker in the list. False for any other server, where the test goes through fix's Keep.
export function seedKept(w: World, name: string, field: string, value: string): boolean
{
    const file = listOf(w, 'project');
    const list = fs.existsSync(file) ? readList(file) : null;
    const server = list?.servers.find((candidate) => candidate.name === name && candidate.scope === 'project');
    if (!list || !server || !server.clients.includes('claude') || !server.clients.includes('cursor')) return false;
    const withValue = (entry: ServerEntry | undefined): ServerEntry => ({ ...entry, env: { ...entry?.env, [field]: value } });
    const copies = readCursor(cursorFileOf(w, 'project'));
    assert.ok(copies.state === 'ok', 'Cursor\'s file');
    const copy = withValue(copies.servers[name]);
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { ...copies.doc.mcpServers, [name]: copy } });
    const row = server.row ? load().byId.get(server.row) : undefined;
    const two = server.cursorEntry !== undefined;
    if (!two)
    {
        const mcpJson = path.join(w.project, '.mcp.json');
        const doc = JSON.parse(fs.readFileSync(mcpJson, 'utf8')) as { mcpServers: Record<string, ServerEntry> };
        writeJson(mcpJson, { ...doc, mcpServers: { ...doc.mcpServers, [name]: withValue(doc.mcpServers[name]) } });
    }
    const marked = kept.maskCredentials(withValue(two ? server.cursorEntry : server.entry), row);
    const servers = list.servers.map((candidate) => (candidate === server ? { ...server, ...(two ? { cursorEntry: marked } : { entry: marked }) } : candidate));
    writeJson(file, { ...list, servers });
    return true;
}

// A world removed after the body.
export const inWorld = (run: (w: World) => void | Promise<void>) => async (): Promise<void> =>
{
    const w = world();
    try { await run(w); }
    finally { w.clean(); }
};

export const baseOf = (w: World) => ({ os: process.platform, arch: process.arch, project: w.project });
export const emptyInventory = (w: World): Inventory => inventoryFor(baseOf(w), { pluginServers: [], lists: { project: null, global: null }, roots: usedRoots(null) });
export const planIn = (w: World, inventory: Inventory, answers: Answers): Plan => plan(inventory, answers, planOptions(w.home, { exists: fs.existsSync }));

export const listWrites = (planned: Plan): ListWriteStep[] => planned.steps.filter((step): step is ListWriteStep => step.op === 'list-write');
export const upsertsOf = (planned: Plan): ListUpsert[] => listWrites(planned).flatMap((step) => step.upserts);
export const dropsOf = (planned: Plan): ListDrop[] => listWrites(planned).flatMap((step) => step.drops);
export const opsOf = (planned: Plan): string[] => planned.steps.map((step) => step.op).filter((op) => (op.startsWith('mcp-')) || op === 'list-write' || op === 'cursor-write');

// A server a world already has, as an earlier run left it: the apps it is in, and the entry the planner builds for it.
export interface Held
{
    row: string;
    name: string;
    scope: string;
    apps: ('claude' | 'cursor')[];
    pick?: PickAnswer;
}

// The list entry the planner itself writes for `held`, taken from a Cursor-only install of it at its scope.
export function serverOf(w: World, held: Held): ListServer
{
    const scope = held.scope === 'local' ? 'project' : held.scope;
    // a copy an earlier case of the test left in Cursor's file is not this build's to ask about
    const answer = `${held.name}@${cursorFileOf(w, familyOfScope(scope))}`;
    const planned = planIn(w, emptyInventory(w), { picks: { [held.row]: { name: held.name, scope, ...held.pick } }, clients: ['cursor'], cursorNames: { [answer]: 'replace' } });
    assert.deepStrictEqual(planned.errors, [], `building ${held.name}`);
    const { entry, form: _form, ...rest } = present(upsertsOf(planned)[0], `the upsert of ${held.name}`).server;
    return { ...rest, scope: held.scope, clients: held.apps.slice(), entry: present(entry, `the entry of ${held.name}`) };
}

// The inventory, the lists and Cursor's files for these servers, all on disk: a Claude Code registration for each one
// Claude Code has, a copy in Cursor's file for each one Cursor has.
export function setUp(w: World, held: (Held | ListServer)[]): Inventory
{
    // what an earlier case of the same test left is gone
    for (const family of ['project', 'global'] as const) for (const file of [listOf(w, family), cursorFileOf(w, family)]) fs.rmSync(file, { force: true });
    const servers = held.map((item) => ('apps' in item ? serverOf(w, item) : item));
    const registrations: InvRegistration[] = servers.filter((server) => server.clients.includes('claude'))
        .map((server) => registrationOf(server.name, server.scope, server.entry, server.row, server.route));
    const lists: Inventory['lists'] = { project: null, global: null };
    for (const family of ['project', 'global'] as const)
    {
        const mine = servers.filter((server) => familyOfScope(server.scope) === family);
        if (!mine.length) continue;
        writeJson(listOf(w, family), { version: 1, servers: mine, own: [] });
        present(lists)[family] = { file: listOf(w, family), servers: mine, own: [] };
        const copies = mine.filter((server) => server.clients.includes('cursor'));
        if (copies.length) writeJson(cursorFileOf(w, family), { mcpServers: Object.fromEntries(copies.map((server) => [server.name, forCursor(server.cursorEntry ?? server.entry)])) });
    }
    for (const root of Object.values(rootsOf(w))) fs.mkdirSync(root, { recursive: true });
    return inventoryFor(baseOf(w), { pluginServers: [], lists, registrations, roots: usedRoots(rootsOf(w).project, rootsOf(w).global) });
}
export const change = (name: string, scope: string, answers: PickAnswer): Answers => ({ change: { [`mcp:${name}~${scope}`]: answers } });

// The plan of the world's own files, and its apply with the fake claude.
// `errors`: the case expects the plan to hold errors.
export const planReal = (w: World, answers: Answers, { errors = false } = {}): Plan =>
{
    const planned = plan(buildInventory({ project: w.project, env: w.env }), answers, { home: w.home, env: w.env, machine: { docker: true } });
    if (!errors) assert.deepStrictEqual(planned.errors, []);
    return planned;
};
export const applyIn = (w: World, planned: Plan, steps: PlanStep[] = planned.steps) =>
{
    const lines: string[] = [];
    const report = apply({ ...planned, steps }, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: (...parts) => lines.push(parts.join(' ')), fetchFile: false });
    return { report, text: lines.join('\n') };
};

// The user's own server, put into each app's file before a case.
export const USER_ENTRY = { command: 'mine' };
const FAMILIES = ['project', 'global'] as const;
export const listed = (w: World): ListServer[] => FAMILIES.flatMap((family) => readList(listOf(w, family))?.servers ?? []);
export const inCursor = (w: World, family: 'project' | 'global') => { const read = readCursor(cursorFileOf(w, family)); return read.state === 'ok' ? read.servers : {}; };
const NAMES = ['s1', 's2'];
const SCOPES = ['local', 'project', 'user'];
export const registered = (w: World) => NAMES.flatMap((name) => SCOPES.flatMap((scope) => (readRegistration(name, scope, w.project, w.env) ? [`${name}~${scope}`] : [])));
export const cursorHeld = (w: World) => FAMILIES.flatMap((family) => NAMES.filter((name) => Object.hasOwn(inCursor(w, family), name)).map((name) => `${name}~${family}`));

// The list says what the two apps' files hold.
export function assertTrue(w: World, label: string): void
{
    const servers = listed(w);
    for (const server of servers)
    {
        const at = `${label}: ${server.name}~${server.scope} listed for ${server.clients.join('+')}`;
        assert.strictEqual(Boolean(readRegistration(server.name, server.scope, w.project, w.env)), server.clients.includes('claude'), `${at}, Claude Code`);
        if (!server.clients.includes('cursor')) continue;
        assert.deepStrictEqual(inCursor(w, familyOfScope(server.scope))[server.name], forCursor(server.cursorEntry ?? server.entry), `${at}, Cursor's copy`);
    }
    for (const held of cursorHeld(w))
    {
        const [name, family] = held.split('~');
        assert.ok(servers.some((server) => server.name === name && familyOfScope(server.scope) === family && server.clients.includes('cursor')), `${label}: Cursor holds ${held}, the list does not say so`);
    }
    assert.deepStrictEqual(inCursor(w, 'project')['mine'], USER_ENTRY, `${label}: the user's own entry`);
}

// The apps that hold a server under either name.
export const holds = (w: World): boolean => registered(w).length > 0 || cursorHeld(w).length > 0;

// The plan stopped at each of its steps, the world put back as it was before each apply: the list says what the two apps'
// files hold, and with `keeps` the server is still in one of them.
export function stopAtEveryStep(w: World, planned: Plan, label: string, keeps: boolean): void
{
    assert.ok(planned.steps.length > 0, label);
    const saved = `${w.dir}-saved`;
    fs.cpSync(w.dir, saved, { recursive: true });
    const restore = () =>
    {
        fs.rmSync(w.dir, { recursive: true, force: true });
        fs.cpSync(saved, w.dir, { recursive: true });
    };
    const blocker = path.join(w.dir, 'blocker');
    try
    {
        for (let at = 0; at <= planned.steps.length; at += 1)
        {
            restore();
            fs.writeFileSync(blocker, '');
            const steps = planned.steps.slice();
            steps.splice(at, 0, { op: 'ensure-dir', path: path.join(blocker, 'below'), why: 'fails' });
            const { report, text } = applyIn(w, planned, steps);
            assert.ok(report.failed, text);
            assertTrue(w, `${label}, stopped at step ${at + 1}`);
            if (keeps) assert.ok(holds(w), `${label}, stopped at step ${at + 1}: the server is in no app`);
        }
        // and once with the CLI refusing to remove
        if (!planned.steps.some((step) => step.op === 'mcp-remove' || step.op === 'mcp-move')) return;
        restore();
        const { report, text } = applyIn({ ...w, env: { ...w.env, FAKE_CLAUDE_FAIL: 'mcp remove' } }, planned);
        assert.ok(report.failed, text);
        assertTrue(w, `${label}, a failing remove`);
        if (keeps) assert.ok(holds(w), `${label}: the server is in no app`);
    }
    finally { fs.rmSync(saved, { recursive: true, force: true }); }
}
