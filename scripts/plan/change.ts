// One configure change: an installed registration by its key, and a root folder's change.
import { isInside, pathFor } from '../entries/platform.ts';
import { existsOf } from '../core/machine.ts';
import { logicalRoot, formatRoot } from '../entries/locations.ts';
import { currentOf, helperParts, contextArgAt } from '../entries/entry.ts';
import { excludeArgAt } from '../entries/exclude.ts';
import { launcherParts } from '../entries/launcher.ts';
import * as serenaConfig from '../apply/serena-config.ts';
import { heldKey } from './asks-keys.ts';
import * as keys from '../keys/keys.ts';
import * as roots from '../roots/roots.ts';
import * as existing from '../inventory/existing.ts';
import { appsOf, managedServers } from '../inventory/cursor-only.ts';
import * as lists from '../mcps-list/mcps-list.ts';
import { APP_NAMES } from './constants.ts';
import { BOTH_APPS } from './asks-other-constants.ts';
import { refusedCursorFile } from './pick/cursor-only.ts';
import { keyOf, targetOf } from '../inventory/inventory.ts';
import { isManaged } from '../inventory/fingerprint.ts';
import { planMcp } from './pick.ts';
import { SCOPES } from './cursor-steps.ts';
import { isRegistration } from './files/shapes.ts';
import { required } from './required.ts';
import { leaveUnchanged, refuse } from './pick/stop.ts';
import type { Catalog } from '../catalog/types.ts';
import type { Inventory, InvRegistration } from '../inventory/types.ts';
import type { OwnEntry } from '../mcps-list/types.ts';
import type { Answers, PickAnswer, Plan, PlanCtx, RemoveAnswer, RootMove, Stop } from './types.ts';

// ---- one configure change: an installed registration, by its key ----------------------------------------------------

export function planChange(key: string, pick: PickAnswer, inventory: Inventory, context: PlanCtx, catalog: Catalog, out: Plan): Stop | undefined
{
    const target = targetOf(inventory, key);
    if (!target) return refuse(out, `change: nothing is installed as '${key}' (a key is mcp:<name>~<scope>)`);
    // an `mcp:` key names a registration
    if (target.kind !== 'mcp' || !isRegistration(target.item)) return refuse(out, `change: '${key}' is a plugin - the catalog lists none since 0.5.0, so it is not changed here`);
    const registration = target.item;
    // a retired managed server has no row and is not the user's own: fix and update remove it
    if (registration.retiredRow && !registration.own) return refuse(out, `change: '${registration.name}' runs ${registration.retiredRow}, which the catalog retired - /alfred-tools:fix removes it; it is not changed here`);
    if (!registration.rowId) return refuse(out, `change: '${registration.name}' is your own (it matches no catalog row) - left alone`);
    if (registration.alfredRetired) return refuse(out, `change: '${registration.name}' is alfred-code's (retired) - left alone`);
    // a list can outlive its row; a registration's row id comes from the catalog's own match, so a missing one there is a fault
    if (registration.cursorOnly && !catalog.byId.has(registration.rowId)) return refuse(out, `change: '${registration.name}' is in Cursor's list under a tool the catalog no longer has - left alone`);
    const row = required(catalog.byId.get(registration.rowId), `change: '${registration.name}' names the catalog row '${registration.rowId}', which the catalog lacks`);
    const { row: _row, ...answers } = pick;
    return planMcp(row, { ...answers, target: { name: registration.name, scope: registration.scope } }, inventory, context, catalog, out);
}

