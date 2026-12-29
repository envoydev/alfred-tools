// CURSOR'S FILES - <project>/.cursor/mcp.json and ~/.cursor/mcp.json, written from the lists (spec D2, 0.5.0). Cursor's
// MCP page (cursor.com/docs/context/mcp, read 2026-12-08) names no command that writes them - its Terminal UI's
// `mcp add` writes that app's own config.toml - so writeCursor here is the one write of those files besides the user's,
// for this step and for cursor-relocate. cursorWrite replaces
// only the names it manages, keeps every other entry with its keys and values in their order, and refuses a file it
// does not recognise - a symbolic link, text that is not JSON (comments and trailing commas included), or no mcpServers
// object - writing nothing. A write goes through a temporary file and a rename, and is read back.
import fs from 'node:fs';
import path from 'node:path';
import * as account from '../core/account.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import { deepEqual, eolOf, parseJson } from '../core/json-file.ts';
import { replaceFile } from '../core/replace-file.ts';
import { errorCode, isRecord, isServerEntry } from '../core/guards.ts';
import { bridgeParts, helperParts, withoutPairs } from '../entries/entry.ts';
import { pathApiOf, pathFor } from '../entries/platform.ts';
import { BRIDGE_SLOT, NODE_COMMAND } from '../entries/constants.ts';
import { findOnPath } from '../core/machine.ts';
import { mcpRemotePackage } from '../entries/sign-in.ts';
import * as kept from '../core/kept.ts';
import * as keys from '../keys/keys.ts';
import { load } from '../catalog/catalog.ts';
import { catalogMatch, matchesFingerprint } from '../inventory/fingerprint.ts';
import { familyOf } from '../entries/locations.ts';
import { FAMILIES, FILES } from '../roots/roots.ts';
import { withHeldKey } from './kept-key.ts';
import { fillKeptValues, unfilledNote } from './kept-fill.ts';
import { CLAUDE_ONLY_KEYS, CURSOR_APP, CURSOR_COMMANDS, CURSOR_FILE, CURSOR_FOLDER, WINDOWS_COMMAND_EXTENSIONS } from './constants.ts';
import type { Env, ServerEntry, ServerMap } from '../core/types.ts';
import type { Catalog, CatalogRow } from '../catalog/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { CursorApp, CursorCtx, CursorDoc, CursorOf, CursorOutcome, CursorPlace, CursorRead, CursorWriteStep, ListSource, Managed } from './types.ts';

// The Cursor file of a scope family: the project's for project and local scope, the home's for user scope.
export function fileFor(family: string, context: CursorPlace): string
{
    const pathApi = pathFor(context.platform);
    if (family === 'global') return pathApi.join(context.home || account.homeDir(context.env || process.env), CURSOR_FOLDER, CURSOR_FILE);
    if (!context.project) throw new Error('Cursor\'s project file needs the project folder, and none was given');
    return pathApi.join(context.project, CURSOR_FOLDER, CURSOR_FILE);
}

// Cursor's file at its top level: an object whose mcpServers is an object. Each entry is checked where it is used: the
// ones the lists manage (cursorWrite), and the ones a reader takes (`servers`); any other is the user's, kept as it is.
const isCursorDoc = (value: unknown): value is CursorDoc => isRecord(value) && isRecord(value['mcpServers']);
// The entries of the shape Claude Code writes, the ones a reader may take.
const serversIn = (doc: CursorDoc): ServerMap => Object.fromEntries(Object.entries(doc.mcpServers).filter((pair): pair is [string, ServerEntry] => isServerEntry(pair[1])));

// Cursor's file as read: absent, a symbolic link, not JSON, of another shape or ok, with its line ending.
export function readCursor(file: string): CursorRead
{
    let stats: fs.Stats;
    try { stats = fs.lstatSync(file); }
    catch (caught) { const code = errorCode(caught); return code === 'ENOENT' || code === 'ENOTDIR' ? { state: 'absent', doc: { mcpServers: {} }, servers: {}, lineEnd: '\n' } : { state: 'bad', doc: null, lineEnd: '\n', error: code }; }
    if (stats.isSymbolicLink()) return { state: 'symlink', doc: null, lineEnd: '\n' };
    let text: string;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (caught) { return { state: 'bad', doc: null, lineEnd: '\n', error: errorCode(caught) }; }
    const lineEnd = eolOf(text);
    let doc: unknown;
    try { doc = parseJson(text); }
    catch { return { state: 'bad', doc: null, lineEnd: lineEnd }; }
    if (!isCursorDoc(doc)) return { state: 'shape', doc: null, lineEnd: lineEnd };
    return { state: 'ok', doc, servers: serversIn(doc), lineEnd: lineEnd, text };
}

