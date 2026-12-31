// What project-moved reads: the root folders a project may keep, this project's entries that may name an old folder, what
// is on disk at the folder they name, and so which project moved. Names only on disk - no key file is opened.
import fs from 'node:fs';
import path from 'node:path';
import * as roots from '../roots/roots.ts';
import * as account from '../core/account.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as workspace from '../roots/workspace.ts';
import { ALFRED_DATA, CHOICE } from '../core/constants.ts';
import { isInside, pathFor, slashes } from '../entries/platform.ts';
import { isManaged, rootsOf } from './common.ts';
import { isUnder, mentionsIn, mentionsInText, pathValues } from './moved-paths.ts';
import { SCRIPT_PATH, SYSTEM_FILES, UNUSED_FOLDER_FILES, USER_FILES } from './constants.ts';
import type { Machine } from '../entries/types.ts';
import type { ServerEntry } from '../core/types.ts';
import type { InvRegistration } from '../inventory/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { CursorPlaceRead, FixCtx, LeftFolder, MovedPlaces, NamedFolder, ProjectMove, ProjectMoves, RootMention, Verdict } from './types.ts';

export const machineOfMove = (context: FixCtx): Machine => ({ platform: context.platform, project: context.inventory.project, home: context.home });

// A path as the disk holds it: the real path of the nearest folder that is there, the rest as written.
export function realOf(folder: string): string
{
    try { return fs.realpathSync.native(folder); }
    catch { /* not there: its parent may be */ }
    const up = path.dirname(folder);
    return up === folder ? folder : path.join(realOf(up), path.basename(folder));
}

// Where a root folder may sit in a project: the standard names, and each named root of the roots map as its path inside its
// own project (the map keys a project by its git root, so a project below one also gets the path below itself).
export function relativeRoots(context: FixCtx): string[]
{
    const pathApi = pathFor(context.platform);
    const project = context.inventory.project;
    const below = pathApi.relative(account.localRoot(project), project);
    const named = Object.entries(context.inventory.roots?.map.projects ?? {}).flatMap(([key, root]) =>
    {
        const rel = pathApi.relative(key, root);
        if (!rel || rel.startsWith('..') || pathApi.isAbsolute(rel)) return [];
        return below && rel.startsWith(`${below}${pathApi.sep}`) ? [rel.slice(below.length + 1)] : [rel];
    });
    return [...new Set([roots.ROOT_NAME, ALFRED_DATA, roots.FORMER_ROOT_NAME, ...named])];
}

// a named root moved with the project is in no map yet: its list is looked for in every relative root
const listFilesHere = (context: FixCtx): string[] => relativeRoots(context).map((rel) => pathFor(context.platform).join(context.inventory.project, rel, roots.FILES.list));

// Does this project have a list, one that cannot be read included?
export const hasList = (context: FixCtx): boolean => [context.inventory.lists?.project?.file, ...listFilesHere(context)].some((file) => file !== undefined && fs.existsSync(file));

const familyList = (context: FixCtx): MovedPlaces['list'] =>
{
    const found = context.inventory.lists?.project?.file;
    const files = [...(found && isInside(pathFor(context.platform), context.inventory.project, found, { orSame: false }) ? [found] : []), ...listFilesHere(context)];
    for (const file of files)
    {
        const read = lists.readList(file);
        if (read && !read.state) return { file, servers: read.servers.filter((server) => roots.SCOPES.project.includes(server.scope)) };
    }
    return null;
};

function cursorPlaceOf(platform: string, folder: string, member: string, listed: ReadonlySet<string>): CursorPlaceRead
{
    const file = cursorMcp.fileFor('project', { platform, project: folder, env: {} });
    const read = cursorMcp.readCursor(file);
    const why = cursorMcp.refusal(read);
    let raw = '';
    // a file the reader refuses has no entries: its text says which folder it names
    if (why) try { raw = fs.readFileSync(file, 'utf8'); } catch { raw = ''; }
    const all = read.state === 'ok' ? Object.entries(read.servers) : [];
    return { file, member, entries: all.filter(([name]) => listed.has(name)), others: all.filter(([name]) => !listed.has(name)), taken: new Map(), left: [], raw, why };
}

// Every root folder an entry's values run through, for the relative roots `rels`.
const rootsNamed = (name: string, entry: ServerEntry, rels: readonly string[], machine: Machine): NamedFolder[] =>
    pathValues(entry).flatMap((value) => mentionsIn(value, rels, machine)).map((mention) => ({ ...mention, name }));

