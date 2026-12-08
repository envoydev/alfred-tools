import { installedOf } from '../inventory/inventory.ts';
import * as roots from '../roots/roots.ts';
import { markFirst } from './asks-keys.ts';
import { PREFIX } from './record-constants.ts';
import { ROOT_HEADER, ROOT_TEXT } from './constants.ts';
import { scopeOrder } from './asks-tool.ts';
import type { Catalog, CatalogRow } from '../catalog/types.ts';
import type { Family } from '../roots/types.ts';
import type { Inventory } from '../inventory/types.ts';
import type { AskCtx, Asked, Picks, Question } from './types.ts';

// ---- the root questions (spec D2) ----------------------------------------------------------------------------------
// One question per scope family a pick or a recorded answer needs, never per tool. 'A folder you name' is asked next, in
// one plain line.

// A pick needs a root when it has a data folder or a key: the key file and the helper live in the root.
export function needsRoot(row: CatalogRow, routeId: string): boolean
{
    if (row.kind !== 'mcp') return false;
    const route = row.routes && row.routes[routeId];
    return Boolean(row.locations) || Boolean(route && (route.tokenVar || route.helper));
}

// The families the questions input needs a root for: each pick at its answered (else recommended) scope.
function rootFamilies(inventory: Inventory, picks: Picks | null | undefined, catalog: Catalog, context: AskCtx): Family[]
{
    const out = new Set<string>();
    const routes = (picks && picks.routes) || {};
    const scopes = (picks && picks.scopes) || {};
    for (const id of (picks && picks.rows) || [])
    {
        const row = catalog.byId.get(id);
        if (!row) continue;
        const routeId = routes[id] || row.recommendedRoute;
        if (!needsRoot(row, routeId)) continue;
        const scope = scopes[id] || scopeOrder(row, inventory, { route: routeId, context: context, copyOf: installedOf(inventory, id) })[0];
        out.add(roots.familyOf(scope));
    }
    return roots.FAMILIES.filter((family) => out.has(family));
}

// One family's root question; each label answers the family, the root's id and its folder.
export function rootQuestion(inventory: Inventory, family: Family, context: AskCtx): Asked<{ family: Family; id: string; root: string | null }>
{
    const options = markFirst(roots.options(inventory, family, context));
    // roots.options describes every option it gives
    const described = options.map((option) =>
    {
        if (option.description === undefined) throw new Error(`the ${family} root option '${option.label}' has no description`);
        return { label: option.label, description: option.description };
    });
    return {
        question: { id: `${PREFIX.root}${family}`, header: ROOT_HEADER[family], multiSelect: false, question: ROOT_TEXT[family], options: described },
        answers: Object.fromEntries(options.map((option) => [option.label, { family, id: option.id, root: option.root }])),
    };
}

export function rootsBlock(inventory: Inventory, picks: Picks | null | undefined, catalog: Catalog, context: AskCtx): { questions: Question[]; answers: Record<string, Record<string, unknown>> }
{
    const out: { questions: Question[]; answers: Record<string, Record<string, unknown>> } = { questions: [], answers: {} };
    for (const family of rootFamilies(inventory, picks, catalog, context))
    {
        const rootAsk = rootQuestion(inventory, family, { ...context, catalog });
        out.questions.push(rootAsk.question);
        out.answers[rootAsk.question.id] = rootAsk.answers;
    }
    return out;
}

