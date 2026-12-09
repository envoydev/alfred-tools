// sign-in-direct (0.13.0): a keyless OAuth server that 0.5.0-0.12.x set up for Claude Code and Cursor ran mcp-remote in
// front of it, its sign-in kept in the root. mcp-remote signs in as its own OAuth client, and a service that labels a
// write by the client it came through showed that client's name beside the user's. The registration goes back to plain
// http, as configure writes it now: Claude Code signs in on its own (/mcp), and fix's repair tail rewrites the list entry
// and Cursor's copy from it, so Cursor signs in on its own too. A list entry kept for Cursor alone moves through its own
// steps. An inherited one is named with the folder to run update in. The root's sign-in folder is the user's and stays.
import * as common from './common.ts';
import * as roots from '../roots/roots.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import { pathFor } from '../entries/platform.ts';
import { directFormOf, droppedText, signInParts } from '../entries/sign-in.ts';
import { fromHere } from '../inventory/inventory.ts';
import { FILES } from '../core/constants.ts';
import { SCOPES } from '../plan/cursor-steps.ts';
import { inheritedOf } from './paths.ts';
import { RestoreBlocked } from './key-to-launcher.ts';
import { FIX_ID } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { CursorWritePlanStep, ListWriteStep, PlanStep, PlannedServer } from '../plan/types.ts';
import type { Finding, FixCtx } from './types.ts';

// What a finding says: why the label shows, what moves, what is dropped, and where the old sign-in stays.
function foundText(context: FixCtx, entry: ServerEntry, dir: string, what: string): string
{
    const folder = pathFor(context.platform).join(dir, FILES.signIns);
    return `${what}mcp-remote in front of it signs in as its own OAuth client, whose name shows beside yours on what it writes - it moves to plain http, and Claude Code and Cursor each sign in on their own; ${folder}/ holds the old sign-in, unused${droppedText(entry)}`;
}

// A keyless OAuth route of a row this fix covers, for an entry in the shared sign-in form: its parts, else null.
function oldFormOf(context: FixCtx, row: string | null, route: string | null, entry: ServerEntry): ReturnType<typeof signInParts>
{
    const routeDefinition = common.routeOf(context, { rowId: row, route });
    if (!row || !common.fixRowOf(context, FIX_ID.signInDirect).tool.includes(row) || routeDefinition?.keyless !== 'oauth') return null;
    return signInParts(entry);
}

export function signInDirectDetect(context: FixCtx): Finding[]
{
    const registered = common.registrationsOf(context, FIX_ID.signInDirect).flatMap((registration) =>
    {
        const parts = oldFormOf(context, registration.rowId, registration.route, registration.entry);
        return parts ? [common.finding(FIX_ID.signInDirect, registration, foundText(context, registration.entry, parts.dir, ''), { route: registration.route })] : [];
    });
    // a parent folder's .mcp.json: moved where it is written, so the finding names that folder
    const inherited = inheritedOf(context, common.fixRowOf(context, FIX_ID.signInDirect).tool).flatMap((registration) =>
    {
        const parts = oldFormOf(context, registration.rowId, registration.route, registration.entry);
        return parts ? [common.finding(FIX_ID.signInDirect, registration, foundText(context, registration.entry, parts.dir, ''), { route: registration.route, blocked: `run /alfred-tools:update in ${fromHere(context.inventory, registration.from)}` })] : [];
    });
    return [...registered, ...inherited, ...cursorOnlyFindings(context)];
}

// A list entry kept for Cursor alone (client-drift's 'drop' of Claude Code's copy): no registration holds it, so its list
// entry and Cursor's copy are moved by signInDirectCursorSteps.
function cursorOnlyFindings(context: FixCtx): Finding[]
{
    const claudeKeys = new Set(context.inventory.registrations.map((registration) => lists.serverKey(registration)));
    const usable = Object.values(context.inventory.lists ?? {}).flatMap((list) => (list && !list.note && !list.old ? [list] : []));
    return usable.flatMap((list) => list.servers.flatMap((server): Finding[] =>
    {
        const clients = server.clients ?? [];
        if (!clients.includes('cursor') || clients.includes('claude') || claudeKeys.has(lists.serverKey(server))) return [];
        const parts = oldFormOf(context, server.row ?? null, server.route ?? null, server.entry);
        if (!parts) return [];
        const target = { rowId: server.row ?? null, name: server.name, scope: server.scope };
        return [common.finding(FIX_ID.signInDirect, target, foundText(context, server.entry, parts.dir, 'kept for Cursor alone, '), { route: server.route, listOnly: true, list: list.file, family: roots.familyOf(server.scope) })];
    }));
}

// The http form of the registration as read.
export function signInDirectFix(entry: ServerEntry, finding: Finding): ServerEntry
{
    const direct = directFormOf(entry);
    if (!direct) throw new Error(`${finding.name}: no mcp-remote sign-in form any more - nothing written`);
    return direct;
}

// The plan of a list-entry move (a server kept for Cursor alone): the list entry rewritten to plain http, then Cursor's
// copy of that one name from the list. The entry is read from the list as it is now.
export function signInDirectCursorSteps(finding: Finding, context: FixCtx): PlanStep[]
{
    const list = common.fieldOf(finding, 'list');
    const read = lists.readList(list);
    const server = read && !read.state ? read.servers.find((candidate) => candidate.name === finding.name && candidate.scope === finding.scope) : undefined;
    if (!server) throw new Error(`${finding.name}: not in ${list} any more - nothing written`);
    const direct = directFormOf(server.entry);
    if (!direct) throw new Error(`${finding.name}: no mcp-remote sign-in form in ${list} any more - nothing written`);
    const family = common.fieldOf(finding, 'family');
    const place = { platform: context.platform, project: context.inventory.project, home: context.home, env: context.env ?? {} };
    const cursorFile = cursorMcp.fileFor(family, place);
    const why = cursorMcp.refusal(cursorMcp.readCursor(cursorFile));
    if (why) throw new RestoreBlocked(`${finding.name} (${server.scope}): ${cursorFile} ${why} - then run fix again`);
    const reason = `${finding.name} (${server.scope}): no mcp-remote in front of it - plain http, and Cursor signs in on its own`;
    const moved: PlannedServer = { ...server, entry: direct };
    delete moved.cursorEntry;
    const write: ListWriteStep = { op: 'list-write', file: list, family, upserts: [{ server: moved, after: null, cursorFile: null }], drops: [], own: null, why: `${list}: ${reason}` };
    const cursorWrite: CursorWritePlanStep = { op: 'cursor-write', file: cursorFile, family, lists: [{ file: list, scopes: SCOPES[family] }], before: [finding.name], only: [finding.name], skip: [], replace: [], why: `${cursorFile}: ${reason}` };
    return [write, cursorWrite];
}
