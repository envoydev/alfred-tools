// The key questions: which key a hosted route reads, and the name it is kept under.
import { isInside, pathFor } from '../entries/platform.ts';
import { familyOf, rootOf } from '../entries/locations.ts';
import { settingsOf } from '../entries/entry.ts';
import { excludeArgAt, excludeRecommended, hasForeignExclude, userConfigPath } from '../entries/exclude.ts';
import { routeField } from '../catalog/rows.ts';
import { hostedSettingsQuestion } from './hosted-settings.ts';
import * as keys from '../keys/keys.ts';
import { readRegistration } from '../core/account.ts';
import { ALL_SCOPES } from '../core/constants.ts';
import { PREFIX, RECOMMENDED_SUFFIX } from './record-constants.ts';
import { plainLabel } from './record-resolve.ts';
import { required } from './required.ts';
import type { Env, ServerEntry } from '../core/types.ts';
import type { Current, Machine } from '../entries/types.ts';
import type { CatalogRoute, CatalogRow } from '../catalog/types.ts';
import type { AskCtx, Asked, HostedSettingsAnswer, KeyState, NameAt, ScopeLimits } from './types.ts';

// record-constants.ts is the suffix's home; the builders here, plan/walk.ts and update/asks.ts read it through this file.
export { RECOMMENDED_SUFFIX };
// The `remote` route is worded 'hosted' in every ask: alfred-code's stop guard reads a bare 'remote' in an ask as git
// state and sends Claude to fetch and re-ask (docs/sources.md, 'alfred-code hooks over the commands').
export const ROUTE_WORD: Record<string, string> = { remote: 'hosted', local: 'local', bridge: 'bridge' };
// A word with its first letter in capitals: a route's word as its option label shows it, which record.ts reads back.
export const capitalized = (word: string): string => `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
// Options with the recommended mark on the first one's label; the rest as they are.
export const markFirst = <Option extends { label?: string | undefined }>(options: readonly Option[]): (Option & { label: string })[] => options.map((option, i) => ({ ...option, label: `${option.label}${i === 0 ? RECOMMENDED_SUFFIX : ''}` }));
export const HEADER: Record<string, string> = { code: 'Code', docs: 'Docs, forges', browsers: 'Browsers', machine: 'Machine', own: 'On their own', roots: 'Root folders' };
export const SCOPE_TEXT: Record<string, string> = {
    local: 'this project, only you (~/.claude.json, under this project)',
    project: "the .mcp.json in this folder - every session started here or below it; it names this machine's paths, so a teammate's clone points at yours, and never holds a key",
    user: "every project on this machine (Claude Code's user scope, in ~/.claude.json)",
};
// Only words change (spec D1): the value stays user, project or local in picks, answers, the plan and on the CLI.
export const SCOPE_LABEL: Record<string, string> = { user: 'Global', project: 'Project', local: 'Local' };
export const scopeOfLabel = (label: unknown): string | null => Object.keys(SCOPE_LABEL).find((scope) => SCOPE_LABEL[scope] === plainLabel(String(label))) || null;
export const scopeText = (scope: string): string | undefined => SCOPE_TEXT[scope];
// every scope question lists the recommended scope first, then the others in this order (the user's ruling, 2026-11-10)
export const SCOPE_ORDER = ['user', 'project', 'local'];
// every scope a registration can have: its home is core/constants.ts, which inventory/ reads too; pick/target.ts reads it here
export { ALL_SCOPES };

// M1 (docs/sources.md 'Claude Code - headersHelper', 2026-11-11, Claude Code 2.1.322): does a parent folder's helper,
// named by absolute path, run in a session started in a child folder? Measured: no.
export const PARENT_HELPER_IN_CHILD = false;

// A row's word in a key name: its id in capitals, dashes as underscores (SENTRY for sentry).
const rowWord = (row: CatalogRow): string => row.id.toUpperCase().replace(/-/g, '_');

// Where a route's key is, by name only (spec D3, D9) - or null for a route that
// takes no key. `variable` is the catalog's default name; `kind` 'helper' for a hosted route (mcp-headers.js reads the
// hosted chain when Claude Code connects), 'stdio' for a local one (the apply reads the stdio chain); `files` that chain
// at `scope`; `names` each name D9 offers that a file there fills, with the first such file ({ name, file }), in chain
// order; `found` the default name's entry when it is filled, else the first other, else null. `old` the same for the
// files 0.1.x read (names only). `context.keyHome`, when the context has one, decides whether files outside the project
// are read (null: none); else they are.
export function keyStateOf(row: CatalogRow, routeId: string, context: AskCtx | null | undefined, scope: string = 'user'): KeyState | null
{
    const route = row.routes && row.routes[routeId];
    if (!route || !context) return null;
    const variable = route.helper ? route.helper.var : route.tokenVar;
    if (!variable) return null;
    const kind: KeyState['kind'] = route.helper ? 'helper' : 'stdio';
    const projectRoot = rootOf('project', context);
    const globalRoot = rootOf('global', context);
    const files = kind === 'helper'
        ? keys.hostedChain({ scope, projectRoot, globalRoot, globalNamed: Boolean(context.roots && context.roots.globalNamed), home: context.home, platform: context.platform })
        : keys.stdioChain({ scope, projectRoot, globalRoot, platform: context.platform });
    const readHome = Object.hasOwn(context, 'keyHome') ? Boolean(context.keyHome) : true;
    const pathApi = pathFor(context.platform);
    const inProject = (filePath: string) => isInside(pathApi, context.project, filePath, { orSame: false });
    const word = rowWord(row);
    const offered = (list: string[]) =>
    {
        const out: NameAt[] = [];
        for (const { file, names } of keys.filledNames(readHome ? list : list.filter(inProject)))
            for (const name of names) if (keys.isOfferedName(name, variable, word) && !out.some((nameAt) => nameAt.name === name)) out.push({ name, file });
        return out;
    };
    const names = offered(files);
    const found = names.find((nameAt) => nameAt.name === variable) || names[0] || null;
    const old = offered(keys.oldFiles(context.project, context.home)).filter((nameAt) => !names.some((filled) => filled.name === nameAt.name));
    return { variable, kind, scope, files, names, found, old };
}

// A name question's options, the first recommended: each name of `order` with its description (the builders set one
// for every name they order).
const nameOptions = (order: string[], descriptions: Map<string, string>) => order.map((name, i) =>
{
    const description = descriptions.get(name);
    if (description === undefined) throw new Error(`the name ${name} is offered with no description`);
    return { label: `${name}${i === 0 ? RECOMMENDED_SUFFIX : ''}`, description, value: name };
});

// D9: which name holds a tool's key in .mcps-secrets. Options: the catalog's name, up to two other names found holding
// the row id (in the chain, then in a file 0.1.x read), and 'A name you choose', asked next. Recommended: `current` (the
// name the registration uses, for configure), else a name filled in the chain - the default first when both are -
// else the default. An answer is the name, or 'named' for one typed next; null for a route with no key here.
export function keyNameQuestion(row: CatalogRow, routeId: string, scope: string, context: AskCtx | null | undefined, { current = null }: { current?: string | null | undefined } = {}): Asked<string> | null
{
    const keyState = keyStateOf(row, routeId, context, scope);
    if (!keyState || (keyState.kind === 'stdio' && scope === 'project')) return null;
    const descriptions = new Map<string, string>();
    for (const nameAt of keyState.names) descriptions.set(nameAt.name, `filled in ${nameAt.file}`);
    for (const nameAt of keyState.old) descriptions.set(nameAt.name, `in ${nameAt.file} - move it to .mcps-secrets under this name`);
    if (!descriptions.has(keyState.variable)) descriptions.set(keyState.variable, `the catalog's name - add it to ${keyState.files[0]}`);
    const recommended = current || (keyState.found ? keyState.found.name : keyState.variable);
    if (!descriptions.has(recommended)) descriptions.set(recommended, 'the name it uses now');
    const others = [...keyState.names, ...keyState.old].map((nameAt) => nameAt.name).filter((name) => name !== keyState.variable && name !== recommended).slice(0, 2);
    const order = [recommended, ...[keyState.variable, ...others].filter((name) => name !== recommended)].slice(0, 3);
    const options = [...nameOptions(order, descriptions), { label: 'A name you choose', description: 'a name of yours, asked next - its value goes in .mcps-secrets, never in the chat', value: 'named' }];
    return {
        question: { id: `${PREFIX.keyName}${row.id}`, header: 'Key name', multiSelect: false, question: `Which name holds ${row.label}'s key in .mcps-secrets?`, options: options.map(({ label, description }) => ({ label, description })) },
        answers: Object.fromEntries(options.map((option) => [option.label, option.value])),
    };
}