// A Cursor file of a project that lost its list, its entries read by what they launch and never by their name: one that
// matches a catalog row and names the root of a folder that is gone is the plugin's there. Any other that names an old
// root stays the user's. `known`: the folders the project's own entries name. A member's root below another folder is the
// member's own: nothing here follows it, and where it holds the user's files the member's own run does. `above`: the
// workspace folder whose install may have written an entry that names a folder, instead of this project's.
function withoutList(context: FixCtx, place: CursorPlaceRead, rels: readonly string[], known: ReadonlySet<string>, above: (from: string) => string | undefined): CursorPlaceRead
{
    const taken = new Map<string, Set<string>>();
    let left: NamedFolder[] = [];
    for (const [name, entry] of place.others)
    {
        const inCatalog = cursorMcp.cursorMatch(entry, context.catalog) !== null;
        for (const mention of rootsNamed(name, entry, rels, machineOfMove(context)).filter(({ from, rel }) => !neverOld(context, from, rel)))
        {
            const read = known.has(mention.from) ? mention : aboveMember(mention, place.member);
            const writer = above(mention.from);
            // a path inside a list value moves no entry, and is still a path the entry keeps in the old root
            if (!mention.split && read === mention && inCatalog && !writer && !fs.existsSync(mention.from)) taken.set(name, (taken.get(name) ?? new Set()).add(mention.from));
            else if (read === mention || !holdsUserFiles(path.join(context.inventory.project, place.member, mention.rel))) left.push({ ...read, name, above: writer, catalog: inCatalog });
        }
    }
    // a taken entry's list value is re-pointed with the rest of it
    left = left.filter((mention) => !(mention.split && taken.get(mention.name)?.has(mention.from)));
    return { ...place, entries: place.others.filter(([name]) => taken.has(name)), others: place.others.filter(([name]) => !taken.has(name)), taken, left };
}

// This project's Cursor file and its members', read without a list. The home folder's file is never this project's. In a
// workspace the folders above write their servers into this project's file too: an old folder is this project's own where
// a registration of it names the folder, or the folder sits in the workspace, or below another folder, as this one does.
function placesWithoutList(context: FixCtx, places: CursorPlaceRead[], registrations: InvRegistration[], ancestors: string[]): CursorPlaceRead[]
{
    const { project } = context.inventory;
    const rels = relativeRoots(context);
    const foldersOf = (name: string, entry: ServerEntry): string[] => rootsNamed(name, entry, rels, machineOfMove(context)).map((mention) => mention.from);
    const homeFile = realOf(cursorMcp.fileFor('global', { platform: context.platform, home: context.home, env: context.env }));
    const registered = new Set(registrations.flatMap(({ name, entry }) => foldersOf(name, entry)));
    const known = new Set([...registered, ...places.filter((place) => !place.member).flatMap((place) => place.others.flatMap(([name, entry]) => foldersOf(name, entry)))]);
    const above = (from: string): string | undefined =>
        (registered.has(from) || ancestors.some((folder) => isUnder(from, folder, context.platform) || from.endsWith(`${path.sep}${path.relative(folder, project)}`)) ? undefined : ancestors.at(-1));
    return places.map((place) => (realOf(place.file) === homeFile ? place : withoutList(context, place, rels, known, above)));
}

export function readPlaces(context: FixCtx): MovedPlaces
{
    const project = context.inventory.project;
    const list = familyList(context);
    const ownRead = list ? lists.readList(list.file)?.own ?? [] : [];
    const isOwn = (name: string, scope: string): boolean => ownRead.some((entry) => entry.name === name && entry.scope === scope && entry.choice === CHOICE.own);
    const here = context.inventory.registrations.filter((registration) => roots.SCOPES.project.includes(registration.scope));
    const managed = here.filter((registration) => registration.rowId !== null && isManaged(registration) && !isOwn(registration.name, registration.scope));
    const forCursor = (list?.servers ?? []).filter((server) => server.clients.includes('cursor'));
    const listed = new Set(forCursor.map((server) => server.name));
    const space = context.inventory.workspace ?? workspace.workspaceOf(project, context.env);
    // a member gets the folder's project servers only
    const inMembers = new Set(forCursor.filter((server) => server.scope === 'project').map((server) => server.name));
    const members = space.root ? workspace.membersBelow(space, project).map((member) => member.folder) : [];
    const cursor = [cursorPlaceOf(context.platform, project, '', listed), ...members.map((folder) => cursorPlaceOf(context.platform, folder, path.relative(project, folder), inMembers))];
    return {
        registrations: managed,
        own: here.filter((registration) => !managed.includes(registration)),
        list,
        cursor: list || hasList(context) ? cursor : placesWithoutList(context, cursor, managed, space.ancestors),
    };
}

// A member's paths under its own root name the member below the old folder: the old project is what is above that.
const aboveMember = (mention: RootMention, member: string): RootMention =>
{
    const suffix = member ? `${path.sep}${member}` : '';
    return suffix && mention.from.endsWith(suffix) ? { ...mention, from: mention.from.slice(0, -suffix.length) } : mention;
};

