// Applying the picked offers: plugins, pins, files and the new ways to pass data.
import fs from 'node:fs';
import path from 'node:path';
import * as inventory from '../inventory/inventory.ts';
import { onCursorOnlyServer } from '../inventory/cursor-only.ts';
import { fetchStep } from '../entries/names.ts';
import * as fetchLib from '../apply/fetch.ts';
import { apply } from '../apply/run.ts';
import { pinnedVersion } from '../inventory/fingerprint.ts';
import * as mcpOrder from '../mcps-list/mcp-order.ts';
import { serverKey } from '../mcps-list/mcps-list.ts';
import { afterWrite, memberSteps, reapproveLine, settleOf, workspaceRecordOf } from '../plan/cursor-steps.ts';
import { renderLine } from '../plan/plan-line.ts';
import { repairTail } from '../plan/effects.ts';
import { PLUGIN_KEY_PREFIXES } from '../plan/read-guard-constants.ts';
import * as account from '../core/account.ts';
import * as keys from '../keys/keys.ts';
import { NOTE_PREFIX } from './constants.ts';
import { writesNameLineOnly } from '../fix/sign-in-name.ts';
import { bumpEntry } from './offers-plugins.ts';
import { upgradeCatalog } from './offers-files.ts';
import { ordered } from './check.ts';
import { keptLine, pickOffers, restartApps } from './steps.ts';
import { restartLine } from '../plan/render.ts';
import { signInLine, signInMoves } from './sign-in-moves.ts';
import { readCursor } from '../cursor/cursor-mcp.ts';
import * as roots from '../roots/roots.ts';
import { ensureCommonjs } from '../apply/file-steps.ts';
import * as fixLib from '../fix/fix.ts';
import { plan } from '../plan/plan.ts';
import * as declines from '../core/declines.ts';
import { errorMessage } from '../core/guards.ts';
import { makeTempDir } from '../core/tmpdir.ts';
import type { Declined } from '../core/types.ts';
import type { Log } from '../apply/types.ts';
import type { CursorWritePlanStep, ListWriteStep, McpReplaceStep, PlanStep } from '../plan/types.ts';
import type { ApplyCtx, CursorOffer, CursorPinOffer, CursorSyncOffer, FileOffer, McpOffer, Offer, PluginOffer, UpdateCheck, UpdateCtx, UpdateRun, UpgradeOffer } from './types.ts';
import type { JobStep } from '../apply/types.ts';

// ---- apply -----------------------------------------------------------------------------------------------------------

function updatePlugin(context: UpdateCtx, offer: PluginOffer, log: Log): boolean
{
    const result = context.runCli(['plugin', 'update', offer.plugin, '--scope', offer.scope], { cwd: context.project, env: context.env });
    if (result.error || result.status !== 0) { log(`FAILED ${offer.label}: claude plugin update failed - ${`${result.stderr}${result.stdout}`.trim().split('\n').slice(-1)[0]}`); return false; }
    const after = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli }).plugins.find((plugin) => plugin.id === offer.plugin && plugin.scope === offer.scope);
    const installedVersion = after ? after.version : null;
    if (offer.to === null) log(`ok     ${offer.label}: ${offer.from || '?'} -> ${installedVersion || '?'}${installedVersion === offer.from ? ' (already the latest)' : ''}`);
    else log(`${installedVersion === offer.to ? 'ok    ' : 'CHECK '} ${offer.label}: ${offer.from || '?'} -> ${installedVersion || '?'} (read back from the plugin list)`);
    return offer.to === null || installedVersion === offer.to;
}

