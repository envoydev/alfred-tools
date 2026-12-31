// The other questions: a tool's own ask, remove, Cursor, drift, the apps, and the static ones.
import { RECOMMENDED_SUFFIX, isCursorOnly, keyStateOf, markFirst, runsKeyless } from './asks-keys.ts';
import { installedItems, packed } from './asks-picks.ts';
import { scopeQuestion, nameQuestion, scopeOrder, nameFor } from './asks-tool.ts';
import { appsOf } from '../inventory/cursor-only.ts';
import { APP_NAMES } from './constants.ts';
import { BOTH_APPS, CLAUDE_ONLY, CURSOR_ONLY, DEFAULT_HOST_DESCRIPTION, REWIND_ANOTHER, REWIND_MAX_OPTIONS } from './asks-other-constants.ts';
import { LABEL, PREFIX, WALK_QUESTION } from './record-constants.ts';
import { recordedPicks } from './record.ts';
import { locationQuestion } from './asks-location.ts';
import { routeNamed } from '../catalog/rows.ts';
import { launcherParts } from '../entries/launcher.ts';
import { launcherRoute } from '../entries/launcher-form.ts';
import { required } from './required.ts';
import type { Catalog, CatalogRow } from '../catalog/types.ts';
import type { Installed, Inventory } from '../inventory/types.ts';
import type { Asked, DriftAsk, LocationAnswer, Picks, Question, QuestionOption, RemoveAnswer, RemoveAsks, Taken, ToolAsk, ToolOpts } from './types.ts';

