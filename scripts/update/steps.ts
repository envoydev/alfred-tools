// The picked ids as the apply's steps: explicit, plainly described --apply calls, never `all`. Each offer that removes
// something is a step of its own, after the rest, so auto mode's classifier judges it alone and a block on it leaves the
// other updates to run (docs/sources.md, 'auto mode and the apply calls').
import { ordered } from './check.ts';
import { offerText } from './asks.ts';
import { ALL_OFFERS, CURSOR_ANSWER, NO_OFFER, REMOVAL_WORDS } from './constants.ts';
import { CURSOR_APP } from '../cursor/constants.ts';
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

// The apps one applied offer restarts: Cursor for the pin of a server set up for Cursor only, those whose servers start
// with a copied file where such a server uses it, else Claude Code.
function appsOfOffer(offer: Offer | undefined): string[]
{
    if (offer?.kind === 'cursor-pin' || offer?.kind === 'cursor-sync') return (offer.server.clients || []).includes('claude') ? ['claude'] : [CURSOR_APP.written];
    return (offer && 'apps' in offer && offer.apps) || ['claude'];
}

// The apps an update run's restart line is for, from the offers it applied and the new ways to pass data: `rewrote` one of
// Claude Code's servers, `rewroteCursor` one set up for Cursor only.
export function restartApps(applied: string[], offers: Offer[], rewrote: boolean, rewroteCursor = false): string[]
{
    const apps = applied.flatMap((id) => appsOfOffer(offers.find((offer) => offer.id === id)));
    return [...new Set([...apps, ...(rewrote ? ['claude'] : []), ...(rewroteCursor ? [CURSOR_APP.written] : [])])];
}

// The line the apply prints for an offer `all` leaves out because alfred-code is set up.
export const keptLine = (offer: Offer): string => `${offer.name} kept - alfred-code installs it; fix lists it`;

const removalWords = (choice: Offer | string): string | undefined => (typeof choice !== 'string' && choice.kind === 'upgrade' && choice.fix ? REMOVAL_WORDS[choice.fix] : undefined);
const idOf = (choice: Offer | string): string => (typeof choice === 'string' ? choice : choice.id);

// The Cursor answers given, in words: they run with the first step, so its description says them.
function cursorWords(out: UpdateCheck, input: Record<string, string>): string[]
{
    return (out.cursorOffers || []).flatMap((cursorOffer) =>
    {
        const answer = input[cursorOffer.id];
        if (answer === CURSOR_ANSWER.set) return [`set up Cursor too for the ${cursorOffer.servers.length} server${cursorOffer.servers.length === 1 ? '' : 's'} in ${cursorOffer.root}`];
        if (answer === CURSOR_ANSWER.declined) return [`keep Cursor off for ${cursorOffer.root} (Not now)`];
        return [];
    });
}

// The steps, in order: the offers that remove nothing - with every --input answer, Cursor's included - then each removal
// alone. Each step names everything it runs, so the call is judged by what it does.
export function applySteps(out: UpdateCheck, ids: string[], catalog: Catalog, input: Record<string, string> = {}): { steps: ApplyStep[]; notes: string[] }
{
    const { picked, kept } = pickOffers(out, ids);
    const chosen = ordered(picked, catalog);
    const rest = chosen.filter((choice) => !removalWords(choice));
    const cursor = cursorWords(out, input);
    const steps: ApplyStep[] = [];
    if (rest.length)
    {
        const named = rest.map((choice) => (typeof choice === 'string' ? choice : offerText(choice))).join(', ');
        steps.push({ ids: rest.map(idOf).join(','), says: `Apply the ${rest.length} update${rest.length === 1 ? '' : 's'} picked: ${named}${cursor.length ? `; and ${cursor.join('; ')}, as answered` : ''}` });
    }
    else if (cursor.length) steps.push({ ids: NO_OFFER, says: `${capitalized(cursor.join('; '))}, as answered` });
    for (const removal of chosen.filter((choice) => removalWords(choice)))
        if (typeof removal !== 'string') steps.push({ ids: removal.id, says: `${removalWords(removal)} ${removal.label}, as picked` });
    if (!steps.length) steps.push({ ids: NO_OFFER, says: 'Record the answers given - no update is applied' });
    return { steps, notes: kept.map(keptLine) };
}

const capitalized = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