// The entry Cursor's file of the scope's family holds under `name`, or undefined.
export function cursorEntryOf(name: string, scope: string, place: CursorPlace): ServerEntry | undefined
{
    const read = readCursor(fileFor(familyOf(scope), place));
    return read.state === 'ok' && Object.hasOwn(read.servers, name) ? read.servers[name] : undefined;
}

// Why a file is left as it is, or null when it can be written.
export function refusal(read: CursorRead): string | null
{
    if (read.state === 'symlink') return 'is a symbolic link - alfred-tools writes no file through a link; replace it with the file itself';
    if (read.state === 'bad') return read.error ? `cannot be read (${read.error})` : 'is not JSON (Cursor reads comments and trailing commas, alfred-tools does not) - remove them, then run the command again';
    if (read.state === 'shape') return 'has no mcpServers object - not a file alfred-tools recognises';
    return null;
}

// The servers this file holds from the lists: those set up for Cursor, the nearest list first. `sources`: [{ file,
// scopes, servers }] - the family's own list (local and project scope; local wins one name) and, for a project, the
// lists above it (project scope only).
export function managedSet(sources: ListSource[]): Map<string, Managed>
{
    const out = new Map<string, Managed>();
    for (const source of sources)
    {
        const rank = (server: ListServer) => (server.scope === 'local' ? 0 : 1);
        const mine = (source.servers || []).filter((server) => (server.clients || []).includes('cursor') && (source.scopes || []).includes(server.scope)).sort((first, second) => rank(first) - rank(second));
        for (const server of mine) if (!out.has(server.name)) out.set(server.name, { entry: forCursor(server.cursorEntry || server.entry), scope: server.scope, list: source.file, row: server.row, route: server.route, key: server.key || null, ...((server.clients || []).includes('claude') ? {} : { cursorOnly: true }) });
    }
    return out;
}

// An entry as Cursor's file holds it: the keys only Claude Code reads (alwaysLoad) left out.
export function forCursor(entry: ServerEntry): ServerEntry
{
    const copy: ServerEntry = { ...entry };
    for (const key of CLAUDE_ONLY_KEYS) delete copy[key];
    return copy;
}

// Claude Code's entry taken from Cursor's copy: the keys only Claude Code reads come back from `claudeEntry`, which
// holds them as read, since Cursor's copy never does.
export function withClaudeOnly(entry: ServerEntry, claudeEntry: ServerEntry | null | undefined): ServerEntry
{
    const out: ServerEntry = { ...entry };
    for (const key of CLAUDE_ONLY_KEYS) if (claudeEntry && Object.hasOwn(claudeEntry, key)) out[key] = claudeEntry[key];
    return out;
}

// The file's document with the managed servers in place: a name in `before` the set no longer holds goes, a `skip` name
// keeps the file's own value (or stays out when the file lacks it), the managed names come first in catalog.order and
// the user's after them in their order.
// Every other top-level key keeps its place and value.
export function compose(doc: CursorDoc | null, managed: Map<string, Managed>, { before = [], skip = [], order = [] }: { before?: string[]; skip?: string[]; order?: string[] } = {}): Record<string, unknown>
{
    const servers = (doc && doc.mcpServers) || {};
    const at = ({ row }: Managed) => { const i = row === null ? -1 : order.indexOf(row); return i < 0 ? order.length : i; };
    const sorted = [...managed].sort(([, first], [, second]) => at(first) - at(second));
    // null prototypes here and in `out`: a server or a key named __proto__ is the user's own and is kept as one
    const next: Record<string, unknown> = Object.create(null);
    for (const [name, server] of sorted)
    {
        // a skipped name keeps the file's own value, and one the file lacks stays out (spec D1: never re-added)
        const own = servers[name];
        if (!skip.includes(name)) next[name] = server.entry;
        else if (Object.hasOwn(servers, name) && own !== undefined) next[name] = own;
    }
    for (const [name, value] of Object.entries(servers))
    {
        if (Object.hasOwn(next, name)) continue;
        if (before.includes(name) && !skip.includes(name)) continue;
        next[name] = value;
    }
    const base = doc && typeof doc === 'object' ? doc : {};
    const out: Record<string, unknown> = Object.create(null);
    if (!Object.hasOwn(base, 'mcpServers')) out['mcpServers'] = next;
    for (const [key, value] of Object.entries(base)) out[key] = key === 'mcpServers' ? next : value;
    return out;
}

