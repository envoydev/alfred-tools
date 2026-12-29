// A pick whose server is, was or becomes set up for Cursor: the checks that keep it from ending in no app (spec D5), and
// the change planMcp records for one that ends Cursor only (plan/cursor-only-lists.ts turns it into list steps).
import * as roots from '../../roots/roots.ts';
import * as lists from '../../mcps-list/mcps-list.ts';
import * as keys from '../../keys/keys.ts';
import * as kept from '../../core/kept.ts';
import * as cursorMcp from '../../cursor/cursor-mcp.ts';
import { deepEqual } from '../../core/json-file.ts';
import { familyOf } from '../../entries/locations.ts';
import { fetchStep } from '../../entries/names.ts';
import { keyOf } from '../../inventory/inventory.ts';
import { heldCopies, takenNames } from '../cursor-steps.ts';
import { keyParts, listFileFor } from '../cursor-only-lists.ts';
import { isCursorOnly } from '../asks-keys.ts';
import { SCOPE_FAMILY } from '../constants.ts';
import { listedOf } from './target.ts';
import { required } from '../required.ts';
import { emptyKeyProblem, maskedValueProblem, movedValueProblem } from './cursor-lost.ts';
import type { ServerEntry } from '../../core/types.ts';
import type { FetchStep } from '../../entries/types.ts';
import type { Catalog } from '../../catalog/types.ts';
import type { Inventory } from '../../inventory/types.ts';
import type { Family } from '../../roots/types.ts';
import type { CursorOnlyChange, CursorPlaceCtx, PickBase, PickCursor, PlanCtx } from '../types.ts';

// Why Cursor's file of the scope's family cannot be written, or null.
export function refusedCursorFile(name: string, scope: string, context: CursorPlaceCtx): string | null
{
    const file = cursorMcp.fileFor(familyOf(scope), context);
    const why = cursorMcp.refusal(cursorMcp.readCursor(file));
    return why ? `${name}: ${file} ${why} - correct the file, then run this again` : null;
}

const usableList = (inventory: Inventory, family: Family) =>
{
    const list = inventory.lists?.[family];
    return list && !list.note && !list.old ? list : null;
};

// Cursor's copy of the server as listed is missing or was edited by hand. A file that holds another server's entry under
// the name (a local one wins over a project one) says nothing about this one.
function copyProblem(inventory: Inventory, current: { name: string; scope: string }, context: PlanCtx, catalog: Catalog): boolean
{
    const family = familyOf(current.scope);
    const list = usableList(inventory, family);
    if (!list) return false;
    const listed = cursorMcp.managedSet([{ file: list.file, scopes: roots.SCOPES[family], servers: list.servers }]).get(current.name);
    if (!listed || listed.scope !== current.scope) return false;
    const file = cursorMcp.fileFor(family, context);
    if (cursorMcp.readCursor(file).state === 'absent') return true;
    const one = new Map([[current.name, listed]]);
    return heldCopies(file, one, one, { catalog, normalizeCopy: context.normalizeCopy }, { notes: [] }).length > 0;
}

// Whether another server of the family is set up for Cursor under this name - as listed, with what this plan already
// recorded. Cursor's file holds one entry per name, so a pair with a Cursor-only one would leave one in no app.
function nameShared(base: PickBase, inventory: Inventory, context: PlanCtx): boolean
{
    const family = familyOf(base.scope);
    const registered = new Set(inventory.registrations.map(lists.serverKey));
    const inCursor = new Map<string, { name: string; scope: string; only: boolean }>();
    const put = (key: string, clients: string[]): void =>
    {
        if (clients.includes('cursor')) inCursor.set(key, { ...keyParts(key), only: !clients.includes('claude') });
        else inCursor.delete(key);
    };
    for (const server of usableList(inventory, family)?.servers ?? [])
    {
        const key = lists.serverKey(server);
        put(key, registered.has(key) ? [...(server.clients ?? []), 'claude'] : server.clients ?? []);
    }
    for (const change of context.cursorOnlyChanges ?? [])
    {
        if (change.from) inCursor.delete(change.from);
        if (change.server) put(change.key, change.server.clients);
    }
    for (const from of context.replaced?.values() ?? []) inCursor.delete(from);
    for (const [key, clients] of context.clientsFor ?? []) put(key, clients);
    for (const { key, clients } of context.clientsOnly ?? []) put(key, clients);
    const own = new Set([keyOf('mcp', base.name, base.scope), ...(base.current ? [keyOf('mcp', base.current.name, base.current.scope)] : [])]);
    const endsCursorOnly = isCursorOnly(base.clients);
    return [...inCursor].some(([key, other]) => other.name === base.name && familyOf(other.scope) === family && !own.has(key) && (endsCursorOnly || other.only));
}

