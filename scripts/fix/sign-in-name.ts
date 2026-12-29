// sign-in-name (0.13.1, no name since 0.13.3): one sign-in for both apps, its client registered with no app name (ruling
// 15; 'Claude Code' in 0.13.1-0.13.2, ruling 14), except GitLab ('Claude Code') and Atlassian, whose servers refuse an empty
// one: Atlassian's starts through the bridge (0.13.6, bridge 8) and registers under the name the user writes in .mcps-secrets
// as ATLASSIAN_CLIENT_NAME, so no name sits in a registration. mcp-remote registers its OAuth client as 'MCP CLI Proxy'
// unless told otherwise, and a service that labels a write by the client it came through showed that name beside the
// user's. Three old forms move to the current shared sign-in:
// - the shared form of 0.5.0-0.12.x, its sign-in in the root itself, and 0.13.1-0.13.2's, named 'Claude Code' in
//   <root>/oauth/: mcp-remote reuses the client it saved whatever the flag says, so the current form signs in afresh in
//   <root>/sign-in/; an Atlassian entry with its client inline moves to the bridge form;
// - the plain http entry 0.13.0 wrote for a keyless OAuth server listed for both apps, which each app signed in to alone.
// An Atlassian move waits for the name: with no value for the key the finding is blocked (a working entry keeps working
// until the name is there), and a one-time finding writes the key's empty line for the user to fill. fix's repair tail
// rewrites the list entry and Cursor's copy from the registration; a list entry kept for Cursor alone moves through
// signInNameCursorSteps, and an inherited one is named with the folder to run update in. The old sign-in folder is the
// user's and stays.
import * as common from './common.ts';
import * as roots from '../roots/roots.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import * as keys from '../keys/keys.ts';
import { pathFor } from '../entries/platform.ts';
import { isCurrentSignIn, currentSignInOf, signInFormOf, signInHomeOf, signInLabelOf, signInParts, signInRootOf } from '../entries/sign-in.ts';
import { needsUserName } from '../entries/client-name.ts';
import { clientNameParts } from '../entries/launcher.ts';
import { CLIENT_NAME } from '../entries/constants.ts';
import { fromHere } from '../inventory/inventory.ts';
import { FILES } from '../core/constants.ts';
import { useRoots, fileSteps } from '../plan/root-files.ts';
import { inheritedOf } from './paths.ts';
import { cursorOnlyServers } from '../inventory/cursor-only.ts';
import { listEntryMoveSteps } from './list-entry-move.ts';
import { namePlaceOf } from './atlassian-name.ts';
import * as ready from '../roots/name-ready.ts';
import { FIX_ID, NAME_LINE_NEXT, NAME_MODE, NAME_MODE_ORDER } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { PlanStep } from '../plan/types.ts';
import type { Finding, FixCtx, NamePlace, NameWanting } from './types.ts';

const WHY = `its sign-in registers an app name ('MCP CLI Proxy', or 'Claude Code' in 0.13.1-0.13.2), none or a name written in the registration, and a service shows an app name beside yours on what it writes, while Atlassian's v2 server refuses none`;

// Whether a row and route this fix covers is a keyless OAuth one.
function coveredOAuth(context: FixCtx, row: string | null, route: string | null): boolean
{
    const routeDefinition = common.routeOf(context, { rowId: row, route });
    return Boolean(row && route === 'remote' && common.fixRowOf(context, FIX_ID.signInName).tool.includes(row) && routeDefinition?.keyless === 'oauth');
}

// A shared sign-in entry in an older form: its found text, else null.
function olderText(context: FixCtx, row: string | null, route: string | null, entry: ServerEntry, what = ''): string | null
{
    const parts = signInParts(entry);
    if (!coveredOAuth(context, row, route) || !parts || isCurrentSignIn(entry)) return null;
    const pathApi = pathFor(context.platform);
    return `${what}${WHY} - it registers ${signInLabelOf(parts.url)} now, from a new sign-in in ${pathApi.join(signInHomeOf(signInRootOf(parts.dir), context.platform), FILES.signIns)}/ (sign in once more); ${pathApi.join(parts.dir, FILES.signIns)}/ holds the old sign-in, unused`;
}

// The block field of a finding for an Atlassian sign-in: the reason its move waits, none where it may go.
const blockOf = (place: NamePlace | null): { blocked?: string } => (place?.blocked ? { blocked: place.blocked } : {});