const textOf = (doc: unknown, lineEnd: string): string => `${JSON.stringify(doc, null, 2)}\n`.replace(/\n/g, lineEnd);

// The one write of a Cursor file: the document with the file's line ending and mode, through a temporary file and a
// rename, then read back. Null when the file already holds that text; else the servers read back, null when not read.
export function writeCursor(file: string, doc: unknown, read: CursorRead): { servers: Record<string, unknown> | null } | null
{
    const text = textOf(doc, read.lineEnd);
    if (read.state === 'ok' && read.text === text) return null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // the file's own mode is kept: ~/.cursor/mcp.json can hold a stdio route's key (D6), and a user's 0600 stays 0600
    let mode: number | undefined;
    try { mode = fs.statSync(file).mode & 0o777; } catch { /* a new file takes the default */ }
    replaceFile(file, text, mode);
    const back = readCursor(file);
    return { servers: back.state === 'ok' ? back.doc.mcpServers : null };
}

// The cursor-write step: the managed set from its lists, composed into the file, written, read back. A value the list
// masks is taken back first (kept-fill.ts), and a server still short of one is not written. A name the file
// holds as the user's own (not in `before`) is replaced only when `replace` names it.
export function cursorWrite(step: CursorWriteStep, context: CursorCtx | null | undefined): CursorOutcome
{
    const read = readCursor(step.file);
    const why = refusal(read);
    if (why) return { ok: false, detail: `${step.file} ${why} - left as it is` };
    const sources = (step.lists || []).map((list) => ({ file: list.file, scopes: list.scopes, servers: ((list.file && lists.readList(list.file)) || { servers: [] }).servers }));
    const managed = managedSet(sources);
    const servers: Record<string, unknown> = read.doc ? read.doc.mcpServers : {};
    // a managed name the file holds in a shape Cursor does not read is named, never overwritten or read on
    const misshapen = [...managed.keys()].filter((name) => Object.hasOwn(servers, name) && !isServerEntry(servers[name]));
    if (misshapen.length) return { ok: false, detail: `${step.file}: ${misshapen.join(', ')} ${misshapen.length > 1 ? 'are' : 'is'} not in the shape Cursor reads (a string command or url, args a list of strings, env and headers maps of strings) - correct or remove ${misshapen.length > 1 ? 'them' : 'it'} there; left as it is` };
    const held = read.doc ? serversIn(read.doc) : {};
    const catalog = context?.catalog || load();
    const before = step.before || [];
    const notes = fillStdioKeys(managed, context, held, { before, only: step.only });
    const registrationOf = (name: string, scope: string) => (context?.env ? account.readRegistration(name, scope, context.project || process.cwd(), context.env) : undefined);
    const unfilled = fillKeptValues(managed, { catalog, held, before, registrationOf }, step.only);
    // an entry the file already holds as planned is no one else's: the same plan applied again writes it again
    const theirs = [...managed].filter(([name, server]) => Object.hasOwn(servers, name) && !before.includes(name) && !(step.replace || []).includes(name) && !deepEqual(servers[name], server.entry)).map(([name]) => name);
    // `only`: the names this write may change (fix's client-drift); every other managed name keeps the file's value
    const only = step.only;
    const others = only ? [...managed.keys()].filter((name) => !only.includes(name)) : [];
    const marked = unfilled.map(({ name }) => name);
    const skip = [...new Set([...(step.skip || []), ...theirs, ...others, ...marked])];
    notes.push(...unfilled.filter(({ name }) => !step.skip?.includes(name) && !theirs.includes(name)).map((entry) => unfilledNote(entry, step.file)));
    // Claude Code's copy of each goes after this write, so one that would not be written stops it before anything is
    // a skipped name Cursor holds as planned but for its key values is not missed
    const asPlanned = (name: string): boolean =>
    {
        const planned = managed.get(name);
        const own = held[name];
        if (!planned || !Object.hasOwn(held, name) || !own || marked.includes(name)) return false;
        const row = planned.row === null ? undefined : catalog.byId.get(planned.row);
        return deepEqual(kept.maskCredentials(own, row), kept.maskCredentials(planned.entry, row));
    };
    const missed = (step.mustWrite || []).filter((name) => !managed.has(name) || (skip.includes(name) && !asPlanned(name)));
    const said = notes.length ? `; ${notes.join('; ')}` : '';
    if (missed.length) return { ok: false, detail: `${step.file}: ${missed.join(', ')} would not be written - the file holds an entry of your own under the name, or the list no longer has it; nothing was written, plan again${said}` };
    const order = (context && context.catalog && context.catalog.order) || [];
    const doc = compose(read.doc, managed, { before, skip, order });
    const back = writeCursor(step.file, doc, read);
    if (!back) return { ok: true, detail: `${step.file} already holds these servers - left as it is${said}`, cursor: CURSOR_APP.unchanged };
    const written = back.servers;
    const wrong = written === null ? [...managed.keys()] : [...managed].filter(([name, server]) => !skip.includes(name) && !deepEqual(written[name], server.entry)).map(([name]) => name);
    if (wrong.length) return { ok: false, detail: `${step.file}: ${wrong.join(', ')} did not read back as written` };
    const count = [...managed.keys()].filter((name) => !theirs.includes(name) && !marked.includes(name)).length;
    const ownKept = theirs.length ? ` - ${theirs.join(', ')} left as your own` : '';
    return { ok: true, detail: `wrote ${step.file} (${count} server${count === 1 ? '' : 's'} from the list)${ownKept}${said}`, cursor: changeOf(servers, written) };
}

