// Applying the Cursor offers of a pin: a pin move on Cursor's own entry and a workspace member's copy brought up to the list.
import * as inventory from '../inventory/inventory.ts';
import { apply } from '../apply/run.ts';
import { pinnedVersion } from '../inventory/fingerprint.ts';
import { serverKey } from '../mcps-list/mcps-list.ts';
import { afterWrite, memberSteps, settleOf, workspaceRecordOf } from '../plan/cursor-steps.ts';
import * as account from '../core/account.ts';
import * as keys from '../keys/keys.ts';
import { forCursor, readCursor } from '../cursor/cursor-mcp.ts';
import * as roots from '../roots/roots.ts';
import { NOTE_PREFIX } from './constants.ts';
import { bumpEntry } from './offers-plugins.ts';
import { copyState } from './offers-pins.ts';
import type { Log } from '../apply/types.ts';
import type { CursorWritePlanStep, ListWriteStep, PlanStep } from '../plan/types.ts';
import type { ApplyCtx, CursorCopy, CursorPinOffer, CursorSyncOffer, UpdateCtx } from './types.ts';

// A pin offer on the list as it stands at its turn: an earlier step of the run (an upgrade, another offer) may have
// rewritten the server, so only the pin is moved on what is there. 'moved': the pin is at the offer's version already;
// 'gone': no entry of Cursor's pins the package any more; `held`: Cursor's copy was removed or changed since the check.
// `current` is the context the offer was rebuilt from.
function pinNow(context: UpdateCtx, offer: CursorPinOffer): { offer: CursorPinOffer; current: UpdateCtx } | { held: CursorCopy } | 'moved' | 'gone'
{
    const fresh = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli, data: context.data, catalog: context.catalog });
    const list = fresh.lists ? fresh.lists[offer.family] : null;
    const server = list && !list.note && !list.old ? list.servers.find((candidate) => serverKey(candidate) === serverKey(offer)) : undefined;
    const field = server?.cursorEntry ? 'cursorEntry' : 'entry';
    const entry = server && (server.clients || []).includes('cursor') ? server[field] : undefined;
    const from = entry ? pinnedVersion(entry, offer.package) : null;
    if (!list || !server || !entry || !from) return 'gone';
    const copy = copyState({ ...context, inventory: fresh }, offer.family, server, server.cursorEntry ?? forCursor(server.entry));
    if (copy.state !== 'same') return { held: copy };
    if (from === offer.to) return 'moved';
    const route = offer.row && server.route ? context.catalog.byId.get(offer.row)?.routes[server.route] : undefined;
    const bumped = bumpEntry(entry, offer.package, offer.to, offer.cutoff);
    if (!bumped) return 'gone';
    return { offer: { ...offer, server, field, list: list.file, from, old: entry, entry: keys.renameSinceEnv(bumped, route, offer.to) }, current: { ...context, inventory: fresh } };
}

// Cursor's entry with its pin moved: the list's field the offer names and Cursor's file, read back. No claude call: a
// two-form entry's Claude Code side is a hosted URL with its helper, a Cursor-only server has none. `was` puts the old
// pin back on the list when Cursor's file was not written. All of it from the list as it stands now (pinNow).
export function updateCursorPin(context: ApplyCtx, checked: CursorPinOffer, tmp: string, log: Log): boolean
{
    const now = pinNow(context, checked);
    if (now === 'moved') { log(`ok     ${checked.label}: already done by an earlier step in this run`); return true; }
    if (now === 'gone') { log(`CHECK  ${checked.label}: rewritten earlier in this run and no longer pins ${checked.package} - left`); return false; }
    if ('held' in now)
    {
        const why = now.held.state === 'gone' ? `Cursor's copy is gone from ${now.held.file}` : `Cursor's copy in ${now.held.file} was changed by hand (differs from the list)`;
        log(`CHECK  ${checked.label}: ${why} - nothing written; /alfred-tools:fix settles it`);
        return false;
    }
    const { offer, current } = now;
    const scopes = offer.family === 'global' ? roots.SCOPES.global : roots.SCOPES.project;
    const familyList = current.inventory.lists ? current.inventory.lists[offer.family] : null;
    const before = ((familyList && familyList.servers) || []).filter((server) => (server.clients || []).includes('cursor')).map((server) => server.name);
    const steps: PlanStep[] = [
        { op: 'list-write', file: offer.list, family: offer.family, upserts: [{ server: { ...offer.server, [offer.field]: offer.entry }, after: null, cursorFile: offer.file, was: offer.server }], drops: [], own: null, why: `${offer.list}: Cursor's copy of ${offer.name} at ${offer.package} ${offer.to}` },
        { op: 'cursor-write', file: offer.file, family: offer.family, lists: [{ file: offer.list, scopes }], before, skip: [], replace: [], only: [offer.name], why: `${offer.file}: ${offer.name} at ${offer.package} ${offer.to}` },
    ];
    const members = memberStepsOf(current, offer, steps);
    const report = apply({ project: context.project, steps: [...steps, ...members.steps] }, { env: context.env, tmp, runCli: context.runCli, fetchFile: false, restart: false, log: (...parts: string[]) => log(parts.join(' ')) });
    if (report.failed) return false;
    for (const note of members.notes) log(`${NOTE_PREFIX}${note}`);
    context.reapprove.push(...members.steps.flatMap((step) => step.reapprove || []));
    const readBack = (file: string): boolean =>
    {
        const got = readCursor(file);
        const pin = got.state === 'ok' ? pinnedVersion(got.servers[offer.name] || {}, offer.package) : null;
        log(`${pin === offer.to ? 'ok    ' : 'CHECK '} ${offer.label}: ${offer.package} ${offer.from} -> ${pin || '?'} (read back from ${file}), cut-off ${offer.cutoff}`);
        return pin === offer.to;
    };
    return [offer.file, ...members.readBack].map(readBack).every(Boolean);
}