// configure's 'Change the root' (spec D7, R3): each managed registration of the family is re-added as read, its data
// folder - when it sits in the old root - and its helper in the new root; the new root gets its .gitignore, the helper,
// the names in use (names only) and the record, and the roots map points at it. No data and no key value moves.
export function planRootChange(answers: Answers, inventory: Inventory, context: PlanCtx, catalog: Catalog, out: Plan): void
{
    const pathApi = pathFor(context.platform);
    // a Cursor-only server moves with its family's root as a registration does, with no claude call
    const managed = managedServers(inventory);
    for (const answered of answers.rootChange || [])
    {
        const family = roots.FAMILIES.find((candidate) => candidate === answered);
        if (!family) { out.errors.push(`rootChange: '${answered}' is not a root family - project or global`); continue; }
        const next = context.roots && context.roots[family];
        if (!next) continue; // the roots answer's error is already in the plan
        const used = inventory.roots && Object.hasOwn(inventory.roots, family) ? inventory.roots[family] : roots.inUse(inventory, family, { ...context, catalog });
        if (!used) { out.unchanged.push(`rootChange: no ${family} root is in use here - nothing to move`); continue; }
        if (used.path === next) { out.unchanged.push(`rootChange: the ${family} root is already ${next}`); continue; }
        const inOld = (filePath: string): boolean => isInside(pathApi, used.path, filePath, { orSame: true });
        // the root's own files move with it (D1): the list, serena's context and mcp-remote's sign-in folder - each that is
        // there, renamed whole, before any registration names the new root
        const exists = existsOf(context);
        const list = inventory.lists && inventory.lists[family];
        const scopes = family === 'global' ? SCOPES.global : SCOPES.project;
        // serena's context moves only for a serena that keeps it in the root (an alfred-code home); one on an editable home gets
        // a fresh copy in its new home, and the root's old copy is retired by the plan (plan/retire-context.ts)
        const keepsRootContext = managed.some((registration) => registration.rowId && isManaged(registration) && scopes.includes(registration.scope)
            && contextArgAt(registration.entry) >= 0 && !(registration.entry.env && registration.entry.env.SERENA_HOME && serenaConfig.editableHome(registration.entry.env.SERENA_HOME, { platform: context.platform }).ok));
        // macos-mcp's exclude file (D4) moves while a managed registration of the family names the old root's copy
        const excludeOld = pathApi.join(used.path, roots.FILES.macosExclude);
        const namesExclude = managed.some((registration) => registration.rowId && isManaged(registration) && scopes.includes(registration.scope)
            && (registration.entry.args || [])[excludeArgAt(registration.entry, catalog.byId.get(registration.rowId)?.routes[registration.route || '']?.excludeFile, context)] === excludeOld);
        for (const fileName of [roots.FILES.list, roots.FILES.serenaContext, roots.FILES.signIns, roots.FILES.signInHome, roots.FILES.namedSignInHome, roots.FILES.macosExclude])
        {
            const from = pathApi.join(used.path, fileName);
            if (fileName === roots.FILES.list && (!list || list.note || list.old || list.file !== from)) continue;
            if (fileName === roots.FILES.serenaContext && !keepsRootContext) continue;
            if (fileName === roots.FILES.macosExclude && !namesExclude) continue;
            if (exists(from)) context.rootMoves.push({ family, name: fileName, from, to: pathApi.join(next, fileName) });
        }
        const secretsOld = pathApi.join(used.path, roots.FILES.secrets);
        const secretsNew = pathApi.join(next, roots.FILES.secrets);
        let keyed = false;
        context.uses.push({ family, root: next });
        for (const registration of managed.filter((candidate) => candidate.rowId && isManaged(candidate) && scopes.includes(candidate.scope)))
        {
            const row = registration.rowId ? catalog.byId.get(registration.rowId) : undefined;
            // a target changed in this run is planned there, into the new root as well
            if (!row || row.kind !== 'mcp' || context.changing.has(keyOf('mcp', registration.name, registration.scope))) continue;
            const current = currentOf(row, registration);
            const dataAbs = row.locations && current.rootStr ? formatRoot(logicalRoot(current.rootStr, context), 'local', context).value : null;
            const moves = dataAbs ? inOld(dataAbs) : false;
            planMcp(row, { target: { name: registration.name, scope: registration.scope }, ...(moves ? { location: { side: family === 'global' ? 'account' : 'project' } } : {}) }, inventory, context, catalog, out);
            // the name its key goes under: the launcher's or the helper's argument, else the name holding the key it holds,
            // else the catalog's
            const route = current.route ? row.routes[current.route] : undefined;
            const launch = launcherParts(registration.entry);
            let name = launch ? launch.keyName : route && route.helper ? current.keyName : null;
            if (!launch && route && !route.helper && route.tokenVar && keys.tokenFields(registration.entry, route).length)
            {
                const held = heldKey(context.readLive(registration.name, registration.scope) || registration.entry, route);
                name = held ? keys.nameOfValue([secretsOld], held) || route.tokenVar : null;
            }
            if (!name) continue;
            context.uses.push({ family, root: next, key: { file: secretsNew, name } });
            keyed = true;
        }
        if (keyed) out.notes.push(`copy the values from ${secretsOld} to ${secretsNew} yourself - until then those servers connect without their keys`);
        // a local helper's third argument names a named global root: this project's are re-pointed (or lose it, for a
        // standard root the helper reads itself). A local launcher names its global root whether it is standard or not, so
        // each one that names the old root is re-planned; a local server elsewhere is configured in its own project
        if (family === 'global')
        {
            const standardOld = roots.standardRoots('global', context).some((standardRoot) => standardRoot.root === used.path);
            for (const registration of managed.filter((candidate) => candidate.rowId && isManaged(candidate) && candidate.scope === 'local'))
            {
                const launch = launcherParts(registration.entry);
                const helperRoot = standardOld ? null : helperParts(registration.entry && registration.entry.headersHelper)?.root;
                const named = launch ? launch.globalRoot : helperRoot;
                const row = registration.rowId ? catalog.byId.get(registration.rowId) : undefined;
                if (!row || !named || context.changing.has(keyOf('mcp', registration.name, registration.scope))) continue;
                if (pathApi.resolve(roots.absOf(named, context)) !== pathApi.resolve(used.path)) continue;
                planMcp(row, { target: { name: registration.name, scope: registration.scope } }, inventory, context, catalog, out);
            }
            out.notes.push(`a local server in another project whose ${standardOld ? 'launcher' : 'helper or launcher'} names ${used.path} keeps reading its .mcps-secrets until /alfred-tools:configure runs there`);
        }
    }
}

