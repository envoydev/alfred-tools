// The plan's types: the context a plan and its asks are made in, here, and - re-exported, so every reader imports this
// one file - the files the commands write (files/types.ts), the plan file (steps/types.ts), the questions
// (questions/types.ts) and one MCP pick as planMcp settles it (pick/types.ts).
import type { Env, ServerEntry } from '../core/types.ts';
import type { Catalog, CatalogRow } from '../catalog/types.ts';
import type { Current, Machine, Root } from '../entries/types.ts';
import type { Installed } from '../inventory/types.ts';
import type { OwnEntry, Live, ListServer } from '../mcps-list/types.ts';
import type { Family, Workspace } from '../roots/types.ts';
import type { CursorRead, Managed } from '../cursor/types.ts';
import type { LocationAnswer } from './files/types.ts';
import type { Question } from './questions/types.ts';
import type { CursorWritePlanStep, ListDrop, ListUpsert, OwnPlan, PlannedServer, PlanStep, Taken } from './steps/types.ts';

export type * from './files/types.ts';
export type * from './questions/types.ts';
export type * from './steps/types.ts';
export type * from './pick/types.ts';

// What the settings file guards (read guard, start limit guard) need to find Claude Code's settings: the platform, the home, and the env that may name CLAUDE_CONFIG_DIR.
export interface SettingsCtx
{
    platform: string;
    home: string;
    env?: Env | undefined;
}

// A settings file read: its text (null when absent), and `unreadable` when it is there and cannot be read.
export type TextReader = (file: string) => { text: string | null; unreadable: boolean };

// The folder reads that find the config dirs under a home: each answers null or false where the disk says no.
export interface DirProbe
{
    names: (dir: string) => string[] | null; // a folder's names, null when it cannot be listed
    realPath: (dir: string) => string | null; // a folder's real path, null when it is not there or loops
    isFile: (file: string) => boolean;
    text: (file: string) => string | null; // a file's text, null when it cannot be read
}

// What the settings-file guards read from the disk, handed in by effects.ts: a settings file, and the folders under a home.
export interface SettingsReads
{
    readText: TextReader;
    dirProbe: DirProbe;
}

// What a repair's tail reads from the disk, handed in by effects.ts: the catalog when the context has none, and Cursor's file.
export interface RepairReads
{
    catalog: () => Catalog;
    readCursorFile: (file: string) => CursorRead;
}

// The settings file the deny rules go in, and which of the wanted rules it lacks - `bad` for one that is not a settings object.
export type ReadGuard = { file: string; bad: true; rules?: undefined } | { file: string; rules: string[]; bad?: undefined };

// The settings file MCP_TIMEOUT goes in, and whether its env lacks it - `bad` for one that is not a settings object.
export type StartTimeoutRead = { file: string; missing: boolean; bad?: undefined } | { file: string; bad: true; missing?: undefined };

// ---- the context a plan is made in ------------------------------------------------------------------------------------