function updateMcp(context: ApplyCtx, offer: McpOffer, tmp: string, log: Log): boolean
{
    // a new way to pass data rewrote it earlier in this run: the pin moves on the registration as it is now - a change
    // starts from what is installed
    if (context.touched.has(`${offer.name}~${offer.scope}`))
    {
        const now = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli, data: context.data, catalog: context.catalog }).registrations.find((registration) => registration.name === offer.name && registration.scope === offer.scope);
        const route = offer.row && offer.route ? context.catalog.byId.get(offer.row)?.routes[offer.route] : undefined;
        const bumped = now ? bumpEntry(now.entry, offer.package, offer.to, offer.cutoff) : null;
        const entry = bumped ? keys.renameSinceEnv(bumped, route, offer.to) : null;
        if (!now || !entry) { log(`CHECK  ${offer.label}: rewritten earlier in this run and no longer pins ${offer.package} - left`); return false; }
        offer = { ...offer, old: now.entry, entry };
    }
    // the new pin is not in the cache yet: fetch it right after the rewrite (entries/names.ts fetchStep)
    const fetch = fetchStep(offer.name, offer.entry, offer.row, offer.old);
    const replace: McpReplaceStep = { op: 'mcp-replace', name: offer.name, scope: offer.scope, old: offer.old, entry: offer.entry, row: offer.row, route: offer.route, why: `${offer.package} ${offer.from} -> ${offer.to}` };
    // the list and Cursor take the registration as read back, in the same run (spec D9 Update 2), from the lists as they
    // stand now - an earlier step of this run may have written them
    const notes: string[] = [];
    const now = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli, data: context.data, catalog: context.catalog });
    const tail = repairTail(now, { platform: now.os, project: context.project, home: account.homeDir(context.env), env: context.env, catalog: context.catalog, notes }, [replace]);
    for (const note of notes) log(`${NOTE_PREFIX}${note}`);
    const plan = { project: context.project, alfredCodeEnabled: Boolean(context.inventory && context.inventory.alfredCodeEnabled), steps: mcpOrder.withOrderStep([replace, ...(fetch ? [fetch] : []), ...tail], context.project, mcpOrder.ownProjectNames(context.inventory || {})), expect: [{ kind: 'mcp', name: offer.name, scope: offer.scope, route: offer.route }] };
    const report = apply(plan, { env: context.env, tmp, runCli: context.runCli, fetchFile: false, restart: false, log: (...parts: string[]) => log(parts.join(' ')) });
    if (report.fetch && report.fetch.fetch.length) context.fetches.push(report.fetch);
    if (report.failed) return false;
    const again = tail.flatMap((step) => ('reapprove' in step && step.reapprove) || []);
    if (again.length) context.reapprove.push(...again);
    const got = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli }).registrations.find((registration) => registration.name === offer.name && registration.scope === offer.scope);
    const pin = got ? pinnedVersion(got.entry, offer.package) : null;
    log(`${pin === offer.to ? 'ok    ' : 'CHECK '} ${offer.label}: ${offer.package} ${offer.from} -> ${pin || '?'} (read back from the file the CLI wrote), cut-off ${offer.cutoff}`);
    return pin === offer.to;
}

// A pin offer on the list as it stands at its turn: an earlier step of the run (an upgrade, another offer) may have
// rewritten the server, so only the pin is moved on what is there. 'moved': the pin is at the offer's version already;
// 'gone': no entry of Cursor's pins the package any more. `current` is the context the offer was rebuilt from.
function pinNow(context: UpdateCtx, offer: CursorPinOffer): { offer: CursorPinOffer; current: UpdateCtx } | 'moved' | 'gone'
{
    const fresh = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli, data: context.data, catalog: context.catalog });
    const list = fresh.lists ? fresh.lists[offer.family] : null;
    const server = list && !list.note && !list.old ? list.servers.find((candidate) => serverKey(candidate) === serverKey(offer)) : undefined;
    const field = server?.cursorEntry ? 'cursorEntry' : 'entry';
    const entry = server && (server.clients || []).includes('cursor') ? server[field] : undefined;
    const from = entry ? pinnedVersion(entry, offer.package) : null;
    if (!list || !server || !entry || !from) return 'gone';
    if (from === offer.to) return 'moved';
    const route = offer.row && server.route ? context.catalog.byId.get(offer.row)?.routes[server.route] : undefined;
    const bumped = bumpEntry(entry, offer.package, offer.to, offer.cutoff);
    if (!bumped) return 'gone';
    return { offer: { ...offer, server, field, list: list.file, from, old: entry, entry: keys.renameSinceEnv(bumped, route, offer.to) }, current: { ...context, inventory: fresh } };
}

