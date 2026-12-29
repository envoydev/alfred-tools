// A list entry kept for Cursor alone (client-drift's 'drop' of Claude Code's copy, or an install for Cursor only) has no
// registration for fix's repair tail to follow, so an upgrade row moves it through these steps: the list entry's forms
// rewritten, then Cursor's copy of that one name from the list, and each workspace member's copy with it. The entry is read
// from the list as it is now. The list keeps its old entry when Cursor's file was not written.
import * as common from './common.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import { SCOPES } from '../plan/cursor-steps.ts';
import { memberStepsOf } from '../plan/member-steps.ts';
import { RestoreBlocked } from './key-to-launcher.ts';
import { movedServer } from './moved-forms.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Family } from '../roots/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { CursorWritePlanStep, ListWriteStep, PlanStep } from '../plan/types.ts';
import type { EntryMove, Finding, FixCtx, MovedServer } from './types.ts';

// `move` gives a form's new shape, null when it needs no move; `reason` says why, after the name. `runs` is the entry
// Cursor runs after the steps.
export const listEntryMoveSteps = (finding: Finding, context: FixCtx, move: EntryMove, reason: string, notes: string[]): { steps: PlanStep[]; runs: ServerEntry } =>
    listEntrySteps(finding, context, (server) => movedServer(server, move), reason, notes);

// The same steps for a change of the whole server: `change` gives it as it should be, null when it needs none.
// Its `normalizeCopy` says which members' copies are this plugin's own older form of it, and so no hand edit.
export function listEntrySteps(finding: Finding, context: FixCtx, change: (server: ListServer) => MovedServer | null, reason: string, notes: string[]): { steps: PlanStep[]; runs: ServerEntry }
{
    const list = common.fieldOf(finding, 'list');
    const read = lists.readList(list);
    const server = read && !read.state ? read.servers.find((candidate) => candidate.name === finding.name && candidate.scope === finding.scope) : undefined;
    if (!server) throw new Error(`${finding.name}: not in ${list} any more - nothing written`);
    const moved = change(server);
    if (!moved) throw new Error(`${finding.name}: ${list} no longer holds the form ${finding.id} moves - nothing written`);
    const family: Family = common.fieldOf(finding, 'family') === 'global' ? 'global' : 'project';
    const place = { platform: context.platform, project: context.inventory.project, home: context.home, env: context.env ?? {} };
    const cursorFile = cursorMcp.fileFor(family, place);
    const why = cursorMcp.refusal(cursorMcp.readCursor(cursorFile));
    if (why) throw new RestoreBlocked(`${finding.name} (${server.scope}): ${cursorFile} ${why} - then run fix again`);
    const said = `${finding.name} (${server.scope}): ${reason}`;
    const write: ListWriteStep = { op: 'list-write', file: list, family, upserts: [{ server: moved.server, after: null, cursorFile, was: server }], drops: [], own: null, why: `${list}: ${said}` };
    const cursorWrite: CursorWritePlanStep = { op: 'cursor-write', file: cursorFile, family, lists: [{ file: list, scopes: SCOPES[family] }], before: [finding.name], only: [finding.name], skip: [], replace: [], why: `${cursorFile}: ${said}` };
    const members = memberStepsOf({ inventory: context.inventory, env: context.env ?? {}, catalog: context.catalog }, { name: server.name, scope: server.scope, family, list }, write, moved.normalizeCopy);
    notes.push(...members.notes);
    return { steps: [write, cursorWrite, ...members.steps], runs: moved.runs };
}
