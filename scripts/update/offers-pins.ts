// The pin offers: each pinned MCP server behind a release at least 7 days old.
import { CHOICE } from '../core/constants.ts';
import * as inventory from '../inventory/inventory.ts';
import * as registryLib from '../catalog/registry.ts';
import { mcpRemotePackage, signInParts } from '../entries/sign-in.ts';
import { FAMILIES } from '../roots/roots.ts';
import { SCOPES } from '../plan/cursor-steps.ts';
import { forCursor } from '../cursor/cursor-mcp.ts';
import { cursorOnlyServers } from '../inventory/cursor-only.ts';
import { serverKey } from '../mcps-list/mcps-list.ts';
import { pinnedVersion } from '../inventory/fingerprint.ts';
import { bumpEntry } from './offers-plugins.ts';
import * as kept from '../core/kept.ts';
import { onlyRouteKey } from '../cursor/route-key.ts';
import * as keys from '../keys/keys.ts';
import { errorMessage } from '../core/guards.ts';
import type { CatalogPackage, CatalogRoute, Release } from '../catalog/types.ts';
import type { ServerEntry } from '../core/types.ts';
import type { ListServer } from '../mcps-list/types.ts';
import type { Family } from '../roots/types.ts';
import type { CursorCopy, UpdateCheck, UpdateCtx } from './types.ts';

// ---- MCP pins --------------------------------------------------------------------------------------------------------

// The package an entry pins and the version it names, why it has none to check, or null for a route with no package.
function pinOf(context: UpdateCtx, { route, entry }: { route?: string | null | undefined; entry: ServerEntry }, routeDefinition: CatalogRoute): { packageSpec: CatalogPackage; from: string } | { skipped: string } | null
{
    // the shared sign-in form (0.5.0, D5) runs mcp-remote at a pin, the bridge route's package
    const signIn = route === 'remote' && signInParts(entry);
    if (route === 'remote' && !signIn) return { skipped: 'a hosted URL has no pin' };
    if (routeDefinition.runtime === 'docker') return { skipped: 'the Docker image tag is not checked - change it with /alfred-tools:configure' };
    const packageSpec = signIn ? mcpRemotePackage(context.catalog) : routeDefinition.package;
    if (!packageSpec) return null;
    const from = pinnedVersion(entry, packageSpec.name);
    return from ? { packageSpec, from } : { skipped: `${packageSpec.name} is launched with no version, so it follows the registry already` };
}

export async function mcpOffers(context: UpdateCtx, out: UpdateCheck): Promise<void>
{
    const cache = new Map<string, Promise<Release[]>>();
    const latest = (registry: string, name: string) =>
    {
        const key = `${registry}:${name}`;
        const cached = cache.get(key);
        if (cached) return cached;
        const looked = context.registry.versionsOf(registry, name);
        cache.set(key, looked);
        return looked;
    };
    for (const registration of context.inventory.registrations)
    {
        if (registration.own || registration.alfredRetired) continue;
        if (registration.choice === CHOICE.own) { out.skipped.push(`${registration.name} (${registration.scope}): on its own - not checked`); continue; }
        if (registration.scope === 'inherited') { out.skipped.push(`${registration.name} (inherited): inherited from ${registration.from ? inventory.fromHere(context.inventory, registration.from) : 'a parent folder'} - update it there`); continue; }
        // a registration not left on its own matched a catalog row and one of its routes (inventory.ts matchEntry)
        const row = registration.rowId ? context.catalog.byId.get(registration.rowId) : undefined;
        const routeDefinition = row && registration.route ? row.routes[registration.route] : undefined;
        if (!routeDefinition) continue;
        const at = `${registration.name} (${registration.scope})`;
        const pin = pinOf(context, registration, routeDefinition);
        if (!pin) continue;
        if ('skipped' in pin) { out.skipped.push(`${at}: ${pin.skipped}`); continue; }
        const { packageSpec, from } = pin;
        let versions: Release[];
        try { versions = await latest(packageSpec.registry, packageSpec.name); }
        catch (caught) { out.errors.push(`${at}: ${packageSpec.registry} lookup for ${packageSpec.name} failed - ${errorMessage(caught)}`); continue; }
        const pick = registryLib.choose(versions, { registry: packageSpec.registry, now: context.now, current: from });
        if (pick.held.length) out.held.push(`${at}: ${registryLib.heldLine(packageSpec.name, pick.held)}`);
        if (!pick.offer) continue;
        const bumped = bumpEntry(registration.entry, packageSpec.name, pick.offer.version, registryLib.cutoffOf(context.now));
        // a key name the new pin reads in place of the old one goes with the pin, in the same rewrite (spec D2)
        const entry = bumped ? keys.renameSinceEnv(bumped, routeDefinition, pick.offer.version) : null;
        if (!entry) { out.errors.push(`${at}: could not move the pin of ${packageSpec.name} in the registration as it is written - change it with /alfred-tools:configure`); continue; }
        out.offers.push({ kind: 'mcp', id: `mcp:${registration.name}~${registration.scope}`, name: registration.name, scope: registration.scope, row: registration.rowId, route: registration.route, package: packageSpec.name, from, to: pick.offer.version, ageDays: pick.offer.ageDays, cutoff: registryLib.cutoffOf(context.now), old: registration.entry, entry, group: 'mcp', label: `${registration.name} (${registration.scope})` });
    }
}

