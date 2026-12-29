// The list steps of the servers that end, or stay, set up for Cursor only (spec D4): each one's upsert and drops in its
// family's list, and - for one that leaves Claude Code - the steps that remove Claude Code's copy once Cursor's is
// written (context.closing). Also the order a plan goes through the two families when one of them moves.
import { pathFor } from '../entries/platform.ts';
import { familyOf } from '../entries/locations.ts';
import * as roots from '../roots/roots.ts';
import * as keys from '../keys/keys.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import { required } from './required.ts';
import type { Catalog } from '../catalog/types.ts';
import type { Inventory } from '../inventory/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { Family } from '../roots/types.ts';
import type { CursorOnlyChange, FamilyListPlan, ListCtx, ListUpsert, ListWriteStep, McpRemoveStep, PlannedServer } from './types.ts';

// The name and scope of a key `mcp:<name>~<scope>`.
export function keyParts(key: string): { name: string; scope: string }
{
    const cut = key.lastIndexOf('~');
    return { name: key.slice('mcp:'.length, cut), scope: key.slice(cut + 1) };
}

// The families that gain a Cursor-only server this plan moves from the other one.
export function gainingFamilies(context: Pick<ListCtx, 'cursorOnlyChanges' | 'replaced'>): Family[]
{
    const moves = [
        ...(context.cursorOnlyChanges ?? []).flatMap((change) => (change.from && !change.leavesClaude ? [{ from: change.from, to: change.key }] : [])),
        ...[...(context.replaced ?? [])].map(([to, from]) => ({ from, to })),
    ];
    return [...new Set(moves.flatMap(({ from, to }) => (familyOf(keyParts(from).scope) === familyOf(keyParts(to).scope) ? [] : [familyOf(keyParts(to).scope)])))];
}

// The families in the order a plan writes them: the one that gains a moved server first, so a stop leaves it in one.
export function familyOrder(context: Pick<ListCtx, 'cursorOnlyChanges' | 'replaced'>): Family[]
{
    const [gaining] = gainingFamilies(context);
    return gaining ? [gaining, ...roots.FAMILIES.filter((family) => family !== gaining)] : [...roots.FAMILIES];
}

// The list file a plan writes a family to: the one of its root, else the one the inventory read.
export function listFileFor(family: Family, inventory: Inventory, context: Pick<ListCtx, 'platform' | 'roots'>): string | null
{
    const root = context.roots?.[family];
    const list = inventory.lists?.[family];
    return root ? pathFor(context.platform).join(root, roots.FILES.list) : list && !list.note ? list.file : null;
}

const forCursor = (server: ListServer | null | undefined): ListServer | null => (server && (server.clients ?? []).includes('cursor') ? server : null);

