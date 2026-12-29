// project-moved (0.13.10): the user renamed the project folder. Entries hold absolute paths, so the list, Claude Code's
// registrations and Cursor's files still name the old one. Each is changed in place, from what it holds: the old folder's
// path becomes the new one and nothing else changes, so a hand edit or a secret stays in the one copy that has it. Where
// the old folder may be a project of its own, nothing is re-pointed and every finding that names it is held.
import fs from 'node:fs';
import path from 'node:path';
import * as roots from '../roots/roots.ts';
import * as account from '../core/account.ts';
import * as kept from '../core/kept.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import * as mcpOrder from '../mcps-list/mcp-order.ts';
import * as serenaConfig from '../apply/serena-config.ts';
import { trackedState } from '../apply/git-tracked.ts';
import { MCP_JSON } from '../core/constants.ts';
import { deepEqual } from '../core/json-file.ts';
import { pathFor, slashes } from '../entries/platform.ts';
import { cursorOnlyRuns } from '../inventory/cursor-only.ts';
import { CURSOR_APP } from '../cursor/constants.ts';
import { movedFileSteps } from './moved-files.ts';
import { comparable, isUnder, mentionsInText, pathParts, pathValues, relocateEntry } from './moved-paths.ts';
import { hasList, holdsUserFiles, leftFolders, machineOfMove, mentionsOf, movesOf, readPlaces, realOf, relativeRoots, serverEntries } from './moved-places.ts';
import { FIX_ID, LEFT_OVER_FILES, NAMED_LEFT_FILES, NAME_GOES_ON, NOT_CONNECTED_NOTE, PLUGIN_PATH, PROJECT_FOLDERS_TAIL } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { InvRegistration } from '../inventory/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { ListWriteStep, PlanStep } from '../plan/types.ts';
import type { CursorPlaceRead, Finding, FixCtx, LeftFolder, MovedChanges, MovedPlaces, ProjectMove } from './types.ts';

export { projectMoves } from './moved-places.ts';
export { relocateEntry } from './moved-paths.ts';

const relocateAll = (context: FixCtx, entry: ServerEntry, moves: ProjectMove[]): ServerEntry =>
    moves.reduce((moved, move) => relocateEntry(moved, move, machineOfMove(context)), entry);
const stale = (context: FixCtx, entry: ServerEntry, moves: ProjectMove[]): boolean => !deepEqual(relocateAll(context, entry, moves), entry);

// The Local servers Claude Code still holds under the old project: it keys a project by its git root, so the old key is the
// old folder without this project's path below its own git root.
function oldLocals(context: FixCtx, moves: ProjectMove[]): [string, ServerEntry][]
{
    const pathApi = pathFor(context.platform);
    const project = context.inventory.project;
    const below = pathApi.relative(account.localRoot(project), project);
    const { projects } = account.readAccount(context.env, project, context.platform);
    return moves.flatMap((move) =>
    {
        const folder = below && move.from.endsWith(`${pathApi.sep}${below}`) ? move.from.slice(0, -(below.length + 1)) : move.from;
        return Object.entries(account.projectEntry(projects, realOf(folder), context.platform)?.mcpServers ?? {});
    });
}