// Cursor's bridge copy of a two-form entry (D5): its mcp-remote pin, which mcpOffers never sees (Claude Code's side is a
// hosted URL). One offer per list server with a cursorEntry, from Cursor's copy as read; a copy that is missing or drifted
// from the list is named and left to fix.
export async function cursorPinOffers(context: UpdateCtx, out: UpdateCheck): Promise<void>
{
    await bridgePinOffers(context, out);
    await oneFormPinOffers(context, out);
}

// Cursor's copy of a listed server as it stands: the list's, not there, or another. One rule for the check and for the
// apply, which writes over no other.
export function copyState(context: UpdateCtx, family: Family, server: ListServer, listed: ServerEntry): CursorCopy
{
    const seen = context.inventory.cursor ? context.inventory.cursor[family] : undefined;
    const copy = seen ? seen.entries[server.name] : undefined;
    if (!seen || !copy) return { file: seen ? seen.file : `Cursor's ${family} file`, state: 'gone' };
    const row = server.row ? context.catalog.byId.get(server.row) : undefined;
    return { file: seen.file, state: JSON.stringify(copy) === JSON.stringify(kept.maskCredentials(listed, row)) ? 'same' : 'differs' };
}

// The check's answer for it: the file when the copy is the list's, else why the server is not checked.
function copyOf(context: UpdateCtx, family: Family, server: ListServer, listed: ServerEntry): { file: string } | { skipped: string }
{
    const { file, state } = copyState(context, family, server, listed);
    if (state === 'gone') return { skipped: `Cursor's copy is not in ${file} - not checked; /alfred-tools:fix settles it` };
    if (state === 'differs') return { skipped: `Cursor's copy in ${file} differs from the list - not checked; /alfred-tools:fix settles it` };
    return { file };
}

