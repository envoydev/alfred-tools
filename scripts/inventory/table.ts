// THE TABLE - the whole catalog for this OS as one numbered table, with what is installed at each scope.
//
// Printed to the tool result, never written to a file. A cell holds, for each server installed at that scope,
// `<name> [<route>, <pin>]`, with 'Cursor only' after them for a server no Claude Code registration holds. A registration
// that matches no row is the user's: it is named under the table and nothing in this plugin touches it.
import * as catalogLib from '../catalog/catalog.ts';
import { fromHere } from './inventory.ts';
import { managedServers } from './cursor-only.ts';
import { ALL_SCOPES } from '../core/constants.ts';
import { LIST_UNREAD_NOTES } from './constants.ts';
import { pinnedVersion, launchArgs } from './fingerprint.ts';
import { unusedServers } from '../usage/count.ts';
import { MIN_SESSIONS } from '../usage/constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Catalog, CatalogRow } from '../catalog/types.ts';
import type { Inventory, Shadow, Unreadable } from './types.ts';

// The pin a registration carries: the package version, the image tag, or null (a hosted URL, a binary).
export function pinOf(row: CatalogRow, routeId: string | null, entry: ServerEntry): string | null | undefined
{
    const routeDefinition = routeId === null ? undefined : (row.routes || {})[routeId];
    if (!routeDefinition) return null;
    if (routeDefinition.runtime === 'docker')
    {
        const imageName = routeDefinition.image?.name;
        const image = imageName === undefined ? undefined : launchArgs(entry).find((argument) => argument.startsWith(imageName));
        return image && image.includes(':') ? image.slice(image.lastIndexOf(':') + 1) : null;
    }
    return routeDefinition.package ? pinnedVersion(entry, routeDefinition.package.name) : null;
}

const cellOf = (items: string[]): string => (items.length ? items.join('; ') : '-');

// Whether a parsed file has what renderTable reads unguarded: an object with the OS and a list of registrations.
export const isInventoryFile = (value: unknown): value is Inventory => typeof value === 'object' && value !== null && 'os' in value && typeof value.os === 'string' && 'registrations' in value && Array.isArray(value.registrations);

// A source the inventory could not read, as a note: its file, state and error, then `separator` and what follows - the
// `inherited` words for a parent folder's file, a list's own note for a list scope, else `scopeWords` for its scope.
export const unreadableNote = (unreadable: Unreadable, separator: string, inherited: string, scopeWords: (scope: string) => string): string =>
    `${unreadable.file} is ${unreadable.state}${unreadable.error ? ` (${unreadable.error})` : ''}${separator}${unreadable.scope === 'inherited' ? inherited : LIST_UNREAD_NOTES.get(unreadable.scope) ?? scopeWords(unreadable.scope)}`;