export function cursorOnlyLists(changes: CursorOnlyChange[], inventory: Inventory, context: ListCtx, catalog: Catalog): FamilyListPlan[]
{
    const listOf = (family: Family) => { const list = inventory.lists?.[family]; return list && !list.note ? list : null; };
    const fileOf = (family: Family): string | null => listFileFor(family, inventory, context);
    const plans = new Map<string, FamilyListPlan>();
    const closingPlans = new Map<string, FamilyListPlan>();
    const at = (into: Map<string, FamilyListPlan>, file: string, family: Family): FamilyListPlan =>
    {
        const known = into.get(file);
        if (known) return known;
        const made: FamilyListPlan = { file, family, upserts: [], drops: [] };
        into.set(file, made);
        return made;
    };
    const removals: McpRemoveStep[] = [];

    for (const change of changes)
    {
        const from = change.from ? keyParts(change.from) : null;
        const fromFamily = from ? familyOf(from.scope) : null;
        const fromList = fromFamily ? listOf(fromFamily) : null;
        const prior = fromList?.servers.find((server) => lists.serverKey(server) === change.from) ?? null;
        const planned = change.server;
        const to = keyParts(change.key);
        const family = familyOf(to.scope);
        const file = fileOf(family);
        // a server that leaves the list, or one whose new key or file is another: the old entry goes
        const dropsOld = prior !== null && fromList !== null && fromFamily !== null && (planned === null || change.from !== change.key || fromList.file !== file);
        if (planned === null)
        {
            if (dropsOld) at(plans, fromList.file, fromFamily).drops.push({ key: required(change.from, change.key), after: null });
            continue;
        }
        if (!file || planned.entry === null) continue;

        // Cursor's copy of a two-form entry is built now: its write reads the list, and the pin the old copy had stays
        const server: PlannedServer = { ...planned };
        if (server.form === 'two')
        {
            const copy = cursorMcp.bridgeFormOf(planned.entry, catalog, prior?.cursorEntry ?? null);
            if (copy) server.cursorEntry = copy;
        }
        const listed = change.from === change.key ? prior : listOf(family)?.servers.find((candidate) => lists.serverKey(candidate) === change.key) ?? null;
        const upsert: ListUpsert = { server, after: null, cursorFile: null };
        if (!change.leavesClaude)
        {
            at(plans, file, family).upserts.push({ ...upsert, was: forCursor(listed) });
            if (dropsOld) at(plans, fromList.file, fromFamily).drops.push({ key: required(change.from, change.key), after: null });
            continue;
        }

        // it leaves Claude Code: Cursor's copy is written first, with Claude Code's entry listed as it still is, then
        // Claude Code's copy goes and the list is settled
        const gone = required(from, `${change.key}: a server that leaves Claude Code has a key now`);
        const goneKey = required(change.from, change.key);
        const registration = required(inventory.registrations.find((candidate) => lists.serverKey(candidate) === goneKey), `${goneKey}: its registration is read`);
        const row = registration.rowId ? catalog.byId.get(registration.rowId) : undefined;
        const keyFiles = keys.stdioChain({ scope: gone.scope, projectRoot: context.roots?.project, globalRoot: context.roots?.global, platform: context.platform });
        const claude = lists.fromRegistration(registration, row, ['claude', 'cursor'], keyFiles, prior?.key ?? null);
        const cursorHolds = { file: cursorMcp.fileFor(family, context), name: to.name, entry: cursorMcp.forCursor(server.cursorEntry ?? planned.entry) };
        removals.push({ op: 'mcp-remove', name: gone.name, scope: gone.scope, old: change.leavesClaude, row: registration.rowId, cursorHolds, why: `remove Claude Code's '${gone.name}' at ${gone.scope} scope, now that Cursor has ${to.name}` });
        if (change.from === change.key)
        {
            at(plans, file, family).upserts.push({ server: { ...claude, cursorEntry: server.cursorEntry ?? planned.entry }, after: null, cursorFile: null, was: forCursor(listed) });
            at(closingPlans, file, family).upserts.push({ server, after: goneKey, cursorFile: null });
            if (dropsOld) at(closingPlans, fromList.file, fromFamily).drops.push({ key: goneKey, after: goneKey });
            continue;
        }
        at(plans, file, family).upserts.push({ ...upsert, was: forCursor(listed) });
        if (forCursor(prior) && fromList && fromFamily)
            at(plans, fromList.file, fromFamily).upserts.push({ server: { ...claude, clients: ['claude'] }, after: null, cursorFile: null, was: prior });
        // the old key goes from its list, which an unlisted one is not in yet
        const oldFile = fromList && prior ? fromList.file : fileOf(familyOf(gone.scope));
        if (oldFile) at(closingPlans, oldFile, familyOf(gone.scope)).drops.push({ key: goneKey, after: goneKey });
    }

    const closingWrites = [...closingPlans.values()].map(({ file, family, upserts, drops }): ListWriteStep => ({ op: 'list-write', file, family, upserts, drops, own: null, why: `${file}: the list once Claude Code's copy is removed` }));
    context.closing = [...removals, ...closingWrites];
    return [...plans.values()];
}