// A server set up for Cursor only whose one entry is the list's `entry`: the pin mcpOffers would offer for its row and
// route, which it never sees (no registration). An entry that holds a masked key is left to fix: the list cannot write
// the key back.
async function oneFormPinOffers(context: UpdateCtx, out: UpdateCheck): Promise<void>
{
    const cache = new Map<string, Promise<Release[]>>();
    const only = new Set(cursorOnlyServers(context.inventory).map(({ server }) => serverKey(server)));
    for (const family of FAMILIES)
    {
        const list = context.inventory.lists && context.inventory.lists[family];
        if (!list || list.note || list.old) continue;
        for (const server of list.servers || [])
        {
            // where both roots are one folder both families read one list: each server is checked in its own family
            if (server.cursorEntry || !only.has(serverKey(server)) || !SCOPES[family].includes(server.scope)) continue;
            const row = server.row ? context.catalog.byId.get(server.row) : undefined;
            const routeDefinition = row && server.route ? row.routes[server.route] : undefined;
            if (!routeDefinition) continue;
            const at = `${server.name} (${server.scope})`;
            const pin = pinOf(context, server, routeDefinition);
            if (!pin) continue;
            if ('skipped' in pin) { out.skipped.push(`${at}: ${pin.skipped}`); continue; }
            const { packageSpec, from } = pin;
            if (kept.holdsKept(server.entry))
            {
                const remedy = onlyRouteKey(server.entry, row, server.route) ? '/alfred-tools:fix (key-to-launcher) moves the key to .mcps-secrets' : 'to move its pin, remove it and install it again, then add the key to Cursor\'s entry';
                out.skipped.push(`${at}: its entry holds a key the list does not keep - not checked; ${remedy}`);
                continue;
            }
            const copy = copyOf(context, family, server, forCursor(server.entry));
            if ('skipped' in copy) { out.skipped.push(`${at}: ${copy.skipped}`); continue; }
            const lookup = `${packageSpec.registry}:${packageSpec.name}`;
            const looked = cache.get(lookup) ?? context.registry.versionsOf(packageSpec.registry, packageSpec.name);
            cache.set(lookup, looked);
            let versions: Release[];
            try { versions = await looked; }
            catch (caught) { out.errors.push(`${at} in Cursor: ${packageSpec.registry} lookup for ${packageSpec.name} failed - ${errorMessage(caught)}`); continue; }
            const pick = registryLib.choose(versions, { registry: packageSpec.registry, now: context.now, current: from });
            if (pick.held.length) out.held.push(`${at} in Cursor: ${registryLib.heldLine(packageSpec.name, pick.held)}`);
            if (!pick.offer) continue;
            const bumped = bumpEntry(server.entry, packageSpec.name, pick.offer.version, registryLib.cutoffOf(context.now));
            const entry = bumped ? keys.renameSinceEnv(bumped, routeDefinition, pick.offer.version) : null;
            if (!entry) { out.errors.push(`${at}: could not move the pin of ${packageSpec.name} in the list's entry as it is written - change it with /alfred-tools:configure`); continue; }
            out.offers.push({ kind: 'cursor-pin', id: `cursor-pin:${server.name}~${server.scope}`, name: server.name, scope: server.scope, row: server.row, family, list: list.file, file: copy.file, server, field: 'entry', package: packageSpec.name, from, to: pick.offer.version, ageDays: pick.offer.ageDays, cutoff: registryLib.cutoffOf(context.now), old: server.entry, entry, group: 'mcp', label: `${server.name} (${server.scope}, Cursor)` });
        }
    }
}

// The mcp-remote pin of a two-form entry's bridge copy.
async function bridgePinOffers(context: UpdateCtx, out: UpdateCheck): Promise<void>
{
    const packageSpec = mcpRemotePackage(context.catalog);
    let versions: Release[] | null = null;
    for (const family of FAMILIES)
    {
        const list = context.inventory.lists && context.inventory.lists[family];
        if (!list || list.note || list.old) continue;
        for (const server of list.servers || [])
        {
            if (!server.cursorEntry || !(server.clients || []).includes('cursor')) continue;
            const at = `${server.name} (${server.scope})`;
            const copy = copyOf(context, family, server, server.cursorEntry);
            if ('skipped' in copy) { out.skipped.push(`${at}: ${copy.skipped}`); continue; }
            const from = pinnedVersion(server.cursorEntry, packageSpec.name);
            if (!from) continue;
            if (!versions)
            {
                try { versions = await context.registry.versionsOf(packageSpec.registry, packageSpec.name); }
                catch (caught) { out.errors.push(`${at} in Cursor: ${packageSpec.registry} lookup for ${packageSpec.name} failed - ${errorMessage(caught)}`); return; }
            }
            const pick = registryLib.choose(versions, { registry: packageSpec.registry, now: context.now, current: from });
            if (pick.held.length) out.held.push(`${at} in Cursor: ${registryLib.heldLine(packageSpec.name, pick.held)}`);
            if (!pick.offer) continue;
            const entry = bumpEntry(server.cursorEntry, packageSpec.name, pick.offer.version, registryLib.cutoffOf(context.now));
            if (!entry) continue;
            out.offers.push({ kind: 'cursor-pin', id: `cursor-pin:${server.name}~${server.scope}`, name: server.name, scope: server.scope, row: server.row, family, list: list.file, file: copy.file, server: server, field: 'cursorEntry', package: packageSpec.name, from, to: pick.offer.version, ageDays: pick.offer.ageDays, cutoff: registryLib.cutoffOf(context.now), old: server.cursorEntry, entry, group: 'mcp', label: `${server.name} (${server.scope}, Cursor)` });
        }
    }
}

