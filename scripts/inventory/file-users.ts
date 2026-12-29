// The apps that use each copied file a Cursor-only server runs: the helper, the bridge and serena's context file. A
// repair or refresh of such a file is for all of them, in update and in fix alike. Pure.
import { bridgeFileOf, contextArgAt } from '../entries/entry.ts';
import { pathFor } from '../entries/platform.ts';
import * as roots from '../roots/roots.ts';
import { CURSOR_APP } from '../cursor/constants.ts';
import { cursorOnlyRuns } from './cursor-only.ts';
import type { ServerEntry } from '../core/types.ts';
import type { ShippedKind } from '../roots/types.ts';
import type { Inventory } from './types.ts';

// The copied files an entry runs, each by its folder's plugin file name.
function filesRunBy(entry: ServerEntry, machine: Parameters<typeof roots.absOf>[1]): string[]
{
    const pathApi = pathFor(machine.platform);
    const beside = (written: string, kind: ShippedKind): string => pathApi.join(pathApi.dirname(roots.absOf(written, machine)), roots.FILES[kind]);
    const out: string[] = [];
    const contextArg = (entry.args || [])[contextArgAt(entry)];
    if (contextArg !== undefined) out.push(beside(contextArg, 'serenaContext'));
    const helper = roots.helperPathOf(entry.headersHelper);
    if (helper) out.push(beside(helper, 'helper'));
    // a bridge requires the helper beside it
    const bridge = bridgeFileOf(entry);
    if (bridge) out.push(beside(bridge, 'bridge'), beside(bridge, 'helper'));
    return out;
}

// file -> its apps, for the files a server set up for Cursor only runs; every registration of Claude Code counts as a
// user, one the plugin does not manage included, since it loads the file too. A file not in the map is Claude Code's.
export function appsOfCursorFiles(inventory: Pick<Inventory, 'registrations' | 'lists'>, machine: Parameters<typeof roots.absOf>[1]): Map<string, string[]>
{
    const cursorFiles = new Set(cursorOnlyRuns(inventory).flatMap((server) => filesRunBy(server.entry, machine)));
    const claudeFiles = new Set((inventory.registrations || []).flatMap((registration) => filesRunBy(registration.entry, machine)));
    return new Map([...cursorFiles].map((file) => [file, [...(claudeFiles.has(file) ? ['claude'] : []), CURSOR_APP.written]]));
}