// What a write did: Cursor asks to approve an entry that is new or differs, and nothing for one taken out.
function changeOf(before: Record<string, unknown>, after: Record<string, unknown> | null): CursorApp
{
    const asks = Object.entries(after ?? {}).some(([name, entry]) => !Object.hasOwn(before, name) || !deepEqual(before[name], entry));
    return asks ? CURSOR_APP.written : CURSOR_APP.removed;
}

// ---- stdio routes that hold their key (spec D6) -----------------------------------------------------------------------

// Does this entry carry its key in the registration? The rule, not a list: the route has a tokenVar and the entry holds
// a field keys.tokenFields reads (github's Docker route, sentry's npm route, context7 local with env CONTEXT7_API_KEY or a former --api-key).
export function stdioKeyed(entry: ServerEntry, row: CatalogRow | null | undefined, routeId: string | null | undefined): boolean
{
    const route = row && row.routes && routeId ? row.routes[routeId] : null;
    return Boolean(route && route.tokenVar && keys.tokenFields(entry, route).length);
}

// At user scope a stdio keyed entry goes into ~/.cursor/mcp.json with its value, from the global root's .mcps-secrets
// (the list's own folder) under the list's key name, as apply's fillStep writes ~/.claude.json's copy; the list keeps
// kept.MARKER. When the key files lack it - a 0.2.x/0.3.x key kept in the registration, the old key files read for
// names only - the value comes from Claude Code's registration as read, beside which Cursor's copy sits (D6). With
// neither, a server set up for Cursor only keeps the value Cursor's file (`held`) already has for the same row's server:
// its key can be there alone. With none there either, the name is written empty, with fillStep's note. `only`: the names
// the write may change; a key of any other server is neither filled nor noted, since that copy is left as it is. Changes
// `managed` in place. -> [note]
function fillStdioKeys(managed: Map<string, Managed>, context: CursorCtx | null | undefined, held: ServerMap, { before, only }: { before: string[]; only: string[] | undefined }): string[]
{
    const catalog = (context && context.catalog) || load();
    const notes: string[] = [];
    for (const [name, managedServer] of managed)
    {
        const { row: rowId, route: routeId } = managedServer;
        if (only && !only.includes(name)) continue;
        if (managedServer.scope !== 'user' || !managedServer.key || !managedServer.list || rowId === null || !routeId) continue;
        const row = catalog.byId.get(rowId);
        const route = row ? row.routes[routeId] : undefined;
        if (!row || !route || !route.tokenVar || !stdioKeyed(managedServer.entry, row, routeId)) continue;
        const files = keys.stdioChain({ scope: 'user', globalRoot: path.dirname(managedServer.list) });
        const found = keys.valueIn(files, managedServer.key);
        if (!found)
        {
            const registration = context && context.env ? account.readRegistration(name, 'user', context.project || process.cwd(), context.env) : undefined;
            const back = registration ? kept.restore(managedServer.entry, registration, row) : null;
            // a value the registration lacks besides the key is filled after this, so the key alone decides
            const restored = back ? back.entry ?? back.partial : null;
            const filled = restored ? keys.tokenFields(restored, route).map((field) => keys.valueAt(restored, field.at)) : [];
            if (restored && filled.length && filled.every((value) => typeof value === 'string' && value.trim() && !value.includes(kept.MARKER))) { managed.set(name, { ...managedServer, entry: restored }); continue; }
            // a renamed server's copy is under the old name, which this write takes out
            const copies = managedServer.cursorOnly ? [name, ...before.filter((other) => !managed.has(other))].flatMap((at) => { const copy = Object.hasOwn(held, at) ? held[at] : undefined; return copy && cursorMatch(copy, catalog)?.rowId === rowId ? [copy] : []; }) : [];
            const same = copies.length && copies[0] ? withHeldKey(managedServer.entry, copies[0], route) : null;
            if (same) { managed.set(name, { ...managedServer, entry: same }); continue; }
        }
        managed.set(name, { ...managedServer, entry: keys.fillKeys(managedServer.entry, row, routeId, 'user', { [route.tokenVar]: found ? found.value : '' }) });
        if (!found) notes.push(`${managedServer.key} for '${name}' (user) is in none of ${files.join(', ')} - written empty: fill ${managedServer.key} in ${files[0]}, then run /alfred-tools:configure and keep ${managedServer.key} as the key's name - it writes the key in`);
    }
    return notes;
}

