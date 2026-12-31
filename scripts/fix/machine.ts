// The machine fixes: a problem on this machine, not in a registration. The fix changes the machine (a plugin uninstalled,
// a data folder's .gitignore, a broken npx cache folder removed), so it runs only when the user picked it, and is read
// back by running the detector again. A fix that changes nothing a running session uses returns `restart: false`; one
// that leaves a package to download again returns its `fetch` step, which fix.ts hands to fetch.ts.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as common from './common.ts';
import { cursorCopyRuns, cursorOnlyRuns } from '../inventory/cursor-only.ts';
import * as rename from './rename.ts';
import { rootOfEntry } from '../entries/locations.ts';
import { bridgeParts } from '../entries/entry.ts';
import { clientNameParts } from '../entries/launcher.ts';
import { fetchStep } from '../entries/names.ts';
import { pathFor } from '../entries/platform.ts';
import { serverKey } from '../mcps-list/mcps-list.ts';
import * as declines from '../core/declines.ts';
import { errorMessage } from '../core/guards.ts';
import { ALFRED_DATA } from '../core/constants.ts';
import { GITIGNORE_ALL } from '../apply/constants.ts';
import { CSHARP_SERVER, FIX_ID, NODE_MODULES_OF_SERVER, TYPESCRIPT_SERVER } from './constants.ts';
import * as cli from '../core/claude-cli.ts';
import { CURSOR_APP } from '../cursor/constants.ts';
import * as inventory from '../inventory/inventory.ts';
import { pluginLspServers } from '../inventory/existing.ts';
import * as hud from '../hud/hud-statusline.ts';
import type { InvRegistration } from '../inventory/types.ts';
import type { Finding, FixCtx, MachineFixResult, NpxServer, RunResult } from './types.ts';
import type { PathApi } from '../core/types.ts';
import { removeTree } from '../core/tree.ts';

// ---- retired-plugin (spec D8, D9, 0.5.0) -------------------------------------------------------------------------------
// typescript-lsp, csharp-lsp and claude-hud work in Claude Code alone, so the catalog no longer lists them. Each id the row
// names, installed at a scope, is offered once for `claude plugin uninstall`: one finding per id and scope. A decline is
// kept in <plugin data>/retired-declined.json (declines.ts); a declined one is shown as advice, never applied. Where
// alfred-code is set up it installs the same plugins, so fix.ts keeps those out of 'Apply all found' (`alfred`).

export function retiredPluginDetect(context: FixCtx): Finding[]
{
    const ids = common.fixRowOf(context, 'retired-plugin').ids || [];
    const declined = declines.read(context.data);
    const alfred = Boolean(context.inventory.alfredCodeEnabled);
    // run under the former name (its data folder says so), it never offers to uninstall itself
    const self = rename.runsAsFormer(context.data);
    const carry = rename.mapToCarry(context.data);
    return (context.inventory.plugins || []).filter((plugin) => ids.includes(plugin.id) && !(self && plugin.id === rename.OLD_PLUGIN_ID)).map((plugin) =>
    {
        const proposal = { command: `claude plugin uninstall ${plugin.id} --scope ${plugin.scope}` };
        if (plugin.id === rename.OLD_PLUGIN_ID)
        {
            // the former plugin (spec D5): its own text, never alfred-code's; its uninstall deletes its data folder (A3),
            // so it waits while that folder's roots map has not come over
            const old = { id: 'retired-plugin', name: plugin.id, scope: plugin.scope, alfred: false, found: `${plugin.id} is this plugin under its former name, installed at ${plugin.scope} scope - alfred-tools replaces it`, proposal };
            if (declined.some((declinedPlugin) => declines.same(declinedPlugin, plugin))) return { ...old, declined: true, blocked: `${plugin.id} is kept at ${plugin.scope}; remove it with ${proposal.command}` };
            return carry && !carry.note ? { ...old, blocked: `the roots map in ${path.dirname(carry.from)} comes over first; then run /alfred-tools:fix` } : old;
        }
        const base = {
            id: 'retired-plugin', name: plugin.id, scope: plugin.scope, alfred,
            found: `${plugin.id} is installed at ${plugin.scope} scope; alfred-tools no longer lists it - it works in Claude Code alone${alfred ? `; ${plugin.id} - alfred-code also installs it, and this removes it for both` : ''}`,
            proposal,
        };
        if (!declined.some((declinedPlugin) => declines.same(declinedPlugin, plugin))) return base;
        return { ...base, declined: true, blocked: `${plugin.id} is kept at ${plugin.scope}; remove it with claude plugin uninstall ${plugin.id} --scope ${plugin.scope}` };
    });
}

