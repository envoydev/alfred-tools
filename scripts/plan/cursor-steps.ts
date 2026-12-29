// The Cursor steps of a plan: what it writes into each Cursor file, from the list.
import fs from 'node:fs';
import { pathFor } from '../entries/platform.ts';
import * as catalogLib from '../catalog/catalog.ts';
import * as roots from '../roots/roots.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import { cursorScopes } from './cursor-scopes.ts';
import { stillHeld, withRemedy, writtenFiles } from './member-cursor.ts';
import * as workspace from '../roots/workspace.ts';
import { isAbsent } from '../roots/workspace.ts';
import * as kept from '../core/kept.ts';
import { deepEqual } from '../core/json-file.ts';
import { isBehindCopy } from './behind-copy.ts';
import { errorCode, errorMessage } from '../core/guards.ts';
import { foundList, REG_OPS } from './lists.ts';
import { familyOrder } from './cursor-only-lists.ts';
import { handedOver, handoverNotes, leavingCursor, memberLeaving, notHandedOver } from './cursor-changes.ts';
import type { PathApi, ServerEntry, ServerMap } from '../core/types.ts';
import type { Catalog } from '../catalog/types.ts';
import type { Machine } from '../entries/types.ts';
import type { Inventory } from '../inventory/types.ts';
import type { Family, Workspace } from '../roots/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { CursorRead, ListSource, Managed } from '../cursor/types.ts';
import type { Answers, CursorPlaceCtx, MemberInput, MemberPlan, SettleTaken, CursorWritePlanStep, ListCtx, ListUpsert, ListWriteStep, PlannedServer, PlanOut, RegistrationStep, Taken } from './types.ts';

// ---- Cursor's files (spec D2, D4, D4a) ------------------------------------------------------------------------------

const forCursor = (server: { clients?: string[] | undefined }): boolean => (server.clients || []).includes('cursor');
// each family's scopes, from their home; change.ts, repair-tail.ts and fix/ import them from here as before
export { SCOPES } from '../roots/roots.ts';
// A Cursor file's servers of the shape Claude Code writes when the file reads as one this plugin writes, else null.
const serversOf = (read: CursorRead): ServerMap | null => (read.state === 'ok' ? read.servers : null);

// A list's servers after a list-write step: its drops out, its upserts in, as apply's mergeList does.
export function afterWrite(servers: ListServer[], step: ListWriteStep | undefined): ListServer[]
{
    if (!step) return servers;
    const drops = new Set((step.drops || []).map((drop) => drop.key));
    // an entry the apply fills from the registration is {} here: only the name, scope and apps count for the managed set
    const up = new Map((step.upserts || []).map((upsert): [string, ListServer] => [lists.serverKey(upsert.server), { ...upsert.server, entry: upsert.server.entry ?? {} }]));
    return [...servers.filter((server) => !drops.has(lists.serverKey(server)) && !up.has(lists.serverKey(server))), ...up.values()];
}

// The names a Cursor file already holds that its list does not mark for Cursor, among the upserts set up for Cursor:
// each the user's own, or one from before this design. `sameRow`: the entry there is the upsert's row's server.
export function takenNames(inventory: Inventory, context: CursorPlaceCtx, upserts: { server: PlannedServer; cursorFile: string | null }[] | null | undefined): Taken[]
{
    const catalog = context.catalog || catalogLib.load();
    const reads = new Map<string, CursorRead>();
    const readOf = (file: string): CursorRead =>
    {
        const known = reads.get(file);
        if (known) return known;
        const read = cursorMcp.readCursor(file);
        reads.set(file, read);
        return read;
    };
    const out: Taken[] = [];
    for (const upsert of upserts || [])
    {
        if (!forCursor(upsert.server)) continue;
        const family = roots.familyOf(upsert.server.scope);
        const file = upsert.cursorFile || cursorMcp.fileFor(family, context);
        const have = serversOf(readOf(file));
        const there = have ? have[upsert.server.name] : undefined;
        if (!have || !Object.hasOwn(have, upsert.server.name) || there === undefined) continue;
        const familyList = inventory.lists && inventory.lists[family];
        if (familyList && !familyList.note && (familyList.servers || []).some((server) => server.name === upsert.server.name && forCursor(server))) continue;
        if (out.some((taken) => taken.file === file && taken.name === upsert.server.name)) continue;
        out.push({ file, name: upsert.server.name, sameRow: cursorMcp.matchesRow(there, upsert.server.row === null ? undefined : catalog.byId.get(upsert.server.row)) });
    }
    return out;
}