// 0.4.0: which names fill a bridge route's URL, one question per catalog URL variable. Options: the recommended name, the
// catalog's, one other name found, 'A name you choose' (asked next). Recommended: `current[VAR]` (configure), else the
// catalog's - never a name found, which is a guess: SENTRY_ENVIRONMENT=production is a valid slug and would connect to
// the wrong URL with no warning, while an unfilled catalog name stops the bridge with its name (review I2). A name found
// is filled in the hosted chain, holds the row word (SENTRY for sentry), and is not a credential, the key's name, or a
// name an earlier question recommends. None for another route.
export function urlNameQuestions(row: CatalogRow, routeId: string, scope: string, context: AskCtx | null | undefined, { current = null, keyName = null }: { current?: Record<string, string> | null | undefined; keyName?: string | null | undefined } = {}): (Asked<string> & { var: string })[]
{
    const route = row.routes && row.routes[routeId];
    if (!route || route.runtime !== 'bridge' || !context) return [];
    const keyState = keyStateOf(row, routeId, context, scope);
    const word = rowWord(row);
    const key = keyName || routeField(route.helper, row.id, 'helper').var;
    const catalogNames = new Set((route.urlVars || []).map((urlVar) => urlVar.var));
    const found: NameAt[] = [];
    for (const { file, names } of keys.filledNames(keyState ? keyState.files : []))
        for (const name of names)
            if (name.includes(word) && !keys.isCredentialName(name) && name !== key && !catalogNames.has(name) && !found.some((nameAt) => nameAt.name === name)) found.push({ name, file });
    const taken = new Set<string>();
    return (route.urlVars || []).map((urlVar) =>
    {
        const descriptions = new Map<string, string>();
        const free = found.filter((nameAt) => !taken.has(nameAt.name));
        for (const nameAt of free) descriptions.set(nameAt.name, `filled in ${nameAt.file}`);
        const filledHere = keyState ? keys.filledNames(keyState.files).find((filledFile) => filledFile.names.includes(urlVar.var)) : null;
        descriptions.set(urlVar.var, filledHere ? `the catalog's name - filled in ${filledHere.file}` : `the catalog's name - add it to ${keyState ? keyState.files[0] : '.mcps-secrets'}`);
        const recommended = (current && current[urlVar.var]) || urlVar.var;
        if (!descriptions.has(recommended)) descriptions.set(recommended, 'the name it uses now');
        taken.add(recommended);
        const other = free.map((nameAt) => nameAt.name).find((name) => name !== recommended && name !== urlVar.var);
        const order = [recommended, ...[urlVar.var, other].filter((name): name is string => Boolean(name) && name !== recommended)].slice(0, 3);
        const options = [...nameOptions(order, descriptions), { label: 'A name you choose', description: 'a name of yours, asked next - its value goes in .mcps-secrets', value: 'named' }];
        return {
            var: urlVar.var,
            question: { id: `${PREFIX.urlName}${row.id}-${urlVar.var}`, header: 'URL name', multiSelect: false, question: `Which name holds ${row.label}'s ${urlVar.label} in .mcps-secrets?`, options: options.map(({ label, description }) => ({ label, description })) },
            answers: Object.fromEntries(options.map((option) => [option.label, option.value])),
        };
    });
}