// `claude plugin uninstall <id> --scope <scope>`, read back from the plugin list. claude-hud's statusLine goes with the
// last claude-hud: the account line is shared by every scope, so it stays while another scope still has the plugin.
export function retiredPluginFix(finding: Finding, context: FixCtx): MachineFixResult
{
    const command = `claude plugin uninstall ${finding.name} --scope ${finding.scope}`;
    const result = cli.runClaude(['plugin', 'uninstall', finding.name, '--scope', common.fieldOf(finding, 'scope')], { cwd: context.inventory.project, env: context.env });
    if (result.error || result.status !== 0) return { ok: false, detail: `${command} failed - ${String(`${result.stderr || ''}${result.stdout || ''}` || (result.error && result.error.message) || 'no output').trim().split('\n').slice(-1)[0]}` };
    const left = inventory.buildInventory({ project: context.inventory.project, env: context.env, data: context.data }).plugins;
    if (left.some((plugin) => plugin.id === finding.name && plugin.scope === finding.scope)) return { ok: false, detail: `${finding.name} is still listed at ${finding.scope} after ${command}` };
    let detail = `uninstalled ${finding.name} (${finding.scope})`;
    if (finding.name.startsWith('claude-hud@'))
    {
        if (left.some((plugin) => plugin.id === finding.name)) detail += `; claude-hud's statusLine is kept - claude-hud is still installed at ${left.filter((plugin) => plugin.id === finding.name).map((plugin) => plugin.scope).join(', ')}`;
        else detail += `; ${hud.removeHudStatusLine(hud.resolveConfigDir({ env: context.env }), { platform: context.platform, env: context.env }).detail}`;
    }
    return { ok: true, detail };
}

// ---- lsp-binary (2026-12-01) --------------------------------------------------------------------------------------------
// An LSP plugin declares `lspServers` whose command the user must install: with no such binary on PATH the server fails at
// launch and /plugin shows 'couldn't load' while the plugin itself loads. Each enabled plugin's servers are read from its
// install folder; a command missing from PATH is found once, with the install the row records for it (`installs`), or
// blocked with advice where the row records none or the install cannot run yet. typescript-language-server on PATH counts
// only when the TypeScript beside it holds lib/tsserver.js: TypeScript 7 ships none, and the server reads that one.

const isAbsolutePath = (command: string): boolean => path.posix.isAbsolute(command) || path.win32.isAbsolute(command);

// Whether the TypeScript beside an installed typescript-language-server has a tsserver.js. `true` when it has one or when
// the install cannot be followed - the realpath holds no node_modules/typescript-language-server segment and no npm shim
// has one beside it - so an unknown install is never reported as broken.
function tsserverPresent(context: FixCtx, binary: string, pathApi: PathApi): boolean
{
    const real = context.machine.realpath(binary) ?? binary;
    let modules = NODE_MODULES_OF_SERVER.exec(real)?.[1] ?? null;
    if (!modules)
    {
        const beside = pathApi.join(pathApi.dirname(binary), TYPESCRIPT_SERVER.modules);
        if (context.machine.exists(pathApi.join(beside, TYPESCRIPT_SERVER.module))) modules = beside;
    }
    if (!modules) return true;
    return [[], [TYPESCRIPT_SERVER.module, TYPESCRIPT_SERVER.modules]].some((inside) => context.machine.exists(pathApi.join(modules, ...inside, TYPESCRIPT_SERVER.package, ...TYPESCRIPT_SERVER.tsserver)));
}