// A '.git' that cannot be looked up for another reason than being absent throws, for outsideItsRepo to name.
function hasGit(dir: string, pathApi: PathApi): boolean
{
    try { fs.statSync(pathApi.join(dir, '.git')); return true; }
    catch (caught)
    {
        if (isAbsent(errorCode(caught))) return false;
        throw caught;
    }
}

// D4a's 'No workspace' check: the project is a folder of a parent folder's git repo, or holds child git repos. A folder
// that cannot be read, or whose '.git' cannot be looked up, for another reason than being absent is one note, and the
// check is skipped.
function outsideItsRepo(project: string, pathApi: PathApi, notes: string[]): boolean
{
    let reading = project;
    try
    {
        if (!hasGit(project, pathApi))
            for (let dir = pathApi.dirname(project); ; dir = pathApi.dirname(dir))
            {
                reading = dir;
                if (hasGit(dir, pathApi)) return true;
                if (pathApi.dirname(dir) === dir) break;
            }
        reading = project;
        return fs.readdirSync(project, { withFileTypes: true }).some((dirent) =>
        {
            if (!dirent.isDirectory()) return false;
            reading = pathApi.join(project, dirent.name);
            return hasGit(reading, pathApi);
        });
    }
    catch (caught)
    {
        const code = errorCode(caught);
        if (!isAbsent(code)) notes.push(`could not read ${reading} (${code ?? errorMessage(caught)}) - the check for git repos in its folders was skipped`);
        return false;
    }
}

// A workspace folder's list, as a member's cursor-write reads it (D4a): the first mcps.json the commands' order finds for
// that folder; null for a folder with none - it has no root, and none is made.
export function folderList(inventory: Pick<Inventory, 'roots'>, folder: string, context: Pick<Machine, 'home' | 'platform'>): { file: string; servers: ListServer[] } | null
{
    const folderContext = { project: folder, home: context.home, platform: context.platform };
    for (const file of lists.listFiles({ roots: inventory.roots, registrations: [] }, 'project', folderContext))
    {
        const list = lists.readList(file);
        if (list && !list.state) return { file, servers: list.servers };
    }
    return null;
}

// The lists a workspace folder's Cursor file is composed from: its own (local and project scope), then each folder
// above's project scope, the nearest first. `own` overrides the folder's own list (the one this plan writes);
// `listed` overrides a folder above's list. `lists` is the sources without their servers.
function sourcesOf(inventory: Inventory, context: ListCtx, folder: string, ancestors: string[], { own, listed }: { own?: { file: string | null | undefined; servers: ListServer[] } | undefined; listed?: Map<string, { file: string | null | undefined; servers: ListServer[] }> | undefined } = {}): { sources: ListSource[]; lists: { file: string; scopes: string[] }[] }
{
    const sources: ListSource[] = [];
    const mine = own !== undefined ? own : folderList(inventory, folder, context);
    if (mine && mine.file) sources.push({ file: mine.file, scopes: cursorScopes('project', { ...context, project: folder }), servers: mine.servers || [] });
    for (const up of ancestors)
    {
        const ancestorList = listed && listed.has(up) ? listed.get(up) : folderList(inventory, up, context);
        if (ancestorList && ancestorList.file) sources.push({ file: ancestorList.file, scopes: ['project'], servers: ancestorList.servers || [], folder: up });
    }
    return { sources, lists: sources.map((source) => ({ file: source.file, scopes: source.scopes })) };
}