// Cursor's entry with its pin moved: the list's field the offer names and Cursor's file, read back. No claude call: a
// two-form entry's Claude Code side is a hosted URL with its helper, a Cursor-only server has none. `was` puts the old
// pin back on the list when Cursor's file was not written. All of it from the list as it stands now (pinNow).
function updateCursorPin(context: ApplyCtx, checked: CursorPinOffer, tmp: string, log: Log): boolean
{
    const now = pinNow(context, checked);
    if (now === 'moved') { log(`ok     ${checked.label}: already done by an earlier step in this run`); return true; }
    if (now === 'gone') { log(`CHECK  ${checked.label}: rewritten earlier in this run and no longer pins ${checked.package} - left`); return false; }
    const { offer, current } = now;
    const scopes = offer.family === 'global' ? roots.SCOPES.global : roots.SCOPES.project;
    const familyList = current.inventory.lists ? current.inventory.lists[offer.family] : null;
    const before = ((familyList && familyList.servers) || []).filter((server) => (server.clients || []).includes('cursor')).map((server) => server.name);
    const steps: PlanStep[] = [
        { op: 'list-write', file: offer.list, family: offer.family, upserts: [{ server: { ...offer.server, [offer.field]: offer.entry }, after: null, cursorFile: offer.file, was: offer.server }], drops: [], own: null, why: `${offer.list}: Cursor's copy of ${offer.name} at ${offer.package} ${offer.to}` },
        { op: 'cursor-write', file: offer.file, family: offer.family, lists: [{ file: offer.list, scopes }], before, skip: [], replace: [], why: `${offer.file}: ${offer.name} at ${offer.package} ${offer.to}` },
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
function updateCursorSync(context: ApplyCtx, offer: CursorSyncOffer, tmp: string, log: Log): boolean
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

// A helper or bridge copy rewritten with this plugin's, if it is still the lower one the check offered; read back. The
// root's package.json says CommonJS when it has none (apply/file-steps.ts ensureCommonjs).
function updateHelper(offer: FileOffer, log: Log): boolean
{
    const kind = offer.kind === 'bridge' ? 'bridge' : offer.kind === 'context' ? 'serenaContext' : 'helper';
    const before = roots.shippedState(kind, offer.file);
    // a new way to pass data that copies this file (key-to-launcher, list-import) ran first and left it current
    if (before.state === 'same') { log(`ok     ${offer.label}: already done by an earlier step in this run`); return true; }
    if (before.state !== 'lower') { log(`CHECK  ${offer.label}: now ${before.state} - left as it is`); return false; }
    try { fs.writeFileSync(offer.file, roots.shippedSource(kind)); }
    catch (caught) { log(`FAILED ${offer.label}: ${errorMessage(caught)}`); return false; }
    // a YAML file needs no package.json
    const note = kind === 'serenaContext' ? null : ensureCommonjs(path.dirname(offer.file)).note;
    if (note) log(`${NOTE_PREFIX}${note}`);
    const ok = roots.shippedState(kind, offer.file).state === 'same';
    log(`${ok ? 'ok    ' : 'CHECK '} ${offer.label}: ${kind} ${offer.from} -> ${offer.to} (read back)`);
    return ok;
}

// A new way to pass data, applied with fix's own code to the registration as it is now, and read back by its detector.
// It runs before the pins: its health check then reads a launch already in the cache, and a pin moved after it starts
// from what it wrote. One an earlier step already did (a rewrite puts .mcp.json in order) is done. Its launches join
// this run's fetch file.
function updateUpgrade(context: ApplyCtx, offer: UpgradeOffer, dir: string, log: Log): boolean
{
    const projectInventory = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli, data: context.data, catalog: context.catalog });
    const fixContext = fixLib.makeCtx({ inventory: projectInventory, catalog: upgradeCatalog(context.catalog), env: context.env, machine: context.machine, data: context.data });
    const result = fixLib.applyFixes(fixContext, [offer.fix], { only: offer.name, name: offer.name, scope: offer.scope || undefined, tmp: dir, log, runCli: context.runCli, fetchFile: false, quietRecheck: true, restart: false });
    if (result.fetch && result.fetch.fetch.length) context.fetches.push(result.fetch);
    // a server set up for Cursor only is Cursor's to restart, whatever the row's kind
    const isCursorOnly = onCursorOnlyServer(projectInventory);
    for (const finding of result.applied.filter((candidate) => !writesNameLineOnly(candidate)))
    {
        if (isCursorOnly(finding)) context.restartCursor = true;
        else if (finding.kind === 'registration') { context.restart = true; context.touched.add(`${finding.name}~${finding.scope}`); }
    }
    // a plugin taken out leaves the session's plugins as they were until it reloads
    if (result.applied.some((finding) => finding.id === 'retired-plugin')) context.restart = true;
    const ok = !result.failed && !result.remaining.length && (result.applied.length > 0 || result.gone);
    log(`${ok ? 'ok    ' : 'CHECK '} ${offer.label}: ${offer.fix} (${result.gone ? 'already done by an earlier step in this run' : 'read back by its detector'})`);
    return ok;
}