// The inventory with each moved list at its new path (planRootChange's moves).
export function movedLists(inventory: Inventory, moves: RootMove[] | null | undefined): Inventory
{
    const listMoves = (moves || []).filter((move) => move.name === roots.FILES.list);
    const lists = inventory.lists;
    // a list move is planned only for a list the inventory holds (planRootChange)
    if (!listMoves.length || !lists) return inventory;
    const moved = { ...lists };
    for (const move of listMoves)
    {
        const list = lists[move.family];
        if (list) moved[move.family] = { ...list, file: move.to };
    }
    return { ...inventory, lists: moved };
}

// The answers about the servers already set up (spec D6, F4), from configure: 'own' puts the server in its family's
// list's own, 'manage' or 'add' takes it out (plan/lists.ts). What is here now, so a list drops a server gone since.
export function planExisting(answers: Answers, inventory: Inventory, context: PlanCtx, catalog: Catalog, out: Plan, connectors: string[] | null): void
{
    const recordEntries: Record<string, OwnEntry[]> = { project: [], global: [] };
    context.recordEntries = recordEntries;
    for (const [key, choice] of Object.entries(answers.existing || {}))
    {
        const item = existing.itemOf(inventory, key, catalog);
        if (!item) { out.errors.push(`existing: '${key}' is not a server found here`); continue; }
        const allowed = existing.CHOICES[item.kind];
        if (!allowed.includes(choice)) { out.errors.push(`existing: '${choice}' is not an answer for ${key} - ${allowed.join(' or ')}`); continue; }
        required(recordEntries[item.family], `existing: '${key}' is in no root family`).push(existing.recordEntry(item, choice));
    }
    context.recordLive = existing.liveOf(inventory, catalog, connectors);
}