// The questions for one tool. A row with a data folder asks scope and name `first`, in a call of their own, because its
// folder is named after the registration and depends on the scope; then `questions` holds the location (built for
// `scope` and `name`, else the recommended scope and the name it has now or the original) and one tool-specific extra,
// and `answers` maps each location label to its entry; `only` is the location when one place is left and none is
// asked. Any other row has `first` null and asks scope, name and its extra in one call, as before.
export function toolAsk(row: CatalogRow, inventory: Inventory, { route, scope = null, name = null, current = null, context: context = null, copyOf = [], limits }: ToolOpts = {}): ToolAsk
{
    const routeId = route || (current && current.route) || row.recommendedRoute;
    const scopeAsk = scopeQuestion(row, { route: routeId, current, copyOf, limits });
    const cursorOnly = isCursorOnly(limits?.clients);
    const nameAsk = nameQuestion(row, inventory, { current, copyOf, context: context });
    const located = Boolean(row.locations && context);
    const asked = [scopeAsk, nameAsk].filter((ask): ask is Question => ask !== null);
    const questions = located ? [] : [...asked];
    let answers: Record<string, LocationAnswer> = {};
    // one place left: no location question, and the walk writes this as the location (a move must not fall back to
    // 'keep' where the folder it uses now cannot stay)
    let only: LocationAnswer | null = null;
    // the scope the questions are built for: the one asked first, else the recommended one
    const at = context ? scope || scopeOrder(row, { route: routeId, current, copyOf, limits })[0] || (current && current.scope) : scope;
    if (located && context)
    {
        const locationAsk = locationQuestion(row, inventory, { scope: required(at, `${row.id}: no scope to build its location question for`), name: nameFor(row, name, current, context), current, copyOf, context: context });
        if (locationAsk.question) questions.push(locationAsk.question);
        else only = locationAsk.only;
        answers = locationAsk.answers;
    }
    const sameRoute = current && current.route === routeId;
    const catalogRoute = routeNamed(row, routeId);
    // every extra that applies, in the spec's order: the browser binary, the host, the API key (spec F1); what the
    // registration has now goes first, so a configure walk recommends keeping it
    if (catalogRoute.optionalArgs && catalogRoute.optionalArgs.executablePath)
    {
        const nowPath = sameRoute && current ? current.executablePath : undefined;
        const has = Boolean(nowPath);
        const named = { label: LABEL.browserNamed, description: 'sets --executable-path to the binary you name, asked next' };
        const engine = { label: LABEL.browserDefault, description: has ? 'drops --executable-path' : row.id.endsWith('chrome') || row.id.endsWith('msedge') ? 'the branded browser installed on this machine' : "Playwright's own build" };
        questions.push({
            id: `${PREFIX.browser}${row.id}`, header: 'Browser', multiSelect: false, question: `${row.label}: which browser binary?`,
            options: nowPath
                ? markFirst([{ label: `${LABEL.keep}\`${nowPath}\``, description: 'the binary it uses now' }, engine])
                : markFirst([engine, named]),
        });
    }
    // a row with params has one: its host
    const [param] = row.params || [];
    if (param && param.choices)
    {
        // a closed set (SonarQube Cloud's regions): the choices are the options, the one in use or else the default first
        const choices = param.choices;
        const inUse = choices.findIndex((choice) => current && choice.value === current.host);
        const chosen = choices[inUse];
        const ordered = inUse > 0 && chosen ? [chosen, ...choices.filter((_choice, i) => i !== inUse)] : choices;
        questions.push({
            id: `${PREFIX.host}${row.id}`, header: 'Host', multiSelect: false, question: `${row.label}: which ${param.label}?`,
            options: markFirst(ordered.map((choice) => ({ label: choice.label, description: choice.value }))),
        });
    }
    else if (param)
    {
        const host = current && current.host && current.host !== param.default ? current.host : null;
        questions.push({
            id: `${PREFIX.host}${row.id}`, header: 'Host', multiSelect: false, question: `${row.label}: which ${param.label}?`,
            options: host
                ? markFirst([{ label: `${LABEL.keep}${host}`, description: 'the host it uses now' }, { label: param.default, description: DEFAULT_HOST_DESCRIPTION }])
                : markFirst([{ label: param.default, description: DEFAULT_HOST_DESCRIPTION }, { label: LABEL.hostSelfManaged, description: 'your own GitLab host name, asked next' }]),
        });
    }
    // an optional key (spec D5, F2): asked at every scope but for a stdio route at project scope, which runs keyless; the
    // key first at install, what the registration has now first at configure
    if (catalogRoute.authMode === 'optional-token' && !runsKeyless(catalogRoute, routeId, at ?? undefined, limits?.clients))
    {
        const keyState = keyStateOf(row, routeId, context, at || 'user');
        const file = keyState && keyState.files[0];
        const hint = catalogRoute.helper && catalogRoute.helper.hint ? `; ${catalogRoute.helper.hint}` : '';
        // a stdio key at local or global scope starts through the launcher (pick/entry.ts); a plain entry that holds its key
        // keeps it written in
        const plainKeyed = Boolean(sameRoute && current && current.token && current.entry && launcherParts(current.entry) === null);
        // Cursor reads no helper: its copy of a hosted keyed route starts through the bridge
        const useKey = catalogRoute.helper && cursorOnly
            ? { label: `${LABEL.useKey} from .mcps-secrets`, description: `mcp-bridge.js reads it${file ? ` from ${file}` : ''} each time the server starts - Cursor's file holds its name, never the key${hint}` }
            : catalogRoute.helper
            ? { label: `${LABEL.useKey} from .mcps-secrets`, description: `mcp-headers.js reads it each time Claude Code connects${file ? `, from ${file} first` : ''} - never written into the registration${hint}` }
            : launcherRoute(catalogRoute, routeId, at || 'user') && !plainKeyed
                ? { label: `${LABEL.useKey} from .mcps-secrets`, description: `mcp-bridge.js reads it from ${file || '.mcps-secrets'} each time the server starts - the registration holds its name, never the key` }
                : { label: `${LABEL.useKey} from .mcps-secrets`, description: `the apply writes it into the registration from ${file || '.mcps-secrets'}, never printed` };
        const noKey = catalogRoute.keyless === 'oauth'
            ? { label: 'Sign in with OAuth', description: cursorOnly ? 'your browser opens to log in when Cursor first starts the server' : 'run /mcp once in a session to log in' }
            : { label: 'No key - lower rate limits', description: 'works anonymously' };
        questions.push({
            id: `${PREFIX.token}${row.id}`, header: 'API key', multiSelect: false, question: `${row.label}: send an API key?`,
            // install, or a registration that sends its key now: the key first
            options: markFirst(!current || (sameRoute && current.token) ? [useKey, noKey] : [noKey, useKey]),
        });
    }
    return { first: located ? asked : null, questions: questions, answers, only };
}