// Update's Cursor offer, answered (spec D9). 'declined' keeps 'Not now' in the root's list; 'set' is configure's apps
// change for each server, through the plan's own list, Cursor and file steps. A name Cursor's file already holds is
// replaced or kept on its `cursor-name:<name>@<file>` answer; with none it stays Claude Code only and is named.
function applyCursorOffer(context: ApplyCtx, cursorOffer: CursorOffer, answer: string, input: Record<string, string>, dir: string, log: Log): boolean
{
    const say = (...parts: string[]) => log(parts.join(' '));
    if (answer === 'declined')
    {
        const step: ListWriteStep = { op: 'list-write', file: cursorOffer.list, family: cursorOffer.family, upserts: [], drops: [], own: null, cursorOffer: 'declined', why: `${cursorOffer.list}: Cursor is not offered again for ${cursorOffer.root}` };
        const declinedResult = apply({ project: context.project, steps: [step] }, { env: context.env, tmp: dir, runCli: context.runCli, fetchFile: false, restart: false, log: say });
        log(`${declinedResult.failed ? 'FAILED' : 'ok    '} ${cursorOffer.id}: not now - kept in ${cursorOffer.list}`);
        return !declinedResult.failed;
    }
    const projectInventory = inventory.buildInventory({ project: context.project, env: context.env, run: context.runCli, data: context.data, catalog: context.catalog });
    const change = Object.fromEntries(cursorOffer.servers.map((server) => [`mcp:${server.name}~${server.scope}`, { clients: ['claude', 'cursor'] }]));
    const cursorNames: Record<string, string> = {};
    for (const takenEntry of cursorOffer.taken)
    {
        const given = input[`cursor-name:${takenEntry.name}@${takenEntry.file}`];
        cursorNames[`${takenEntry.name}@${takenEntry.file}`] = given === 'replace' ? 'replace' : 'keep';
        if (given !== 'replace' && given !== 'keep') log(`${takenEntry.name}: Cursor's ${takenEntry.file} already has its own ${takenEntry.name} - left; run /alfred-tools:configure to choose`);
    }
    const builtPlan = plan(projectInventory, { change, cursorNames }, { home: account.homeDir(context.env), env: context.env, catalog: context.catalog });
    if (builtPlan.errors.length) { log(`FAILED ${cursorOffer.id}: ${builtPlan.errors.join('; ')}`); return false; }
    // the settings guards the plan adds say so before they are written, as install's plan does
    for (const step of builtPlan.steps) if (step.op === 'settings-env' || step.op === 'deny-read') log(renderLine(step).trim());
    const result = apply(builtPlan, { env: context.env, tmp: dir, runCli: context.runCli, fetchFile: false, restart: false, log: say });
    // the plan's notes and its fetch are the built plan's to hand on: a server moved onto the shared sign-in needs both
    for (const note of builtPlan.notes) log(`${NOTE_PREFIX}${note}`);
    if (result.fetch && result.fetch.fetch.length) context.fetches.push(result.fetch);
    log(`${result.failed ? 'FAILED' : 'ok    '} ${cursorOffer.id}: set up for Cursor too`);
    if (!result.failed) for (const move of signInMoves(builtPlan.oauth, cursorOffer.signIns, builtPlan.os)) log(signInLine(move));
    return !result.failed;
}

// One picked offer, by its kind: true when it read back as done.
function applyOffer(context: ApplyCtx, offer: Offer, dir: string, log: Log): boolean
{
    switch (offer.kind)
    {
        case 'plugin': return updatePlugin(context, offer, log);
        case 'helper': case 'bridge': case 'context': return updateHelper(offer, log);
        case 'upgrade': return updateUpgrade(context, offer, dir, log);
        case 'cursor-pin': return updateCursorPin(context, offer, dir, log);
        case 'cursor-sync': return updateCursorSync(context, offer, dir, log);
        case 'mcp': return updateMcp(context, offer, dir, log);
    }
}

// A log that prints each note line once, in the order first seen: a step that finds the same Cursor copy changed by hand
// raises the same note again for each server and each step of a run.
export function onceNotes(log: Log): Log
{
    const shown = new Set<string>();
    return (...lines: string[]) =>
    {
        const [only] = lines;
        if (lines.length === 1 && only !== undefined && only.startsWith(NOTE_PREFIX))
        {
            if (shown.has(only)) return;
            shown.add(only);
        }
        log(...lines);
    };
}

