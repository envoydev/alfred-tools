// One sign-in for both apps (spec D5, ruling 12): the mcp-remote form with its sign-in kept in the family's root, its
// client registered with no name (0.13.3, ruling 15; 'Claude Code' in 0.13.1-0.13.2, ruling 14).
import { throughCmd } from '../core/cmd-line.ts';
import { FILES } from '../core/constants.ts';
import { pathFor, slashes } from './platform.ts';
import { SIGN_IN_CLIENT } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Catalog, CatalogPackage } from '../catalog/types.ts';
import type { SignInParts } from './types.ts';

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
// bridge route's package. Windows launches npx through cmd /c, as every npx entry.
export function signInFormOf(url: string, root: string, catalog: Catalog, context: { platform?: string | undefined } | null | undefined): ServerEntry
{
    const packageSpec = mcpRemotePackage(catalog);
    const args = ['-y', `${packageSpec.name}@${packageSpec.version}`, url, SIGN_IN_CLIENT.flag, signInMetadataOf(url)];
    const platform = context?.platform ?? '';
    const launch = platform === 'win32' ? { command: 'cmd', args: ['/c', 'npx', ...args] } : { command: 'npx', args };
    return { type: 'stdio', ...launch, env: { npm_config_before: packageSpec.cutoff, MCP_REMOTE_CONFIG_DIR: signInHomeOf(root, platform) } };
}

// The client metadata a sign-in for this URL registers with: no name, unless the server refuses an empty one.
export function signInMetadataOf(url: string): string
{
    return SIGN_IN_CLIENT.namedPath.test(url.split(/[?#]/)[0] ?? url) ? SIGN_IN_CLIENT.named : SIGN_IN_CLIENT.nameless;
}

// What a person is told the sign-in registers as, for this URL.
export function signInLabelOf(url: string): string
{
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

// Whether a shared sign-in entry is in the current form: its URL's client metadata, from a folder of that form's own.
export function isCurrentSignIn(entry: ServerEntry | null | undefined): boolean
{
    const parts = signInParts(entry);
    if (!entry || !parts) return false;
    const args = (entry.args || []).map(String);
    const at = args.indexOf(SIGN_IN_CLIENT.flag);
    const last = slashes(parts.dir).split('/').at(-1);
    return at >= 0 && args[at + 1] === signInMetadataOf(parts.url) && last === FILES.signInHome;
}

// A shared sign-in entry as read, moved to the current form: the same launch and pin, the URL given (else its own), any
// client metadata flag it had replaced by the URL's, and its folder <root>/sign-in for the root given (else its own
// root). null for an entry in another form.
export function currentSignInOf(entry: ServerEntry | null | undefined, options: { url?: string; root?: string; platform: string }): ServerEntry | null
{
    const parts = signInParts(entry);
    if (!entry || !parts) return null;
    const url = options.url ?? parts.url;
    const kept: string[] = [];
    const args = (entry.args || []).map(String);
    for (let index = 0; index < args.length; index += 1)
    {
        if (args[index] === SIGN_IN_CLIENT.flag) { index += 1; continue; }
        kept.push(args[index] === parts.url ? url : String(args[index]));
    }
    const root = options.root ?? signInRootOf(parts.dir);
    return { ...entry, args: [...kept, SIGN_IN_CLIENT.flag, signInMetadataOf(url)], env: { ...(entry.env || {}), MCP_REMOTE_CONFIG_DIR: signInHomeOf(root, options.platform) } };
}

// The shared sign-in form's parts: npx (through cmd /c too) running mcp-remote@<v> on an http(s) URL, with
// MCP_REMOTE_CONFIG_DIR set; null for any other entry - a hand-made mcp-remote entry without that folder is not the plugin's.
export function signInParts(entry: ServerEntry | null | undefined): SignInParts | null
{
    if (!entry || typeof entry !== 'object' || typeof entry.command !== 'string' || !Array.isArray(entry.args)) return null;
    let cmd = entry.command;
    let args = entry.args.map(String);
    if (throughCmd(cmd, args)) { cmd = args[1] || ''; args = args.slice(2); }
    const slashed = slashes(cmd);
    if (slashed.slice(slashed.lastIndexOf('/') + 1).replace(/\.(cmd|exe)$/i, '').toLowerCase() !== 'npx') return null;
    const at = args.findIndex((argument) => /^mcp-remote@\S+$/.test(argument));
    const pin = args[at];
    if (at < 0 || pin === undefined) return null;
    const url = args.slice(at + 1).find((argument) => !argument.startsWith('-'));
    if (url === undefined) return null;
    let parsedUrl: URL;
    try { parsedUrl = new URL(url); } catch { return null; }
    if (!/^https?:$/.test(parsedUrl.protocol)) return null;
    const dir = entry.env && entry.env['MCP_REMOTE_CONFIG_DIR'];
    return typeof dir === 'string' && dir ? { url, dir, pin } : null;
}