// The questions toolAsk gives after `first`: for a row without a data folder, its whole call.
export const toolQuestions = (row: CatalogRow, inventory: Inventory, options: ToolOpts = {}): Question[] => toolAsk(row, inventory, options).questions;

// Remove: one option per registration (a row at two scopes is two options), grouped. `keys` gives each label's target, and
// `both` the labels in both apps, which the apps question is asked for (spec D6).
export function removeQuestions(inventory: Inventory, catalog: Catalog): RemoveAsks
{
    const appsAt = (installed: Installed): string[] => appsOf(inventory, installed);
    const items = installedItems(inventory, catalog, (_row, installed) => `in ${appsAt(installed).map((app) => APP_NAMES[app]).join(' and ')}, ${installed.scope} scope`);
    const keys: Record<string, RemoveAnswer> = {};
    const both: string[] = [];
    for (const { label, target } of items)
    {
        // installedItems gives installed servers only, never an own item's or a root's target
        if (!target?.name) continue;
        keys[label] = { kind: 'mcp', name: target.name, scope: target.scope };
        if (appsAt(target).length > 1) both.push(label);
    }
    return { calls: packed(items, { id: 'remove', question: 'which do you want to remove?', none: 'remove nothing' }), keys, both };
}

// cursor-name-taken (spec D2): Cursor's file already holds a name the plan writes for Cursor, one the list does not mark
// for it - the user's own, or one from before this design. 'Replace' is recommended when the entry there is the same
// row's server (`sameRow`), 'Keep' when it is another server under that name. The id carries the file, since each
// workspace member's file can hold the name.
export function cursorNameQuestion({ file, name, sameRow }: Taken): Asked<string>
{
    const replace = { label: "Replace it with the plugin's", description: 'Cursor gets the plugin\'s entry; the old one is dropped, not saved', value: 'replace' };
    const keep = { label: "Keep Cursor's own", description: `Cursor's entry stays as it is, and the plugin's ${name} is not set up for Cursor`, value: 'keep' };
    const options = markFirst(sameRow ? [replace, keep] : [keep, replace]);
    return {
        question: { id: `cursor-name-${name}@${file}`, header: 'Cursor', multiSelect: false, question: `Cursor's ${file} already has a server named ${name} that alfred-tools did not write. What should happen?`, options: options.map(({ label, description }) => ({ label, description })) },
        answers: Object.fromEntries(options.map((option) => [option.label, option.value])),
    };
}

