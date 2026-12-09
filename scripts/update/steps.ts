// The picked ids as the apply's steps: explicit, plainly described --apply calls, never `all`. Each offer that removes
// something is a step of its own, after the rest, so auto mode's classifier judges it alone and a block on it leaves the
// other updates to run (docs/sources.md, 'auto mode and the apply calls').
import { ordered } from './check.ts';
import { namedOffers } from './asks.ts';
import { ALL_OFFERS, NO_OFFER, REMOVAL_WORDS } from './constants.ts';
import type { Catalog } from '../catalog/types.ts';
import type { ApplyStep, Offer, UpdateCheck } from './types.ts';

// The offers the ids name: `all` is every offer with a known newer version except, where alfred-code is set up, an old
// plugin's uninstall, which only its own id reaches (`kept`); an id that names no offer stays a string, and the apply
// says so.
export function pickOffers(out: UpdateCheck, ids: string[]): { picked: (Offer | string)[]; kept: Offer[] }
{
    const known = [...out.offers, ...out.unchecked];
    const named = ids.filter((pickedId) => pickedId !== ALL_OFFERS && pickedId !== NO_OFFER);
    if (!ids.includes(ALL_OFFERS)) return { picked: named.map((pickedId) => known.find((offer) => offer.id === pickedId) || pickedId), kept: [] };
    const kept = out.offers.filter((offer) => offer.alfred && !named.includes(offer.id));
    const everything = out.offers.filter((offer) => !kept.includes(offer));
    const more = named.map((pickedId) => known.find((offer) => offer.id === pickedId)).filter((offer): offer is Offer => offer !== undefined && !everything.includes(offer));
    return { picked: [...everything, ...more], kept };
}

// The line the apply prints for an offer `all` leaves out because alfred-code is set up.
export const keptLine = (offer: Offer): string => `${offer.name} kept - alfred-code installs it; fix lists it`;

const removalWords = (choice: Offer | string): string | undefined => (typeof choice !== 'string' && choice.kind === 'upgrade' && choice.fix ? REMOVAL_WORDS[choice.fix] : undefined);
const idOf = (choice: Offer | string): string => (typeof choice === 'string' ? choice : choice.id);

export function applySteps(out: UpdateCheck, ids: string[], catalog: Catalog): { steps: ApplyStep[]; notes: string[] }
{
    const { picked, kept } = pickOffers(out, ids);
    const chosen = ordered(picked, catalog);
    const rest = chosen.filter((choice) => !removalWords(choice));
    const offers = rest.filter((choice): choice is Offer => typeof choice !== 'string');
    const steps: ApplyStep[] = [];
    if (rest.length) steps.push({ ids: rest.map(idOf).join(','), says: `Apply the ${rest.length} update${rest.length === 1 ? '' : 's'} picked: ${offers.length ? namedOffers(offers) : rest.map(idOf).join(', ')}` });
    for (const removal of chosen.filter((choice) => removalWords(choice)))
        if (typeof removal !== 'string') steps.push({ ids: removal.id, says: `${removalWords(removal)} ${removal.label}, as picked` });
    if (!steps.length) steps.push({ ids: NO_OFFER, says: 'Record the answers given - no update is applied' });
    return { steps, notes: kept.map(keptLine) };
}