// Every installed atlassian, whatever its route and form, is a place the name line belongs: a Claude Code registration that
// matches the catalog's row, and a list entry kept for Cursor alone. An inherited registration is the parent folder's, whose own
// update writes the line; a server that matches no row is the user's.
function installedNameTargets(context: FixCtx, wanting: NameWanting[]): void
{
    const add = (target: NameWanting['target'], route: string | null | undefined, entry: ServerEntry | null | undefined, scope: string): void =>
    {
        const place = namePlaceOf(context, scope, null);
        // a sign-in form reads the name (the bridge at each start, an older one once it moves), so it may make the root as the moves
        // do; a plain or keyed entry does not read it today, so no root folder is made just to hold the line
        if (signInParts(entry)) wanting.push({ target, route, place, mode: isCurrentSignIn(entry) ? NAME_MODE.bridge : NAME_MODE.move });
        else if (place.root !== null && ready.rootExists(place.root)) wanting.push({ target, route, place, mode: NAME_MODE.plain });
    };
    for (const registration of common.registrationsOf(context, FIX_ID.signInName))
        if (registration.rowId === CLIENT_NAME.row) add(registration, registration.route, registration.entry, registration.scope);
    for (const { server } of cursorOnlyServers(context.inventory))
        if (server.row === CLIENT_NAME.row) add({ rowId: server.row, name: server.name, scope: server.scope }, server.route, server.entry, server.scope);
}

// Whether a finding only writes the name line into a key file: it changes no registration, so no session restarts for it.
export const writesNameLineOnly = (finding: Finding): boolean => finding.id === FIX_ID.signInName && finding.keyName !== undefined;

// A line that gives the user the key to fill: one finding per .mcps-secrets file whose chain holds no ATLASSIAN_CLIENT_NAME
// line at all, applied through signInNameCursorSteps as an ensure-key-name step. A finding whose chain reads a file another
// finding writes is left out (a local-scope server's chain reads the global root's file too). Where git would commit the file
// it waits, as the moves do: the plan would write no name there, and the user is not sent to write in it.
function keyLineFindings(wanting: NameWanting[]): Finding[]
{
    const byFile = new Map<string, NameWanting>();
    for (const item of wanting)
    {
        const file = item.place.files[0];
        if (file === undefined || item.place.root === null || item.place.files.some((candidate) => keys.namesIn(candidate).includes(CLIENT_NAME.keyName))) continue;
        const have = byFile.get(file);
        if (!have || NAME_MODE_ORDER.indexOf(item.mode) < NAME_MODE_ORDER.indexOf(have.mode)) byFile.set(file, item);
    }
    return [...byFile].flatMap(([file, { target, route, place, mode }]): Finding[] =>
    {
        if (place.files.slice(1).some((candidate) => byFile.has(candidate))) return [];
        const found = `its sign-in name line ${CLIENT_NAME.keyName} is not in ${file} - an empty line is written there; ${NAME_LINE_NEXT[mode]}`;
        return [common.finding(FIX_ID.signInName, target, found, { route, listOnly: true, app: CLIENT_NAME.keyName, keyName: CLIENT_NAME.keyName, file, family: roots.familyOf(target.scope), ...(place.ignore ? { blocked: place.ignore } : {}) })];
    });
}

export function signInNameDetect(context: FixCtx): Finding[]
{
    const resolved = common.rootsOf(context);
    const wanting: NameWanting[] = [];
    const older = common.registrationsOf(context, FIX_ID.signInName).flatMap((registration) =>
    {
        const found = olderText(context, registration.rowId, registration.route, registration.entry);
        const parts = signInParts(registration.entry);
        if (!found || !parts) return [];
        const place = needsUserName(parts.url) ? namePlaceOf(context, registration.scope, signInRootOf(parts.dir)) : null;
        if (place) wanting.push({ target: registration, route: registration.route, place, mode: NAME_MODE.move });
        return [common.finding(FIX_ID.signInName, registration, found, { route: registration.route, roots: resolved, ...blockOf(place) })];
    });
    const inherited = inheritedOf(context, common.fixRowOf(context, FIX_ID.signInName).tool).flatMap((registration) =>
    {
        const found = olderText(context, registration.rowId, registration.route, registration.entry);
        return found ? [common.finding(FIX_ID.signInName, registration, found, { route: registration.route, blocked: `run /alfred-tools:update in ${fromHere(context.inventory, registration.from)}` })] : [];
    });
    const http = httpFindings(context, wanting);
    const cursorOnly = cursorOnlyFindings(context, wanting);
    installedNameTargets(context, wanting);
    return [...older, ...inherited, ...http, ...cursorOnly, ...keyLineFindings(wanting)];
}

// 0.13.0's plain http entry for a keyless OAuth server the list sets up for both apps: back on the shared sign-in, in the
// family's root, where git would not commit the sign-in folder.
function httpFindings(context: FixCtx, wanting: NameWanting[]): Finding[]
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
        const found = `each app signs in to it on its own - it moves to one sign-in for Claude Code and Cursor in ${folder}/, its client registered ${signInLabelOf(entry.url)} (sign in once more)`;
        const unignored = roots.gitIgnores(pathApi.join(folder, roots.SIGN_IN_PROBE)) === false;
        const place = needsUserName(entry.url) ? namePlaceOf(context, registration.scope, null) : null;
        if (place) wanting.push({ target: registration, route: registration.route, place, mode: NAME_MODE.move });
        const blocked = unignored ? { blocked: `git would commit ${folder}/ - run /alfred-tools:fix (root-ignore) first` } : blockOf(place);
        return [common.finding(FIX_ID.signInName, registration, found, { route: registration.route, path: root, roots: resolved, ...blocked })];
    });
}

