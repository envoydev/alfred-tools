// project-moved: the files a re-pointed Cursor copy runs that helper-missing cannot see - a project with no list, or a
// server in both apps whose Claude Code entry is another launch. They are written with the move, before Cursor's file
// is: after that write nothing finds the state again. A file that is there is left alone.
import fs from 'node:fs';
import * as roots from '../roots/roots.ts';
import * as serenaConfig from '../apply/serena-config.ts';
import { bridgeFileOf, contextArgAt } from '../entries/entry.ts';
import { pathFor } from '../entries/platform.ts';
import { ALFRED_DATA, GITIGNORE_FILE } from '../core/constants.ts';
import { serenaProjectFolderSteps } from './lists.ts';
import { machineOfMove, relativeRoots } from './moved-places.ts';
import { isUnder, relocateEntry } from './moved-paths.ts';
import { FIX_ID } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { PlanStep } from '../plan/types.ts';
import type { FixCtx, MovedChanges, MovedFile, MovedPlaces, ProjectMove } from './types.ts';

// The re-pointed Cursor entries that nothing else reads, as they will be written.
function unseenEntries(context: FixCtx, places: MovedPlaces, change: MovedChanges, move: ProjectMove): ServerEntry[]
{
    const unseen = (name: string): boolean =>
    {
        if (!places.list) return true;
        const server = places.list.servers.find((candidate) => candidate.name === name);
        return Boolean(server?.cursorEntry && server.clients.includes('claude'));
    };
    return change.cursor.flatMap(({ file, names }) =>
    {
        const entries = places.cursor.find((place) => place.file === file)?.entries ?? [];
        return entries.filter(([name]) => names.includes(name) && unseen(name)).map(([, entry]) => relocateEntry(entry, move, machineOfMove(context)));
    });
}

// The copied files an entry runs, each with the step that writes it.
function filesOf(context: FixCtx, entry: ServerEntry): MovedFile[]
{
    const pathApi = pathFor(context.platform);
    const absolute = (written: string): string => roots.absOf(written, machineOfMove(context));
    const out: MovedFile[] = [];
    const helper = roots.helperPathOf(entry.headersHelper);
    if (helper) out.push({ op: 'write-helper', file: absolute(helper) });
    const bridge = bridgeFileOf(entry);
    if (bridge)
    {
        const file = absolute(bridge);
        out.push({ op: 'write-bridge', file }, { op: 'write-helper', file: pathApi.join(pathApi.dirname(file), roots.FILES.helper) });
    }
    const contextFile = entry.args?.[contextArgAt(entry)];
    if (typeof contextFile === 'string' && pathApi.basename(contextFile) === roots.FILES.serenaContext) out.push({ op: 'write-serena-context', file: absolute(contextFile) });
    return out;
}

export function movedFileSteps(context: FixCtx, places: MovedPlaces, change: MovedChanges, move: ProjectMove): PlanStep[]
{
    const pathApi = pathFor(context.platform);
    const machine = machineOfMove(context);
    // the root of this project that holds a path, the deepest one: the root the entry names
    const here = relativeRoots(context).map((rel) => pathApi.join(move.to, rel)).sort((left, right) => right.length - left.length);
    const rootOf = (file: string): string | undefined => here.find((root) => isUnder(file, root, context.platform));
    const ignores = new Map<string, PlanStep>();
    const writes = new Map<string, PlanStep>();
    const inRoot = (root: string): void =>
    {
        if (pathApi.basename(root) === ALFRED_DATA || fs.existsSync(pathApi.join(root, GITIGNORE_FILE))) return;
        ignores.set(root, { op: 'root-ignore', path: root, why: `${root}: its .gitignore keeps the key file, the list and the data out of git` });
    };
    const write = (op: MovedFile['op'], file: string): void =>
    {
        const root = rootOf(file);
        if (root === undefined || fs.existsSync(file)) return;
        inRoot(root);
        const folder = pathApi.dirname(file);
        writes.set(`${op} ${folder}`, { op, path: folder, why: `${file}: Cursor's copy runs it` });
    };
    const serenaHome = (home: string): void =>
    {
        const root = rootOf(home);
        const file = serenaConfig.configOf(home);
        if (root === undefined || !serenaConfig.editableHome(home, { platform: context.platform }).ok || 'error' in serenaConfig.folderValue(home)) return;
        // a config that is there is changed only where it still keeps the projects in the old folder
        if (fs.existsSync(file) && !isUnder(serenaConfig.folderCurrent(file) ?? '', move.from, context.platform)) return;
        const steps = serenaProjectFolderSteps({ id: FIX_ID.serenaProjectFolder, name: file, scope: null, file, path: home, found: '' }).filter((step) => step.op !== 'serena-folder-move');
        if (!steps.length) return;
        inRoot(root);
        for (const step of steps) writes.set(`${step.op} ${file}`, step);
    };
    // a file Claude Code's entry names too is helper-missing's: that entry still finds it after the move
    const claude = [...places.registrations, ...change.adds].map(({ entry }) => relocateEntry(entry, move, machine));
    const theirs = new Set(claude.flatMap((entry) => filesOf(context, entry)).map(({ file }) => file));
    for (const entry of unseenEntries(context, places, change, move))
    {
        for (const { op, file } of filesOf(context, entry)) if (!theirs.has(file)) write(op, file);
        const home = entry.env?.['SERENA_HOME'];
        if (home) serenaHome(roots.absOf(home, machine));
    }
    return [...ignores.values(), ...writes.values()];
}
