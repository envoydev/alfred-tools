// cursor-bridge (0.13.10): 0.13.9's atlassian-v2 left a Cursor-only keyed atlassian with its headersHelper entry and no
// Cursor form, so Cursor, which runs no helper (F5), connects without the key. The bridge form goes back into the list,
// Cursor's file and the workspace members', with the bridge and the helper in its root. No registration is touched.
import * as common from './common.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as roots from '../roots/roots.ts';
import { bridgeParts, helperParts } from '../entries/entry.ts';
import { isInside, pathFor } from '../entries/platform.ts';
import { cursorOnlyServers } from '../inventory/cursor-only.ts';
import { deepEqual } from '../core/json-file.ts';
import { compareVersions } from '../core/versions.ts';
import { CUTOFF_ENV, PINNED_ARGUMENT } from '../plan/constants.ts';
import { useRoots, fileSteps } from '../plan/root-files.ts';
import { memberCopiesOf } from '../plan/member-steps.ts';
import { v1UrlOf } from './atlassian-v2.ts';
import { listEntrySteps } from './list-entry-move.ts';
import { withArgument } from './moved-forms.ts';
import { CURSOR_BRIDGE_FOUND, FIX_ID, PLAIN_VERSION, helperElsewhereBlockOf, noRootBlockOf } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { PlanStep } from '../plan/types.ts';
import type { Finding, FixCtx, OwnBridgeCopy } from './types.ts';

// The bridge goes beside the entry's helper and is written into the family's root: where those are two folders (a project
// moved by hand) the entry would name a file that is not there, so nothing is written.
function blockOf(context: FixCtx, scope: string, entry: ServerEntry): string | null
{
    const family = roots.familyOf(scope);
    const root = common.rootsOf(context)[family];
    if (!root) return noRootBlockOf(family);
    const helper = helperParts(entry.headersHelper)?.path;
    if (helper === undefined) return null;
    const pathApi = pathFor(context.platform);
    const own = pathApi.dirname(helper);
    return isInside(pathApi, root, own, { orSame: true }) && isInside(pathApi, own, root, { orSame: true }) ? null : helperElsewhereBlockOf(own, family, root);
}

export function cursorBridgeDetect(context: FixCtx): Finding[]
{
    const tools = common.fixRowOf(context, FIX_ID.cursorBridge).tool;
    return cursorOnlyServers(context.inventory).flatMap(({ server, file }): Finding[] =>
    {
        // a v1 entry is atlassian-v2's first: this row takes it once it is on v2
        if (server.row === null || !tools.includes(server.row) || server.cursorEntry || v1UrlOf(server.entry) || !cursorMcp.bridgeFormOf(server.entry, context.catalog)) return [];
        const blocked = blockOf(context, server.scope, server.entry);
        return [common.finding(FIX_ID.cursorBridge, { rowId: server.row, name: server.name, scope: server.scope }, CURSOR_BRIDGE_FOUND, { route: server.route, listOnly: true, list: file, family: roots.familyOf(server.scope), ...(blocked ? { blocked } : {}) })];
    });
}

// The package and version of a bridge's pin argument, null where it is none.
function pinOf(entry: ServerEntry): { spec: string; name: string; version: string } | null
{
    const spec = bridgeParts(entry)?.packageSpec;
    const [, name, version] = spec ? PINNED_ARGUMENT.exec(spec) ?? [] : [];
    return spec && name !== undefined && version !== undefined ? { spec, name, version } : null;
}

// A member's copy that is this plugin's own older bridge: on the entry's URL it is the new form in everything but the
// pinned version and the cut-off, which update moves. -> the copy on that URL with its pair, else null.
function ownCopyOf(copy: ServerEntry, listed: ServerEntry, form: ServerEntry): OwnBridgeCopy | null
{
    const url = bridgeParts(copy)?.template;
    const target = listed.url;
    if (url === undefined || target === undefined || (url !== target && !v1UrlOf({ type: 'http', url }))) return null;
    const moved = withArgument(copy, url, target);
    const pin = pinOf(moved);
    const formPin = pinOf(form);
    const cutoff = moved.env?.[CUTOFF_ENV];
    if (!pin || !formPin || cutoff === undefined || pin.name !== formPin.name || !PLAIN_VERSION.test(pin.version)) return null;
    const asForm = { ...withArgument(moved, pin.spec, formPin.spec), env: { ...moved.env, [CUTOFF_ENV]: form.env?.[CUTOFF_ENV] ?? '' } };
    return deepEqual(asForm, cursorMcp.forCursor(form)) ? { copy: moved, version: pin.version, cutoff } : null;
}

// The form to write: the catalog's, or with the pin and cut-off of the newest own copy a member holds - by version, then
// by cut-off - since a pin update moved is never downgraded.
function newestForm(context: FixCtx, listed: ServerEntry, form: ServerEntry, copies: ServerEntry[]): ServerEntry
{
    let newest: OwnBridgeCopy = { copy: form, version: pinOf(form)?.version ?? '', cutoff: form.env?.[CUTOFF_ENV] ?? '' };
    for (const own of copies.flatMap((copy) => ownCopyOf(copy, listed, form) ?? []))
    {
        const order = compareVersions(own.version, newest.version);
        if (order === 1 || (order === 0 && own.cutoff > newest.cutoff)) newest = own;
    }
    return cursorMcp.bridgeFormOf(listed, context.catalog, newest.copy) ?? form;
}

export function cursorBridgeSteps(finding: Finding, context: FixCtx, _input: Record<string, string> = {}, notes: string[] = []): PlanStep[]
{
    const list = common.fieldOf(finding, 'list');
    const source = { inventory: context.inventory, env: context.env ?? {}, catalog: context.catalog };
    const { steps } = listEntrySteps(finding, context, (server) =>
    {
        const form = server.cursorEntry ? null : cursorMcp.bridgeFormOf(server.entry, context.catalog);
        if (!form) return null;
        const family = roots.familyOf(server.scope);
        const cursorEntry = newestForm(context, server.entry, form, memberCopiesOf(source, { name: server.name, scope: server.scope, family, list }));
        // an own copy of a member that gets this server from this list reads as the list's old entry, so it is rewritten
        const normalizeCopy = (copy: ServerEntry, from?: string | null): ServerEntry =>
            from === list && ownCopyOf(copy, server.entry, form) ? cursorMcp.forCursor(server.entry) : copy;
        return { server: { ...server, cursorEntry }, runs: cursorEntry, normalizeCopy };
    }, 'Cursor gets the key bridge back', notes);
    const fileContext = { platform: context.platform, project: context.inventory.project, home: context.home, roots: common.rootsOf(context), uses: [] };
    useRoots(fileContext, common.fieldOf(finding, 'scope'), { helper: true, bridge: true, cursorOnly: true, keyFile: null, keyName: null, data: null });
    const files = fileSteps(context.inventory, fileContext, { notes });
    return [...files.before, ...steps, ...files.after];
}