export function lspBinaryDetect(context: FixCtx): Finding[]
{
    const pathApi = pathFor(context.platform);
    const installs = common.fixRowOf(context, FIX_ID.lspBinary).installs || {};
    const seen = new Set<string>();
    const out: Finding[] = [];
    for (const plugin of context.inventory.plugins || [])
    {
        if (!plugin.enabledHere || !plugin.installPath) continue;
        for (const { server, command } of pluginLspServers(plugin.installPath))
        {
            if (seen.has(command)) continue;
            seen.add(command);
            const base = { id: FIX_ID.lspBinary, name: plugin.id, scope: plugin.scope };
            const cannotStart = `${plugin.id}'s ${server} LSP server cannot start: ${command}`;
            const binary = isAbsolutePath(command) ? (context.machine.exists(command) ? command : null) : context.machine.which(command);
            if (binary)
            {
                if (command === TYPESCRIPT_SERVER.command && !tsserverPresent(context, binary, pathApi))
                    out.push({ ...base, found: `${cannotStart} has no tsserver.js beside it (TypeScript 7 ships none) - the fix runs ${TYPESCRIPT_SERVER.install}`, proposal: { what: command, command: TYPESCRIPT_SERVER.install } });
                continue;
            }
            const found = `${cannotStart} is not ${isAbsolutePath(command) ? 'there' : 'on PATH'}`;
            const install = installs[command];
            if (command === CSHARP_SERVER.command)
            {
                const folder = pathApi.join(context.home, ...CSHARP_SERVER.folder);
                if (context.machine.exists(pathApi.join(folder, context.platform === 'win32' ? `${command}.exe` : command)))
                {
                    out.push({ ...base, found, proposal: { what: command }, blocked: `${command} is installed but not on PATH - add ${folder} to PATH` });
                    continue;
                }
                if (install && !context.machine.which(CSHARP_SERVER.runtime))
                {
                    out.push({ ...base, found, proposal: { what: command }, blocked: `needs the .NET SDK (${CSHARP_SERVER.runtime}) first, then ${install}` });
                    continue;
                }
            }
            out.push(install ? { ...base, found: `${found} - the fix runs ${install}`, proposal: { what: command, command: install } } : { ...base, found, proposal: { what: command }, blocked: `install ${command} and put it on PATH, or uninstall ${plugin.id}` });
        }
    }
    return out;
}

// The recorded install, run in the project, then read back with the detector: the command must be usable now. The plugin
// needs a reload, not a restart (`/reload-plugins` starts its server again).
export function lspBinaryFix(finding: Finding, context: FixCtx): MachineFixResult
{
    const what = common.proposalOf(finding, 'what');
    const line = common.proposalOf(finding, 'command');
    const [command = '', ...args] = line.split(/\s+/).filter(Boolean);
    const result = context.machine.run(command, args, { cwd: context.inventory.project });
    if (!result || result.error || result.status !== 0)
        return { ok: false, detail: `${line} failed - ${String(`${result?.stderr || ''}${result?.stdout || ''}`.trim() || result?.error?.message || 'no output').split('\n').slice(-1)[0]}` };
    const left = lspBinaryDetect(context).find((candidate) => candidate.proposal?.what === what);
    if (left) return { ok: false, detail: `${what} is still not usable after ${line}${left.blocked ? ` - ${left.blocked}` : ''}` };
    return { ok: true, restart: false, detail: `installed ${what} - run /reload-plugins so Claude Code starts ${finding.name}'s LSP server again` };
}

// ---- data-folder-ignore ---------------------------------------------------------------------------------------------
// A project-scope registration writes its data folder relative, so it lands in whichever folder Claude starts in: a
// child or a subfolder gets its own copy, which nothing there keeps out of git. This row reads every registration that
// starts here - this folder's own project-scope ones and those inherited from a parent's .mcp.json (the other rows
// leave those to fix run in the parent) - and finds each relative data folder whose contents git does not ignore. In a
// git work tree git decides (`git check-ignore` on a file inside the folder, as keys.ts tests a key file); where git
// cannot answer, the folder's own .gitignore, or alfred-code's .alfred/.gitignore under .alfred/, counts as covering.
const PROBE = 'alfred-tools-probe';
function ignoredByGit(context: FixCtx, rel: string): boolean | null
{
    const result = context.machine.run('git', ['check-ignore', '-q', `${rel}/${PROBE}`], { cwd: context.inventory.project });
    return result && (result.status === 0 || result.status === 1) ? result.status === 0 : null;
}

