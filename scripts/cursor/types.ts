// The shapes cursor/ reads and writes: Cursor's mcp.json as read, the servers the lists set up for it, a write step.
import type { Env, Outcome, ServerEntry, ServerMap } from '../core/types.ts';
import type { Catalog } from '../catalog/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { CURSOR_APP } from './constants.ts';

export type CursorApp = (typeof CURSOR_APP)[keyof typeof CURSOR_APP];
// A cursor-write's outcome, with what it did to the file once it succeeded.
export interface CursorOutcome extends Outcome
{
    cursor?: CursorApp;
}

// Cursor's <folder>/.cursor/mcp.json: Cursor's own file, its key read by name.
export interface CursorDoc
{
    mcpServers: Record<string, unknown>; // Cursor's - do not rename; each entry as the file holds it
    [key: string]: unknown;
}
// A file read: its document and its servers of the shape Claude Code writes, where it has them (`ok`, or `absent` -
// none yet), else why not. An entry of another shape is in `doc` only: the user's own is carried through unchanged.
export type CursorRead =
    | { state: 'ok'; doc: CursorDoc; servers: ServerMap; lineEnd: string; text: string }
    | { state: 'absent'; doc: CursorDoc; servers: ServerMap; lineEnd: string }
    | { state: 'symlink' | 'bad' | 'shape'; doc: null; lineEnd: string; error?: string | undefined };

// A server a list sets up for Cursor: its entry for Cursor, its scope and list, and the row, route and key it holds.
export interface Managed
{
    entry: ServerEntry;
    scope: string;
    list: string;
    row: string | null;
    route: string | null | undefined;
    key: string | null;
    cursorOnly?: boolean; // set up for Cursor and not for Claude Code
}

// A list Cursor's file is written from: the file, the scopes it gives, and its servers.
export interface ListSource
{
    file: string;
    scopes: string[];
    servers: ListServer[];
    folder?: string | undefined; // the workspace folder above that the list belongs to
}

// Where a masked value is taken back from: the file's entries, the names it held for the list, and Claude Code's
// registrations.
export interface KeptSources
{
    catalog: Catalog;
    held: ServerMap;
    before: string[];
    registrationOf: (name: string, scope: string) => ServerEntry | undefined;
}

// A server whose entry still holds the marker: the fields that do, by path.
export interface Unfilled
{
    name: string;
    fields: string[];
}

// The cursor-write step.
export interface CursorWriteStep
{
    file: string;
    family?: string;
    lists?: { file: string; scopes: string[] }[];
    before?: string[];
    skip?: string[];
    replace?: string[];
    only?: string[];
    // names this write fails without writing anything for, when it cannot write each of them
    mustWrite?: string[]; // stored - do not rename
}

// What a Cursor write is given: the catalog, and where Claude Code's registration of a server is read from.
export interface CursorCtx
{
    catalog?: Catalog | undefined;
    env?: Env | undefined;
    project?: string | undefined;
}

// Cursor's file of a family as the inventory gives it.
export interface CursorOf
{
    file: string;
    state: CursorRead['state'];
    names: string[];
    entries: Record<string, ServerEntry>;
}

// Where a Cursor file is looked for: the platform, the project and the home (or the env it is read from).
export interface CursorPlace
{
    platform: string;
    project?: string | undefined;
    home?: string | undefined;
    env?: Env | undefined;
}