const sameKeys = (before: Map<string, unknown>, after: Map<string, unknown>): boolean => before.size === after.size && [...before.keys()].every((key) => after.has(key));

// The workspace record a plan reads: the inventory's, else the one found from the project folder.
export const workspaceRecordOf = (inventory: Pick<Inventory, 'workspace'>, context: Pick<ListCtx, 'project' | 'env'>): Workspace | null =>
    (inventory.workspace !== undefined ? inventory.workspace : (context.project ? workspace.workspaceOf(context.project, context.env || {}) : null));

// What a plan does with the names a Cursor file already holds that its list does not mark for Cursor: 'keep' runs `onKeep`,
// 'replace' is pushed to `replace`, and no answer (answers.cursorNames['<name>@<file>']) is a plan error naming it.
export const settleOf = (out: PlanOut, named: Record<string, string>): SettleTaken => (taken, replace, onKeep) =>
{
    for (const takenEntry of taken)
    {
        const answer = named[`${takenEntry.name}@${takenEntry.file}`];
        if (answer === 'keep') onKeep(takenEntry);
        else if (answer === 'replace') replace.push(takenEntry.name);
        else
        {
            out.errors.push(`cursor: ${takenEntry.file} already has ${takenEntry.name} - answer cursor-name-${takenEntry.name}@${takenEntry.file}`);
            out.taken = [...(out.taken || []), takenEntry];
        }
    }
};

// The cursor-write step of each workspace member below the project (D4a), when the project's scope changed for Cursor: the
// member's own list, then each folder above's project scope. A member's copy edited or removed by hand is left as it is.
// cursorSteps and update's cursor-pin write both build the steps here; `managed` is each member file's managed set after the
// write, so a caller can tell which list a name comes from.
export function memberSteps(inventory: Inventory, context: ListCtx, out: PlanOut, { record, target, listFile, beforeServers, afterServers, upserts, family, settle }: MemberInput): MemberPlan
{
    const steps: CursorWritePlanStep[] = [];
    const had = new Map<string, Map<string, Managed>>();
    const managed = new Map<string, Map<string, Managed>>();
    for (const member of workspace.membersBelow(record, context.project))
    {
        const memberFile = cursorMcp.fileFor('project', { ...context, project: member.folder });
        const listedByFolder = new Map([[context.project, { file: listFile, servers: beforeServers }]]);
        const beforeSources = sourcesOf(inventory, context, member.folder, member.ancestors, { listed: listedByFolder }).sources;
        const memberBefore = cursorMcp.managedSet(beforeSources);
        const memberSources = sourcesOf(inventory, context, member.folder, member.ancestors, { listed: new Map([[context.project, { file: target, servers: afterServers }]]) });
        const memberRefusal = cursorMcp.refusal(cursorMcp.readCursor(memberFile));
        if (memberRefusal)
        {
            // a name the plan takes off Cursor would stay running there, and the run would say it is gone
            const stays = cursorMcp.managedSet(memberSources.sources);
            const gone = stillHeld(memberFile, [...memberBefore.keys()].filter((name) => !stays.has(name)), writtenFiles(record, context, memberFile));
            if (gone.length) (out.held ??= []).push(`${gone.join(', ')}: ${memberFile} ${withRemedy(memberRefusal)}`);
            out.notes.push(`Cursor: ${memberFile} ${memberRefusal} - not written; ${context.project}'s servers do not reach it`);
            continue;
        }
        const memberReplace: string[] = [];
        const memberSkip: string[] = [];
        const memberFresh = upserts.filter((upsert) => forCursor(upsert.server) && upsert.server.scope === 'project' && !memberBefore.has(upsert.server.name)).map((upsert) => ({ ...upsert, cursorFile: memberFile }));
        settle(takenNames(inventory, context, memberFresh), memberReplace, (takenEntry) => memberSkip.push(takenEntry.name));
        // a member's copy edited or removed by hand is left as it is, as in the project's own file (spec D1, D4a)
        const memberAfter = cursorMcp.managedSet(memberSources.sources);
        had.set(memberFile, memberBefore);
        managed.set(memberFile, memberAfter);
        const handed = handedOver(beforeSources, memberSources.sources, [listFile, target]);
        out.notes.push(...handoverNotes(memberFile, handed));
        const memberHold = heldCopies(memberFile, notHandedOver(memberBefore, handed), memberAfter, context, out);
        const memberReapprove = changedCopies(memberFile, memberBefore, memberAfter, memberHold, upserts, context, out);
        steps.push({ op: 'cursor-write', file: memberFile, family, lists: memberSources.lists, before: [...memberBefore.keys()], skip: [...new Set([...memberSkip, ...memberHold])], replace: memberReplace, reapprove: memberReapprove, why: `${memberFile}: the workspace member's servers, with ${context.project}'s project servers` });
    }
    return { steps, had, managed };
}

