// The workspace members' Cursor writes for one listed server rewritten outside a plan: update's pin move and member sync,
// and fix's move of a server kept for Cursor alone.
import * as account from '../core/account.ts';
import { readCursor } from '../cursor/cursor-mcp.ts';
import { afterWrite, memberSteps, settleOf, workspaceRecordOf } from './cursor-steps.ts';
import type { Env } from '../core/types.ts';
import type { Catalog } from '../catalog/types.ts';
import type { Inventory } from '../inventory/types.ts';
import type { Family } from '../roots/types.ts';
import type { CursorWritePlanStep, ListWriteStep } from './types.ts';

// The cursor-write steps of the workspace members below the project, for a project-scope server: the same steps a plan builds
// when the project's scope changes for Cursor (cursor-steps.ts memberSteps), from the lists as they stand before `write`.
// A member is written only when its Cursor file is there and already holds the server, as the root's own copy must (the
// offer's rule, update/offers-pins.ts): a file removed by hand is not made again. Each step changes this server alone.
// `readBack` is the member files that now hold the list's copy of it: those whose copy comes from that list, and was not
// left as changed by hand.
export function memberStepsOf(source: { inventory: Inventory; env: Env; catalog: Catalog }, server: { name: string; scope: string; family: Family; list: string }, write: ListWriteStep): { steps: CursorWritePlanStep[]; notes: string[]; readBack: string[] }
{
    const { inventory, env, catalog } = source;
    const out = { steps: [], notes: [], errors: [] };
    const record = server.family === 'project' && server.scope === 'project' ? workspaceRecordOf(inventory, { project: inventory.project, env }) : null;
    const familyList = inventory.lists ? inventory.lists[server.family] : null;
    if (!record || !record.root || !familyList) return { steps: [], notes: [], readBack: [] };
    const listContext = { platform: inventory.os, project: inventory.project, home: account.homeDir(env), env, catalog, uses: [] };
    const beforeServers = familyList.servers || [];
    const built = memberSteps(inventory, listContext, out, { record, target: server.list, listFile: familyList.file, beforeServers, afterServers: afterWrite(beforeServers, write), upserts: write.upserts, family: server.family, settle: settleOf(out, {}) });
    const holdsServer = (file: string): boolean => { const read = readCursor(file); return read.state === 'ok' && Object.hasOwn(read.servers, server.name); };
    const written = built.steps.filter((step) => holdsServer(step.file)).map((step) => ({ ...step, only: [server.name] }));
    const readBack = written.filter((step) => !(step.skip || []).includes(server.name) && built.managed.get(step.file)?.get(server.name)?.list === server.list).map((step) => step.file);
    return { steps: written, notes: [...out.notes, ...out.errors], readBack };
}