export const serverEntries = (server: ListServer): ServerEntry[] => [server.entry, ...(server.cursorEntry ? [server.cursorEntry] : [])];

// Every root folder the entries name, each with the server that names it ('' for a refused file's text). A path out of a
// list counts only for a folder that a value holding one path also names. A member's name
// is taken off only where the member's own root here holds the user's files, and never off a folder that a registration
// or the list names as it is: without that, a member's file that names the project's own root reads as the project's.
export function mentionsOf(context: FixCtx, places: MovedPlaces): (RootMention & { name: string })[]
{
    const machine = machineOfMove(context);
    const rels = relativeRoots(context);
    const inEntry = (name: string, entry: ServerEntry) => rootsNamed(name, entry, rels, machine);
    const inPlace = (place: CursorPlaceRead) => [
        ...place.entries.flatMap(([name, entry]) => inEntry(name, entry).filter((mention) => place.taken.get(name)?.has(mention.from) ?? true)),
        ...mentionsInText(place.raw, rels, machine).map((mention) => ({ ...mention, name: '' })),
    ];
    const all = [
        ...places.registrations.flatMap((registration) => inEntry(registration.name, registration.entry)),
        ...(places.list?.servers ?? []).flatMap((server) => serverEntries(server).flatMap((entry) => inEntry(server.name, entry))),
    ];
    const inFiles = places.cursor.map((place) => ({ place, mentions: inPlace(place) }));
    const whole = new Set([...all, ...inFiles.flatMap(({ mentions }) => mentions)].filter((mention) => !mention.split).map((mention) => mention.from));
    const counted = <Mention extends RootMention>(mentions: Mention[]): Mention[] => mentions.filter((mention) => !mention.split || whole.has(mention.from));
    const recorded = counted(all);
    const asIs = new Set(recorded.map((mention) => mention.from));
    const hasOwnRoot = (member: string, rel: string): boolean => holdsUserFiles(path.join(context.inventory.project, member, rel));
    const inCursorFiles = inFiles.flatMap(({ place, mentions }) => counted(mentions).map((mention) =>
        (place.member && !asIs.has(mention.from) && hasOwnRoot(place.member, mention.rel) ? { ...mention, ...aboveMember(mention, place.member) } : mention)));
    return [...recorded, ...inCursorFiles];
}

const namesIn = (folder: string): string[] | null => { try { return fs.readdirSync(folder); } catch { return null; } };
export const holdsUserFiles = (folder: string): boolean => (namesIn(folder) ?? []).some((name) => USER_FILES.includes(name));

// This project, the home folder, or a folder whose root is a global one: data there is shared on purpose.
function neverOld(context: FixCtx, from: string, rel: string): boolean
{
    const pathApi = pathFor(context.platform);
    const folder = realOf(from);
    const same = (left: string, right: string): boolean => isInside(pathApi, left, right, { orSame: true }) && isInside(pathApi, right, left, { orSame: true });
    if (same(folder, realOf(context.inventory.project)) || same(folder, realOf(context.home))) return true;
    const globals = [...roots.standardRoots('global', machineOfMove(context)).map((standard) => standard.root), rootsOf(context).global, context.inventory.roots?.map.global];
    const root = realOf(pathApi.join(from, rel));
    return globals.some((global) => Boolean(global) && same(root, realOf(global as string)));
}

const isFolder = (folder: string): boolean => { try { return fs.statSync(folder).isDirectory(); } catch { return false; } };

// What says the entries ran out of the root at `from`, which is there. `script`: a copied script named in it. `folder`: a
// named folder under it that is not in use there - absent, or holding only the plugin's own files - and is here in this
// project's root; `serena`: such a folder named by serena's context file. Where this project's root holds none of the
// user's files (not `held`) that one counts without being here: the root may be gone.
function evidenceOf(context: FixCtx, { from, rel }: RootMention, rests: string[], held: boolean): { script: boolean; folder: boolean; serena: boolean }
{
    const pathApi = pathFor(context.platform);
    const namesContext = (rest: string, name: string): boolean => rest === `${name}/${roots.FILES.serenaContext}`;
    const isHere = (name: string): boolean => isFolder(pathApi.join(context.inventory.project, rel, name));
    const unused = (name: string): boolean =>
    {
        const there = pathApi.join(from, rel, name);
        return !fs.existsSync(there) || (namesIn(there)?.every((file) => UNUSED_FOLDER_FILES.has(file) || SYSTEM_FILES.has(file)) ?? false);
    };
    const folders = rests.map((rest) => ({ rest, name: rest.split('/')[0] ?? '' }))
        .filter(({ rest, name }) => name !== '' && (isHere(name) || (!held && namesContext(rest, name))) && unused(name));
    return {
        script: rests.some((rest) => SCRIPT_PATH.test(rest)),
        folder: folders.length > 0,
        serena: folders.some(({ rest, name }) => namesContext(rest, name)),
    };
}

