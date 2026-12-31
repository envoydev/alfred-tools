// What one plan changes in a Cursor file beyond its names: a name that goes to another listed server, and the servers that
// leave Cursor. Pure: the lists before and after the write in, names out.
import * as lists from '../mcps-list/mcps-list.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import type { ListSource, Managed } from '../cursor/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { Handover, LeavingInput, LeavingServer } from './types.ts';

const forCursor = (server: ListServer): boolean => (server.clients ?? []).includes('cursor');

// The names another server takes over: the winner of the name changes, and the one that takes it was already set up for
// Cursor. `projectLists`: the project's own list at its old and its new path, which is one source.
export function handedOver(before: ListSource[], after: ListSource[], projectLists: (string | null | undefined)[]): Map<string, Handover>
{
    const idOf = (file: string, scope: string, name: string): string => [projectLists.includes(file) ? '' : file, scope, name].join('\n');
    const listed = new Set(before.flatMap((source) => source.servers.filter((server) => forCursor(server) && source.scopes.includes(server.scope)).map((server) => idOf(source.file, server.scope, server.name))));
    const was = cursorMcp.managedSet(before);
    const out = new Map<string, Handover>();
    for (const [name, winner] of cursorMcp.managedSet(after))
    {
        const old = was.get(name);
        const id = idOf(winner.list, winner.scope, name);
        if (old && id !== idOf(old.list, old.scope, name) && listed.has(id)) out.set(name, { scope: winner.scope, folder: after.find((source) => source.file === winner.list)?.folder });
    }
    return out;
}

// The managed names without the ones handed over: the copy under such a name is the removed server's, never held.
export const notHandedOver = (managed: Map<string, Managed>, handed: Map<string, Handover>): Map<string, Managed> =>
    new Map([...managed].filter(([name]) => !handed.has(name)));

export const handoverNotes = (file: string, handed: Map<string, Handover>): string[] =>
    [...handed].map(([name, { scope, folder }]) => `${name}: Cursor now runs the other server of that name, the one ${folder ? `from ${folder}` : `at ${scope} scope`} (${file})`);

// The servers of the project's own list (or the global one) that Cursor ran and no longer has set up. A server this plan
// renames or moves to a key that stays in Cursor does not leave it.
export function leavingCursor({ before, list, after, moves, staying }: LeavingInput): LeavingServer[]
{
    const still = new Set(after.filter(forCursor).map(lists.serverKey));
    return [...before].flatMap(([name, { scope, list: from }]) =>
    {
        const key = lists.serverKey({ name, scope });
        const movedTo = moves.get(key);
        return from !== list || still.has(key) || (movedTo !== undefined && staying.has(movedTo)) ? [] : [{ name, scope }];
    });
}

// The servers of that list a member file ran and loses, each once: under the first member file that loses it, and not at
// all when `named`, the own file's line, has it. Each member file -> the servers its step names.
export function memberLeaving(had: Map<string, Map<string, Managed>>, input: Omit<LeavingInput, 'before'>, named: LeavingServer[]): Map<string, LeavingServer[]>
{
    const seen = new Set(named.map(lists.serverKey));
    return new Map([...had].map(([file, before]): [string, LeavingServer[]] =>
    {
        const fresh = leavingCursor({ ...input, before }).filter((server) => !seen.has(lists.serverKey(server)));
        for (const server of fresh) seen.add(lists.serverKey(server));
        return [file, fresh];
    }));
}