// Project and Global in the home folder are one list and one Cursor file: a name the other family's scopes put there,
// still as listed, is the list's own when this family takes it over, not the user's.
function sharedListNames(file: string, { list, servers, family }: { list: string; servers: ListServer[]; family: Family }, { before, after }: { before: Map<string, Managed>; after: Map<string, Managed> }, context: ListCtx): string[]
{
    const scopes = roots.FAMILIES.filter((other) => other !== family).flatMap((other) => roots.SCOPES[other]);
    const others = cursorMcp.managedSet([{ file: list, scopes, servers }]);
    const taken = new Map([...others].filter(([name]) => after.has(name) && !before.has(name)));
    const edited = heldCopies(file, taken, taken, context, { notes: [] });
    return [...taken.keys()].filter((name) => !edited.includes(name));
}

// The cursor-write steps of a plan (spec D2): one per Cursor file whose managed set the plan's list-write steps change,
// `before` from the lists as they stand. A name Cursor's file already holds as the user's is written only on an answer
// (answers.cursorNames['<name>@<file>']: 'replace' | 'keep'); with none it is a plan error, and `out.taken` names it. A file Cursor's writer
// refuses is a note: no step, and the entries new to Cursor are recorded without it. Reads `out.steps`' list-write
// steps, and marks each upsert set up for Cursor with the file it waits on.
//
// In a workspace (D4a, alfred-code's record), the project file also takes the project scope of each folder above, and
// a change to this folder's project scope writes each member below it too: no member gets a root or a list.
export function cursorSteps(inventory: Inventory, context: ListCtx, out: PlanOut, answers: Answers = {}): CursorWritePlanStep[]
{
    const pathApi = pathFor(context.platform);
    const named = answers.cursorNames || {};
    const steps: CursorWritePlanStep[] = [];
    const workspaceRecord = workspaceRecordOf(inventory, context);
    // a workspace (D4a): the record and its root, when it names one
    const workspaceHere = workspaceRecord && workspaceRecord.root ? { record: workspaceRecord, root: workspaceRecord.root } : null;
    const strip = (upsert: ListUpsert) => { upsert.server = { ...upsert.server, clients: (upsert.server.clients || []).filter((client) => client !== 'cursor') }; };
    const settle = settleOf(out, named);
    // the keys this plan renames or moves, each to its new one
    const moves = new Map<string, string>([
        ...(context.cursorOnlyChanges ?? []).flatMap((change): [string, string][] => (change.server && change.from && change.from !== change.key ? [[change.from, change.key]] : [])),
        ...[...(context.replaced ?? [])].map(([to, from]): [string, string] => [from, to]),
        ...out.steps.flatMap((step): [string, string][] => (step.op === 'mcp-move' ? [[lists.serverKey(step.from), lists.serverKey(step.to)]] : [])),
    ]);
    for (const family of familyOrder(context))
    {
        const writes = out.steps.filter((step): step is ListWriteStep => step.op === 'list-write' && step.family === family);
        if (!writes.length) continue;
        const current = inventory.lists && inventory.lists[family] && !inventory.lists[family].note && !inventory.lists[family].old ? inventory.lists[family] : null;
        const target = context.roots && context.roots[family] ? pathApi.join(context.roots[family], roots.FILES.list) : current ? current.file : null;
        if (!target) continue;
        const scopes = cursorScopes(family, context);
        const beforeServers = current ? current.servers || [] : [];
        const above: string[] = family === 'project' && workspaceHere ? workspaceHere.record.ancestors : [];
        const base = current && current.file === target ? beforeServers : (foundList(inventory, target, pathApi)?.servers || []);
        const beforeSrc = sourcesOf(inventory, context, context.project, above, { own: { file: current && current.file, servers: beforeServers } });
        // with no list yet there are no servers before, so the file a source names counts for nothing
        const ownFile = current ? current.file : target;
        const beforeSources = family === 'project' ? beforeSrc.sources : [{ file: ownFile, scopes, servers: beforeServers }];
        const before = cursorMcp.managedSet(beforeSources);
        const wasForCursor = new Set(beforeServers.filter(forCursor).map(lists.serverKey));
        const upserts = writes.flatMap((write) => write.upserts || []);
        const file = cursorMcp.fileFor(family, context);

        const why = cursorMcp.refusal(cursorMcp.readCursor(file));
        if (why)
        {
            if (upserts.some((upsert) => forCursor(upsert.server))) out.notes.push(`Cursor: ${file} ${why} - not written; Claude Code is`);
            for (const upsert of upserts) if (forCursor(upsert.server) && !wasForCursor.has(lists.serverKey(upsert.server))) strip(upsert);
            continue;
        }

        const replace: string[] = [];
        const fresh = upserts.filter((upsert) => forCursor(upsert.server) && !before.has(upsert.server.name)).map((upsert) => ({ ...upsert, cursorFile: file }));
        settle(takenNames(inventory, context, fresh), replace, (takenEntry) => { for (const upsert of upserts) if (upsert.server.name === takenEntry.name && forCursor(upsert.server)) strip(upsert); });
        // the file each `was` is judged by: a list entry that takes Cursor off waits on it too
        for (const upsert of upserts) if (forCursor(upsert.server) || upsert.was !== undefined) upsert.cursorFile = file;
        for (const drop of writes.flatMap((write) => write.drops || [])) if (drop.was) drop.cursorFile = file;

        // after the answers: a kept name is no longer set up for Cursor
        const afterServers = afterWrite(base, writes.find((write) => write.file === target));
        const afterSrc = sourcesOf(inventory, context, context.project, above, { own: { file: target, servers: afterServers } });
        const afterSources = family === 'project' ? afterSrc.sources : [{ file: target, scopes, servers: afterServers }];
        const after = cursorMcp.managedSet(afterSources);
        const touched = upserts.some((upsert) => forCursor(upsert.server));
        // a name that goes to another listed server keeps the names the same, and is still a change of the file
        const handed = handedOver(beforeSources, afterSources, [ownFile, target]);
        // the folder's own file and its members' are judged apart: a Project server a Local one shadows is in theirs only
        const ownChanged = !sameKeys(before, after) || touched || handed.size > 0;
        const staying = new Set(out.steps.flatMap((step) => (step.op === 'list-write' ? step.upserts.filter((upsert) => forCursor(upsert.server)).map((upsert) => lists.serverKey(upsert.server)) : [])));
        const leaving = { list: ownFile, after: afterServers, moves, staying };
        const leaves = ownChanged ? leavingCursor({ ...leaving, before }) : [];
        if (ownChanged)
        {
            const listsOf = family === 'project' ? afterSrc.lists : [{ file: target, scopes }];
            // a copy Cursor lacks or one edited by hand is left as it is (spec D1): fix's client-drift settles it
            out.notes.push(...handoverNotes(file, handed));
            const hold = heldCopies(file, notHandedOver(before, handed), after, context, out);
            const reapprove = changedCopies(file, before, after, hold, upserts, context, out);
            const shared = sharedListNames(file, { list: target, servers: beforeServers, family }, { before, after }, context);
            steps.push({ op: 'cursor-write', file, family, lists: listsOf, before: [...before.keys(), ...shared], skip: hold, replace, reapprove, ...(leaves.length ? { leaves } : {}), why: `${file}: Cursor's servers from ${target}, the user's own kept as they are` });
            // why a workspace record was read as none, said once (D4a)
            if (family === 'project' && workspaceRecord && workspaceRecord.notes) for (const note of workspaceRecord.notes) if (!out.notes.includes(note)) out.notes.push(note);
        }

        if (family !== 'project') continue;
        // the members below this folder, when its project scope changed for Cursor (D4a)
        const projectOnly = (servers: ListServer[]) => cursorMcp.managedSet([{ file: target, scopes: ['project'], servers }]);
        const projectTouched = upserts.some((upsert) => forCursor(upsert.server) && upsert.server.scope === 'project');
        if (workspaceHere && (projectTouched || !sameKeys(projectOnly(beforeServers), projectOnly(afterServers))))
        {
            const members = memberSteps(inventory, context, out, { record: workspaceHere.record, target, listFile: current && current.file, beforeServers, afterServers, upserts, family, settle });
            const lost = memberLeaving(members.had, leaving, leaves);
            steps.push(...members.steps.map((step) => { const named = lost.get(step.file) ?? []; return named.length ? { ...step, leaves: named } : step; }));
        }

        if (!ownChanged) continue;
        if (!after.size) continue;
        if ([...after.values()].some((managed) => managed.scope === 'local') && roots.gitIgnores(file) === false)
            out.notes.push('.cursor/mcp.json now holds this machine\'s local servers; add it to .gitignore to keep them private');
        if (workspaceHere)
        {
            // a member that is a plain folder of the root's repo: Cursor's CLI reads the root's file there (D4a)
            const own = cursorMcp.managedSet([{ file: target, scopes, servers: afterServers }]);
            const found = context.project !== workspaceHere.root && own.size ? workspace.gitTop(context.project) : { top: null, problem: null };
            const top = found.top;
            if (found.problem) out.notes.push(`could not run git in ${context.project} (${found.problem}) - the check whether it is a folder of ${workspaceHere.root}'s git repo was skipped`);
            let rootReal: string | null = null;
            if (top)
                try { rootReal = fs.realpathSync(workspaceHere.root); }
                catch (caught)
                {
                    const code = errorCode(caught);
                    if (!isAbsent(code)) out.notes.push(`could not resolve ${workspaceHere.root} (${code ?? errorMessage(caught)}) - the check whether ${context.project} is a folder of its git repo was skipped`);
                }
            if (top && top === rootReal)
                out.notes.push(`${context.project} is a folder of ${workspaceHere.root}'s git repo; Cursor's CLI reads ${pathApi.join(workspaceHere.root, '.cursor', 'mcp.json')} there, so these servers reach the editor opened at ${context.project} only. Install them at the root or at Global scope for the CLI`);
        }
        else if (outsideItsRepo(context.project, pathApi, out.notes))
            out.notes.push(`Cursor reads .cursor/mcp.json only from the folder it opens (its git root for the CLI), never a parent's: open Cursor at ${context.project}, or install at Global scope for servers every folder needs`);
    }
    const again = [...new Set(steps.flatMap((step) => step.reapprove || []))];
    if (again.length) out.notes.push(reapproveLine(again));
    return steps;
}