// The rules for one folder an entry names, with all that follows the root in the entries that name it: moved, unclear, or
// a project of its own. `named`: an entry names a plugin file there, or is Cursor's copy of a catalog server in a project
// that lost its list. A folder that is there may be another's own: it is taken as left behind only on evidence that the
// entries ran out of it, with none of the user's files there. With none here either, a move can not be told from another
// project: it is held.
function verdictOf(context: FixCtx, mention: RootMention, rests: string[], named: boolean): Verdict
{
    const pathApi = pathFor(context.platform);
    const { from, rel } = mention;
    if (neverOld(context, from, rel)) return 'its own';
    const held = holdsUserFiles(pathApi.join(context.inventory.project, rel));
    if (!fs.existsSync(from)) return held || named ? 'moved' : 'its own';
    if (holdsUserFiles(pathApi.join(from, rel))) return 'its own';
    const evidence = evidenceOf(context, mention, rests, held);
    if (!evidence.script && !evidence.folder) return 'its own';
    // a folder this project is in: the project moved down into it, or a project below one that was never set up
    if (isInside(pathApi, realOf(from), realOf(context.inventory.project), { orSame: false })) return held ? 'moved' : 'its own';
    const [first = ''] = slashes(rel).split('/');
    const names = namesIn(from);
    if (names && names.every((name) => name === first || SYSTEM_FILES.has(name))) return held ? 'moved' : 'unclear';
    return evidence.script || evidence.serena ? 'unclear' : 'its own';
}

export function movesOf(context: FixCtx, places: MovedPlaces): ProjectMoves
{
    const pathApi = pathFor(context.platform);
    const to = context.inventory.project;
    const mentions = mentionsOf(context, places);
    const taken = new Set(places.cursor.flatMap((place) => [...place.taken.values()].flatMap((folders) => [...folders])));
    const out: ProjectMoves = { moved: [], unclear: [] };
    const seen = new Set<string>();
    for (const mention of mentions)
    {
        const key = `${mention.from}\0${mention.rel}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const same = mentions.filter((other) => other.from === mention.from && other.rel === mention.rel);
        const verdict = verdictOf(context, mention, same.map((other) => other.rest), taken.has(mention.from) || same.some((other) => other.plugin));
        if (verdict === 'its own') continue;
        const move: ProjectMove = { from: mention.from, to, root: pathApi.join(to, mention.rel) };
        if (verdict === 'unclear') out.unclear.push(move);
        // one move for one old folder, under the root that holds the user's files where one does
        else if (!out.moved.some((other) => other.from === move.from)) out.moved.push(move);
        else if (holdsUserFiles(move.root)) out.moved = out.moved.map((other) => (other.from === move.from && !holdsUserFiles(other.root) ? move : other));
    }
    return out;
}

// The old folders that entries not re-pointed in Cursor's files still name, in a project that lost its list: each that is
// gone, and one that is there where it counts as left behind or as a folder a move can not be told from.
export function leftFolders(context: FixCtx, places: MovedPlaces): LeftFolder[]
{
    const to = context.inventory.project;
    const all = places.cursor.flatMap((place) => place.left.map((mention) => ({ mention, file: place.file })));
    const verdictsOf = ({ from, rel }: RootMention): Verdict[] =>
    {
        const same = all.filter((other) => other.mention.from === from && other.mention.rel === rel);
        return same.map(({ mention }) => verdictOf(context, mention, same.map((other) => other.mention.rest), false));
    };
    const isOld = (mention: RootMention): boolean => !fs.existsSync(mention.from) || verdictsOf(mention).some((verdict) => verdict !== 'its own');
    const out = new Map<string, LeftFolder>();
    for (const { mention, file } of all.filter((one) => isOld(one.mention)))
    {
        const unclear = Boolean(mention.catalog) && !mention.above && fs.existsSync(mention.from) && verdictsOf(mention).includes('unclear');
        const folder = out.get(mention.from) ?? { move: { from: mention.from, to, root: pathFor(context.platform).join(to, mention.rel) }, entries: [], above: mention.above, unclear };
        // one entry of the user's own there, and the folder's line is the one that says it is theirs to change
        folder.unclear = folder.unclear && unclear;
        if (!folder.entries.some((entry) => entry.file === file && entry.name === mention.name)) folder.entries.push({ file, name: mention.name });
        out.set(mention.from, folder);
    }
    return [...out.values()];
}

export const projectMoves = (context: FixCtx): ProjectMoves => movesOf(context, readPlaces(context));
