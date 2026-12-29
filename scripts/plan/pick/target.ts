// One MCP pick's checks: the registration it changes, its route, scope and name, and the notes on the row's other copies.
import { currentOf } from '../../entries/entry.ts';
import { nameProblem } from '../../entries/names.ts';
import { scopesFor, isCursorOnly, isStdioRoute, ALL_SCOPES } from '../asks-keys.ts';
import { appsOf, managedServers } from '../../inventory/cursor-only.ts';
import * as roots from '../../roots/roots.ts';
import { familyOf } from '../../entries/locations.ts';
import { SCOPE_FAMILY } from '../constants.ts';
import { keyOf, fromHere, otherWindowsMcp } from '../../inventory/inventory.ts';
import { nameFor, scopeOf } from '../asks-tool.ts';
import { required } from '../required.ts';
import { leaveUnchanged, refuse } from './stop.ts';
import type { Catalog, CatalogRow } from '../../catalog/types.ts';
import type { Inventory, InvRegistration } from '../../inventory/types.ts';
import type { ListServer } from '../../mcps-list/types.ts';
import type { PickAnswer, PickBase, Plan, PlanCtx, ScopeLimits, Stop } from '../types.ts';
import type { CatalogRoute } from '../../catalog/types.ts';

// The list entry of a registration, or null.
export function listedOf(inventory: Inventory, registration: { name: string; scope: string }): ListServer | null
{
    const familyList = inventory.lists && inventory.lists[roots.familyOf(registration.scope)];
    return familyList && !familyList.note && !familyList.old ? (familyList.servers || []).find((server) => server.name === registration.name && server.scope === registration.scope) || null : null;
}

// An inherited registration's folder, relative to this project.
const inheritedFrom = (inventory: Inventory, registration: InvRegistration): string => fromHere(inventory, required(registration.from, `'${registration.name}': an inherited server is read with its folder`));

// Why Cursor only cannot have `scope` for this pick, or null (spec D3, D5). `target` is what the server has now.
function cursorScopeProblem(route: CatalogRoute, routeId: string, scope: string, pick: PickAnswer, limits: ScopeLimits, offered: string[]): string | null
{
    const now = limits.now;
    const bothApps = now && now.clients.includes('claude') && now.clients.includes('cursor');
    // a keyed stdio route reaches Cursor at Global only, its optional key named in the answers included
    const keyed = isStdioRoute(route, routeId) && (route.authMode === 'token' || (route.authMode === 'optional-token' && pick.token === true));
    if (offered.includes(scope) && !(keyed && scope !== 'user')) return null;
    if (bothApps && familyOf(scope) !== familyOf(now.scope)) return SCOPE_FAMILY;
    if (keyed) return 'a keyed local route reaches Cursor at Global scope only - pick Global scope';
    return 'Cursor has no private per-project file - pick Project or Global scope';
}