export const reapproveLine = (names: string[]): string => `Cursor asks you to approve ${names.join(', ')} again - it re-asks whenever an entry changes`;
export const keepOf = (catalog: Catalog, value: ServerEntry, row: string | null): ServerEntry => kept.maskCredentials(value, row === null ? undefined : catalog.byId.get(row));

// A copy equal to its list entry, or only behind it (an older pin of the same package and cut-off): the write brings it up.
const sameOrBehind = (copy: ServerEntry, listed: ServerEntry): boolean => deepEqual(copy, listed) || isBehindCopy(copy, listed);

// The managed names a cursor-write leaves alone (spec D1, D9): each the file lacks (a hand removal) or holds with another
// value than its list - one only behind it excepted - compared after kept.maskCredentials. Named in the plan; the names this plan drops are not held.
export function heldCopies(file: string, before: Map<string, Managed>, after: Map<string, Managed>, context: { catalog?: Catalog | undefined; normalizeCopy?: ListCtx['normalizeCopy'] }, out: Pick<PlanOut, 'notes'>): string[]
{
    const catalog = context.catalog || catalogLib.load();
    const have = serversOf(cursorMcp.readCursor(file));
    if (!have) return [];
    const hold: string[] = [];
    // a path difference the caller is about to settle (root-repoint's moved root) is not a hand edit
    const normalize = context.normalizeCopy || ((entry: ServerEntry) => entry);
    for (const [name, managed] of before)
    {
        if (!after.has(name)) continue;
        const copy = Object.hasOwn(have, name) ? have[name] : undefined;
        if (copy === undefined)
        {
            hold.push(name);
            out.notes.push(`${name} is on the list for Cursor but not in ${file} - left; run /alfred-tools:fix`);
        }
        else if (!sameOrBehind(keepOf(catalog, normalize(copy, managed.list), managed.row), keepOf(catalog, normalize(managed.entry, managed.list), managed.row)))
        {
            hold.push(name);
            out.notes.push(`${name}: Cursor's copy in ${file} was changed by hand - left; run /alfred-tools:fix`);
        }
    }
    return hold;
}

