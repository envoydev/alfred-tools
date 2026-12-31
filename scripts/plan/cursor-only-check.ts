// The last check of a plan with a server that ends Cursor only: one planned cursor-write puts it into Cursor's file, else
// the plan is an error - Claude Code's copy would go and no app would have the server.
import { familyOf } from '../entries/locations.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import { keyParts, listFileFor } from './cursor-only-lists.ts';
import type { Inventory } from '../inventory/types.ts';
import type { CursorOnlyChange, CursorWritePlanStep, ListCtx, ListWriteStep, PlanStep } from './types.ts';

// Project and Global in one folder have one list and one Cursor file: a Cursor-only change takes the plan's other
// family's changes with it, and one write cannot hold both.
function sharedFamilies(changes: CursorOnlyChange[], inventory: Inventory, context: ListCtx, steps: PlanStep[]): string[]
{
    const file = listFileFor('project', inventory, context);
    if (!file || file !== listFileFor('global', inventory, context)) return [];
    const writes = [...steps, ...(context.closing ?? [])].filter((step): step is ListWriteStep => step.op === 'list-write');
    // a registration the first list takes in is written as Claude Code holds it, whichever family's write carries it
    const keys = writes.flatMap((write) => [...write.upserts.map((upsert) => lists.serverKey(upsert.server)).filter((key) => !context.imported?.has(key)), ...write.drops.map((drop) => drop.key)]);
    const familyOfKey = (key: string) => familyOf(keyParts(key).scope);
    // a change's own old key is the same server
    const both = changes.some((change) => keys.some((key) => key !== change.key && key !== change.from && familyOfKey(key) !== familyOfKey(change.key)));
    return both ? [`Project and Global share ${file} in this folder, and one plan cannot write both - change one server at a time`] : [];
}

// -> the errors; with none, each covering write is told the names it must write
export function cursorOnlyCheck(inventory: Inventory, context: ListCtx, steps: PlanStep[], writes: CursorWritePlanStep[]): string[]
{
    const changes = (context.cursorOnlyChanges ?? []).filter((change) => change.server);
    if (!changes.length) return [];
    const shared = sharedFamilies(changes, inventory, context, steps);
    if (shared.length) return shared;
    const errors: string[] = [];
    for (const change of changes)
    {
        const { name, scope } = keyParts(change.key);
        const family = familyOf(scope);
        const file = cursorMcp.fileFor(family, context);
        const listFile = listFileFor(family, inventory, context);
        const write = writes.find((step) => step.file === file && (step.lists ?? []).some((source) => source.file === listFile && source.scopes.includes(scope)));
        if (!write) errors.push(`${name}: no step of this plan writes it to ${file}, so it would be in no app - nothing is planned`);
        // a skipped name keeps what the file holds: a copy it lacks or one edited by hand (cursor-steps.ts heldCopies)
        else if (write.skip?.includes(name)) errors.push(`${name}: Cursor's copy of '${name}' in ${file} is missing or was edited by hand, so it would not be written - run /alfred-tools:fix here and answer Restore for it, then run this again`);
        else write.mustWrite = [...(write.mustWrite ?? []), name];
    }
    return errors;
}
