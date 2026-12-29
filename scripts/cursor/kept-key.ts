// The key Cursor's own file holds, kept by a write that finds it nowhere else: a plain keyed stdio entry of a server set
// up for Cursor only has its value in that file alone. Pure: the value goes from one entry to the other, and nowhere else.
import * as keys from '../keys/keys.ts';
import * as kept from '../core/kept.ts';
import type { ServerEntry } from '../core/types.ts';
import type { CatalogRoute } from '../catalog/types.ts';

// `entry` with each of its key fields taken from `held`, field by field in the route's order, so a variable a newer pin
// renamed takes the value too; null when `held` does not fill every one.
export function withHeldKey(entry: ServerEntry, held: ServerEntry, route: CatalogRoute): ServerEntry | null
{
    const targets = keys.tokenFields(entry, route);
    const values = keys.tokenFields(held, route).map((field) => keys.valueAt(held, field.at));
    const filled = values.filter((value): value is string => typeof value === 'string' && Boolean(value.trim()) && !value.includes(kept.MARKER));
    if (!targets.length || filled.length !== values.length || values.length !== targets.length) return null;
    const out: ServerEntry = { ...entry, ...(entry.args ? { args: [...entry.args] } : {}), ...(entry.env ? { env: { ...entry.env } } : {}), ...(entry.headers ? { headers: { ...entry.headers } } : {}) };
    for (const [index, { at: [where, at] }] of targets.entries())
    {
        const value = filled[index] ?? '';
        if (where === 'args') { if (out.args) out.args[Number(at)] = value; }
        else { const fields = out[where]; if (fields) fields[String(at)] = value; }
    }
    return out;
}