// drift and drift-missing (spec D9): a list entry whose copy in one app was edited or removed by hand. Keeping the edit
// is recommended - a hand edit is deliberate - unless the copy holds a key-shaped string outside its key field: then
// Restore or Leave. An inherited copy (a workspace member's, D4a) is the folder above's: Restore from it or Leave.
export function driftQuestion(driftAsk: DriftAsk): Asked<string>
{
    const app = driftAsk.appLabel || (driftAsk.app === 'cursor' ? 'Cursor' : 'Claude Code');
    const restore = { label: 'Restore from the list', description: `${app} gets the list's entry back`, value: 'restore' };
    let text = `${driftAsk.name} in ${app} differs from the plugin's list. Which should stay?`;
    let options: (QuestionOption & { value: string })[];
    if (driftAsk.inherited)
    {
        text = driftAsk.change === 'missing' ? `${driftAsk.name} from ${driftAsk.inherited} is no longer in Cursor's file here. What should happen?` : `${driftAsk.name} in Cursor differs from ${driftAsk.inherited}'s list. Which should stay?`;
        options = [{ label: `Restore from ${driftAsk.inherited}`, description: `Cursor gets ${driftAsk.inherited}'s entry back`, value: 'restore' }, { label: 'Leave it as it is', description: `nothing changes; configure in ${driftAsk.inherited} changes it there`, value: 'leave' }];
    }
    else if (driftAsk.change === 'missing')
    {
        text = `${driftAsk.name} is on the plugin's list for ${app} but ${app} no longer has it. What should happen?`;
        const left = driftAsk.onCursorOnly ? 'the server is in no other app, so it leaves the list' : 'the server stays in the other app; with no app left, the entry leaves the list';
        options = [{ label: `Take ${app} off its list entry`, description: left, value: 'drop' }, restore];
    }
    else if (driftAsk.keyGuard) options = [restore, { label: `Leave ${app}'s copy as it is`, description: 'the copy holds what looks like a key outside its key field, so it is copied nowhere; fix asks again next run', value: 'leave' }];
    else if (driftAsk.keyEmpty) options = [restore, { label: `Leave ${app}'s copy as it is`, description: 'its key field is empty - keeping it would blank the key in the other app; fix asks again next run', value: 'leave' }];
    else options = [{ label: `Keep the change in ${app}`, description: driftAsk.rowGone ? 'the list lets go of it - it is no longer the plugin\'s server' : `the list ${driftAsk.onCursorOnly ? 'takes' : 'and the other app take'} the edited entry`, value: 'keep' }, restore];
    const marked = markFirst(options);
    return {
        question: { id: `drift-${driftAsk.app}-${driftAsk.name}~${driftAsk.scope}`, header: 'Drift', multiSelect: false, question: text, options: marked.map(({ label, description }) => ({ label, description })) },
        answers: Object.fromEntries(marked.map((option) => [option.label, option.value])),
    };
}

// cursor-offer (spec D9): update's offer, once per root, to set up for Cursor the servers its list has for Claude Code
// only. The id names the root, so the answer goes back as --input cursor-offer:<root>=set|declined.
export function cursorOfferQuestion(root: string, serverCount: number | string, signIns: string[] = []): Asked<string>
{
    const options = [
        { label: `Set them up for Cursor too${RECOMMENDED_SUFFIX}`, description: `each server is written to Cursor's mcp.json, as configure's app change would do${signIns.length ? `; ${signIns.join(', ')} move to one browser sign-in shared with Cursor - sign in once before your next session` : ''}`, value: 'set' },
        { label: 'Not now', description: 'nothing changes, and update does not ask again for this root', value: 'declined' },
    ];
    return {
        question: { id: `cursor-offer:${root}`, header: 'Cursor', multiSelect: false, question: `Cursor is on this machine, and the ${serversIn(serverCount, root)} set up for Claude Code only. Set them up for Cursor too?`, options: options.map(({ label, description }) => ({ label, description })) },
        answers: Object.fromEntries(options.map((option) => [option.label, option.value])),
    };
}

// '1 server in <root> is', '2 servers in <root> are' - and the ask block's template, '<n> servers in <root> are'
export function serversIn(serverCount: number | string, root: string): string
{
    return serverCount === 1 ? `1 server in ${root} is` : `${serverCount} servers in ${root} are`;
}