export function dataFolderIgnoreDetect(context: FixCtx): Finding[]
{
    const pathApi = pathFor(context.platform);
    const tools = common.fixRowOf(context, 'data-folder-ignore').tool;
    const seen = new Set<string>();
    const out: Finding[] = [];
    for (const registration of context.inventory.registrations)
    {
        if (!common.isManaged(registration) || registration.rowId === null || !tools.includes(registration.rowId)) continue;
        // starts here: a project-scope one not rejected, or a parent's not rejected and not shadowed by a nearer one
        if (registration.scope === 'inherited' ? registration.approval === 'rejected' || registration.shadowed : registration.scope !== 'project' || registration.approval === 'rejected') continue;
        const row = common.rowOf(context, registration.rowId);
        if (!row) continue;
        const root = row.locations ? rootOfEntry(row, registration.entry) : null;
        if (!root || root.includes('${') || root.startsWith('~')) continue;
        if (path.posix.isAbsolute(root) || path.win32.isAbsolute(root))
        {
            const copy = leftoverCopy(context, registration, root, pathApi);
            if (copy && !seen.has(copy.folder)) { seen.add(copy.folder); out.push(copy.finding); }
            continue;
        }
        const rel = root.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
        const folder = pathApi.resolve(context.inventory.project, ...rel.split('/'));
        if (seen.has(folder)) continue;
        seen.add(folder);
        const own = pathApi.join(folder, '.gitignore');
        const gitIgnores = ignoredByGit(context, rel);
        if (gitIgnores === true) continue;
        if (gitIgnores === null && context.machine.exists(own)) continue;
        if (gitIgnores === null && rel.startsWith(`${ALFRED_DATA}/`) && context.machine.exists(pathApi.join(context.inventory.project, ALFRED_DATA, '.gitignore'))) continue;
        // a .gitignore of the user's that leaves the data out is theirs to change: the fix never writes over it
        if (gitIgnores === false && context.machine.exists(own))
        {
            out.push({
                id: 'data-folder-ignore', row: registration.rowId, name: registration.name, scope: registration.scope,
                found: `${rel} - its data folder when Claude starts here - is not git-ignored`,
                blocked: `${rel}/.gitignore is there but does not ignore the folder's data - add * to it, or ignore ${rel}/ in the project's .gitignore`,
            });
            continue;
        }
        out.push({
            id: 'data-folder-ignore', row: registration.rowId, name: registration.name, scope: registration.scope,
            found: `${rel} - its data folder when Claude starts here - is not git-ignored: ${folder} gets no .gitignore of its own${rel.startsWith(`${ALFRED_DATA}/`) ? ' and no .alfred/.gitignore covers it' : ''}`,
            proposal: { path: folder },
        });
    }
    return out;
}

// A data root written absolute under the folder that declares it (0.3.0, spec F7): a session started in a child folder
// under 0.2.0, when the path was relative, made its own copy there. Found when this folder is not the declaring one, the
// copy is on disk and git does not ignore it; the fix gives it the same .gitignore. Its data is never moved or deleted.
function leftoverCopy(context: FixCtx, registration: InvRegistration, root: string, pathApi: PathApi): { folder: string; finding: Finding } | null
{
    const declared = registration.scope === 'inherited' ? registration.from : context.inventory.project;
    if (!declared || pathApi.resolve(declared) === pathApi.resolve(context.inventory.project)) return null;
    const rel = pathApi.relative(declared, root);
    if (!rel || rel.startsWith('..') || pathApi.isAbsolute(rel)) return null;
    const folder = pathApi.join(context.inventory.project, rel);
    if (!context.machine.exists(folder)) return null;
    const slashed = rel.split(pathApi.sep).join('/');
    const gitIgnores = ignoredByGit(context, slashed);
    if (gitIgnores === true) return null;
    if (gitIgnores === null && (context.machine.exists(pathApi.join(folder, '.gitignore')) || (slashed.startsWith(`${ALFRED_DATA}/`) && context.machine.exists(pathApi.join(context.inventory.project, ALFRED_DATA, '.gitignore'))))) return null;
    return {
        folder,
        finding: {
            id: 'data-folder-ignore', row: registration.rowId, name: registration.name, scope: registration.scope,
            found: `${slashed} - a 0.2.0 copy no server uses any more - its data is left, never moved or deleted; it is not git-ignored`,
            proposal: { path: folder },
        },
    };
}

