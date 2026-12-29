// The member sync offers: a workspace member's Cursor copy of a listed server that is behind the list - the same server on an
// older pin and an older cut-off - offered its own sync with no newer release to move to (cursorPinOffers writes the members
// along with a pin move, so a server with that offer is left out here).
import path from 'node:path';
import * as account from '../core/account.ts';
import * as kept from '../core/kept.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import { mcpRemotePackage } from '../entries/sign-in.ts';
import { pinnedVersion } from '../inventory/fingerprint.ts';
import { deepEqual } from '../core/json-file.ts';
import { folderList, workspaceRecordOf } from '../plan/cursor-steps.ts';
import { isBehindCopy } from '../plan/behind-copy.ts';
import { membersBelow } from '../roots/workspace.ts';
import type { UpdateCheck, UpdateCtx } from './types.ts';

export function cursorSyncOffers(context: UpdateCtx, out: UpdateCheck): void
{
    const record = workspaceRecordOf(context.inventory, context);
    const list = context.inventory.lists ? context.inventory.lists['project'] : null;
    if (!record || !record.root || !list || list.note || list.old) return;
    const packageSpec = mcpRemotePackage(context.catalog);
    const place = { platform: context.inventory.os, project: context.project, home: account.homeDir(context.env), env: context.env };
    const pinMoved = new Set(out.offers.filter((offer) => offer.kind === 'cursor-pin').map((offer) => `${offer.name}~${offer.scope}`));
    for (const server of list.servers || [])
    {
        if (server.scope !== 'project' || !server.cursorEntry || !(server.clients || []).includes('cursor') || pinMoved.has(`${server.name}~${server.scope}`)) continue;
        const row = server.row ? context.catalog.byId.get(server.row) : undefined;
        const listed = kept.maskCredentials(server.cursorEntry, row);
        const to = pinnedVersion(server.cursorEntry, packageSpec.name);
        if (!to) continue;
        for (const member of membersBelow(record, context.project))
        {
            const file = cursorMcp.fileFor('project', { ...place, project: member.folder });
            const read = cursorMcp.readCursor(file);
            const copy = read.state === 'ok' ? read.servers[server.name] : undefined;
            // the member's own list holds the name: its own entry is what Cursor's copy follows there
            const ownList = folderList(context.inventory, member.folder, place);
            if (!copy || (ownList && ownList.servers.some((own) => own.name === server.name && (own.clients || []).includes('cursor')))) continue;
            const held = kept.maskCredentials(copy, row);
            if (deepEqual(held, listed)) continue;
            const from = pinnedVersion(copy, packageSpec.name);
            const at = path.relative(context.project, member.folder) || member.folder;
            if (!from || !isBehindCopy(held, listed)) { out.skipped.push(`${server.name} (${server.scope}): Cursor's copy in ${file} differs from the list - not checked; run /alfred-tools:fix in ${member.folder}`); continue; }
            out.offers.push({ kind: 'cursor-sync', id: `cursor-sync:${server.name}~${server.scope}:${member.folder}`, name: server.name, scope: server.scope, row: server.row, family: 'project', list: list.file, file, folder: member.folder, server, package: packageSpec.name, from, to, cutoff: String(server.cursorEntry.env?.npm_config_before ?? ''), old: copy, entry: server.cursorEntry, group: 'mcp', label: `${server.name} (${server.scope}, Cursor, ${at})` });
        }
    }
}
