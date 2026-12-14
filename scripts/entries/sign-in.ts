// One sign-in for both apps (spec D5, ruling 12): the mcp-remote form with its sign-in kept in the family's root, its
// client registered with no name (0.13.3, ruling 15; 'Claude Code' in 0.13.1-0.13.2, ruling 14). GitLab registers as
// 'Claude Code'; Atlassian, which refuses an empty name, starts through the bridge's client-name mode and registers under
// the name the user writes in .mcps-secrets (0.13.6).
import { throughCmd } from '../core/cmd-line.ts';
import { FILES } from '../core/constants.ts';
import { pathFor, slashes } from './platform.ts';
import { CLIENT_NAME, NODE_COMMAND, PRODUCT_CLIENT_NAMES, SIGN_IN_CLIENT } from './constants.ts';
import { needsUserName } from './client-name.ts';
import { clientNameArgs, clientNameParts } from './launcher.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Catalog, CatalogPackage } from '../catalog/types.ts';
import type { ClientNameParts, SignInParts } from './types.ts';

// ---- one sign-in for both apps (spec D5, ruling 12) ----------------------------------------------------------------

// mcp-remote's pin and cut-off, which the catalog keeps once, on sentry's bridge route; tests/catalog.test.ts holds that
// route and its pinned mcp-remote, so a catalog without them is a broken one.
export function mcpRemotePackage(catalog: Catalog): CatalogPackage
{
    const packageSpec = catalog.byId.get('sentry')?.routes.bridge?.package;
    if (!packageSpec) throw new Error("the catalog has no sentry bridge route, whose package is mcp-remote's pin");
    return packageSpec;
}

// A hosted route picked with no key, for Claude Code and Cursor: mcp-remote with its sign-in kept in the family's root
// (MCP_REMOTE_CONFIG_DIR), so both apps share one OAuth sign-in. The pin and cut-off are the catalog's mcp-remote, the
// bridge route's package. Windows launches npx through cmd /c, as every npx entry; Atlassian's starts through the bridge
// in the root (which starts npx the same way) and reads its client name from .mcps-secrets, in the root and, at local scope,
// the global root `globalRoot`.
export function signInFormOf(url: string, root: string, catalog: Catalog, context: { platform?: string | undefined; globalRoot?: string | null | undefined } | null | undefined): ServerEntry
{
    const packageSpec = mcpRemotePackage(catalog);
    const platform = context?.platform ?? '';
    const env = { npm_config_before: packageSpec.cutoff, MCP_REMOTE_CONFIG_DIR: signInHomeOf(root, platform) };
    const npxArgs = ['-y', `${packageSpec.name}@${packageSpec.version}`, url];
    if (needsUserName(url)) return bridgedSignIn(npxArgs, { root, platform, globalRoot: context?.globalRoot ?? null, env });
    const args = [...npxArgs, SIGN_IN_CLIENT.flag, signInMetadataOf(url)];
    const launch = platform === 'win32' ? { command: 'cmd', args: ['/c', 'npx', ...args] } : { command: 'npx', args };
    return { type: 'stdio', ...launch, env };
}

// A sign-in started through the root's bridge: node, the bridge's client-name mode and npx's args after it.
function bridgedSignIn(npxArgs: readonly string[], place: { root: string; platform: string; globalRoot: string | null; env: Record<string, string> }): ServerEntry
{
    const path = pathFor(place.platform).join(place.root, FILES.bridge);
    return { type: 'stdio', command: NODE_COMMAND, args: clientNameArgs({ path, keyName: CLIENT_NAME.keyName, globalRoot: place.globalRoot }, 'npx', npxArgs), env: place.env };
}