// The cursor-write steps of the workspace members below the project, for a project-scope offer: the same steps a plan builds
// when the project's scope changes for Cursor (cursor-steps.ts memberSteps), from the lists as they stand before this write.
// A member is written only when its Cursor file is there and already holds the server, as the root's own copy must (the
// offer's rule, offers-pins.ts): a file removed by hand is not made again. `readBack` is the member files that now hold the
// offer's pin: those whose copy of the server comes from the offer's list, and was not left as changed by hand.
function memberStepsOf(context: UpdateCtx, offer: Pick<CursorPinOffer, 'name' | 'scope' | 'family' | 'list'>, steps: PlanStep[]): { steps: CursorWritePlanStep[]; notes: string[]; readBack: string[] }
{
    const out = { steps: [], notes: [], errors: [] };
    const record = offer.family === 'project' && offer.scope === 'project' ? workspaceRecordOf(context.inventory, context) : null;
    const familyList = context.inventory.lists ? context.inventory.lists[offer.family] : null;
    const write = steps.find((step): step is ListWriteStep => step.op === 'list-write');
    if (!record || !record.root || !familyList || !write) return { steps: [], notes: [], readBack: [] };
    const listContext = { platform: context.inventory.os, project: context.project, home: account.homeDir(context.env), env: context.env, catalog: context.catalog, uses: [] };
    const beforeServers = familyList.servers || [];
    const built = memberSteps(context.inventory, listContext, out, { record, target: offer.list, listFile: familyList.file, beforeServers, afterServers: afterWrite(beforeServers, write), upserts: write.upserts, family: offer.family, settle: settleOf(out, {}) });
    const holdsServer = (file: string): boolean => { const read = readCursor(file); return read.state === 'ok' && Object.hasOwn(read.servers, offer.name); };
    const written = built.steps.filter((step) => holdsServer(step.file));
    const readBack = written.filter((step) => !(step.skip || []).includes(offer.name) && built.managed.get(step.file)?.get(offer.name)?.list === offer.list).map((step) => step.file);
    return { steps: written, notes: [...out.notes, ...out.errors], readBack };
}

// A workspace member's Cursor copy brought up to the list's, through the same member path as a pin move (memberStepsOf): the
// list is not written, only that member's file; read back. A copy changed by hand since the check is left and named.
export function updateCursorSync(context: ApplyCtx, offer: CursorSyncOffer, tmp: string, log: Log): boolean
{
    const write: ListWriteStep = { op: 'list-write', file: offer.list, family: offer.family, upserts: [{ server: offer.server, after: null, cursorFile: offer.file }], drops: [], own: null, why: `${offer.list}: ${offer.name} as listed` };
    const members = memberStepsOf(context, offer, [write]);
    const mine = members.steps.filter((step) => step.file === offer.file);
    for (const note of members.notes) log(`${NOTE_PREFIX}${note}`);
    if (!mine.length || !members.readBack.includes(offer.file)) { log(`CHECK  ${offer.label}: ${offer.file} is no longer behind the list as it was checked - left as it is`); return false; }
    const report = apply({ project: context.project, steps: mine }, { env: context.env, tmp, runCli: context.runCli, fetchFile: false, restart: false, log: (...parts: string[]) => log(parts.join(' ')) });
    if (report.failed) return false;
    context.reapprove.push(...mine.flatMap((step) => step.reapprove || []));
    const got = readCursor(offer.file);
    const pin = got.state === 'ok' ? pinnedVersion(got.servers[offer.name] || {}, offer.package) : null;
    log(`${pin === offer.to ? 'ok    ' : 'CHECK '} ${offer.label}: ${offer.package} ${offer.from} -> ${pin || '?'} (read back from ${offer.file}), cut-off ${offer.cutoff}`);
    return pin === offer.to;
}