// D9: a stdio route's settings - 'Keep these settings' listing NAME=value, or 'No settings' for an empty env, then
// 'Change or add a setting', after which the walk asks for NAME=value pairs. `entry`: the registration as read
// (configure), else the catalog's env. An answer is 'keep' or 'change'; null for a hosted route.
// A hosted route that lists `settings` (sonarqube) asks its tools question instead, answered with fixed pairs.
export function settingsQuestion(row: CatalogRow, routeId: string, { entry = null }: { entry?: ServerEntry | null | undefined } = {}): Asked<string | HostedSettingsAnswer> | null
{
    const hosted = row.routes[routeId];
    if (routeId === 'remote' && hosted && hosted.settings) return hostedSettingsQuestion(row, hosted, entry);
    // a hosted route, and a bridge (0.4.0), take no settings
    if (routeId === 'remote' || !row.routes[routeId] || row.routes[routeId].runtime === 'bridge') return null;
    const pairs = settingsOf(row, routeId, entry);
    const keep = pairs.length ? { label: `Keep these settings${RECOMMENDED_SUFFIX}`, description: pairs.map(([settingName, value]) => `${settingName}=${value}`).join(', ') } : { label: `No settings${RECOMMENDED_SUFFIX}`, description: "the server's own defaults" };
    const change = { label: 'Change or add a setting', description: 'NAME=value pairs, asked next - a key goes in .mcps-secrets, never here' };
    return {
        question: { id: `${PREFIX.settings}${row.id}`, header: 'Settings', multiSelect: false, question: `${row.label}'s settings`, options: [keep, change] },
        answers: { [keep.label]: 'keep', [change.label]: 'change' },
    };
}

