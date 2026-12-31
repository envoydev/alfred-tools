// THE LIST - <root>/mcps.json (spec D1, 0.5.0). One per scope family's root folder: every server the plugin manages in
// that family, the apps each one is written to, and the servers the user left on their own (`own`, the record's entries
// unchanged). Read and written only here. A server's entry never holds a key value: a stdio key field holds kept.MARKER
// and `key` names its variable in .mcps-secrets.
//
// The write follows the record's rules (D8 of 0.2.0): a temporary file then a rename; an unchanged list is not rewritten;
// a list from a newer version, or one that cannot be read, is never replaced; a file that is not JSON is kept as
// <file>.bak first; the file goes when both arrays are empty.
import fs from 'node:fs';
import path from 'node:path';
import * as roots from '../roots/roots.ts';
import * as keys from '../keys/keys.ts';
import * as kept from '../core/kept.ts';
import { deepEqual, stripBom } from '../core/json-file.ts';
import { errorCode, isRecord } from '../core/guards.ts';
import { isListServer, isOwnEntry, isStepEnd } from './guards.ts';
import { replaceFile } from '../core/replace-file.ts';
import { pathFor } from '../entries/platform.ts';
import { launcherParts } from '../entries/launcher.ts';
import type { Outcome, ServerEntry } from '../core/types.ts';
import type { CatalogRow } from '../catalog/types.ts';
import type { TokenField } from '../keys/types.ts';
import type { Registration } from '../entries/types.ts';
import type { Family, InventoryView, RootsCtx } from '../roots/types.ts';
import type { ListChanges, ListRead, ListServer, Live, McpsList, OldRecord, OwnEntry, ReadState, StepLike } from './types.ts';
import { removeFile } from '../core/tree.ts';

export const LIST_VERSION = 1;

const newerOrBad = (version: unknown): ReadState => (typeof version === 'number' && version > LIST_VERSION ? 'newer' : 'bad');
// A file of `version` holding a servers list, as the list and the old record are: null when it is missing; else its
// document and servers, or the note on why it reads as empty - unreadable, not JSON, newer, another version or no
// servers list - with its state. Never throws.
function readVersioned(file: string, version: number, parse: (text: string) => unknown = (text) => JSON.parse(stripBom(text))): { doc: Record<string, unknown>; servers: unknown[] } | { note: string; state: ReadState } | null
{
    let text: string;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (caught) { const code = errorCode(caught); return code === 'ENOENT' || code === 'ENOTDIR' ? null : { note: `${file} cannot be read (${code}) - read as empty`, state: 'unreadable' }; }
    let doc: unknown;
    try { doc = parse(text); }
    catch { return { note: `${file} is not JSON - read as empty`, state: 'bad' }; }
    const found = isRecord(doc) ? doc['version'] : undefined;
    if (isRecord(doc) && found !== version && newerOrBad(found) === 'newer')
        return { note: `${file} is version ${found}, newer than this plugin's ${version} - read as empty`, state: 'newer' };
    const servers = isRecord(doc) ? doc['servers'] : undefined;
    if (!isRecord(doc) || found !== version || !Array.isArray(servers))
        return { note: `${file} is version ${JSON.stringify(doc && found)} or has no servers list - read as empty`, state: 'bad' };
    return { doc, servers };
}

// The list file. Missing: null. Unreadable, not JSON, another version or another shape: empty with a note and its state
// (readOldRecord's meanings). Never throws.
export function readList(file: string): ListRead | null
{
    // the former name's marker (spec D2) - it is JSON-safe, so the text is swapped before the parse
    const read = readVersioned(file, LIST_VERSION, (text) => JSON.parse(stripBom(text).replaceAll(kept.OLD_MARKER, kept.MARKER)));
    if (read === null) return null;
    if ('note' in read) return { version: LIST_VERSION, servers: [], own: [], ...read };
    const { doc, servers } = read;
    const own = doc['own'];
    const out: McpsList = {
        version: LIST_VERSION,
        servers: servers.filter(isListServer),
        own: Array.isArray(own) ? own.filter(isOwnEntry) : [],
    };
    if (doc['cursorOffer'] === 'declined') out.cursorOffer = 'declined';
    return out;
}

export const listFile = (root: string): string => path.join(root, roots.FILES.list);

// Where the commands look for a family's list: oldRecordFiles' folders, in its order, with the list's name.
export function listFiles(inventory: InventoryView, family: Family, context: RootsCtx): string[]
{
    const pathApi = pathFor(context.platform);
    return oldRecordFiles(inventory, family, context).map((file) => pathApi.join(pathApi.dirname(file), roots.FILES.list));
}