// Is this Cursor entry the row's server? A bridge copy (D5) is matched by its URL, as a plain http entry, against the
// row's fingerprints, and by itself against a `bridge` fingerprint: matchesFingerprint alone returns false for
// every bridge entry against a host or path fingerprint.
export function matchesRow(entry: ServerEntry, row: CatalogRow | null | undefined): boolean
{
    const fingerprints = Object.values((row && row.routes) || {}).flatMap((route) => route.fingerprints || []);
    const bridge = bridgeParts(entry);
    if (!bridge) return fingerprints.some((fingerprint) => matchesFingerprint(entry, fingerprint));
    const asHttp = { type: 'http', url: bridge.template };
    return fingerprints.some((fingerprint) => (fingerprint.bridge ? matchesFingerprint(entry, fingerprint) : matchesFingerprint(asHttp, fingerprint)));
}

// The catalog row and route a Cursor entry stands for, or null: as the inventory reads a registration, with the bridge
// that carries a hosted keyed route's key read as the URL it fills.
export function cursorMatch(entry: ServerEntry, catalog: Catalog): { rowId: string; route: string } | null
{
    const direct = catalogMatch(entry, catalog);
    const bridge = direct ? null : bridgeParts(entry);
    return direct ?? (bridge ? catalogMatch({ type: 'http', url: bridge.template }, catalog) : null);
}

// The Cursor file of a family as the inventory gives it: its state, every name it holds, and the entries of the names
// its list marks for Cursor (`marked`), kept (every key value the marker) - what update and drift read Cursor's copy from.
export function cursorOf(file: string, marked: { name: string; row: string | null }[], catalog: Catalog): CursorOf
{
    const read = readCursor(file);
    const servers: ServerMap = read.state === 'ok' ? read.servers : {};
    const entries: Record<string, ServerEntry> = {};
    for (const markedServer of marked)
    {
        const server = servers[markedServer.name];
        if (Object.hasOwn(servers, markedServer.name) && server !== undefined && !Object.hasOwn(entries, markedServer.name)) entries[markedServer.name] = kept.maskCredentials(server, markedServer.row === null ? undefined : catalog.byId.get(markedServer.row));
    }
    return { file, state: read.state, names: read.state === 'ok' ? Object.keys(read.doc.mcpServers) : [], entries };
}