// D4: macos-mcp's Shell tool. Off writes the root's exclude file and names it with the route's flag. At install Off is
// recommended unless ~/.macos-mcp/config.toml is there (the plan reads only whether it exists); at configure what the
// registration has now. One whose flag names a file of the user's is not asked (null). An answer is true for Off.
export function excludeQuestion(row: CatalogRow, routeId: string, { entry = null, context }: { entry?: ServerEntry | null | undefined; context: Pick<Machine, 'platform' | 'project' | 'home' | 'exists' | 'roots' | 'knownRoots'> }): Asked<boolean> | null
{
    const route = row.routes[routeId];
    const excludeFile = route ? route.excludeFile : undefined;
    if (!excludeFile || hasForeignExclude(entry, excludeFile, context)) return null;
    const off = entry ? excludeArgAt(entry, excludeFile, context) >= 0 : excludeRecommended(context);
    const tools = excludeFile.tools.join(', ');
    const offOption = { label: `Turn off the ${tools} tool`, description: `writes ${excludeFile.file} in the root and passes it with ${excludeFile.flag} - ${tools} runs commands with your full rights` };
    const theirs = !entry && !off;
    const keepOption = { label: 'Keep every tool', description: theirs ? `${userConfigPath(context)} is there: turning ${tools} off makes macos-mcp read this plugin's file in its place - adding "${tools}" to its [tools] exclude keeps both` : `${tools} stays on` };
    const [first, second] = off ? [offOption, keepOption] : [keepOption, offOption];
    const firstLabel = `${first.label}${RECOMMENDED_SUFFIX}`;
    return {
        question: { id: `${PREFIX.exclude}${row.id}`, header: 'Shell tool', multiSelect: false, question: `${row.label}: turn off its ${tools} tool?`, options: [{ label: firstLabel, description: first.description }, second] },
        answers: { [firstLabel]: first === offOption, [second.label]: second === offOption },
    };
}

// The live registration, read in this process when the env names an account (R1: the inventory file is masked); a
// caller that passes no env reads none.
export const liveReader = (project: string, env: Env | null | undefined): ((name: string, scope: string) => ServerEntry | undefined) => (env && (env.CLAUDE_CONFIG_DIR || env.HOME || env.USERPROFILE) ? (name: string, scope: string) => readRegistration(name, scope, project, env) : () => undefined);

// The key a stdio registration holds, from its first token field: a value, or null for none (empty, ${VAR} only).
export function heldKey(entry: ServerEntry, route: CatalogRoute | null | undefined): string | null
{
    const field = keys.tokenFields(entry, route)[0];
    const value = field ? keys.valueAt(entry, field.at) : undefined;
    return typeof value === 'string' && value !== '' && !keys.PLACEHOLDER.test(value) ? value : null;
}