export const serverKey = (server: { name: string; scope: string }): string => `mcp:${server.name}~${server.scope}`;

// The registration a plan step leaves in place: a move's destination, else its own name and scope. null for a step that
// is no registration step.
export function regKey(step: StepLike | null | undefined): string | null
{
    if (!step || typeof step.op !== 'string' || !step.op.startsWith('mcp-')) return null;
    if (step.op === 'mcp-move' && isStepEnd(step.to)) return serverKey(step.to);
    return typeof step.name === 'string' && typeof step.scope === 'string' ? serverKey({ name: step.name, scope: step.scope }) : null;
}

// The list with this plan's changes: each upsert replaces the server with its key in place or is appended, each drop
// removes its key, `own` (roots.ownOnly's result) replaces the own entries when given, and `cursorOffer` is set when
// given.
export function mergeList(list: Omit<McpsList, 'version'> | null | undefined, { upserts = [], drops = [], own, cursorOffer }: ListChanges = {}): McpsList
{
    const servers = ((list && list.servers) || []).slice();
    for (const server of upserts)
    {
        const at = servers.findIndex((existing) => serverKey(existing) === serverKey(server));
        if (at >= 0) servers[at] = server;
        else servers.push(server);
    }
    const dropped = new Set(drops);
    const doc: McpsList = { version: LIST_VERSION, servers: servers.filter((server) => !dropped.has(serverKey(server))), own: own !== undefined ? own : (list && list.own) || [] };
    const offer = cursorOffer !== undefined ? cursorOffer : list && list.cursorOffer;
    if (offer === 'declined') doc.cursorOffer = 'declined';
    return doc;
}

// A list that is never written over - a newer version's, or one that cannot be read: why, and what the user does.
export function unwritable(read: ListRead | null | undefined): { why: string; remedy: string } | null
{
    if (!read || (read.state !== 'newer' && read.state !== 'unreadable')) return null;
    return { why: read.note.replace(/ - read as empty$/, ''), remedy: `${read.state === 'newer' ? 'update alfred-tools' : 'check its permissions'}, then run the command again` };
}

// Writes `doc` over `file`, `read` being readList(file) as the plan or apply found it.
export function writeList(file: string, doc: { version?: number | undefined; servers?: ListServer[] | undefined; own?: OwnEntry[] | undefined; cursorOffer?: string | undefined }, read: ListRead | null | undefined): Outcome
{
    const blocked = unwritable(read);
    if (blocked) return { ok: true, detail: `${blocked.why} - left as it is; ${blocked.remedy}` };
    const servers = doc.servers || [];
    const own = doc.own || [];
    if (!servers.length && !own.length)
    {
        if (!read) return { ok: true, detail: `${file}: no server is listed - nothing to write` };
        if (read.state) return { ok: true, detail: `${read.note.replace(/ - read as empty$/, '')} - not this plugin's list, left as it is` };
        removeFile(file);
        return { ok: true, detail: `removed ${file} - no server is listed` };
    }
    const out: McpsList = { version: LIST_VERSION, servers, own };
    if (doc.cursorOffer === 'declined') out.cursorOffer = 'declined';
    if (read && !read.state && deepEqual(out, { version: read.version, servers: read.servers, own: read.own, ...(read.cursorOffer ? { cursorOffer: read.cursorOffer } : {}) }))
        return { ok: true, detail: `${file} already holds these servers - left as it is` };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    let backup: string | null = null;
    if (read && read.state === 'bad' && fs.existsSync(file)) { backup = `${file}.bak`; fs.copyFileSync(file, backup); }
    replaceFile(file, `${JSON.stringify(out, null, 2)}\n`);
    const count = servers.length;
    return { ok: true, detail: `wrote ${file} (${count} server${count === 1 ? '' : 's'})${backup ? ` - the old file kept as ${backup}` : ''}` };
}

// The value a token field holds, from its template: '${VAR}' -> the whole value, 'Bearer ${VAR}' -> what follows.
function valueOf(entry: ServerEntry, field: TokenField, tokenVar: string): string | null
{
    const value = keys.valueAt(entry, field.at);
    if (typeof value !== 'string') return null;
    // split always gives a first part
    const [before = '', after] = field.template.split(`\${${tokenVar}}`);
    if (after === undefined || !value.startsWith(before) || !value.endsWith(after)) return null;
    return value.slice(before.length, value.length - after.length);
}