// The client metadata the form that runs npx itself registers with for this URL: no name, unless the server refuses an empty
// one - GitLab's is 'Claude Code'. (Atlassian's is built by the bridge from .mcps-secrets.)
export function signInMetadataOf(url: string): string
{
    return SIGN_IN_CLIENT.namedPath.test(url.split(/[?#]/)[0] ?? url) ? SIGN_IN_CLIENT.named : SIGN_IN_CLIENT.nameless;
}

// What a person is told the sign-in registers as, for this URL.
export function signInLabelOf(url: string): string
{
    if (needsUserName(url)) return `as the name you write in .mcps-secrets as ${CLIENT_NAME.keyName} (Atlassian needs one)`;
    return signInMetadataOf(url) === SIGN_IN_CLIENT.named ? `as '${SIGN_IN_CLIENT.name}' (the server needs a name)` : 'with no app name';
}

// The folder mcp-remote is pointed at for a root: <root>/sign-in, so its sign-ins sit in <root>/sign-in/mcp-remote-v1/.
export const signInHomeOf = (root: string, platform: string): string => pathFor(platform).join(root, FILES.signInHome);

// The root a sign-in folder serves: the folder above <root>/sign-in (or 0.13.1-0.13.2's <root>/oauth); a 0.5.0-0.12.x
// form points at the root itself.
export function signInRootOf(dir: string): string
{
    const last = slashes(dir).split('/').at(-1) ?? '';
    if (last !== FILES.signInHome && last !== FILES.namedSignInHome) return dir;
    return dir.slice(0, dir.length - last.length - 1);
}

// Whether a shared sign-in entry is in the current form, from a folder of that form's own: Atlassian's started through the
// bridge's client-name mode with its key's name, every other server's with its URL's exact client metadata.
export function isCurrentSignIn(entry: ServerEntry | null | undefined): boolean
{
    const parts = signInParts(entry);
    if (!entry || !parts) return false;
    if (slashes(parts.dir).split('/').at(-1) !== FILES.signInHome) return false;
    if (needsUserName(parts.url)) return parts.bridge?.keyName === CLIENT_NAME.keyName;
    const args = (entry.args || []).map(String);
    const at = args.indexOf(SIGN_IN_CLIENT.flag);
    return parts.bridge === null && at >= 0 && args[at + 1] === signInMetadataOf(parts.url);
}

// A shared sign-in entry as read, moved to the current form: the same launch and pin, the URL given (else its own), any
// client metadata flag it had replaced by the URL's (an Atlassian entry holds none: the bridge adds it), and its folder
// <root>/sign-in for the root given (else its own root). `globalRoot` is the global root an Atlassian entry's bridge also
// reads its name from (local scope); an entry already bridged keeps its own. null for an entry in another form.
export function currentSignInOf(entry: ServerEntry | null | undefined, options: { url?: string; root?: string; platform: string; globalRoot?: string | null | undefined }): ServerEntry | null
{
    const parts = signInParts(entry);
    const launched = npxLaunchOf(entry);
    if (!entry || !parts || !launched) return null;
    const url = options.url ?? parts.url;
    const root = options.root ?? signInRootOf(parts.dir);
    const kept: string[] = [];
    for (let index = 0; index < launched.args.length; index += 1)
    {
        if (launched.args[index] === SIGN_IN_CLIENT.flag) { index += 1; continue; }
        kept.push(launched.args[index] === parts.url ? url : String(launched.args[index]));
    }
    const env = { ...(entry.env || {}), MCP_REMOTE_CONFIG_DIR: signInHomeOf(root, options.platform) };
    if (needsUserName(url)) return { ...entry, ...bridgedSignIn(kept, { root, platform: options.platform, globalRoot: options.globalRoot ?? parts.bridge?.globalRoot ?? null, env }), env };
    if (parts.bridge) return null;
    return { ...entry, args: [...(entry.args || []).map(String).filter((_argument, index, all) => all[index] !== SIGN_IN_CLIENT.flag && all[index - 1] !== SIGN_IN_CLIENT.flag).map((argument) => (argument === parts.url ? url : argument)), SIGN_IN_CLIENT.flag, signInMetadataOf(url)], env };
}

// Whether a shared sign-in entry holds, inline, a name of its user's own: the client metadata names a client that is not empty and
// not a product's (PRODUCT_CLIENT_NAMES). An entry with no metadata registers under mcp-remote's default name, a product's.
export function holdsPersonalName(entry: ServerEntry | null | undefined): boolean
{
    const args = npxLaunchOf(entry)?.args ?? [];
    const metadata = args[args.indexOf(SIGN_IN_CLIENT.flag) + 1];
    if (args.indexOf(SIGN_IN_CLIENT.flag) < 0 || metadata === undefined) return false;
    try
    {
        const named: unknown = JSON.parse(metadata);
        const name = typeof named === 'object' && named !== null && 'client_name' in named ? named.client_name : null;
        return typeof name === 'string' && name.trim() !== '' && !PRODUCT_CLIENT_NAMES.includes(name);
    }
    catch { return false; }
}

// The args npx runs with in a shared sign-in entry - after `cmd /c npx` and after a client-name launch's `--` - and the
// bridge launch around them; null when the entry runs no npx.
function npxLaunchOf(entry: ServerEntry | null | undefined): { args: string[]; bridge: ClientNameParts | null } | null
{
    const bridge = clientNameParts(entry);
    const launch = bridge ? bridge.inner : entry;
    if (!launch || typeof launch !== 'object' || typeof launch.command !== 'string' || !Array.isArray(launch.args)) return null;
    let command = launch.command;
    let args = launch.args.map(String);
    if (throughCmd(command, args)) { command = args[1] || ''; args = args.slice(2); }
    const slashed = slashes(command);
    if (slashed.slice(slashed.lastIndexOf('/') + 1).replace(/\.(cmd|exe)$/i, '').toLowerCase() !== 'npx') return null;
    return { args, bridge };
}

// The shared sign-in form's parts: npx (through cmd /c too, or after a client-name launch) running mcp-remote@<v> on an http(s)
// URL, with MCP_REMOTE_CONFIG_DIR set; null for any other entry - a hand-made mcp-remote entry without that folder is not the plugin's.
export function signInParts(entry: ServerEntry | null | undefined): SignInParts | null
{
    const launched = npxLaunchOf(entry);
    if (!entry || !launched) return null;
    const { args } = launched;
    const at = args.findIndex((argument) => /^mcp-remote@\S+$/.test(argument));
    const pin = args[at];
    if (at < 0 || pin === undefined) return null;
    const url = args.slice(at + 1).find((argument) => !argument.startsWith('-'));
    if (url === undefined) return null;
    let parsedUrl: URL;
    try { parsedUrl = new URL(url); } catch { return null; }
    if (!/^https?:$/.test(parsedUrl.protocol)) return null;
    const dir = entry.env && entry.env['MCP_REMOTE_CONFIG_DIR'];
    return typeof dir === 'string' && dir ? { url, dir, pin, bridge: launched.bridge } : null;
}