function changesOf(context: FixCtx, places: MovedPlaces, moves: ProjectMove[]): MovedChanges
{
    const relocate = (entry: ServerEntry) => relocateAll(context, entry, moves);
    const listServers = places.list?.servers ?? [];
    const servers = listServers.filter((server) => serverEntries(server).some((entry) => stale(context, entry, moves)))
        .map((server) => ({ server, next: { ...server, entry: relocate(server.entry), ...(server.cursorEntry ? { cursorEntry: relocate(server.cursorEntry) } : {}) } }));
    const replaces = places.registrations.filter((registration) => stale(context, registration.entry, moves)).map((registration) => ({ registration, entry: relocate(registration.entry) }));

    // a Local server Claude Code holds under the old folder alone is added here when it is the list's: any other one, a
    // copy changed by hand, is left to client-drift
    const old = servers.length ? oldLocals(context, moves) : [];
    const masked = (entry: ServerEntry, server: ListServer) => kept.maskCredentials(entry, server.row ? context.catalog.byId.get(server.row) : null);
    const has = (name: string) => context.inventory.registrations.some((registration) => registration.name === name && registration.scope === 'local');
    const adds = listServers.filter((server) => server.scope === 'local' && server.clients.includes('claude') && !has(server.name)).flatMap((server) =>
    {
        const held = old.find(([name]) => name === server.name)?.[1];
        const entry = held ? relocate(held) : undefined;
        return entry && deepEqual(masked(entry, server), masked(relocate(server.entry), server)) ? [{ server, entry }] : [];
    });

    // an entry counted without a list follows only the folders it was counted for
    const follows = (place: CursorPlaceRead, name: string): boolean => moves.some((move) => place.taken.get(name)?.has(move.from) ?? true);
    const cursor = places.cursor.flatMap((place) =>
    {
        const names = place.entries.filter(([name, entry]) => follows(place, name) && stale(context, entry, moves)).map(([name]) => name);
        return names.length ? [{ file: place.file, names }] : [];
    });
    // a refused file counts while its text names an old folder: by a root in it, or by the folder's own text where the new
    // folder is not below it
    const machine = machineOfMove(context);
    const rels = relativeRoots(context);
    const refused = places.cursor.flatMap((place) =>
    {
        const text = comparable(slashes(place.raw.replaceAll('\\\\', '\\')), machine.platform);
        const named = mentionsInText(place.raw, rels, machine);
        const names = (move: ProjectMove) => named.some((mention) => mention.from === move.from) || (!isUnder(move.to, move.from, machine.platform) && text.includes(`${comparable(slashes(move.from), machine.platform)}/`));
        return place.why && moves.some(names) ? [{ file: place.file, why: place.why }] : [];
    });

    const theirs = (name: string, scope: string, entry: ServerEntry) => (stale(context, entry, moves) ? [`${name} (${scope})`] : []);
    const own = [
        ...places.own.flatMap((registration: InvRegistration) => theirs(registration.name, registration.scope, registration.entry)),
        ...old.filter(([name]) => !listServers.some((server) => server.name === name && server.scope === 'local' && server.clients.includes('claude')) && !has(name)).flatMap(([name, entry]) => theirs(name, 'local', entry)),
        ...places.cursor.flatMap((place) => [...place.others, ...place.entries.filter(([name]) => !follows(place, name))].flatMap(([name, entry]) => theirs(name, `Cursor's ${place.file}`, entry))),
    ];
    return { servers, replaces, adds, cursor, refused, own: [...new Set(own)] };
}

const changes = (change: MovedChanges): boolean => change.servers.length + change.replaces.length + change.adds.length + change.cursor.length > 0;

const appsOfChange = (change: MovedChanges): string[] => [
    ...(change.replaces.length || change.adds.length ? ['claude'] : []),
    ...(change.cursor.length ? [CURSOR_APP.written] : []),
];

// The files a folder left behind holds that may be the user's, by name, or null when it cannot be read. A plugin file
// counts as the plugin's only where the writer puts it, below one of the relative roots `rels`.
function userFilesIn(folder: string, rels: readonly string[]): string[] | null
{
    const copied = (file: string) => rels.some((rel) => slashes(file).startsWith(`${slashes(rel)}/`) && PLUGIN_PATH.test(slashes(file).slice(slashes(rel).length + 1)));
    try
    {
        return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
            .filter((entry) => !entry.isDirectory() && !LEFT_OVER_FILES.has(entry.name))
            .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name))).filter((file) => !copied(file)).sort();
    }
    catch { return null; }
}

