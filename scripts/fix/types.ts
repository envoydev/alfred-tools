// The shapes of the fix engine: the context a detector reads, the machine it looks through, a finding and what each kind
// of fix returns. A finding crosses the --json and --questions boundary (stored - do not rename).
import type { Env, MachineProbe, ServerEntry } from '../core/types.ts';
import type { Catalog, CatalogRow, CatalogRules } from '../catalog/types.ts';
import type { Roots } from '../entries/types.ts';
import type { Inventory, InvRegistration } from '../inventory/types.ts';
import type { Family, ShippedKind } from '../roots/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { FetchJob, JobStep } from '../apply/types.ts';
import type { ListCtx, PlanStep, Question } from '../plan/types.ts';
import type { CursorPlace } from '../cursor/types.ts';
import type { Log, RunCli } from '../apply/types.ts';

// The machine probe lives in core/types.ts, beside the other shapes every command reads.
export type { MachineProbe, RunResult } from '../core/types.ts';
// What a detector, a fix and a steps function read.
export interface FixCtx
{
    inventory: Inventory;
    catalog: Catalog;
    platform: string;
    arch: string;
    env: Env;
    home: string;
    rules: CatalogRules;
    machine: MachineProbe;
    data: string | null;
}

// A folder a fix needs from the user: the --input key and the question.
interface FindingInput
{
    id: string; // stored - do not rename
    prompt: string; // stored - do not rename
}

// What a registration fix writes, as its detector proposed it.
export interface Proposal
{
    SERENA_HOME?: string; // stored - do not rename
    python?: string; // stored - do not rename
    from?: string; // stored - do not rename
    path?: string; // stored - do not rename
    what?: string; // stored - do not rename
    command?: string; // stored - do not rename
    paths?: { key: string; from: string; to: string }[]; // stored - do not rename
    file?: string; // stored - do not rename
    own?: string[]; // stored - do not rename
    [envName: string]: unknown;
}

// One known problem found: its fix row, the registration or file it is on, what was found, and what each detector adds.
export interface Finding
{
    id: string; // stored - do not rename
    row?: string | null; // stored - do not rename
    name: string; // stored - do not rename
    scope: string | null; // stored - do not rename
    found: string; // stored - do not rename
    blocked?: string; // stored - do not rename
    note?: string | null | undefined; // stored - do not rename
    input?: FindingInput; // stored - do not rename
    proposal?: Proposal; // stored - do not rename
    kind?: string; // stored - do not rename
    symptom?: string; // stored - do not rename
    documented?: boolean; // stored - do not rename
    keyName?: string; // stored - do not rename
    cursorOnly?: boolean; // stored - do not rename
    onCursorOnly?: boolean; // stored - do not rename
    apps?: string[]; // stored - do not rename; the apps a repair of a shared file or download restarts, where a Cursor-only server uses it
    roots?: Roots; // stored - do not rename
    want?: string; // stored - do not rename
    app?: string; // stored - do not rename
    driftKey?: string; // stored - do not rename
    change?: string; // stored - do not rename
    keyGuard?: boolean; // stored - do not rename
    keyEmpty?: boolean; // stored - do not rename
    inherited?: string | null; // stored - do not rename
    alfred?: boolean; // stored - do not rename
    declined?: boolean; // stored - do not rename
    declineId?: string; // stored - do not rename
    path?: string; // stored - do not rename
    shipped?: string; // stored - do not rename
    bridged?: boolean; // stored - do not rename
    family?: Family; // stored - do not rename
    servers?: ListServer[]; // stored - do not rename
    record?: string | null; // stored - do not rename
    rules?: string[]; // stored - do not rename
    file?: string | null; // stored - do not rename
    shared?: boolean; // stored - do not rename
    list?: string; // stored - do not rename
    rowGone?: boolean; // stored - do not rename
    chain?: string[]; // stored - do not rename
    route?: string | null | undefined; // stored - do not rename
    from?: number | null; // stored - do not rename
    fixes?: { secrets: boolean; helper: boolean; signIns: boolean; unignore: string[] }; // stored - do not rename
    tailOnly?: boolean; // stored - do not rename
    listOnly?: boolean; // stored - do not rename
    moveFrom?: string; // stored - do not rename
    moveTo?: string; // stored - do not rename
    unmanaged?: string[]; // stored - do not rename
    holders?: string[]; // stored - do not rename
    afterNote?: string; // stored - do not rename
    clients?: string[]; // stored - do not rename
    cursor?: boolean; // stored - do not rename
}
// A default root this plugin renamed: the folder under its former name and the one it is now (spec D3).
export interface MovedRoot
{
    from: string;
    to: string;
}
// A path project-relative-path writes out: where it is (an env key, the arg after a flag, or the helper), as written,
// as it will be, and as it means today when the two differ.
export interface PathChange
{
    in: string;
    key: string;
    from: string;
    to: string;
    was: string;
}
// Where a drifted copy was found: its list, its family, Cursor's file, the folder above it inherits from, and what Keep
// would risk.
export interface DriftWhere
{
    list: string;
    family: Family;
    file?: string | null;
    inherited?: string | null;
    keyGuard?: boolean;
    keyEmpty?: boolean;
    rowGone?: boolean;
}
// One arg as keep-guard.ts compares it: the name it goes by, and its value.
export interface ArgField
{
    name: string;
    value: unknown;
}
// A field the mask does not know (keep-guard.ts): `path` where it sits, `id` what both copies call it, `value` as it is
// written and `secret` the part of it that would be the credential.
export interface UnknownField
{
    path: string;
    id: string;
    value: unknown;
    secret: unknown;
}
// What Keep of one drifted copy is judged on (keep-guard.ts): the list's server, the changed app and its copy.
export interface KeepQuestion
{
    server: ListServer;
    app: string;
    copy: ServerEntry;
    row: CatalogRow | null | undefined;
    rowGone: boolean;
    inherited: string | null | undefined;
    registrations: InvRegistration[];
    place: CursorPlace;
}
// A file this plugin copied that a managed registration names: the file, its root, which file it is, and the registration.
export interface ShippedFile
{
    file: string;
    root: string;
    kind: ShippedKind;
    registration: InvRegistration;
    apps?: string[]; // whose servers start with the file, where a Cursor-only server uses it
}

