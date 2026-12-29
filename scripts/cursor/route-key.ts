// Whether every value an entry masks is its route's own key, the one thing key-to-launcher moves into .mcps-secrets.
import * as keys from '../keys/keys.ts';
import * as kept from '../core/kept.ts';
import type { ServerEntry } from '../core/types.ts';
import type { CatalogRow } from '../catalog/types.ts';

export function onlyRouteKey(entry: ServerEntry, row: CatalogRow | null | undefined, routeId: string | null | undefined): boolean
{
    const route = row && routeId ? row.routes[routeId] : null;
    if (!row || !route?.tokenVar) return false;
    const own = new Set(keys.tokenFields(entry, route).map((field) => field.at.join('.')));
    const masked = kept.markerPaths(kept.maskCredentials(entry, row));
    return masked.length > 0 && masked.every((at) => own.has(at));
}
