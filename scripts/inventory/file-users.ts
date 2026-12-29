// The apps that use each copied file a Cursor-only server runs: the helper, the bridge and serena's context file, and which
// of them a repair or refresh of the file needs restarted, in update and in fix alike. Pure.
import { bridgeFileOf, contextArgAt } from '../entries/entry.ts';
import { pathFor } from '../entries/platform.ts';
import * as roots from '../roots/roots.ts';
import { CURSOR_APP } from '../cursor/constants.ts';
import { cursorOnlyRuns } from './cursor-only.ts';
import type { ServerEntry } from '../core/types.ts';
import type { ShippedKind } from '../roots/types.ts';
import type { FileUsers, Inventory } from './types.ts';

// The copied files an entry runs, each by its folder's plugin file name. `atStart`: the server's start needs the file; a
// headersHelper is run at each connect instead, so a rewrite of it needs no restart.
function filesRunBy(entry: ServerEntry, machine: Parameters<typeof roots.absOf>[1]): { file: string; atStart: boolean }[]
{
    const pathApi = pathFor(machine.platform);
    const beside = (written: string, kind: ShippedKind): string => pathApi.join(pathApi.dirname(roots.absOf(written, machine)), roots.FILES[kind]);
    const out: { file: string; atStart: boolean }[] = [];
    const contextArg = (entry.args || [])[contextArgAt(entry)];
    if (contextArg !== undefined) out.push({ file: beside(contextArg, 'serenaContext'), atStart: true });
    const helper = roots.helperPathOf(entry.headersHelper);
    if (helper) out.push({ file: beside(helper, 'helper'), atStart: false });
    // a bridge requires the helper beside it
    const bridge = bridgeFileOf(entry);
    if (bridge) out.push({ file: beside(bridge, 'bridge'), atStart: true }, { file: beside(bridge, 'helper'), atStart: true });
    return out;
}

// file -> who uses it, for the files a server set up for Cursor only runs; every registration of Claude Code counts as a
// user, one the plugin does not manage included, since it loads the file too. A file not in the map is Claude Code's.
export function appsOfCursorFiles(inventory: Pick<Inventory, 'registrations' | 'lists'>, machine: Parameters<typeof roots.absOf>[1]): Map<string, FileUsers>
{
    const cursorFiles = new Set(cursorOnlyRuns(inventory).flatMap((server) => filesRunBy(server.entry, machine)).map(({ file }) => file));
    const claudeRuns = (inventory.registrations || []).flatMap((registration) => filesRunBy(registration.entry, machine));
    return new Map([...cursorFiles].map((file) =>
    {
        const uses = claudeRuns.filter((run) => run.file === file);
        const appsWhere = (claude: boolean): string[] => [...(claude ? ['claude'] : []), CURSOR_APP.written];
        return [file, { users: appsWhere(uses.length > 0), restart: appsWhere(uses.some((run) => run.atStart)) }];
    }));
}