// The apps a server is set up for (spec D2). Install asks once a run, 'Claude Code and Cursor' recommended when Cursor is
// found; configure asks per server, what it has now first.
// `has`: the apps the server is in now, listed first; none for an install, which goes by whether Cursor is found
function clientsOptions(cursorThere: boolean, has: string[] | null = null): { options: QuestionOption[]; answers: Record<string, string[]> }
{
    const order = [...(cursorThere ? [BOTH_APPS, CLAUDE_ONLY] : [CLAUDE_ONLY, BOTH_APPS]), CURSOR_ONLY];
    const now = has && order.find((choice) => choice.value.length === has.length && choice.value.every((app) => has.includes(app)));
    const options = markFirst(now ? [now, ...order.filter((choice) => choice !== now)] : order);
    return { options: options.map(({ label, description }) => ({ label, description })), answers: Object.fromEntries(options.map((option) => [option.label, option.value])) };
}
export function clientsQuestion(found: boolean): Asked<string[]>
{
    const { options, answers } = clientsOptions(found);
    return { question: { id: WALK_QUESTION.clients, header: 'Apps', multiSelect: false, question: 'Which apps should these servers be set up for?', options }, answers };
}
// configure: `current` is the apps the server is in now
export function targetClientsQuestion(key: string, name: string, current: string[] | null | undefined): Asked<string[]>
{
    const has = current ?? ['claude'];
    const { options, answers } = clientsOptions(has.includes('cursor'), has);
    return { question: { id: `${PREFIX.clients}${key}`, header: 'Apps', multiSelect: false, question: `Set up ${name} for which apps?`, options }, answers };
}

// rewind (spec D1b): which recorded pick to answer again, the one recorded last first. More than three
// picks show the two last and 'Another one', whose pick is asked next in plain chat; 'Change nothing' always ends the list.
export function rewindQuestion(picks: Picks, labelOf: (pick: string) => string): Asked<string> | null
{
    const recorded = recordedPicks(picks);
    if (recorded.length === 0) return null;
    const pickSlots = REWIND_MAX_OPTIONS - 1;
    const more = recorded.length > pickSlots;
    const shown = recorded.slice(0, more ? pickSlots - 1 : pickSlots);
    const taken = new Set<string>();
    const options = shown.map((pick, i) =>
    {
        const base = labelOf(pick);
        const unique = taken.has(base) ? `${base} (${pick})` : base;
        taken.add(unique);
        return { label: `${unique}${i === 0 ? RECOMMENDED_SUFFIX : ''}`, description: 'answer its questions again', value: pick };
    });
    if (more) options.push({ label: 'Another one', description: 'named next', value: REWIND_ANOTHER });
    options.push({ label: 'Change nothing', description: 'go back to the plan', value: '' });
    return {
        question: { id: 'rewind', header: 'Change', multiSelect: false, question: 'Which answers do you want to change?', options: options.map(({ label, description }) => ({ label, description })) },
        answers: Object.fromEntries(options.map((option) => [option.label, option.value])),
    };
}