// The names Cursor already has whose value this write changes (spec Risks: Cursor asks to approve a changed entry
// again). The value an upsert will hold: its entry when the plan has it, else the registration step's entry, as Cursor's
// bridge copy when the entry has two forms.
function changedCopies(file: string, before: Map<string, Managed>, after: Map<string, Managed>, hold: string[], upserts: ListUpsert[], context: ListCtx, out: PlanOut): string[]
{
    const catalog = context.catalog || catalogLib.load();
    const have = serversOf(cursorMcp.readCursor(file));
    if (!have) return [];
    // the entry each registration step writes (a remove writes none)
    const regOf = new Map((out.steps || []).filter((step): step is RegistrationStep => REG_OPS.includes(step.op)).map((step): [string | null, ServerEntry | undefined] => [lists.regKey(step), step.op === 'mcp-remove' ? undefined : step.entry]));
    const names: string[] = [];
    for (const name of after.keys())
    {
        const copy = Object.hasOwn(have, name) ? have[name] : undefined;
        if (!before.has(name) || hold.includes(name) || copy === undefined) continue;
        const upsert = upserts.find((candidate) => candidate.server.name === name && forCursor(candidate.server));
        if (!upsert) continue;
        const row = upsert.server.row;
        let next: ServerEntry | null | undefined = upsert.server.entry ? (upsert.server.cursorEntry || upsert.server.entry) : null;
        if (!next && upsert.after && regOf.has(upsert.after))
        {
            const entry = regOf.get(upsert.after);
            const two = upsert.server.form === 'two' || (upsert.server.form === undefined && upsert.server.cursorEntry);
            next = two ? cursorMcp.bridgeFormOf(entry, catalog, upsert.server.cursorEntry || null) || entry : entry;
        }
        // Cursor's file holds the entry without the keys only Claude Code reads (alwaysLoad), so compare it that way
        if (next && !deepEqual(keepOf(catalog, copy, row), keepOf(catalog, cursorMcp.forCursor(next), row))) names.push(name);
    }
    return names;
}