// A list item from a registration as read: `entry` kept (every key value the kept marker), `key` the variable a stdio key
// field holds, named by the key files that hold its value when given (`files`, keys.stdioChain's), else the route's own
// variable, or `listedKey` (the name the list held, after a stop) before it; null when the entry holds no key field.
export function fromRegistration(registration: Registration, row: CatalogRow | null | undefined, clients: string[], files: string[] = [], listedKey: string | null = null): ListServer
{
    const route = row && row.routes && registration.route ? row.routes[registration.route] : null;
    // a launcher holds its key's name, never a value
    let key: string | null = launcherParts(registration.entry)?.keyName ?? null;
    // tokenFields finds a field only for a route that names a token variable
    const [field] = keys.tokenFields(registration.entry, route);
    const tokenVar = route && route.tokenVar;
    if (field && tokenVar)
    {
        const value = valueOf(registration.entry, field, tokenVar);
        key = (value && keys.nameOfValue(files, value)) || key || listedKey || tokenVar;
    }
    return { name: registration.name, scope: registration.scope, row: row ? row.id : null, route: registration.route, clients: clients.slice(), entry: kept.maskCredentials(registration.entry, row), key };
}

// ---- the 0.4.x record, <root>/<roots.FILES.record> ----------------------------------------------------------------
// Read only: the servers the user left on their own until list-import moves them into a list's `own` (0.5.0).

const OLD_RECORD_VERSION = 1;

// Where the commands look for the record (D6): the mapped root, the two standard folders, then every root a managed
// registration points into.
export function oldRecordFiles(inventory: InventoryView, family: Family, context: RootsCtx): string[]
{
    const pathApi = pathFor(context.platform);
    const map = inventory.roots && inventory.roots.map;
    const projects = (map && map.projects) || {};
    const mapped = family === 'global' ? map && map.global : (Object.keys(projects).length ? projects[roots.mapKey(context.project)] : null);
    const order = family === 'global' ? roots.standardRoots('global', context) : [...roots.standardRoots('project', context)].reverse();
    const dirs = [mapped, ...order.map((standardRoot) => standardRoot.root), ...roots.registrationRoots(inventory, family, context)].filter((dir): dir is string => Boolean(dir));
    return [...new Set(dirs)].map((dir) => pathApi.join(dir, roots.FILES.record));
}

// The record file. Missing: null. Malformed or another version: empty with a note and its state. Never throws.
export function readOldRecord(file: string): OldRecord | null
{
    const read = readVersioned(file, OLD_RECORD_VERSION);
    if (read === null) return null;
    if ('note' in read) return { version: OLD_RECORD_VERSION, servers: [], ...read };
    return { version: OLD_RECORD_VERSION, servers: read.servers.filter(isOwnEntry) };
}

// The own entries with this run's merged in (D6). An entry replaces the one with its key, in place; a new key is
// appended. Then an entry is dropped when its server is gone: a server's key missing from `live.servers`, or there with
// another fingerprint (null: present, not compared); a connector only when `live.connectors` is a list that lacks it -
// a run that did not pass the connectors keeps every one (R14). An entry of no known shape is dropped.
function mergeOwn(record: { servers?: OwnEntry[] | undefined } | null | undefined, entries: OwnEntry[] | null | undefined, live: Live | null | undefined): OldRecord
{
    const out: OwnEntry[] = [];
    const at = new Map<string, number>();
    for (const entry of [...((record && record.servers) || []), ...(entries || [])])
    {
        const key = roots.recordKey(entry);
        if (!key) continue;
        const index = at.get(key);
        if (index !== undefined) out[index] = entry;
        else { at.set(key, out.length); out.push(entry); }
    }
    const servers = (live && live.servers) || {};
    const connectors = live && Array.isArray(live.connectors) ? live.connectors : null;
    const remaining = out.filter((entry) =>
    {
        if (typeof entry.connector === 'string') return !connectors || connectors.includes(entry.connector);
        const key = roots.recordKey(entry);
        if (key === null || !Object.hasOwn(servers, key)) return false;
        return servers[key] === null || deepEqual(servers[key], entry.fingerprint);
    });
    return { version: OLD_RECORD_VERSION, servers: remaining };
}

// The own entries a list-write step leaves (recordClean's rules of 0.4.x): `keep` as it is, then the `entries` a server
// still has (a key in both takes the entries one), the servers left on their own only.
export function ownOf({ entries, keep, live }: { entries?: OwnEntry[] | null | undefined; keep?: OwnEntry[] | null | undefined; live?: Live | null | undefined }): OwnEntry[]
{
    const fresh = roots.ownOnly(mergeOwn({ servers: [] }, entries, live).servers);
    const freshKeys = new Set(fresh.map(roots.recordKey));
    return [...roots.ownOnly(keep).filter((entry) => !freshKeys.has(roots.recordKey(entry))), ...fresh];
}

