// atlassian-v2 (0.13.2): an atlassian server on one of Atlassian's v1 endpoints moves to the catalog's v2 URL - in Claude
// Code's entry, the list and Cursor's copy (fix's repair tail), in a list entry kept for Cursor alone (its own steps), and
// named with the folder to run update in where it is inherited. A shared sign-in moves to the current form, since mcp-remote
// registers a new client for a new URL. Each app signs in once more: a saved sign-in belongs to the old URL.
import * as common from './common.ts';
import * as roots from '../roots/roots.ts';
import { currentSignInOf, signInParts } from '../entries/sign-in.ts';
import { fromHere } from '../inventory/inventory.ts';
import { inheritedOf } from './paths.ts';
import { cursorOnlyServers, listEntryMoveSteps } from './list-entry-move.ts';
import { ATLASSIAN_V1, FIX_ID } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { PlanStep } from '../plan/types.ts';
import type { Finding, FixCtx } from './types.ts';

// The v1 URL an entry reaches - plain http, the helper form, or the shared sign-in's argument - else null.
export function v1UrlOf(entry: ServerEntry | null | undefined): string | null
{
    const url = entry?.url ?? signInParts(entry)?.url;
    if (typeof url !== 'string') return null;
    let parsed: URL;
    try { parsed = new URL(url); } catch { return null; }
    return parsed.host === ATLASSIAN_V1.host && parsed.pathname.startsWith(ATLASSIAN_V1.pathPrefix) ? url : null;
}

// The catalog's v2 URL.
function v2UrlOf(context: Pick<FixCtx, 'catalog'>): string
{
    const url = common.routeOf(context, { rowId: ATLASSIAN_V1.row, route: 'remote' })?.url;
    if (!url) throw new Error(`the catalog's ${ATLASSIAN_V1.row} row has no remote URL`);
    return url;
}

// The entry on the v2 URL, else null when it reaches no v1 URL.
function movedOf(entry: ServerEntry, context: FixCtx): ServerEntry | null
{
    if (!v1UrlOf(entry)) return null;
    const url = v2UrlOf(context);
    if (signInParts(entry)) return currentSignInOf(entry, { url, platform: context.platform });
    return { ...entry, url };
}

const textOf = (url: string, target: string, what = ''): string =>
    `${what}it uses Atlassian's v1 endpoint ${url} - v2 is the recommended one, and from 2027-03-01 a v1 connection serves v2's tools, where a client may have to sign in afresh; it moves to ${target} now, and you sign in once more`;

const covered = (row: string | null, route: string | null | undefined): boolean => row === ATLASSIAN_V1.row && route === 'remote';

export function atlassianV2Detect(context: FixCtx): Finding[]
{
    const target = v2UrlOf(context);
    const registered = common.registrationsOf(context, FIX_ID.atlassianV2).flatMap((registration) =>
    {
        const url = covered(registration.rowId, registration.route) ? v1UrlOf(registration.entry) : null;
        return url ? [common.finding(FIX_ID.atlassianV2, registration, textOf(url, target), { route: registration.route })] : [];
    });
    const inherited = inheritedOf(context, [ATLASSIAN_V1.row]).flatMap((registration) =>
    {
        const url = covered(registration.rowId, registration.route) ? v1UrlOf(registration.entry) : null;
        return url ? [common.finding(FIX_ID.atlassianV2, registration, textOf(url, target), { route: registration.route, blocked: `run /alfred-tools:update in ${fromHere(context.inventory, registration.from)}` })] : [];
    });
    const cursorOnly = cursorOnlyServers(context).flatMap(({ server, file }): Finding[] =>
    {
        const url = covered(server.row ?? null, server.route) ? v1UrlOf(server.entry) : null;
        if (!url) return [];
        const found = textOf(url, target, 'kept for Cursor alone, ');
        return [common.finding(FIX_ID.atlassianV2, { rowId: server.row ?? null, name: server.name, scope: server.scope }, found, { route: server.route, listOnly: true, list: file, family: roots.familyOf(server.scope) })];
    });
    return [...registered, ...inherited, ...cursorOnly];
}

export function atlassianV2Fix(entry: ServerEntry, finding: Finding, context: FixCtx): ServerEntry
{
    const moved = movedOf(entry, context);
    if (!moved) throw new Error(`${finding.name}: no v1 endpoint any more - nothing written`);
    return moved;
}

export function atlassianV2CursorSteps(finding: Finding, context: FixCtx): PlanStep[]
{
    return listEntryMoveSteps(finding, context, (entry) => movedOf(entry, context), `Atlassian's v2 endpoint`);
}
