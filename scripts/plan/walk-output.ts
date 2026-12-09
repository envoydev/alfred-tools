// What --questions prints, and what --record and --rewind rebuild the step from: one function, so the three agree.
import * as account from '../core/account.ts';
import * as existing from '../inventory/existing.ts';
import { allQuestions } from './asks-all.ts';
import { waitsFor } from './plan.ts';
import { nextQuestion } from './walk.ts';
import type { Inventory } from '../inventory/types.ts';
import type { Picks, WalkFlags, WalkHost, WalkOutput, WalkStopped } from './types.ts';

// The roots map read fresh from the plugin's data folder, when one is given: `inventory` is changed to carry it. Every
// mode that plans or asks calls it, so a root the user named in an earlier run is found again. `readMap` is the read.
export function withRootsMap(inventory: Inventory, data: string | null, readMap: WalkHost['readRootsMap']): void
{
    if (data !== null) inventory.roots = { ...(inventory.roots || {}), map: readMap(data) };
}

// -> the questions and the walk's next step for these picks, or the line that stops the walk (a folder under the former
// name waits to move: nothing is asked before update moves it, spec D3).
export function walkOutput(inventory: Inventory, picks: Picks | null, flags: WalkFlags, host: WalkHost): WalkOutput | WalkStopped
{
    withRootsMap(inventory, flags.data, host.readRootsMap);
    const home = account.homeDir(host.env);
    const waits = waitsFor({ project: inventory.project, home, platform: inventory.os || host.platform }, inventory.registrations || []);
    if (waits) return { waits };
    const catalog = host.catalog();
    // --connectors: the claude.ai connectors this session has loaded, named in the pick list (spec F4)
    const options = { env: host.env, home, connectors: flags.connectors !== null ? existing.parseConnectors(flags.connectors) : null };
    const built = allQuestions(inventory, picks, catalog, options);
    return { ...built, next: nextQuestion(inventory, picks, catalog, options, built) };
}

// What --questions and --record print: the walk without `static`, the ask texts each command carries in its own ask
// blocks (tests/ask-blocks.ts holds the two together). No command reads them here, and every walk call printed them.
export function printedWalk(output: WalkOutput): Omit<WalkOutput, 'static'>
{
    const { static: askTexts, ...printed } = output;
    return printed;
}
