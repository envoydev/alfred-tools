// The list after a stopped apply (spec D4), for a server whose Cursor file was not written: that file still holds what it
// held before, so the list says that. Pure.
import type { ListServer } from '../mcps-list/types.ts';

// The list entry, or null when neither app has the server. `was`: the server as listed when Cursor had it, null when it
// had not; `claude`: the server as Claude Code holds it now, null when it does not.
export function afterStop(was: ListServer | null, claude: ListServer | null): ListServer | null
{
    if (!claude) return was ? { ...was, clients: ['cursor'] } : null;
    const { cursorEntry: _cursorEntry, ...held } = claude;
    if (!was) return { ...held, clients: ['claude'] };
    return { ...held, clients: ['claude', 'cursor'], cursorEntry: was.cursorEntry ?? was.entry };
}