export function renderTable(inventory: Inventory, catalog: Catalog = catalogLib.load()): string
{
    // the pick lists' order (plan/walk.ts pickOrder): group order, then catalog order; a row with an unknown group goes last
    const known = new Set(catalog.groups.map((group) => group.id));
    const ordered = [...catalog.groups.flatMap((group) => catalog.tools.filter((row) => row.group === group.id)), ...catalog.tools.filter((row) => !known.has(row.group))];
    const rows = ordered.filter((row) => row.os.includes(inventory.os));
    const managed = managedServers(inventory);
    const body = rows.map((row, i) =>
    {
        const cells = new Map<string, string[]>(ALL_SCOPES.map((scope) => [scope, []]));
        for (const registration of managed.filter((candidate) => candidate.rowId === row.id && !candidate.alfredRetired && candidate.scope !== 'inherited'))
        {
            const pin = pinOf(row, registration.route, registration.entry);
            cells.get(registration.scope)?.push(`${registration.name} [${registration.route}${pin ? `, ${pin}` : ''}${registration.cursorOnly ? ', Cursor only' : ''}]`);
        }
        const group = catalog.groups.find((catalogGroup) => catalogGroup.id === row.group);
        if (!group) throw new Error(`catalog row ${row.id}: no group '${row.group}' in the catalog`);
        return [String(i + 1), group.label, row.label, row.kind, Object.keys(row.routes).join('/'), ...ALL_SCOPES.map((scope) => cellOf(cells.get(scope) ?? []))];
    });
    const head = ['#', 'group', 'tool', 'kind', 'routes', ...ALL_SCOPES];
    const widths = head.map((heading, column) => Math.max(heading.length, ...body.map((bodyRow) => (bodyRow[column] ?? '').length)));
    const line = (cols: string[]) => cols.map((value, column) => value.padEnd(widths[column] ?? 0)).join('  ').trimEnd();
    const out = [line(head), line(widths.map((width) => '-'.repeat(width))), ...body.map(line)];

    const notes: string[] = [];
    const own = inventory.registrations.filter((registration) => registration.own && !registration.alfredRetired && !registration.retiredRow && registration.scope !== 'inherited');
    if (own.length) notes.push(`Your own, not in this catalog and never touched: ${own.map((registration) => `${registration.name} (${registration.scope})`).join(', ')}.`);
    const inherited = inventory.registrations.filter((registration) => registration.scope === 'inherited');
    // an inherited registration and its shadow always name the folder they came from; 'a parent folder' stands in otherwise
    const folderOf = (dir: string | null | undefined) => (dir ? fromHere(inventory, dir) : 'a parent folder');
    const usedBy = (shadow: Shadow) => (shadow.scope === 'inherited' ? `the one in ${folderOf(shadow.from)} wins` : `the ${shadow.scope} one wins`);
    if (inherited.length) notes.push(`Inherited from a parent folder's .mcp.json - change them there: ${inherited.map((registration) => `${registration.name} (from ${folderOf(registration.from)}, ${registration.approval}${registration.shadowed ? `, not used here: ${usedBy(registration.shadowed)}` : ''})`).join(', ')}.`);
    const retired = inventory.registrations.filter((registration) => registration.alfredRetired && registration.scope !== 'inherited');
    if (retired.length) notes.push(`Under names alfred-code once registered, left alone: ${retired.map((registration) => `${registration.name} (${registration.scope})`).join(', ')}.`);
    const dropped = inventory.registrations.filter((registration) => registration.retiredRow && registration.scope !== 'inherited');
    const sinceOf = (id: string | undefined) => catalog.retired.find((retiredRow) => retiredRow.id === id)?.since ?? '?';
    if (dropped.length) notes.push(`Retired from the catalog: ${dropped.map((registration) => `${registration.name} (${registration.scope}, retired in ${sinceOf(registration.retiredRow)})`).join(', ')} - /alfred-tools:update and /alfred-tools:fix offer to remove a managed one.`);
    const other = catalog.tools.filter((row) => !row.os.includes(inventory.os));
    if (other.length) notes.push(`Not offered on this OS (${inventory.os}): ${other.map((row) => row.label).join(', ')}.`);
    const usage = inventory.usage;
    const unused = usage && usage.sessions >= MIN_SESSIONS ? unusedServers(inventory.registrations, usage.calls) : [];
    if (usage && unused.length) notes.push(`No tool call in the last ${usage.sessions} sessions in this folder: ${unused.map((registration) => `${registration.name} (${registration.scope})`).join(', ')} - each one's tools load into every session; /alfred-tools:configure 'Remove tools' takes one out, if you no longer need it.`);
    for (const unreadable of inventory.unreadable || [])
        notes.push(unreadableNote(unreadable, ': ', "Claude Code skips that parent folder's servers; nothing here writes to it.", (scope) => `the ${scope} scope is unreadable here, and nothing will be written to it.`));
    return [...out, ...(notes.length ? ['', ...notes] : [])].join('\n');
}