// What is said of the old folder that is there. A folder this project is in is never one to delete.
function leftNote(context: FixCtx, move: ProjectMove): string
{
    const left = `${move.from} is left as it is`;
    if (isUnder(move.to, move.from, context.platform)) return left;
    const held = userFilesIn(move.from, relativeRoots(context));
    if (held && !held.length) return `${left} - you can delete it`;
    const more = held && held.length > NAMED_LEFT_FILES ? ` and ${held.length - NAMED_LEFT_FILES} more` : '';
    const named = held ? `${held.slice(0, NAMED_LEFT_FILES).join(', ')}${more}` : 'files that cannot be read';
    return `${left} - it holds ${named}, which may be newer than this project's: check them before you delete it`;
}

// What is said beside the finding: the folder left behind, and the servers that are the user's to change.
function notesOf(context: FixCtx, change: MovedChanges, move: ProjectMove): string[]
{
    return [
        ...(fs.existsSync(move.from) ? [leftNote(context, move)] : []),
        ...change.own.map((server) => `${server} names ${move.from} - not re-pointed, yours to change`),
    ];
}

const refusedText = (change: MovedChanges): string => change.refused.map(({ file, why }) => `${file} ${why}`).join('; ');

// The blocked line of an old folder that may be a project of its own. With no list here and no plugin file named, only the
// list the next run writes says that the project moved, so the move is followed by the run after it.
function unclearLine(context: FixCtx, places: MovedPlaces, move: ProjectMove): string
{
    const mentions = mentionsOf(context, places).filter((mention) => mention.from === move.from);
    const names = [...new Set(mentions.map((mention) => mention.name).filter(Boolean))];
    const twice = !holdsUserFiles(move.root) && !mentions.some((mention) => mention.plugin);
    return notThisProject(names, move.from, twice);
}

function notThisProject(names: readonly string[], from: string, twice: boolean): string
{
    return `${names.join(', ') || 'Cursor\'s file'} name${names.length > 1 ? '' : 's'} ${from}, which is not this project - if you moved the project here, take what is left out of ${from} and delete it, then run fix again${twice ? ', and once more after it writes this project\'s list' : ''}`;
}

const findingBase = (from: string) => ({ id: FIX_ID.projectMoved, row: null, name: from, scope: null });

// The finding of one old folder. Where nothing but refused files is left it is shown, and holds back no other finding.
function movedFinding(context: FixCtx, move: ProjectMove, change: MovedChanges): Finding
{
    const { from, to } = move;
    const names = [...new Set([...change.servers.map(({ server }) => server.name), ...change.replaces.map(({ registration }) => registration.name), ...change.cursor.flatMap((file) => file.names)])];
    const exists = fs.existsSync(from);
    const state = !exists ? 'which is not there' : isUnder(to, from, context.platform) ? 'which the project is inside now' : 'made again after the move';
    const found = `${names.join(', ') || 'Cursor\'s file'} name${names.length > 1 ? '' : 's'} ${from}, ${state} - the project is ${to} now: the paths are re-pointed at it${exists ? '' : `; ${NOT_CONNECTED_NOTE}`}`;
    const notes = notesOf(context, change, move);
    return {
        ...findingBase(from), found, apps: appsOfChange(change), ...(notes.length ? { note: notes.join('; ') } : {}),
        ...(changes(change) ? {} : { blocked: `${refusedText(change)} - it names ${from}` }),
    };
}

// The blocked line of an old folder that only entries not re-pointed in Cursor's files still name. `unclear`: copies of
// catalog servers naming a folder that may be another project's, which follow once that folder is gone.
function leftFinding({ move, entries, above, unclear }: LeftFolder): Finding
{
    if (unclear) return { ...findingBase(move.from), found: `${move.from} may be another project`, blocked: notThisProject([...new Set(entries.map(({ name }) => name))], move.from, false) };
    const own = `yours to change: point it at ${move.to} or take it out, then run fix again`;
    const named = entries.map(({ file, name }) => `${name} in ${file}`).join(', ');
    return {
        ...findingBase(move.from), found: `${move.from} is not this project, and Cursor still names it`,
        blocked: `${named} name${entries.length > 1 ? '' : 's'} ${move.from} - not re-pointed, ${above ? `if ${above} was moved, run fix there first; else it is ` : ''}${own}`,
    };
}