// A registration fix: the entry as read, edited; a machine fix: what it did; a file fix: the plan steps that repair it.
export type Detector = (context: FixCtx) => Finding[];
export type RegistrationFix = (entry: ServerEntry, finding: Finding, context: FixCtx, input: Record<string, string>) => ServerEntry;
export interface MachineFixResult
{
    ok: boolean;
    detail: string;
    restart?: boolean;
    fetch?: JobStep | null;
}
export type MachineFix = (finding: Finding, context: FixCtx) => MachineFixResult;
export type FileSteps = (finding: Finding, context: FixCtx, input: Record<string, string>, notes?: string[]) => PlanStep[];

// detectAll's result (stored - do not rename: --json prints it).
export interface Detected
{
    found: Finding[]; // stored - do not rename
    held: { id: string; why: string }[]; // stored - do not rename
    own: { name: string; scope: string }[]; // stored - do not rename
    notes: string[]; // stored - do not rename
    afterMove?: Finding[]; // stored - do not rename: set only while a folder move waits (spec D3)
}
// The asks as data (stored - do not rename: --questions prints them): the three-way choice, the picks four a call, and
// each drifted copy's question with what its labels answer.
export type DriftQuestion = Question & { answers: Record<string, string>; askAfter?: { id: string; answers: string[] } };
export interface FixQuestions
{
    choose: Question | null; // stored - do not rename
    pick: Question[][]; // stored - do not rename
    drift: DriftQuestion[][]; // stored - do not rename
}
// The flags the fix command reads: the names of those that stand alone, and of those that take the next word as their value.
export type SwitchFlag = 'detect' | 'questions' | 'json';
export type ValueFlag = 'apply' | 'only' | 'input' | 'project' | 'tmp' | 'data';
export interface FixArgs
{
    input: Record<string, string>;
    detect?: boolean;
    questions?: boolean;
    json?: boolean;
    apply?: string;
    only?: string;
    project?: string;
    tmp?: string;
    data?: string;
}
// What applyFixes is narrowed and run with.
export interface FixOptions
{
    only?: string | undefined;
    name?: string | undefined;
    scope?: string | undefined;
    input?: Record<string, string>;
    tmp?: string | undefined;
    log?: Log;
    runCli?: RunCli;
    fetchFile?: string | false | undefined;
    quietRecheck?: boolean | undefined;
    // false: print no restart line - update prints its own once, after every step it ran
    restart?: boolean | undefined;
}
// applyFixes' result.
export interface FixRun
{
    applied: Finding[];
    skipped: Finding[];
    failed: string | null;
    remaining: Finding[];
    steps: number;
    fetchFile: string | null;
    fetch: FetchJob | null;
    gone: boolean;
    tmp: string | null;
}

