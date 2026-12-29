// The values the list masks, put back into what a Cursor write holds: from the file's own copy of the server, else from
// Claude Code's registration. Changes `managed` in place; a value goes from one entry to the other, and nowhere else.
import * as kept from '../core/kept.ts';
import { catalogMatch } from '../inventory/fingerprint.ts';
import { bridgeParts } from '../entries/entry.ts';
import type { ServerEntry } from '../core/types.ts';
import type { CatalogRow } from '../catalog/types.ts';
import type { Managed, KeptSources, Unfilled } from './types.ts';

// An entry stands for the row when the catalog matches it to the row, a bridge copy by the URL it fills. A server with
// no row is told by its name alone.
function ofRow(entry: ServerEntry, rowId: string | null, sources: KeptSources): boolean
{
    if (rowId === null) return true;
    const bridge = bridgeParts(entry);
    const match = catalogMatch(entry, sources.catalog) ?? (bridge ? catalogMatch({ type: 'http', url: bridge.template }, sources.catalog) : null);
    return match?.rowId === rowId;
}

function fill(entry: ServerEntry, source: ServerEntry, row: CatalogRow | undefined): ServerEntry
{
    const back = kept.restore(entry, source, row);
    return back.error === undefined ? back.entry : back.partial;
}

// -> the servers that still hold the marker, each with the fields that do. `only`: the names the write may change.
export function fillKeptValues(managed: Map<string, Managed>, sources: KeptSources, only: string[] | undefined): Unfilled[]
{
    const unfilled: Unfilled[] = [];
    // a name this write takes out of the file can be a renamed server's old one
    const leaving = sources.before.filter((name) => !managed.has(name));
    for (const [name, server] of managed)
    {
        if (!kept.holdsKept(server.entry) || (only && !only.includes(name))) continue;
        const row = server.row === null ? undefined : sources.catalog.byId.get(server.row);
        let entry = server.entry;
        for (const at of [name, ...leaving])
        {
            const copy = Object.hasOwn(sources.held, at) ? sources.held[at] : undefined;
            if (copy && kept.holdsKept(entry) && ofRow(copy, server.row, sources)) entry = fill(entry, copy, row);
        }
        const registration = kept.holdsKept(entry) ? sources.registrationOf(name, server.scope) : undefined;
        if (registration && ofRow(registration, server.row, sources)) entry = fill(entry, registration, row);
        managed.set(name, { ...server, entry });
        if (kept.holdsKept(entry)) unfilled.push({ name, fields: kept.markerPaths(entry) });
    }
    return unfilled;
}

export const unfilledNote = ({ name, fields }: Unfilled, file: string): string =>
    `'${name}': ${fields.join(', ')} holds a value the list does not keep, and neither ${file} nor Claude Code's registration has it - that entry is not written; add it to Cursor's entry by hand, or remove the server and install it again`;