// The pick's apps are Cursor alone: Cursor has no private per-project file, and no Claude Code file is written.
export const isCursorOnly = (clients: string[] | null | undefined): boolean => clients?.length === 1 && clients[0] === 'cursor';

// A route that runs as a process on this machine with its key, if any, in its registration.
export const isStdioRoute = (route: CatalogRoute | undefined, routeId: string): boolean => routeId !== 'remote' && route !== undefined && route.runtime !== 'bridge';

// What scopesFor and scopeOf need of a pick: the apps answered, and what the server has now (`current`, in the apps
// `has`) - none for an install. The plan and the walk build it here, so a question and the plan never disagree.
export function scopeLimits(clients: string[], current: Partial<Current> | null = null, has: string[] = []): ScopeLimits
{
    return { clients, now: current?.scope ? { scope: current.scope, clients: has, keyed: Boolean(current.token) } : null };
}

// A route with an optional key that runs keyless at `scope`, so neither its key nor the key's name is asked: a route run
// here at project scope, and for Cursor only a stdio route at Local, which is the project's file too (spec D3).
export function runsKeyless(route: CatalogRoute | undefined, routeId: string, scope: string | undefined, clients: string[] | undefined): boolean
{
    if (route?.authMode !== 'optional-token') return false;
    return (scope === 'project' && routeId !== 'remote') || (scope === 'local' && isCursorOnly(clients) && isStdioRoute(route, routeId));
}

// What a Cursor-only server is offered (spec D3): Cursor's two files are Project and Global. Local stays only for a
// server already there, a keyed stdio route reaches Cursor at Global alone, and a server in both apps keeps its scope
// family - unless that leaves nothing, and the plan then refuses.
function cursorScopes(route: CatalogRoute | undefined, stdio: boolean, now: ScopeLimits['now']): string[]
{
    const optionalKey = stdio && route?.authMode === 'optional-token';
    const keepsLocal = now?.scope === 'local' && !(optionalKey && now.keyed);
    const own = stdio && route?.authMode === 'token' ? ['user'] : ALL_SCOPES.filter((scope) => scope !== 'local' || keepsLocal);
    if (!now || !(now.clients.includes('claude') && now.clients.includes('cursor'))) return own;
    const family = own.filter((scope) => familyOf(scope) === familyOf(now.scope));
    return family.length ? family : own;
}

// Every scope for every row (the user's ruling, 2026-11-10: 'It must give options as user/project/local'). The one left
// out: project for a stdio route that needs a key, which holds it written in - the committed .mcp.json never carries one.
export function scopesFor(row: CatalogRow, routeId: string, limits?: ScopeLimits): string[]
{
    const route = row.routes && row.routes[routeId];
    // a bridge holds names only, never a key (0.4.0)
    const stdio = isStdioRoute(route, routeId);
    if (isCursorOnly(limits?.clients)) return cursorScopes(route, stdio, limits?.now);
    return ALL_SCOPES.filter((scope) => scope !== 'project' || !(stdio && route?.authMode === 'token'));
}

// Project for every route scopesFor offers it to, Local for the one it does not (a stdio route that needs a key: it holds
// the key written in, which the committed .mcp.json never carries). One scope and one root per project (G1, the user's
// request of 2026-11-18: 'install scope is not consolidated'); this reverses 2026-11-11's Global for a hosted keyed
// route. The cost (R1, M1): a session started in a child folder runs no parent folder's helper, so such a server
// connects there without its key - scopeQuestion and the plan note say so (CHILD_NO_KEY), and `configure` moves it to
// Global. A user who then picks OAuth or no key keeps the scope picked. For Cursor only, with no Project: the first one.
export function recommendedScope(row: CatalogRow, routeId: string, limits?: ScopeLimits): string
{
    const offered = scopesFor(row, routeId, limits);
    if (offered.includes('project')) return 'project';
    return isCursorOnly(limits?.clients) ? required(offered[0], `${row.id}: its ${routeId} route offers no scope`) : 'local';
}