// The pick settled, or - for a pick refused or already installed - the stop, which planMcp returns.
export function pickTarget(row: CatalogRow, pick: PickAnswer, inventory: Inventory, context: PlanCtx, catalog: Catalog, out: Plan): PickBase | Stop
{
    if (!row.os.includes(context.platform)) return refuse(out, `${row.id}: not offered on ${context.platform}`);
    // configure names its target; an install pick only adds, whatever else of this row is installed
    const managed = managedServers(inventory);
    const here = managed.filter((registration) => registration.rowId === row.id && !registration.alfredRetired);
    const wanted = pick.target;
    const target = wanted ? here.find((registration) => registration.name === wanted.name && registration.scope === wanted.scope) ?? null : null;
    const current = target ? currentOf(row, target) : null;

    // which apps (D3): the answer, else what the target has now, else Claude Code only
    const listedClients = target ? appsOf(inventory, target) : ['claude'];
    const clients = pick.clients || listedClients;

    const routeId = pick.route || (current ? current.route : row.recommendedRoute);
    const route = routeId ? row.routes[routeId] : undefined;
    if (!routeId || !route) return refuse(out, `${row.id}: no ${routeId} route (routes: ${Object.keys(row.routes).join(', ')})`);
    // a fresh pick's scope: the recommended one (spec D5, F2)
    const limits: ScopeLimits = { clients, now: current && target ? { scope: current.scope, clients: listedClients, keyed: Boolean(current.token) } : null };
    const scope = scopeOf(row, pick.scope, { route: routeId, current, limits });
    if (!ALL_SCOPES.includes(scope)) return refuse(out, `${row.id}: unknown scope '${scope}'`);
    if (isCursorOnly(clients))
    {
        const problem = cursorScopeProblem(route, routeId, scope, pick, limits, scopesFor(row, routeId, limits));
        if (problem) return refuse(out, `${row.id}: ${problem}`);
    }
    // a stdio route that needs a key holds it written in, which the committed .mcp.json never carries (spec D5); a
    // registration already there is configure's to keep
    // a bridge holds names only (0.4.0, Ruling 6)
    if (scope === 'project' && routeId !== 'remote' && route.runtime !== 'bridge' && route.authMode === 'token' && !(current && current.scope === 'project'))
        return refuse(out, `${row.id}: its local route needs a key written into the registration, so it is not offered at project scope - the committed .mcp.json carries no key; pick local or global scope, or the hosted route`);
    const bad = inventory.unreadable.find((unreadable) => (unreadable.scope === scope) || (scope !== 'project' && ['local', 'user'].includes(unreadable.scope) && ['local', 'user'].includes(scope)));
    if (bad) return refuse(out, `${row.id}: the ${scope} scope is unreadable (${bad.file} is ${bad.state}); nothing is written there`);

    const name = nameFor(row, pick.name, current, context);
    // an install pick already there under this name and scope - a re-run, or a tool installed since: never changed here
    const same = !pick.target && here.find((registration) => registration.name === name && registration.scope === scope);
    for (const registration of here)
    {
        if (registration === target || registration === same || context.changing.has(keyOf('mcp', registration.name, registration.scope))) continue;
        if (registration.scope !== 'inherited') out.notes.push(`${row.id}: also installed as '${registration.name}' at ${registration.scope} scope - left as it is`);
        else if (registration.name !== name) out.notes.push(`${row.id}: also inherited as '${registration.name}' from ${inheritedFrom(inventory, registration)} (${registration.approval}) - change it there`);
    }
    if (same)
    {
        out.expect.push({ kind: 'mcp', row: row.id, name, scope, route: same.route });
        return leaveUnchanged(out, `${row.id}: '${name}' is already installed at ${scope} scope - a change to it is /alfred-tools:configure`);
    }
    const taken = managed.filter((registration) => registration.scope === scope);
    const problem = nameProblem(name, { catalog, taken, self: current ? { name: current.name, scope: current.scope } : null });
    if (problem) return refuse(out, `${row.id}: ${problem}`);
    // two windows-mcp on one desktop race for its input hooks and overlay (docs/sources.md 'windows-mcp 0.9.0 - the
    // overlay recovers'); another session cannot be seen, so it is named
    if (row.id === 'windows-control' && !target)
    {
        const others = otherWindowsMcp(inventory, name);
        out.notes.push(`windows-control: keep one windows-mcp per Windows desktop - another ${isCursorOnly(clients) ? '' : 'Claude Code '}session with it open${others.length ? `, or ${others.join(', ')},` : ''} can make its desktop calls fail while both run`);
    }
    for (const registration of managed)
    {
        // which copy Claude Code uses is a question only between two copies it has
        if (registration.name !== name || registration.scope === scope || registration.cursorOnly || isCursorOnly(clients)) continue;
        // a parent's copy ranks as project scope, below this project's local and project ones, above user (M2, M3)
        if (registration.scope === 'inherited')
        {
            if (registration.shadowed && registration.shadowed.scope === 'inherited') continue;
            const from = inheritedFrom(inventory, registration);
            out.notes.push(`${row.id}: '${name}' is also inherited from ${from} (${registration.approval}); Claude Code uses ${scope === 'user' ? `the inherited one from ${from} in this project - a .mcp.json server ranks above user scope` : `this project's ${scope} copy`}`);
        }
        else out.notes.push(`${row.id}: '${name}' also exists at ${registration.scope} scope; Claude Code reads local, then project, then user, so the nearer one wins`);
    }
    return { row, target, current, listedClients, clients, routeId, route, scope, name };
}