export function applyUpdates(context: UpdateCtx, ids: string[], out: UpdateCheck, { tmp, log: rawLog = console.log, input = {} }: { tmp?: string | undefined; log?: Log; input?: Record<string, string> } = {}): UpdateRun
{
    const log = onceNotes(rawLog);
    const result: UpdateRun = { applied: [], failed: [], unknown: [], fetchFile: null, dir: null };
    // the uninstall offers turned down (spec D9): shown and left unpicked, or kept out of 'All of them' for alfred-code
    let turnedDown: Declined[];
    try { turnedDown = declines.parse(input['retired-declined']); }
    catch (caught) { log(`FAILED ${errorMessage(caught)}`); result.failed.push('retired-declined'); return result; }
    // where alfred-code is set up, an old plugin's uninstall is reached only by its own pick
    const { picked, kept } = pickOffers(out, ids);
    for (const offer of kept) log(keptLine(offer));
    if (turnedDown.length) log(declines.add(context.data, turnedDown).detail);
    // the new ways to pass data first - list-import, a registration's, then a file's or folder's - and the pins after
    // them (updateUpgrade)
    const chosen = ordered(picked, context.catalog);
    const dir = tmp || makeTempDir();
    result.dir = dir;
    const applying: ApplyCtx = { ...context, fetches: [], restart: false, restartCursor: false, touched: new Set(), reapprove: [] };
    for (const choice of chosen)
    {
        if (typeof choice === 'string') { result.unknown.push(choice); log(`NOT OFFERED ${choice}: nothing is behind under that id`); continue; }
        const ok = applyOffer(applying, choice, dir, log);
        (ok ? result.applied : result.failed).push(choice.id);
    }
    // Cursor's offer, after the pins (spec D9): 'Set them up' or 'Not now' as answered; no answer writes nothing
    for (const cursorOffer of out.cursorOffers || [])
    {
        const answer = input[cursorOffer.id];
        if (answer === undefined) continue;
        if (cursorOffer.needs && !result.applied.includes(cursorOffer.needs)) { log(`NOT OFFERED ${cursorOffer.id}: its servers join the list through ${cursorOffer.needs}, which was not picked - run /alfred-tools:update again`); continue; }
        const ok = answer === 'set' || answer === 'declined' ? applyCursorOffer(applying, cursorOffer, answer, input, dir, log) : (log(`FAILED ${cursorOffer.id}: '${answer}' is not set or declined`), false);
        (ok ? result.applied : result.failed).push(cursorOffer.id);
    }
    // the folders moved (spec D3): the command checks again and offers the rest
    if (chosen.some((choice) => typeof choice !== 'string' && choice.kind === 'upgrade' && ['root-move', 'root-repoint'].includes(choice.fix) && result.applied.includes(choice.id))) log('', 'RECHECK - the folders moved; checking again');
    // Cursor asks to approve a changed entry again (spec Risks)
    if (applying.reapprove.length) log('', reapproveLine([...new Set(applying.reapprove)]));
    // every rewritten server in one fetch file, for fetch.ts in the background (apply.ts says why); a server rewritten
    // twice in this run is fetched once at its scope, as it was written last
    const last = new Map<string, JobStep>();
    for (const jobStep of applying.fetches.flatMap((fetchJob) => fetchJob.fetch)) { last.delete(`${jobStep.name}~${jobStep.scope}`); last.set(`${jobStep.name}~${jobStep.scope}`, jobStep); }
    // a helper runs at each connect: rewriting one needs no restart; a new way to pass data needs one when it rewrote a
    // registration (a .gitignore or the .mcp.json order changes nothing a session started), and Cursor's offer answered
    // 'Not now' writes the list alone
    const restarting = result.applied.filter((id) => !id.startsWith('helper:') && !id.startsWith('upgrade:') && input[id] !== 'declined');
    const apps = restartApps(restarting, out.offers, applying.restart, applying.restartCursor);
    const job = fetchLib.fetchJob(context.project, [...last.values()], [...new Set(applying.fetches.flatMap((fetchJob) => fetchJob.check))], apps);
    if (job.fetch.length)
    {
        result.fetchFile = fetchLib.writeJob(path.join(dir, 'fetch.json'), job);
        log('', ...fetchLib.nextLines(result.fetchFile, job));
    }
    if (apps.length) log('', restartLine(apps, `Restart Claude Code (or run /reload-plugins for plugins) so the updated servers and plugins load${result.fetchFile ? ' - after the fetch reports' : ''}.`, Boolean(result.fetchFile)));
    // a new alfred-tools version's own data moves ('New ways to pass data') are found by its code, which a session started
    // before the update does not run: a second update after the restart finds them
    if (result.applied.some((id) => PLUGIN_KEY_PREFIXES.some((prefix) => id.startsWith(`plugin:${prefix}`)))) log('', 'The new alfred-tools version may bring its own New ways to pass data, and they run only from the new code - run /alfred-tools:update again after the restart.');
    return result;
}

// The run's last line when it exits 1: each offer not done, so a good run is never read as a failed one. null: all done.
export function notDoneLine(result: UpdateRun): string | null
{
    const notDone = [...result.failed.map((id) => `${id} (failed)`), ...result.unknown.map((id) => `${id} (not offered)`)];
    return notDone.length ? `alfred-tools: ${notDone.length} not done - ${notDone.join(', ')}` : null;
}