// A list that cannot be read says nothing about Cursor, so a removal leaves Cursor's file alone and says it.
function noteUnreadList(target: InvRegistration, inventory: Inventory, out: Plan): void
{
    const file = target.scope === 'inherited' ? undefined : inventory.lists?.[roots.familyOf(target.scope)]?.file;
    const blocked = file ? lists.unwritable(lists.readList(file)) : null;
    if (blocked) out.notes.push(`remove: '${target.name}' - ${blocked.why}, so Cursor's file is left as it is; ${blocked.remedy}`);
}

// One configure removal, from the apps answered (spec D6): every app it is in, or one of the two. Claude Code's copy alone
// goes as a change to Cursor only; Cursor's copy alone goes as a change of the apps, with no claude call.
export function planRemove(removeAnswer: RemoveAnswer, inventory: Inventory, context: PlanCtx, catalog: Catalog, out: Plan): Stop | undefined
{
    if (removeAnswer.kind === 'plugin') return refuse(out, `remove: ${removeAnswer.id} is a plugin - the catalog lists none since 0.5.0; claude plugin uninstall ${removeAnswer.id} --scope ${removeAnswer.scope} removes it`);
    const registration = managedServers(inventory).find((candidate) => candidate.name === removeAnswer.name && candidate.scope === removeAnswer.scope);
    if (!registration) return refuse(out, `remove: no registration '${removeAnswer.name}' at ${removeAnswer.scope} scope`);
    const { name, scope } = registration;
    if (registration.own) return refuse(out, `remove: '${name}' is your own server (it matches no catalog row) - left alone`);
    if (registration.alfredRetired) return refuse(out, `remove: '${name}' is alfred-code's (retired) - left alone`);
    const row = registration.rowId ? catalog.byId.get(registration.rowId) : undefined;
    if (registration.cursorOnly && !row) return refuse(out, `remove: '${name}' is in Cursor's list under a tool the catalog no longer has - left alone`);

    const wanted: string[] = removeAnswer.clients ?? BOTH_APPS.value;
    const [first] = wanted;
    if (first === undefined || wanted.some((app) => !Object.hasOwn(APP_NAMES, app))) return refuse(out, `remove: '${name}' names apps to remove from other than 'claude' and 'cursor' - nothing is removed`);
    noteUnreadList(registration, inventory, out);
    const apps = appsOf(inventory, registration);
    const leaving = apps.filter((app) => wanted.includes(app));
    const staying = apps.filter((app) => !wanted.includes(app));
    if (!leaving.length) return leaveUnchanged(out, `remove: '${name}' at ${scope} scope is not in ${APP_NAMES[first]} - left as it is`);
    const key = keyOf('mcp', name, scope);

    if (staying.includes('cursor'))
    {
        if (!row) return refuse(out, `remove: '${name}' runs ${registration.retiredRow}, which the catalog retired - remove it from both apps`);
        const signIns = out.oauth.length;
        const planned = out.steps.length;
        const stop = planMcp(row, { target: { name, scope }, clients: staying }, inventory, context, catalog, out);
        // a removal signs in nothing and starts nothing
        out.oauth.splice(signIns);
        out.steps.splice(planned, out.steps.length, ...out.steps.slice(planned).filter((step) => step.op !== 'fetch'));
        // the checks are a change's own, so their line says which removal it stopped
        const at = stop ? out.errors.lastIndexOf(stop.stop) : -1;
        if (stop && at >= 0) out.errors[at] = `remove: '${name}' from Claude Code, kept in Cursor - ${stop.stop}`;
        return stop;
    }
    if (leaving.includes('cursor'))
    {
        const refused = refusedCursorFile(name, scope, context);
        if (refused) return refuse(out, refused);
    }
    if (staying.includes('claude')) context.clientsOnly?.push({ key, clients: staying, form: null });
    else if (registration.cursorOnly) context.cursorOnlyChanges?.push({ key, from: key, server: null, leavesClaude: null });
    else out.steps.push({ op: 'mcp-remove', name, scope, old: registration.entry, row: registration.rowId, why: `remove '${name}' (${registration.rowId ?? registration.retiredRow}) at ${scope} scope` });
    return undefined;
}
