// The check as --json prints it: an offer's `old` and `entry` hold a registration as read, so their credentials are
// masked there. The apply reads the unmasked offers.
import * as kept from '../core/kept.ts';
import type { Catalog } from '../catalog/types.ts';
import type { UpdateCheck } from './types.ts';

export function printedCheck(found: UpdateCheck, catalog: Catalog): UpdateCheck
{
    return {
        ...found,
        offers: found.offers.map((offer) =>
        {
            if (!('old' in offer && 'entry' in offer)) return offer;
            const row = offer.row ? catalog.byId.get(offer.row) : null;
            return { ...offer, old: kept.maskCredentials(offer.old, row), entry: kept.maskCredentials(offer.entry, row) };
        }),
    };
}