// ---- hosted keyed routes: two forms (spec D5) -------------------------------------------------------------------------

// The headers an entry sends besides the helper's: Cursor's bridge has no place for them.
export const otherHeaders = (entry: ServerEntry | null | undefined): string[] => Object.keys((entry && entry.headers) || {});

// Cursor's copy of a hosted keyed entry: Cursor runs no headersHelper (F5), so it gets the bridge, which sends the key
// (F6) - `node <root>/mcp-bridge.js <url> <NAME> <SCHEME> mcp-remote@<pin> [<global root>] [--header <pair>]...`, the
// object buildEntry makes for sentry's bridge route. The URL, the helper's arguments, its `--header` pairs and the
// bridge path come from `entry`; a `prior` bridge copy (the list's cursorEntry, or Cursor's copy as read) keeps its
// pin, its cut-off and every env pair and argument the form does not set, so a pin update moved or an edit the user
// kept survives a Claude-side rewrite. Its own `--header` pairs are dropped: the helper's are the source. -> entry | null
export function bridgeFormOf(entry: ServerEntry | null | undefined, catalog: Catalog, prior: ServerEntry | null = null): ServerEntry | null
{
    if (!entry || typeof entry.headersHelper !== 'string' || typeof entry.url !== 'string' || otherHeaders(entry).length) return null;
    const helper = helperParts(entry.headersHelper);
    const [keyName, scheme] = helper ? helper.args : [];
    if (!helper || keyName === undefined || scheme === undefined) return null;
    const pathApi = pathApiOf(helper.path);
    const own = [pathApi.join(pathApi.dirname(helper.path), FILES.bridge), entry.url, keyName, scheme];
    const globalRoot = helper.root ? [helper.root] : [];
    const pairs = helper.pairs.flatMap((pair) => ['--header', pair]);
    const priorParts = prior ? bridgeParts(prior) : null;
    const priorArgs = prior && Array.isArray(prior.args) ? prior.args : [];
    if (prior && priorParts && priorParts.packageSpec)
    {
        const at = priorArgs.findIndex((argument) => String(argument) === priorParts.path);
        const rest = priorParts.globalRoot !== null ? withoutPairs(priorArgs.slice(at + BRIDGE_SLOT.globalRoot + 1)) : [];
        return { ...prior, command: NODE_COMMAND, args: [...priorArgs.slice(0, at), ...own, priorParts.packageSpec, ...globalRoot, ...rest, ...pairs], env: { ...(prior.env || {}) } };
    }
    const packageSpec = mcpRemotePackage(catalog);
    return { command: NODE_COMMAND, args: [...own, `${packageSpec.name}@${packageSpec.version}`, ...globalRoot, ...pairs], env: { npm_config_before: packageSpec.cutoff } };
}

// Is Cursor on this machine (spec D3)? `~/.cursor` exists, `cursor-agent` or `cursor` is on PATH (with .exe or .cmd on
// Windows), or a list already sets a server up for Cursor. Bare `agent` does not count: the name is too common.
export function cursorFound(context: CursorPlace, inventory: { lists?: Record<string, { servers?: ListServer[] | undefined } | null | undefined> | undefined } | null | undefined): boolean
{
    const pathApi = pathFor(context.platform);
    const env: Env = context.env || {};
    const home = context.home || account.homeDir(env);
    if (home && fs.existsSync(pathApi.join(home, CURSOR_FOLDER))) return true;
    if (findOnPath(CURSOR_COMMANDS, context.platform === 'win32' ? WINDOWS_COMMAND_EXTENSIONS : [''], env, context.platform) !== null) return true;
    return FAMILIES.some((family) => { const list = inventory && inventory.lists && inventory.lists[family]; return Boolean(list) && ((list && list.servers) || []).some((server) => (server.clients || []).includes('cursor')); });
}