// A list entry kept for Cursor alone: no registration holds it, so its list entry and Cursor's copy are moved by
// signInNameCursorSteps.
function cursorOnlyFindings(context: FixCtx, wanting: NameWanting[]): Finding[]
{
    return cursorOnlyServers(context.inventory).flatMap(({ server, file }): Finding[] =>
    {
        const found = server.entry ? olderText(context, server.row ?? null, server.route ?? null, server.entry, 'kept for Cursor alone, ') : null;
        const parts = signInParts(server.entry ?? null);
        if (!found || !parts) return [];
        const target = { rowId: server.row ?? null, name: server.name, scope: server.scope };
        const place = needsUserName(parts.url) ? namePlaceOf(context, server.scope, signInRootOf(parts.dir)) : null;
        if (place) wanting.push({ target, route: server.route, place, mode: NAME_MODE.move });
        return [common.finding(FIX_ID.signInName, target, found, { route: server.route, listOnly: true, list: file, family: roots.familyOf(server.scope), ...blockOf(place) })];
    });
}

// The global root an Atlassian sign-in's bridge also reads its name from: at local scope only.
export const globalRootOf = (context: FixCtx, scope: string | null): string | null => (scope === 'local' ? common.rootsOf(context).global ?? null : null);

// The registration in the current shared form: an unnamed one keeps its pin and launch; an http one is built in the root.
export function signInNameFix(entry: ServerEntry, finding: Finding, context: FixCtx): ServerEntry
{
    const globalRoot = globalRootOf(context, finding.scope);
    const named = currentSignInOf(entry, { platform: context.platform, globalRoot });
    if (named) return named;
    if (entry.type !== 'http' || !entry.url) throw new Error(`${finding.name}: neither a sign-in form nor plain http any more - nothing written`);
    const formed = signInFormOf(entry.url, common.fieldOf(finding, 'path'), context.catalog, { platform: context.platform, globalRoot });
    return Object.hasOwn(entry, 'alwaysLoad') ? { ...formed, alwaysLoad: entry['alwaysLoad'] } : formed;
}

// What a registration that moved onto the bridge's client-name form needs in its root: the bridge and its helper, and the
// key's name (names only). null when the entry did not move onto it.
export function bridgeUsesOf(before: ServerEntry, after: ServerEntry, platform: string): { keyFile: string; keyName: string } | null
{
    const parts = clientNameParts(after);
    if (!parts || clientNameParts(before)) return null;
    return { keyFile: pathFor(platform).join(pathFor(platform).dirname(parts.path), FILES.secrets), keyName: parts.keyName };
}

// The file steps a list entry's move needs in its root: the bridge and the helper when the entry moves onto the bridge's form,
// and the key's name line - or, for `keyLine`, the name line alone.
function rootSteps(context: FixCtx, scope: string, uses: { bridge: boolean; keyFile: string }, notes: string[]): { before: PlanStep[]; after: PlanStep[] }
{
    const fileContext = { platform: context.platform, project: context.inventory.project, home: context.home, roots: common.rootsOf(context), uses: [] };
    useRoots(fileContext, scope, { helper: uses.bridge, bridge: uses.bridge, keyFile: uses.keyFile, keyName: CLIENT_NAME.keyName, data: null });
    return fileSteps(context.inventory, fileContext, { notes });
}

// A list entry's move, with the files a move onto the bridge form needs in its root - the bridge, its helper and the key's name line -
// written before it. `move` gives the entry's new form, null where it needs none.
export function bridgedMoveSteps(finding: Finding, context: FixCtx, move: (entry: ServerEntry) => ServerEntry | null, reason: string, notes: string[]): PlanStep[]
{
    let moved: ServerEntry | null = null;
    const steps = listEntryMoveSteps(finding, context, (entry) => { moved = move(entry); return moved; }, reason);
    const uses = moved === null ? null : bridgeUsesOf({ command: '' }, moved, context.platform);
    if (!uses) return steps;
    const files = rootSteps(context, common.fieldOf(finding, 'scope'), { bridge: true, keyFile: uses.keyFile }, notes);
    return [...files.before, ...steps, ...files.after];
}

// The plan of a list-entry move (a server kept for Cursor alone), to the current form, or of a key line: the key's empty line
// in .mcps-secrets for the user to fill.
export function signInNameCursorSteps(finding: Finding, context: FixCtx, _input: Record<string, string> = {}, notes: string[] = []): PlanStep[]
{
    if (finding.keyName !== undefined) return rootSteps(context, common.fieldOf(finding, 'family') === 'global' ? 'user' : 'local', { bridge: false, keyFile: common.fieldOf(finding, 'file') }, notes).before;
    const globalRoot = globalRootOf(context, finding.scope);
    const move = (entry: ServerEntry) => (isCurrentSignIn(entry) ? null : currentSignInOf(entry, { platform: context.platform, globalRoot }));
    return bridgedMoveSteps(finding, context, move, 'its sign-in registers under its current client name', notes);
}
