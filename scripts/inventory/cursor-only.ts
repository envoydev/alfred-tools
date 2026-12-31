// The servers a family's list sets up for Cursor only: no Claude Code registration holds them, so inventory.registrations
// does not have them. A reader that shows or changes them asks here; every other reader stays Claude Code's.
import { serverKey } from '../mcps-list/mcps-list.ts';
import { familyOf } from '../entries/locations.ts';
import { isManaged } from './fingerprint.ts';
import type { ServerEntry } from '../core/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { InvList, Inventory, InvRegistration } from './types.ts';

// a list that was read: not one with a note, and not a 0.4.x record standing in for it
const isUsable = (list: InvList | null | undefined): list is InvList => Boolean(list && !list.note && !list.old);

// The list entries kept for Cursor alone, in every usable list, with the list's file. Each server is given once: both
// families read the same list where their roots are one folder, as in the home folder.
export function cursorOnlyServers(inventory: Pick<Inventory, 'registrations' | 'lists'>): { server: ListServer; file: string }[]
{
    const claudeKeys = new Set(inventory.registrations.map((registration) => serverKey(registration)));
    const found = Object.values(inventory.lists ?? {}).filter(isUsable).flatMap((list) => list.servers.flatMap((server) =>
    {
        const clients = server.clients ?? [];
        return clients.includes('cursor') && !clients.includes('claude') && !claudeKeys.has(serverKey(server)) ? [{ server, file: list.file }] : [];
    }));
    const firstOfEach = new Map<string, { server: ListServer; file: string }>();
    for (const item of found) if (!firstOfEach.has(serverKey(item.server))) firstOfEach.set(serverKey(item.server), item);
    return [...firstOfEach.values()];
}

// The Cursor-only servers as registrations, each with the entry `entryOf` picks. A listed server with no catalog row is
// left out, since nothing can plan it.
function asRegistrations(inventory: Pick<Inventory, 'registrations' | 'lists'>, entryOf: (server: ListServer) => ServerEntry): InvRegistration[]
{
    return cursorOnlyServers(inventory).flatMap(({ server }): InvRegistration[] => (server.row === null ? [] : [{
        name: server.name, scope: server.scope, rowId: server.row, route: server.route ?? null,
        own: false, alfredRetired: false, choice: null, cursorOnly: true, entry: entryOf(server),
    }]));
}

// Every server the plugin can act on: Claude Code's registrations, then the Cursor-only ones as registrations, each with
// the list's entry. Computed on each call, never stored.
export const managedServers = (inventory: Inventory): InvRegistration[] => [...inventory.registrations, ...asRegistrations(inventory, (server) => server.entry)];

// The Cursor-only servers with the entry Cursor runs: a hosted keyed route's bridge form names files the list's entry
// does not.
export const cursorOnlyRuns = (inventory: Pick<Inventory, 'registrations' | 'lists'>): InvRegistration[] => asRegistrations(inventory, (server) => server.cursorEntry ?? server.entry);

// Cursor's copy of each server set up for both apps, where Claude Code's registration is one the plugin manages: the
// registration with the entry Cursor runs.
export function cursorCopyRuns(inventory: Pick<Inventory, 'registrations' | 'lists'>): InvRegistration[]
{
    const managed = new Map(inventory.registrations.filter(isManaged).map((registration) => [serverKey(registration), registration]));
    const copies = new Map<string, InvRegistration>();
    for (const list of Object.values(inventory.lists ?? {}).filter(isUsable))
    {
        for (const server of list.servers)
        {
            const registration = managed.get(serverKey(server));
            if (!registration || !server.clients.includes('claude') || !server.clients.includes('cursor')) continue;
            copies.set(serverKey(server), { ...registration, entry: server.cursorEntry ?? server.entry });
        }
    }
    return [...copies.values()];
}

// Is a finding on a server set up for Cursor only? By its name and scope, or `onCursorOnly` where its name is a file that
// only such servers use. Not by a finding's `cursorOnly`: that says only Cursor's copy is behind (token-sync).
export function onCursorOnlyServer(inventory: Pick<Inventory, 'registrations' | 'lists'>): (finding: { onCursorOnly?: boolean | undefined; name: string; scope: string | null }) => boolean
{
    const keys = new Set(cursorOnlyServers(inventory).map(({ server }) => serverKey(server)));
    return ({ onCursorOnly, name, scope }) => Boolean(onCursorOnly) || (scope !== null && keys.has(serverKey({ name, scope })));
}

// The apps a server is set up for now: Claude Code whenever a registration holds it, Cursor as its family's list says.
export function appsOf(inventory: Inventory, target: Pick<InvRegistration, 'name' | 'scope' | 'cursorOnly'>): string[]
{
    if (target.cursorOnly) return ['cursor'];
    const list = target.scope === 'inherited' ? null : inventory.lists?.[familyOf(target.scope)];
    const listed = isUsable(list) ? list.servers.find((server) => serverKey(server) === serverKey(target)) : undefined;
    return listed?.clients?.includes('cursor') ? ['claude', 'cursor'] : ['claude'];
}