// One old folder a run: the first with changes to make, beside each that has only refused files left. The next is found
// by the check after the run.
export function projectMovedDetect(context: FixCtx): Finding[]
{
    const places = readPlaces(context);
    const { moved, unclear } = movesOf(context, places);
    const held: Finding[] = [...new Map(unclear.map((move) => [move.from, move])).values()].map((move) =>
        ({ ...findingBase(move.from), found: `${move.from} may be another project`, blocked: unclearLine(context, places, move) }));
    const each = moved.map((move) => ({ move, change: changesOf(context, places, [move]) }));
    const next = each.find(({ change }) => changes(change));
    const shown = each.filter((one) => one === next || (!changes(one.change) && one.change.refused.length));
    const told = new Set([...held.map((finding) => finding.name), ...shown.map(({ move }) => move.from)]);
    return [...held, ...shown.map(({ move, change }) => movedFinding(context, move, change)), ...leftFolders(context, places).filter(({ move }) => !told.has(move.from)).map(leftFinding)];
}

// The Local adds come before the list is written, and the whole list waits for the last of them (`after`): an apply that
// stops at one leaves every entry on the old folder, so the next run finds the move again and adds what is missing.
export function projectMovedSteps(finding: Finding, context: FixCtx, _input: Record<string, string> = {}, notes: string[] = []): PlanStep[]
{
    const places = readPlaces(context);
    const move = movesOf(context, places).moved.find((candidate) => candidate.from === finding.name);
    if (!move) return [];
    const change = changesOf(context, places, [move]);
    const project = context.inventory.project;
    const said = `the project moved from ${move.from}`;
    const steps: PlanStep[] = [];

    const pathApi = pathFor(context.platform);
    const named = !roots.standardRoots('project', machineOfMove(context)).some((standard) => standard.root === move.root) && move.root !== pathApi.join(project, roots.FORMER_ROOT_NAME);
    if (named && context.inventory.roots?.map.projects[roots.mapKey(project)] !== move.root)
        steps.push({ op: 'record-root', family: 'project', project, root: move.root, why: `the project root ${move.root}: written to the roots map, so the commands find it again` });

    for (const { server, entry } of change.adds)
        steps.push({ op: 'mcp-add', name: server.name, scope: server.scope, entry, row: server.row, route: server.route ?? null, why: `${server.name} (${server.scope}): ${said}` });
    if (places.list && change.servers.length)
    {
        const lastAdd = change.adds.at(-1);
        const after = lastAdd ? lists.serverKey(lastAdd.server) : null;
        const write: ListWriteStep = { op: 'list-write', file: places.list.file, family: 'project', upserts: change.servers.map(({ next }) => ({ server: next, after, cursorFile: null })), drops: [], own: null, why: `${places.list.file}: ${said}` };
        steps.push(write);
    }
    for (const { registration, entry } of change.replaces)
        steps.push({ op: 'mcp-replace', name: registration.name, scope: registration.scope, old: registration.entry, entry, row: registration.rowId, route: registration.route, why: `${registration.name} (${registration.scope}): ${said}` });
    // a refused file gets no step, since a step that fails would stop the steps after it
    for (const { file, why } of change.refused) notes.push(`${file} ${why} - left as it is`);
    steps.push(...movedFileSteps(context, places, change, move));
    for (const { file, names } of change.cursor)
        steps.push({ op: 'cursor-relocate', file, names, from: move.from, to: move.to, why: `${file}: ${said}` });

    const written = [...(change.replaces.some(({ registration }) => registration.scope === 'project') ? [pathApi.join(project, MCP_JSON)] : []), ...change.cursor.map(({ file }) => file)];
    for (const file of written.filter((candidate) => trackedState(candidate) === 'tracked')) notes.push(`git tracks ${file}, so the new paths show there as a change`);
    notes.push(...notesOf(context, change, move));
    return mcpOrder.withOrderStep(steps, project, mcpOrder.ownProjectNames(context.inventory));
}

