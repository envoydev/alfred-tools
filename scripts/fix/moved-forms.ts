// A list server's forms after a move to a new form of its entry: Claude Code's (`entry`) and, where the list holds one,
// Cursor's (`cursorEntry`). Each moves on its own and keeps the rest of itself. Logic only.
import { bridgeParts } from '../entries/entry.ts';
import { signInParts } from '../entries/sign-in.ts';
import type { ServerEntry } from '../core/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { EntryMove, MovedServer } from './types.ts';

// The entry with each argument that is `from` swapped for `to`: a bridge holds its URL as one.
export const withArgument = (entry: ServerEntry, from: string, to: string): ServerEntry =>
    ({ ...entry, args: (entry.args ?? []).map((argument) => (argument === from ? to : argument)) });

// One form moved: by `move` itself, or - for Cursor's bridge, which holds its URL as an argument - with that argument
// swapped for the URL `move` gives a plain entry of it, so the pin, the key's name and what the user added stay.
function movedForm(form: ServerEntry, move: EntryMove): ServerEntry | null
{
    const moved = move(form);
    if (moved) return moved;
    const bridge = bridgeParts(form);
    const url = bridge ? move({ type: 'http', url: bridge.template })?.url : undefined;
    return bridge && url !== undefined ? withArgument(form, bridge.template, url) : null;
}

// The server with its forms moved, and the form Cursor runs; null when neither needs the move. A shared sign-in has one
// form in a list, so it takes the one Cursor ran and keeps no second.
export function movedServer(server: ListServer, move: EntryMove): MovedServer | null
{
    const { cursorEntry, ...held } = server;
    const entry = movedForm(server.entry, move);
    const cursor = cursorEntry ? movedForm(cursorEntry, move) : null;
    if (!entry && !cursor) return null;
    const claude = entry ?? server.entry;
    const runs = cursor ?? cursorEntry;
    if (runs === undefined) return { server: { ...held, entry: claude }, runs: claude };
    if (signInParts(runs)) return { server: { ...held, entry: runs }, runs };
    return { server: { ...held, entry: claude, cursorEntry: runs }, runs };
}