// A root a planned step writes into: its helper, bridge, serena context, a key name, or only the root itself.
export interface RootUse
{
    family: Family;
    root: string;
    helper?: boolean;
    bridge?: boolean;
    serenaContext?: string; // the folder the context file goes in: serena's home, or the root
    exclude?: string[]; // the tools macos-mcp's exclude file in the root leaves out
    committed?: boolean;
    cursorOnly?: boolean; // the helper or context is for a server set up for Cursor only
    key?: { file: string; name: string; names?: string[] };
}
export interface RootMove
{
    family: Family;
    name: string;
    from: string;
    to: string;
}
interface ClientsOnly
{
    key: string;
    clients: string[];
    form: string | null;
}
// What makeCtx hands out: the machine, the project, and a live registration reader.
export interface MadeCtx extends Machine
{
    machine: { docker?: boolean | undefined };
    alfredHere?: boolean;
    readLive: (name: string, scope: string) => ServerEntry | undefined;
}
// What limits the scopes a pick is offered: the apps it ends with and, for configure, what the server has now.
export interface ScopeLimits
{
    clients?: string[] | undefined;
    now?: { scope: string; clients: string[]; keyed: boolean } | null | undefined;
}
// A change planMcp records for a server that ends, or stays, set up for Cursor only.
export interface CursorOnlyChange
{
    key: string; // mcp:<name>~<scope> it ends under
    from: string | null; // the key it has now, null for a fresh one
    server: PlannedServer | null; // null: the server leaves the list
    leavesClaude: ServerEntry | null; // Claude Code's entry now, when its copy is removed at the end
}
// What the list and Cursor steps read: the machine and its roots, the root uses they add to, and what planMcp recorded.
export interface ListCtx extends Machine
{
    uses: RootUse[];
    clientsFor?: Map<string, string[]> | undefined;
    formFor?: Map<string, string | null> | undefined;
    clientsOnly?: ClientsOnly[] | null | undefined;
    imported?: Set<string> | undefined; // the keys listSteps imported, which no change of the plan names
    cursorOnlyChanges?: CursorOnlyChange[] | undefined;
    replaced?: Map<string, string> | undefined; // the new key of a Cursor-only server that Claude Code gains -> its old key
    closing?: PlanStep[] | undefined; // the steps that run after Cursor's files are written
    cursorNames?: Record<string, string> | undefined; // answers.cursorNames
    recordEntries?: Record<string, OwnEntry[]> | undefined;
    recordLive?: Live | undefined;
    normalizeCopy?: ((entry: ServerEntry, list?: string | null) => ServerEntry) | undefined; // `list`: the file the copy comes from
    rootMoves?: RootMove[] | undefined; // the root files a root change moves (planRootChange)
}
// The plan's own context: makeCtx's, the changes it plans, and what planMcp records for the lists.
export interface PlanCtx extends MadeCtx, ListCtx
{
    machine: { docker?: boolean | undefined };
    changing: Set<string>;
    rootMoves: RootMove[];
}
// Where a Cursor file is and the catalog its rows come from: update.ts passes its own.
export interface CursorPlaceCtx
{
    platform: string;
    project?: string | undefined;
    home?: string | undefined;
    env?: Env | undefined;
    catalog?: Catalog | undefined;
}
// The part of a plan the step makers add to: fix.ts passes its own.
export interface PlanOut
{
    steps: PlanStep[];
    notes: string[];
    errors: string[];
    taken?: Taken[] | undefined;
    held?: string[] | undefined; // names a member's refused file keeps running: plan() makes each an error
}
// What a repair's tail is given: where it runs, the catalog, and the notes it adds to (fix.ts and update.ts).
export interface RepairCtx
{
    platform: string;
    project?: string | undefined;
    home: string;
    env?: Env | undefined;
    catalog?: Catalog | undefined;
    notes?: string[] | undefined;
    exists?: ((file: string) => boolean) | undefined;
}
// What a plan writes into one root: its helper, bridge and serena context, whether a project-scope server names it,
// and the key names each key file gets.
export interface RootWrite
{
    family: Family;
    root: string;
    helper: boolean;
    bridge: boolean;
    serenaContext: Set<string>; // the folders the context file goes in
    exclude: string[] | null; // the tools macos-mcp's exclude file in the root leaves out
    committed?: boolean;
    // a server Claude Code has needs the helper, or serena's context: the plan's line says so
    helperForClaude?: boolean;
    contextForClaude?: boolean;
    keys: Map<string, string[]>;
}
// What a registration step uses of its roots (useRoots).
export interface RootUses
{
    helper?: boolean;
    bridge?: boolean;
    serenaContext?: string | undefined;
    exclude?: string[] | undefined;
    keyFile?: string | null;
    keyName?: string | null | undefined;
    keyNames?: string[];
    data?: string | null;
    cursorOnly?: boolean; // the server the helper or context is for is set up for Cursor only
}
// A list as a plan finds it: its servers and own entries, or none with why.
export interface FoundList
{
    servers: ListServer[];
    own: OwnEntry[];
    state?: string | undefined;
}
// What a plan writes to one list file.
// What the Cursor-only changes add to one list file.
export type FamilyListPlan = Pick<ListPlan, 'family' | 'upserts' | 'drops'> & { file: string };
// What a repair's tail takes beyond its steps: the entries to refill or re-point, the apps and forms to keep, and the re-pointing.
export interface RepairOptions
{
    refresh?: { name: string; scope: string }[];
    repoint?: { name: string; scope: string }[];
    clientsFor?: Map<string, string[]> | undefined;
    bridgeFor?: Set<string> | undefined;
    normalize?: ((entry: ServerEntry) => ServerEntry) | undefined;
}
export interface ListPlan
{
    family: Family;
    upserts: ListUpsert[];
    drops: ListDrop[];
    own: OwnPlan | null;
    next?: OwnEntry[];
}
export interface PlanOptions
{
    catalog?: Catalog;
    env?: Env;
    home?: string;
    exists?: (file: string) => boolean;
    isDir?: (file: string) => boolean;
    machine?: { docker?: boolean | undefined } | undefined;
    readLive?: (name: string, scope: string) => ServerEntry | undefined;
    connectors?: string[] | null;
}