// Every string in a value, at any depth.
function stringsIn(value: unknown): string[]
{
    if (typeof value === 'string') return [value];
    return value && typeof value === 'object' ? Object.values(value).flatMap(stringsIn) : [];
}

// Does a text hold the path `folder`, as a folder and not as the start of a longer name?
function holdsPath(text: string, folder: string, platform: string): boolean
{
    const hay = comparable(slashes(text.replaceAll('\\\\', '\\')), platform);
    const needle = comparable(slashes(folder), platform);
    for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + 1))
        if (!NAME_GOES_ON.test(hay.slice(at + needle.length))) return true;
    return false;
}

// A project that lost its list waits for a new one while an old folder is still named: with a list, Cursor's copies that
// are not in it would read as the user's, and no later run would find them.
function heldImport(finding: Finding, context: FixCtx): Finding
{
    if (finding.id !== FIX_ID.listImport || finding.family !== 'project' || finding.blocked || hasList(context)) return finding;
    const waits = projectMovedDetect(context).find((moved) => moved.blocked);
    return waits?.blocked ? { ...finding, blocked: waits.blocked } : finding;
}

// Every finding that names the root of a folder which may be a project of its own is held with that folder's line: in any
// string of the finding, or in its server's registration or list entry.
export function heldAtOldFolder(finding: Finding, unclear: ProjectMove[], context: FixCtx): Finding
{
    if (finding.id === FIX_ID.projectMoved) return finding;
    if (!unclear.length) return heldImport(finding, context);
    const places = readPlaces(context);
    const isThis = (server: { name: string; scope: string }) => server.name === finding.name && server.scope === finding.scope;
    const listed = [...(places.list?.servers ?? []), ...(context.inventory.lists?.global?.servers ?? [])].filter(isThis);
    const strings = [...stringsIn(finding), ...context.inventory.registrations.filter(isThis).flatMap((registration) => pathValues(registration.entry)), ...listed.flatMap((server) => serverEntries(server).flatMap(pathValues))];
    const pathApi = pathFor(context.platform);
    const machine = machineOfMove(context);
    const hit = unclear.find((move) =>
    {
        const root = pathApi.join(move.from, pathApi.relative(move.to, move.root));
        // by the text, and by each path read as the move reads it: one written from the home names the folder too
        return strings.some((text) => holdsPath(text, root, context.platform) || pathParts(text, machine).some(({ folder }) => folder !== null && isUnder(folder, root, context.platform)));
    });
    return hit ? { ...finding, blocked: unclearLine(context, places, hit) } : heldImport(finding, context);
}

// A Cursor-only serena the move left behind: its config names another folder's root in this plugin's own form
// (`<folder>/<relative root>/serena/projects/$projectFolderName`), so serena would write there.
export function movedSerenaRuns(context: FixCtx): InvRegistration[]
{
    const pathApi = pathFor(context.platform);
    return cursorOnlyRuns(context.inventory).filter((registration) =>
    {
        const home = registration.rowId === 'serena' ? registration.entry.env?.['SERENA_HOME'] : undefined;
        if (!home) return false;
        const base = registration.scope === 'user' ? context.home : context.inventory.project;
        const rel = pathApi.relative(base, home);
        if (rel.startsWith('..') || pathApi.isAbsolute(rel)) return false;
        const current = comparable(serenaConfig.folderCurrent(serenaConfig.configOf(home)) ?? '', context.platform);
        const tail = comparable(`/${slashes(rel)}/${PROJECT_FOLDERS_TAIL}`, context.platform);
        return current.endsWith(tail) && current.slice(0, -tail.length) !== comparable(slashes(base), context.platform);
    });
}
