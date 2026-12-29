// A change of a server set up for Cursor that would lose a value or stop half way (spec D5): refused while it is planned.
import * as keys from '../../keys/keys.ts';
import * as kept from '../../core/kept.ts';
import * as lists from '../../mcps-list/mcps-list.ts';
import * as cursorMcp from '../../cursor/cursor-mcp.ts';
import { familyOf } from '../../entries/locations.ts';
import { launcherParts } from '../../entries/launcher.ts';
import { onlyRouteKey } from '../../cursor/route-key.ts';
import { isCursorOnly } from '../asks-keys.ts';
import type { ServerEntry } from '../../core/types.ts';
import type { PickBase, PlanCtx } from '../types.ts';

// The refusal of a change whose entry holds a value the list masks, or null where Cursor's write can take it back from
// the file's own copy: the server stays for Cursor alone, in the same file, with every masked value at its place there.
// `written`: the entry Cursor's file gets.
export function maskedValueProblem(base: PickBase, written: ServerEntry, wasCursorOnly: boolean, context: PlanCtx): string | null
{
    const { row, current, scope, name, clients } = base;
    // Claude Code holds it still, so its registration is where the value is
    if (!wasCursorOnly || !current)
    {
        const remedy = onlyRouteKey(written, row, base.routeId)
            ? '/alfred-tools:fix (key-to-launcher) moves it into .mcps-secrets first, or remove it and install it again'
            : 'remove it and install it again, then add the key to Cursor\'s entry';
        return `${name}: its entry holds its key, which only Claude Code's registration has - ${remedy}`;
    }
    const stays = isCursorOnly(clients);
    if (stays && familyOf(current.scope) === familyOf(scope))
    {
        const copy = cursorMcp.cursorEntryOf(current.name, current.scope, context);
        // a copy that holds the marker itself is no source
        const back = copy ? kept.restore(written, copy, row).entry : undefined;
        if (back && !kept.holdsKept(back)) return null;
    }
    const lost = stays ? 'this change would drop it' : 'Claude Code\'s entry cannot be given it';
    const remedy = onlyRouteKey(written, row, base.routeId)
        ? 'put the key in .mcps-secrets and run /alfred-tools:fix (key-to-launcher), which moves it there, or remove it and install it again'
        : 'remove it and install it again, then add the key to Cursor\'s entry';
    return `${name}: its entry in Cursor's file holds a key the list does not keep, and ${lost} - ${remedy}`;
}

// The refusal of a scope move of a server set up for both apps that changes Cursor's file: a value only the old file's
// copy holds would stay behind, and the server with it. Null where Claude Code's registration has every masked value.
export function movedValueProblem(base: PickBase, written: ServerEntry): string | null
{
    const { row, current, name } = base;
    if (current?.entry && kept.restore(written, current.entry, row).error === undefined) return null;
    return `${name}: its entry in Cursor's file holds a key the list does not keep, and this move would drop it - remove it and install it again at the new scope, then add the key to Cursor's entry`;
}

// A plain keyed stdio server at Global whose key field is empty or a ${VAR}: Cursor's write fills the field from the key
// files, so Cursor's copy is not the one planned and Claude Code's copy is kept - half way, and the next run finds a copy
// edited by hand. key-to-launcher moves it first. Null where the key files hold no value: the write leaves the field.
export function emptyKeyProblem(base: PickBase, entry: ServerEntry, context: PlanCtx): string | null
{
    const { row, scope, name, routeId } = base;
    const route = routeId === null ? undefined : row.routes[routeId];
    if (scope !== 'user' || !route?.tokenVar || launcherParts(entry)) return null;
    const empty = keys.tokenFields(entry, route).map((field) => keys.valueAt(entry, field.at)).some((value) => typeof value === 'string' && (!value.trim() || keys.PLACEHOLDER.test(value)));
    if (!empty) return null;
    const files = keys.stdioChain({ scope, projectRoot: context.roots?.project, globalRoot: context.roots?.global, platform: context.platform });
    const { key } = lists.fromRegistration({ name, scope, route: routeId, entry }, row, ['cursor'], files);
    if (!key || !keys.valueIn(files, key)) return null;
    return `${name}: its key field is empty while ${key} is filled in the key file - /alfred-tools:fix (key-to-launcher) moves it first, then run this again`;
}