// The context the asks are made in: the machine, the roots answered so far, and the home whose key files are read
// (null: none outside the project).
export interface AskCtx extends Machine
{
    keyHome?: string | null | undefined;
    catalog?: Catalog | undefined;
}

// A key name D9 offers, with the first file that fills it.
export interface NameAt
{
    name: string;
    file: string;
}
// Where a route's key is, by name only.
export interface KeyState
{
    variable: string;
    kind: 'helper' | 'stdio';
    scope: string;
    files: string[];
    names: NameAt[];
    found: NameAt | null;
    old: NameAt[];
}

// One option of a pick question: its catalog group, label and description, and what it picks.
export interface PickItem
{
    group: { id: string; label: string };
    label: string;
    description: string;
    row?: CatalogRow;
    target?: (Installed & { key?: undefined }) | { kind: 'own' | 'root'; key: string; name?: undefined; scope?: undefined };
}

// What one tool's questions start from: the route, scope and name answered so far, the registration configure changes,
// and, for an install, this row's registrations at other scopes.
export interface ToolOpts
{
    route?: string | null | undefined;
    scope?: string | null | undefined;
    name?: string | null | undefined;
    current?: Partial<Current> | null | undefined;
    context?: AskCtx | null | undefined;
    catalog?: Catalog | undefined;
    copyOf?: Installed[] | undefined;
    limits?: ScopeLimits | undefined;
}

// A place a location question offers: its side, the root folder, and a label, description or answer of its own.
export interface Place
{
    side: string;
    root?: Root | undefined;
    label?: string | undefined;
    description?: string | undefined;
    answer?: LocationAnswer | undefined;
}

// A list entry whose copy in one app was edited or removed by hand, as the drift question reads it.
export interface DriftAsk
{
    name: string;
    scope: string;
    app: string;
    appLabel?: string | undefined;
    change: string;
    keyGuard?: boolean | undefined;
    keyEmpty?: boolean | undefined;
    rowGone?: boolean | undefined;
    onCursorOnly?: boolean | undefined;
    inherited?: string | null | undefined;
}

// One tool's questions: scope and name `first` for a row with a data folder, then the rest, the location answers, and
// the one location left when none is asked.
export interface ToolAsk
{
    first: Question[] | null;
    questions: Question[];
    answers: Record<string, LocationAnswer>;
    only: LocationAnswer | null;
}

// How a plan settles the names a Cursor file already holds that its list does not mark for Cursor: 'keep' runs `onKeep`,
// 'replace' is pushed to `replace`, and no answer is a plan error.
export type SettleTaken = (taken: Taken[], replace: string[], onKeep: (takenEntry: Taken) => void) => void;
// The server that takes a name over in a Cursor file: its scope, and its folder when a folder above lists it.
export interface Handover
{
    scope: string;
    folder: string | undefined;
}
// What tells the servers that leave Cursor: the managed set before the write, the path of the family's own list as read
// (`list`), that list's servers after the write, the keys this plan renames or moves, and the keys that stay in Cursor.
export interface LeavingInput
{
    before: Map<string, Managed>;
    list: string;
    after: ListServer[];
    moves: Map<string, string>;
    staying: Set<string>;
}
// What memberSteps returns: the member steps, and each member file's managed set before and after the write.
export interface MemberPlan
{
    steps: CursorWritePlanStep[];
    had: Map<string, Map<string, Managed>>;
    managed: Map<string, Map<string, Managed>>;
}
// What memberSteps reads of the project's list change: the workspace, the root's list file and its servers before and after,
// the upserts, and how a taken name is settled.
export interface MemberInput
{
    record: Workspace;
    target: string;
    listFile: string | null | undefined;
    beforeServers: ListServer[];
    afterServers: ListServer[];
    upserts: ListUpsert[];
    family: Family;
    settle: SettleTaken;
}