// What stops a pick whose apps before or after hold Cursor: an error, a pick left out, or nothing. `base.clients` are the
// apps it ends with, `entry` the entry it writes.
export function cursorOnlyProblem(base: PickBase, entry: ServerEntry, inventory: Inventory, context: PlanCtx, catalog: Catalog): { error: string } | { unchanged: string } | null
{
    const { row, target, current, clients, scope, name } = base;
    const before = target ? base.listedClients : [];
    const had = before.includes('cursor');
    const has = clients.includes('cursor');
    if (!had && !has) return null;
    const wasCursorOnly = Boolean(target?.cursorOnly);
    const endsCursorOnly = isCursorOnly(clients);
    const sameKey = current !== null && current.name === name && current.scope === scope;
    // nothing changes: the pick says so itself
    if (current && sameKey && deepEqual([...before].sort(), [...clients].sort()) && deepEqual(entry, current.entry)) return null;

    // another key takes a Cursor-only server's old name off the list, as taking Cursor off does
    if (endsCursorOnly || (had && !has) || (wasCursorOnly && !sameKey))
    {
        const refused = refusedCursorFile(name, scope, context) ?? (had && current ? refusedCursorFile(current.name, current.scope, context) : null);
        if (refused) return { error: refused };
    }
    if (endsCursorOnly && !wasCursorOnly && had && current && familyOf(current.scope) !== familyOf(scope))
        return { error: `${row.id}: ${SCOPE_FAMILY}` };
    if (endsCursorOnly)
    {
        // a list that is never written over takes no server, and Cursor's file is written from it
        const file = listFileFor(familyOf(scope), inventory, context) ?? inventory.lists?.[familyOf(scope)]?.file;
        const blocked = file ? lists.unwritable(lists.readList(file)) : null;
        if (blocked) return { error: `${name}: ${blocked.why} - ${blocked.remedy}` };
    }
    // a server that stays in both apps and takes another Cursor file
    const moves = had && has && current !== null && cursorMcp.fileFor(familyOf(current.scope), context) !== cursorMcp.fileFor(familyOf(scope), context);
    if (endsCursorOnly || wasCursorOnly || moves)
    {
        const prior = target ? listedOf(inventory, target)?.cursorEntry ?? null : null;
        const cursorForm = entry.headersHelper ? cursorMcp.bridgeFormOf(entry, catalog, prior) : null;
        const masked = [entry, cursorForm].some((form) => form !== null && kept.holdsKept(kept.maskCredentials(form, row)));
        const written = cursorForm ?? entry;
        const lost = !masked ? null : endsCursorOnly || wasCursorOnly ? maskedValueProblem(base, written, wasCursorOnly, context) : movedValueProblem(base, written);
        // a server leaving Claude Code is the one whose remove waits for Cursor's copy to be as planned
        const half = lost === null && endsCursorOnly && !wasCursorOnly && current ? emptyKeyProblem(base, entry, context) : null;
        const problem = lost ?? half;
        if (problem) return { error: problem };
    }
    if (has && nameShared(base, inventory, context))
        return { error: `${name}: another server set up for Cursor has the name '${name}' here, and Cursor's file holds one entry per name - give this one another name` };
    if (endsCursorOnly && had && current && copyProblem(inventory, current, context, catalog))
        return { error: `${current.name}: Cursor's copy is missing or was edited by hand - /alfred-tools:fix settles it first, then run this again` };
    if (endsCursorOnly)
    {
        const file = cursorMcp.fileFor(familyOf(scope), context);
        const server = { name, scope, row: row.id, route: base.routeId, clients: ['cursor'], entry, key: null };
        if (context.cursorNames?.[`${name}@${file}`] === 'keep' && takenNames(inventory, { ...context, catalog }, [{ server, cursorFile: file }]).length)
            return { unchanged: `${row.id}: '${name}' is not set up for Cursor - Cursor's entry stays as it is` };
    }
    return null;
}

const SCOPE_LABELS: Record<string, string> = { local: 'Local', project: 'Project', user: 'Global' };

// The note on a scope a pick that ends Cursor only takes without asking for it (spec D3).
export function scopeMoveNote(name: string, from: string, to: string): string
{
    const why = from === 'local' ? 'Cursor has no private per-project file' : `Cursor takes it at ${SCOPE_LABELS[to]} only`;
    return `${name}: moves from ${SCOPE_LABELS[from]} to ${SCOPE_LABELS[to]} scope because ${why}, so every project gets it`;
}

// The change a pick that ends Cursor only records: the server as the list takes it, masked, and what it replaces.
export function cursorOnlyChange(base: PickBase, entry: ServerEntry, cursor: PickCursor, context: PlanCtx): CursorOnlyChange
{
    const { row, target, current, routeId, scope, name } = base;
    const keyFiles = keys.stdioChain({ scope, projectRoot: context.roots?.project, globalRoot: context.roots?.global, platform: context.platform });
    const server = lists.fromRegistration({ name, scope, route: routeId, entry }, row, ['cursor'], keyFiles);
    const leavesClaude = current && !target?.cursorOnly ? required(current.entry, `${name}: its registration is read with its entry`) : null;
    return { key: keyOf('mcp', name, scope), from: current ? keyOf('mcp', current.name, current.scope) : null, server: { ...server, form: cursor.form }, leavesClaude };
}

// The fetch of a pick that ends Cursor only (spec D7): what Cursor's form launches - a hosted keyed route's is the bridge -
// marked so that the apply and fetch.ts read Cursor's file. Null: nothing new to download.
export function cursorFetch(base: PickBase, entry: ServerEntry, inventory: Inventory, catalog: Catalog): FetchStep | null
{
    const { row, target, current, listedClients, scope, name } = base;
    const prior = target ? listedOf(inventory, target)?.cursorEntry ?? null : null;
    const formOf = (from: ServerEntry) => (from.headersHelper ? cursorMcp.bridgeFormOf(from, catalog, prior) ?? from : from);
    // what the cache holds already: Cursor's form where Cursor had the server, else Claude Code's entry
    const old = current?.entry && (listedClients.includes('cursor') ? formOf(current.entry) : current.entry);
    const step = fetchStep(name, formOf(entry), row.id, old);
    return step ? { ...step, app: 'cursor', scope } : null;
}
