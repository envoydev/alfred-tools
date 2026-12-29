// The builders tests/plan-cursor-only.test.ts and tests/apply-cursor-only.test.ts share: a world's roots, its two lists
// and Cursor files with real copies, and the entries the planner itself builds for a server.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { buildInventory } from '../scripts/inventory/inventory.ts';
import { forCursor } from '../scripts/cursor/cursor-mcp.ts';
import { inventoryFor, planOptions, registrationOf, usedRoots } from './plan-helpers.ts';
import { present, world, writeJson } from './helpers.ts';
import type { Inventory, InvRegistration } from '../scripts/inventory/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { Family } from '../scripts/roots/types.ts';
import type { Answers, ListDrop, ListUpsert, ListWriteStep, PickAnswer, Plan, PlanStep } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

export const rootsOf = (w: World): Record<Family, string> => ({ project: path.join(w.project, '.alfred-tools'), global: path.join(w.home, '.alfred-tools') });
export const listOf = (w: World, family: Family): string => path.join(rootsOf(w)[family], 'mcps.json');
export const cursorFileOf = (w: World, family: Family): string => path.join(family === 'global' ? w.home : w.project, '.cursor', 'mcp.json');
export const familyOfScope = (scope: string): Family => (scope === 'user' ? 'global' : 'project');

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
