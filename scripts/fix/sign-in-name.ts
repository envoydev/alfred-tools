// sign-in-name (0.13.1): one sign-in for both apps, under a client name of ours (ruling 14). mcp-remote registers its
// OAuth client as 'MCP CLI Proxy' unless told otherwise, and a service that labels a write by the client it came through
// showed that name beside the user's. Two old forms move to the named shared sign-in:
// - the shared form of 0.5.0-0.12.x, unnamed, its sign-in in the root itself: mcp-remote reuses the client it saved there
//   whatever the flag says, so the named form signs in afresh in <root>/oauth/;
// - the plain http entry 0.13.0 wrote for a keyless OAuth server listed for both apps, which each app signed in to alone.
// fix's repair tail rewrites the list entry and Cursor's copy from the registration; a list entry kept for Cursor alone
// moves through signInNameCursorSteps, and an inherited one is named with the folder to run update in. The old sign-in
// folder is the user's and stays.
import * as common from './common.ts';
import * as roots from '../roots/roots.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import { pathFor } from '../entries/platform.ts';
import { isNamedSignIn, namedSignInOf, signInFormOf, signInHomeOf, signInParts } from '../entries/sign-in.ts';
import { SIGN_IN_CLIENT } from '../entries/constants.ts';
import { fromHere } from '../inventory/inventory.ts';
import { FILES } from '../core/constants.ts';
import { inheritedOf } from './paths.ts';
import { cursorOnlyServers, listEntryMoveSteps } from './list-entry-move.ts';
import { FIX_ID } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { PlanStep } from '../plan/types.ts';
import type { Finding, FixCtx } from './types.ts';

const WHY = `mcp-remote names its OAuth client 'MCP CLI Proxy' unless told otherwise, and a service shows that name beside yours on what it writes`;

// Whether a row and route this fix covers is a keyless OAuth one.
function coveredOAuth(context: FixCtx, row: string | null, route: string | null): boolean
{
    const routeDefinition = common.routeOf(context, { rowId: row, route });
    return Boolean(row && route === 'remote' && common.fixRowOf(context, FIX_ID.signInName).tool.includes(row) && routeDefinition?.keyless === 'oauth');
}

// An unnamed shared sign-in entry: its found text, else null.
function unnamedText(context: FixCtx, row: string | null, route: string | null, entry: ServerEntry, what = ''): string | null
{
    const parts = signInParts(entry);
    if (!coveredOAuth(context, row, route) || !parts || isNamedSignIn(entry)) return null;
    const pathApi = pathFor(context.platform);
    return `${what}${WHY} - it registers as '${SIGN_IN_CLIENT.name}' now, from a new sign-in in ${pathApi.join(signInHomeOf(parts.dir, context.platform), FILES.signIns)}/ (sign in once more); ${pathApi.join(parts.dir, FILES.signIns)}/ holds the old sign-in, unused`;
}

export function signInNameDetect(context: FixCtx): Finding[]
{
    const named = common.registrationsOf(context, FIX_ID.signInName).flatMap((registration) =>
    {
        const found = unnamedText(context, registration.rowId, registration.route, registration.entry);
        return found ? [common.finding(FIX_ID.signInName, registration, found, { route: registration.route })] : [];
    });
    const inherited = inheritedOf(context, common.fixRowOf(context, FIX_ID.signInName).tool).flatMap((registration) =>
    {
        const found = unnamedText(context, registration.rowId, registration.route, registration.entry);
        return found ? [common.finding(FIX_ID.signInName, registration, found, { route: registration.route, blocked: `run /alfred-tools:update in ${fromHere(context.inventory, registration.from)}` })] : [];
    });
    return [...named, ...inherited, ...httpFindings(context), ...cursorOnlyFindings(context)];
}

// 0.13.0's plain http entry for a keyless OAuth server the list sets up for both apps: back on the shared sign-in, in the
// family's root, where git would not commit the sign-in folder.
function httpFindings(context: FixCtx): Finding[]
{
    const resolved = common.rootsOf(context);
    return common.registrationsOf(context, FIX_ID.signInName).flatMap((registration): Finding[] =>
    {
        const entry = registration.entry;
        if (!coveredOAuth(context, registration.rowId, registration.route) || entry.type !== 'http' || !entry.url || entry.headersHelper || entry.headers) return [];
        const family = roots.familyOf(registration.scope);
        const list = context.inventory.lists?.[family];
        const listed = list && !list.note && !list.old ? list.servers.find((server) => lists.serverKey(server) === lists.serverKey(registration)) : undefined;
        if (!listed?.clients?.includes('cursor') || !listed.clients.includes('claude')) return [];
        const root = resolved[family];
        if (!root) return [];
        const pathApi = pathFor(context.platform);
        const folder = pathApi.join(signInHomeOf(root, context.platform), FILES.signIns);
        const found = `each app signs in to it on its own - it moves to one sign-in for Claude Code and Cursor in ${folder}/, its client named '${SIGN_IN_CLIENT.name}' (sign in once more)`;
        const unignored = roots.gitIgnores(pathApi.join(folder, roots.SIGN_IN_PROBE)) === false;
        return [common.finding(FIX_ID.signInName, registration, found, { route: registration.route, path: root, ...(unignored ? { blocked: `git would commit ${folder}/ - run /alfred-tools:fix (root-ignore) first` } : {}) })];
    });
}

// A list entry kept for Cursor alone: no registration holds it, so its list entry and Cursor's copy are moved by
// signInNameCursorSteps.
function cursorOnlyFindings(context: FixCtx): Finding[]
{
    return cursorOnlyServers(context).flatMap(({ server, file }): Finding[] =>
    {
        const found = server.entry ? unnamedText(context, server.row ?? null, server.route ?? null, server.entry, 'kept for Cursor alone, ') : null;
        if (!found) return [];
        const target = { rowId: server.row ?? null, name: server.name, scope: server.scope };
        return [common.finding(FIX_ID.signInName, target, found, { route: server.route, listOnly: true, list: file, family: roots.familyOf(server.scope) })];
    });
}

// The registration in the named shared form: an unnamed one keeps its pin and launch; an http one is built in the root.
export function signInNameFix(entry: ServerEntry, finding: Finding, context: FixCtx): ServerEntry
{
    const named = namedSignInOf(entry, { platform: context.platform });
    if (named) return named;
    if (entry.type !== 'http' || !entry.url) throw new Error(`${finding.name}: neither a sign-in form nor plain http any more - nothing written`);
    const formed = signInFormOf(entry.url, common.fieldOf(finding, 'path'), context.catalog, { platform: context.platform });
    return Object.hasOwn(entry, 'alwaysLoad') ? { ...formed, alwaysLoad: entry['alwaysLoad'] } : formed;
}

// The plan of a list-entry move (a server kept for Cursor alone), to the named form.
export function signInNameCursorSteps(finding: Finding, context: FixCtx): PlanStep[]
{
    const move = (entry: ServerEntry) => (isNamedSignIn(entry) ? null : namedSignInOf(entry, { platform: context.platform }));
    return listEntryMoveSteps(finding, context, move, `its sign-in registers as '${SIGN_IN_CLIENT.name}'`);
}