// Where an Atlassian sign-in's bridge, helper and name line go for a registration at one scope, and what stops the move now: the
// family's root, the key files the bridge reads, the reason git would commit the key file (which also holds the name line back),
// and the first reason the move waits (null where it may go).
export interface NamePlace
{
    root: string | null;
    files: string[];
    ignore: string | null;
    blocked: string | null;
}

// An Atlassian sign-in found in an older form, with where its bridge form would go: the registration, list entry or server it is
// on, its route, and the place.
export interface NameWanting
{
    target: { rowId: string | null; name: string; scope: string };
    route: string | null | undefined;
    place: NamePlace;
    mode: 'move' | 'bridge' | 'plain';
}

// A list entry's move to a new form: the entry's new form, null when it needs no move.
export type EntryMove = (entry: ServerEntry) => ServerEntry | null;
// A list server with its forms moved, and the form Cursor runs.
export interface MovedServer
{
    server: ListServer;
    runs: ServerEntry;
    normalizeCopy?: ListCtx['normalizeCopy'];
}
// A member's bridge copy that is this plugin's own, on the list's URL, with the pin and cut-off it holds.
export interface OwnBridgeCopy
{
    copy: ServerEntry;
    version: string;
    cutoff: string;
}

// project-moved: a project the user moved - the old folder, this project, and this project's root folder.
export interface ProjectMove
{
    from: string;
    to: string;
    root: string;
}
export interface ProjectMoves
{
    moved: ProjectMove[];
    unclear: ProjectMove[];
}
// What the folder an entry names is: the project's old one, perhaps another project, or a project of its own.
export type Verdict = 'moved' | 'unclear' | 'its own';
// One path of a value that may list several: where it is written and, where it is one, its absolute folder.
export interface PathPart
{
    start: number;
    end: number;
    written: string;
    folder: string | null;
}
// One place a path names a root folder: the project the root is in, the root's path inside it, and whether what follows
// is a file the plugin copies there.
export interface RootMention
{
    from: string;
    rel: string;
    // what follows the root, with `/`; whether it is a plugin file where a writer puts one; and whether the path is one of
    // a list's
    rest: string;
    plugin: boolean;
    split: boolean;
}
// An entry of a Cursor file and the old folder whose root it names. `above`: the workspace folder above this project
// whose install may have written the entry, and which then follows it.
export interface NamedFolder extends RootMention
{
    name: string;
    above?: string | undefined;
    catalog?: boolean;
}
// One of this project's Cursor files, or a workspace member's: the entries that count as the plugin's, every entry it
// holds besides, and, where the reader refuses it, its text and why. Where the project lost its list, `taken` has the
// entries counted by their launch, each with the folders it follows, and `left` the ones that stay the user's.
export interface CursorPlaceRead
{
    file: string;
    member: string;
    entries: [string, ServerEntry][];
    others: [string, ServerEntry][];
    taken: ReadonlyMap<string, ReadonlySet<string>>;
    left: NamedFolder[];
    raw: string;
    why: string | null;
}
// Everything that may name an old project folder, as read.
export interface MovedPlaces
{
    registrations: InvRegistration[];
    own: InvRegistration[];
    list: { file: string; servers: ListServer[] } | null;
    cursor: CursorPlaceRead[];
}
// An old folder that entries of the user's in Cursor's files still name, with the files and the entries.
export interface LeftFolder
{
    move: ProjectMove;
    entries: { file: string; name: string }[];
    above: string | undefined;
    unclear: boolean;
}
// A copied file a re-pointed entry runs, with the step that writes it.
export interface MovedFile
{
    op: 'write-bridge' | 'write-helper' | 'write-serena-context';
    file: string;
}
// What a moved project's steps change.
export interface MovedChanges
{
    servers: { server: ListServer; next: ListServer }[];
    replaces: { registration: InvRegistration; entry: ServerEntry }[];
    adds: { server: ListServer; entry: ServerEntry }[];
    cursor: { file: string; names: string[] }[];
    refused: { file: string; why: string }[];
    own: string[];
}

// A server whose npx download fix looks at, with the app that runs this entry of it.
export interface NpxServer
{
    app: 'claude' | 'cursor';
    registration: InvRegistration;
}