// Create the folder with a .gitignore holding `*`, as the plan's ensure-dir step does; a .gitignore already there is left.
export function dataFolderIgnoreFix(finding: Finding, _context: FixCtx): MachineFixResult
{
    const file = path.join(common.proposalOf(finding, 'path'), '.gitignore');
    try
    {
        if (fs.existsSync(file)) return { ok: true, restart: false, detail: `${file} exists - left as it is` };
        fs.mkdirSync(common.proposalOf(finding, 'path'), { recursive: true });
        fs.writeFileSync(file, GITIGNORE_ALL);
        return { ok: true, restart: false, detail: `wrote ${file} holding *` };
    }
    catch (caught) { return { ok: false, detail: `could not write ${file}: ${errorMessage(caught)}` }; }
}

// ---- npx-cache-entry ------------------------------------------------------------------------------------------------
// npx installs a package into <npm cache>/_npx/<hash>, named by libnpmexec as sha512 of the package specs (sorted, one per
// line), hex, the first 16 characters (read in npm 11.6.1's lib/index.js). Two first installs of one package at once - a
// session started while fetch.ts runs - can leave that folder without its package.json, and from then on every start
// fails with ENOENT: npx never repairs it (measured, docs/sources.md). The fix removes that one folder and hands the
// package to fetch.ts, which fills it again the way the registration resolves it.
const NPX_FOLDER = /^[0-9a-f]{16}$/;

// The cache in force, from `npm config ls -l`: npm 10 and 11 refuse `npm config get cache` ('The cache option is
// protected'), and the long list prints each source's value as a JSON string, all but the one in force commented out
// (measured, docs/sources.md). npm prints a UUID-shaped part of a path as ***, so a redacted value is no folder.
// -> the folder, or null when npm cannot say
function cacheInForce(result: RunResult | null): string | null
{
    if (!result || result.status !== 0) return null;
    const line = String(result.stdout || '').split('\n').map((rawLine) => rawLine.trim()).find((trimmedLine) => trimmedLine.startsWith('cache = '));
    let value: unknown = null;
    try { value = line ? JSON.parse(line.slice('cache = '.length)) : null; } catch { /* not a JSON string: npm cannot say */ }
    return typeof value === 'string' && value && !value.includes('***') ? value : null;
}

// npm_config_cache in an environment, as npm reads it: the name in any case, an empty value skipped
const cacheVar = (env: object | null | undefined) => Object.entries(env || {}).find(([variableName, value]) => variableName.toLowerCase() === 'npm_config_cache' && value !== '');

// The npm cache a registration's npx uses: its own npm_config_cache, else the environment's (npm's first source, ahead
// of any .npmrc), else npm's, asked once per run.
function npmCacheOf(context: FixCtx, registration: InvRegistration, memo: Map<string, string | null>): string | null
{
    const own = cacheVar(registration.entry.env);
    if (own) return common.expandVars(own[1], context.env);
    const inEnv = cacheVar(context.env);
    if (inEnv) return inEnv[1];
    const asked = memo.get('cache');
    if (asked !== undefined) return asked;
    const cache = cacheInForce(context.machine.run('npm', ['config', 'ls', '-l'], { cwd: context.inventory.project }));
    memo.set('cache', cache);
    return cache;
}

// Every server that starts in this folder, a parent folder's included: the npx cache is the machine's, so fix run in a
// child folder repairs the parent's server too. One rejected here, or a parent's that a nearer server of its name
// shadows, does not start here.
const startsInClaude = (registration: InvRegistration) => common.isManaged(registration) && registration.approval !== 'rejected' && !(registration.scope === 'inherited' && registration.shadowed);
const onListedRow = (context: FixCtx, registration: InvRegistration) => registration.rowId !== null && common.fixRowOf(context, 'npx-cache-entry').tool.includes(registration.rowId);

