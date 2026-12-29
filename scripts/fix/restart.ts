// The one restart line of a fix run (spec D7): Cursor's sentence for repairs on servers set up for Cursor only, Claude
// Code's text for any other, both where the run has both. The fetch run that follows names the same apps.
import { setJobApps } from '../apply/fetch.ts';
import { restartLine } from '../plan/render.ts';
import { onCursorOnlyServer } from '../inventory/cursor-only.ts';
import { CURSOR_APP } from '../cursor/constants.ts';
import type { Inventory } from '../inventory/types.ts';
import type { Log } from '../apply/types.ts';
import type { Finding } from './types.ts';

// `counted`: the findings applied that a session needs a restart for; `inventory`: as it was before the repairs, so a
// server a repair took off its list still counts as what it was.
export function restartAfter(inventory: Inventory, counted: Finding[], fetchFile: string | null, log: Log): void
{
    if (!counted.length) return;
    const isCursorOnly = onCursorOnlyServer(inventory);
    // a copied file counts for the apps whose servers start with it, any other repair for its server's
    const appsOfFinding = (finding: Finding): string[] => finding.apps ?? [isCursorOnly(finding) ? CURSOR_APP.written : 'claude'];
    const apps = ['claude', CURSOR_APP.written].filter((app) => counted.some((finding) => appsOfFinding(finding).includes(app)));
    if (fetchFile) setJobApps(fetchFile, apps);
    // a repair that says it changed no app's copy has none to restart
    if (!apps.length) return;
    log('', restartLine(apps, `Restart Claude Code so the repaired registrations and the language server start fresh${fetchFile ? ' - after the fetch reports, so a session start does not download the same package beside it' : ''}.`, Boolean(fetchFile)));
}
