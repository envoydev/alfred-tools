// The one restart line of a fix run (spec D7): Cursor's when every repair that needs a restart is on a server set up for
// Cursor only, else Claude Code's. The fetch run that follows says the line of the same app.
import { setJobApps } from '../apply/fetch.ts';
import { restartLine } from '../plan/render.ts';
import { cursorOnlyServers } from '../inventory/cursor-only.ts';
import { serverKey } from '../mcps-list/mcps-list.ts';
import { CURSOR_APP } from '../cursor/constants.ts';
import type { Inventory } from '../inventory/types.ts';
import type { Log } from '../apply/types.ts';
import type { Finding } from './types.ts';

// `counted`: the findings applied that a session needs a restart for; `inventory`: as it was before the repairs, so a
// server a repair took off its list still counts as what it was.
export function restartAfter(inventory: Inventory, counted: Finding[], fetchFile: string | null, log: Log): void
{
    if (!counted.length) return;
    const cursorOnly = new Set(cursorOnlyServers(inventory).map(({ server }) => serverKey(server)));
    // `cursorOnly` on a finding says only Cursor's copy is behind (token-sync), not that Claude Code has no such server
    const allCursor = counted.every(({ onCursorOnly, name, scope }) => onCursorOnly || (scope !== null && cursorOnly.has(serverKey({ name, scope }))));
    const apps = [allCursor ? CURSOR_APP.written : 'claude'];
    if (fetchFile) setJobApps(fetchFile, apps);
    log('', restartLine(apps, `Restart Claude Code so the repaired registrations and the language server start fresh${fetchFile ? ' - after the fetch reports, so a session start does not download the same package beside it' : ''}.`, Boolean(fetchFile)));
}
