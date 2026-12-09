// A list entry kept for Cursor alone (client-drift's 'drop' of Claude Code's copy) has no registration for fix's repair
// tail to follow, so an upgrade row moves it through these steps: the list entry rewritten, then Cursor's copy of that one
// name from the list. The entry is read from the list as it is now.
import * as common from './common.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import { SCOPES } from '../plan/cursor-steps.ts';
import { RestoreBlocked } from './key-to-launcher.ts';
import type { ServerEntry } from '../core/types.ts';
import type { CursorWritePlanStep, ListWriteStep, PlanStep, PlannedServer } from '../plan/types.ts';
import type { Finding, FixCtx } from './types.ts';

// `move` gives the entry's new form, null when the entry no longer needs the move; `reason` says why, after the name.
export function listEntryMoveSteps(finding: Finding, context: FixCtx, move: (entry: ServerEntry) => ServerEntry | null, reason: string): PlanStep[]
{
    const list = common.fieldOf(finding, 'list');
    const read = lists.readList(list);
    const server = read && !read.state ? read.servers.find((candidate) => candidate.name === finding.name && candidate.scope === finding.scope) : undefined;
    if (!server) throw new Error(`${finding.name}: not in ${list} any more - nothing written`);
    const entry = move(server.entry);
    if (!entry) throw new Error(`${finding.name}: ${list} no longer holds the form ${finding.id} moves - nothing written`);
    const family = common.fieldOf(finding, 'family');
    const place = { platform: context.platform, project: context.inventory.project, home: context.home, env: context.env ?? {} };
    const cursorFile = cursorMcp.fileFor(family, place);
    const why = cursorMcp.refusal(cursorMcp.readCursor(cursorFile));
    if (why) throw new RestoreBlocked(`${finding.name} (${server.scope}): ${cursorFile} ${why} - then run fix again`);
    const said = `${finding.name} (${server.scope}): ${reason}`;
    const moved: PlannedServer = { ...server, entry };
    delete moved.cursorEntry;
    const write: ListWriteStep = { op: 'list-write', file: list, family, upserts: [{ server: moved, after: null, cursorFile: null }], drops: [], own: null, why: `${list}: ${said}` };
    const cursorWrite: CursorWritePlanStep = { op: 'cursor-write', file: cursorFile, family, lists: [{ file: list, scopes: SCOPES[family] }], before: [finding.name], only: [finding.name], skip: [], replace: [], why: `${cursorFile}: ${said}` };
    return [write, cursorWrite];
}

// The list entries kept for Cursor alone, in every list fix can use, with the list's file.
export function cursorOnlyServers(context: FixCtx): { server: PlannedServer; file: string }[]
{
    const claudeKeys = new Set(context.inventory.registrations.map((registration) => lists.serverKey(registration)));
    const usable = Object.values(context.inventory.lists ?? {}).flatMap((list) => (list && !list.note && !list.old ? [list] : []));
    return usable.flatMap((list) => list.servers.flatMap((server) =>
    {
        const clients = server.clients ?? [];
        return clients.includes('cursor') && !clients.includes('claude') && !claudeKeys.has(lists.serverKey(server)) ? [{ server, file: list.file }] : [];
    }));
}