// The fixed asks of the commands, here so a test holds them to the limits.
export const STATIC = {
    menu: { id: 'menu', header: 'Action', multiSelect: false, question: 'What do you want to change?', options: [
        { label: `Change tools${RECOMMENDED_SUFFIX}`, description: 'pick installed tools, servers on their own or a root folder, then what to change' },
        { label: 'Remove tools', description: 'choose the servers to remove' },
        { label: 'Done', description: 'nothing changes' } ] },
    settings: { id: WALK_QUESTION.settings, header: 'Settings', multiSelect: false, question: 'How do you want to set the tools up?', options: [
        { label: `Use the recommended settings for all${RECOMMENDED_SUFFIX}`, description: 'route, scope, name and location as recommended' },
        { label: 'Set each tool', description: 'ask route, scope, name and location per tool' } ] },
    // one pick (spec F1): the same choice, about that tool alone
    settingsOne: (tool: string): Question => ({ id: WALK_QUESTION.settings, header: 'Settings', multiSelect: false, question: `How do you want to set ${tool} up?`, options: [
        { label: `Use the recommended settings for ${tool}${RECOMMENDED_SUFFIX}`, description: 'route, scope, name and location as recommended' },
        { label: `Set ${tool} up`, description: 'ask its route, scope, name and location' } ] }),
    apply: { id: 'apply', header: 'Apply', multiSelect: false, question: 'Apply this plan?', options: [
        { label: `Apply${RECOMMENDED_SUFFIX}`, description: 'runs the calls above in order, stops at the first failure' },
        { label: 'Change something', description: 'go back to the answers' },
        { label: 'Cancel', description: 'nothing is applied' } ] },
    removeFirst: { id: 'remove-first', header: 'Remove', multiSelect: false, question: 'Remove what?', options: [
        { label: `Pick which${RECOMMENDED_SUFFIX}`, description: 'choose the servers to remove' },
        { label: 'Cancel', description: 'nothing is removed' } ] },
    removeApps: { id: 'remove-apps', header: 'Apps', multiSelect: false, question: 'Remove from which apps?', options: [
        { label: `Both apps${RECOMMENDED_SUFFIX}`, description: 'each picked server is removed everywhere' },
        { label: 'From Claude Code', description: 'the server stays in Cursor' },
        { label: 'From Cursor', description: 'the server stays in Claude Code' } ] },
    signInNow: { id: 'sign-in-now', header: 'Sign in', multiSelect: false, question: 'Sign in to the new server now?', options: [
        { label: `Sign in now${RECOMMENDED_SUFFIX}`, description: 'opens your browser and waits up to five minutes; the sign-in is kept in the root for each app' },
        { label: 'At the next session start', description: 'its first start opens the browser; in Claude Code it has 30 seconds, then /mcp reconnects it' } ] },
    fixOffer: { id: 'fix-offer', header: 'Fix', multiSelect: false, question: 'Apply the fixes found?', options: [
        { label: `Apply all found${RECOMMENDED_SUFFIX}`, description: 'apply every fix listed that can be applied' },
        { label: 'Pick which', description: 'choose among them' },
        { label: 'Skip', description: 'nothing changes' } ] },
    updateOffer: { id: 'update-offer', header: 'Update', multiSelect: false, question: 'Update what is behind?', options: [
        { label: `All of them${RECOMMENDED_SUFFIX}`, description: 'update everything offered' },
        { label: 'Pick which', description: 'choose among them' },
        { label: 'Skip', description: 'nothing changes' } ] },
    prereqMissing: (tool: string, need: string): Question => ({ id: `prereq-${tool}`, header: 'Missing', multiSelect: false, question: `${tool} needs ${need}, which is missing. What now?`, options: [
        { label: `Skip this tool${RECOMMENDED_SUFFIX}`, description: 'leave it out of the plan' },
        { label: 'Install it now', description: 'run the install line shown, or install it yourself and re-check' },
        { label: 'Register anyway', description: 'register it; it will not start until the prerequisite is there' } ] }),
    prereqInstalled: (tool: string, need: string): Question => ({ id: `prereq-installed-${tool}`, header: 'Installed?', multiSelect: false, question: `Is ${need} installed for ${tool} now?`, options: [
        { label: `Check again${RECOMMENDED_SUFFIX}`, description: 'run the prerequisite check again' },
        { label: 'Skip this tool', description: 'leave it out of the plan' } ] }),
    clients: clientsQuestion(true).question,
    // a STATIC function whose labels hold placeholders names them, so tests/ask-blocks.ts fills the block's own
    'cursor-name-taken': Object.assign((file: string, name: string) => cursorNameQuestion({ file, name, sameRow: true }).question, { placeholders: ['<file>', '<name>'] }),
    'cursor-offer': Object.assign((serverCount: number | string, root: string) => cursorOfferQuestion(root, serverCount).question, { placeholders: ['<n>', '<root>'] }),
    drift: Object.assign((name: string, app: string) => driftQuestion({ name, scope: 'local', app: 'claude', appLabel: app, change: 'differs' }).question, { placeholders: ['<name>', '<app>'] }),
    'drift-missing': Object.assign((name: string, app: string) => driftQuestion({ name, scope: 'local', app: 'claude', appLabel: app, change: 'missing' }).question, { placeholders: ['<name>', '<app>'] }),
};

