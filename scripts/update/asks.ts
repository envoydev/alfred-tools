// The update's asks, as data.
import { RECOMMENDED_SUFFIX } from '../plan/asks-keys.ts';
import { chunk } from '../plan/asks-picks.ts';
import { cursorNameQuestion, STATIC, cursorOfferQuestion } from '../plan/asks-other.ts';
import { MAX_OPTIONS, MAX_QUESTIONS } from '../plan/constants.ts';
import { MAX_HEADER_LENGTH, MAX_NAMED_OFFERS } from './constants.ts';
import type { Question } from '../plan/types.ts';
import type { CursorOffer, Offer, UpdateCheck } from './types.ts';

// ---- asks ------------------------------------------------------------------------------------------------------------

// The asks as data: the offer (single-select), then the pick lists for 'Pick which' - multi-selects of at most four options,
// one group per kind, at most four questions a call.
export function questions(out: UpdateCheck)
{
    const items = [...out.offers, ...out.unchecked];
    // Cursor's offer, one per root, and the names Cursor already has, asked right after 'Set them up for Cursor too'
    const cursor = { cursorOffers: (out.cursorOffers || []).map(cursorOfferAsk), cursorNameQuestions: (out.cursorOffers || []).flatMap((cursorOffer) => cursorOffer.taken.map((takenEntry) => cursorNameQuestion(takenEntry))) };
    if (!items.length) return { offer: null, pick: [], ...cursor };
    const groups: [string, string, string?][] = [['catalog', 'Catalog plugins'], ['other', 'Other plugins'], ['mcp', 'MCP servers'], ['helper', 'Key helpers'], ['upgrade', 'New ways to pass data', 'Data passing']];
    const pickQuestions: Question[] = [];
    for (const [groupKey, title, header] of groups)
    {
        const list = items.filter((item) => item.group === groupKey);
        const parts = chunk(list, MAX_OPTIONS);
        // a group split over several questions numbers them, so each answer is keyed apart: the first keeps the group's id
        parts.forEach((part, partIndex) => pickQuestions.push({
            id: partIndex ? `update-${groupKey}-${partIndex + 1}` : `update-${groupKey}`, header: header || title.slice(0, MAX_HEADER_LENGTH), multiSelect: true,
            question: `${title}${parts.length > 1 ? ` (${partIndex + 1} of ${parts.length})` : ''}: which do you want to update?`,
            // AskUserQuestion takes 2 to 4 options: a group of one gets 'None of these' beside it
            options: [...part.map((item) => ({ label: offerText(item), description: item.id })), ...(part.length === 1 ? [{ label: 'None of these', description: 'none' }] : [])],
        }));
    }
    const offer = { ...STATIC.updateOffer };
    // 'All of them' names the offers it runs, so the one confirmation carries what it applies: in auto mode Claude Code
    // puts no prompt of its own on --apply. It never runs the unchecked plugins, nor - where alfred-code is set up - an
    // old plugin's uninstall (apply.ts keeps `alfred` offers out): say which are left for 'Pick which'
    if (out.offers.length)
    {
        const runs = out.offers.filter((item) => !item.alfred);
        const kept = out.offers.filter((item) => item.alfred).map((item) => item.name || item.label);
        const notes = [...(runs.length ? [namedOffers(runs)] : []), ...(kept.length ? [keptNote(kept)] : []), ...(out.unchecked.length ? [leftOutNote(out.unchecked.map((item) => item.label))] : [])];
        offer.options = offer.options.map((option, i) => (i === 0 ? { ...option, description: `${option.description} - ${notes.join('; ')}` } : option));
    }
    if (!out.offers.length) offer.options = offer.options.filter((option) => option.label !== `All of them${RECOMMENDED_SUFFIX}`).map((option, i) => (i === 0 ? { ...option, label: `${option.label}${RECOMMENDED_SUFFIX}` } : option));
    return { offer, pick: chunk(pickQuestions, MAX_QUESTIONS), ...cursor };
}

// One offer as the pick list and 'All of them' name it: a new way to pass data by its fix, the rest by their versions.
export function offerText(item: Offer): string
{
    return item.kind === 'upgrade' ? `${item.label}: ${item.fix}` : `${item.label}: ${item.from || '?'} -> ${item.to || 'latest'}`;
}

// 'a: 1.0.0 -> 1.1.0, b: ...', the first MAX_NAMED_OFFERS of them, then ', and N more - Pick which lists each'
export function namedOffers(offers: Offer[]): string
{
    const named = offers.slice(0, MAX_NAMED_OFFERS).map(offerText);
    const more = offers.length - named.length;
    return `${named.join(', ')}${more ? `, and ${more} more - Pick which lists each` : ''}`;
}

// 'a lists no version - pick it under Pick which', 'a and b list ...', 'a, b and c list ...'
function leftOutNote(names: string[]): string
{
    const one = names.length === 1;
    return `${joinedNames(names)} ${one ? 'lists' : 'list'} no version - pick ${one ? 'it' : 'them'} under Pick which`;
}

// 'a is kept - alfred-code installs it; pick it under Pick which', 'a and b are kept - alfred-code installs them; ...'
function keptNote(names: string[]): string
{
    const one = names.length === 1;
    return `${joinedNames(names)} ${one ? 'is' : 'are'} kept - alfred-code installs ${one ? 'it' : 'them'}; pick ${one ? 'it' : 'them'} under Pick which`;
}

// 'a', 'a and b', 'a, b and c'
function joinedNames(names: string[]): string
{
    const last = names.at(-1) ?? '';
    return names.length === 1 ? last : `${names.slice(0, -1).join(', ')} and ${last}`;
}

// The ask cursor-offer (spec D9), plan/asks-other.ts's text; `answers` maps each label to the value passed back.
function cursorOfferAsk(cursorOffer: CursorOffer)
{
    const offerQuestion = cursorOfferQuestion(cursorOffer.root, cursorOffer.servers.length, cursorOffer.signIns);
    // `needs` is the list-import this offer waits on (null: askable with the update offer, in one call)
    return { ...offerQuestion.question, answers: offerQuestion.answers, needs: cursorOffer.needs };
}