// The servers whose download a run looks at, each with the app that runs it and the entry that app runs: Claude Code's,
// then Cursor's copies of the servers in both apps, then the Cursor-only ones. A server in both apps is read in both
// forms whatever its row, so the app of neither is left out.
function npxServers(context: FixCtx): NpxServer[]
{
    const copies = cursorCopyRuns(context.inventory);
    const both = new Set(copies.map((copy) => serverKey(copy)));
    const claude = context.inventory.registrations.filter((registration) => startsInClaude(registration) && (onListedRow(context, registration) || both.has(serverKey(registration))));
    // every Cursor server, whatever its row: a hosted keyed one's bridge runs mcp-remote through npx
    const cursor = [...copies, ...cursorOnlyRuns(context.inventory)];
    return [...claude.map((registration) => ({ app: 'claude' as const, registration })), ...cursor.map((registration) => ({ app: CURSOR_APP.written, registration }))];
}

export function npxCacheEntryDetect(context: FixCtx): Finding[]
{
    const pathApi = pathFor(context.platform);
    const memo = new Map<string, string | null>();
    // one finding per broken folder, and every server that fails on it
    const broken = new Map<string, { what: string; users: NpxServer[] }>();
    for (const user of npxServers(context))
    {
        const { registration } = user;
        // npx, or a start that goes through the root's mcp-bridge.js and runs npx from there: a URL bridge (0.4.0), or a
        // sign-in under the client name the bridge adds (0.13.6)
        if (common.launcher(registration.entry) !== 'npx' && !bridgeParts(registration.entry) && !clientNameParts(registration.entry)) continue;
        const step = fetchStep(registration.name, registration.entry, registration.rowId);
        if (!step) continue;
        const cache = npmCacheOf(context, registration, memo);
        if (!cache) continue;
        const folder = pathApi.join(cache, '_npx', crypto.createHash('sha512').update(step.what).digest('hex').slice(0, 16));
        const known = broken.get(folder);
        if (known) known.users.push(user);
        else if (context.machine.exists(folder) && !context.machine.exists(pathApi.join(folder, 'package.json'))) broken.set(folder, { what: step.what, users: [user] });
    }
    return [...broken].flatMap(([folder, { what, users }]) =>
    {
        const [first] = users;
        if (!first) return [];
        // `apps` says whose start a shared folder stops, where Cursor is one of them
        const apps = users.some((user) => user.app === CURSOR_APP.written) ? [...new Set(users.map((user) => user.app))] : null;
        const where = users.every((user) => user.app === CURSOR_APP.written) ? ' in Cursor' : '';
        // the finding carries no env: a key can sit in it, and --detect --json prints findings
        return [common.finding('npx-cache-entry', first.registration, `npx's cache folder for ${what}, ${folder}, has no package.json - every start${where} fails with ENOENT until it is removed`, { proposal: { path: folder, what }, ...(apps ? { apps } : {}) })];
    });
}

// Remove that folder, never another: it must be a 16-hex folder directly under an _npx folder.
export function npxCacheEntryFix(finding: Finding, context: FixCtx): MachineFixResult
{
    const pathApi = pathFor(context.platform);
    const folder = common.proposalOf(finding, 'path');
    if (!NPX_FOLDER.test(pathApi.basename(folder)) || pathApi.basename(pathApi.dirname(folder)) !== '_npx') return { ok: false, detail: `${folder} is not an npx cache folder - left as it is` };
    try { removeTree(folder); }
    catch (caught) { return { ok: false, detail: `could not remove ${folder}: ${errorMessage(caught)}` }; }
    // the server the finding named, in the app that fetches the finding's package: the Claude Code entry of a server in
    // both apps can be another launch than Cursor's
    const what = common.proposalOf(finding, 'what');
    const stepOf = ({ registration }: NpxServer) => fetchStep(registration.name, registration.entry, registration.rowId);
    const server = npxServers(context).find((candidate) => candidate.registration.name === finding.name && candidate.registration.scope === finding.scope && stepOf(candidate)?.what === what);
    const step = server ? stepOf(server) : null;
    // a parent's server is read from the parent's .mcp.json and started here, as this folder's session starts it;
    // Cursor's is read from Cursor's file
    const where = server && server.registration.scope === 'inherited' ? { scope: 'project', from: server.registration.from } : { scope: server?.registration.scope, ...(server?.app === CURSOR_APP.written ? { app: CURSOR_APP.written } : {}) };
    return { ok: true, detail: `removed ${folder} - npx installs ${what} into it again`, fetch: step ? { ...step, ...where } : null };
}
