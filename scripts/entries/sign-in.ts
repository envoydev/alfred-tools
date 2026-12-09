// The shared sign-in form of 0.5.0-0.12.x (spec D5, ruling 12), mcp-remote with its sign-in kept in the family's root:
// read to recognise it, never written since 0.13.0 (sign-in-direct moves it to plain http). mcp-remote's pin is the bridge's.
import { throughCmd } from '../core/cmd-line.ts';
import { slashes } from './platform.ts';
import { ALWAYS_LOAD_KEY, SIGN_IN_FORM } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Catalog, CatalogPackage } from '../catalog/types.ts';
import type { SignInParts } from './types.ts';

// mcp-remote's pin and cut-off, which the catalog keeps once, on sentry's bridge route; tests/catalog.test.ts holds that
// route and its pinned mcp-remote, so a catalog without them is a broken one.
export function mcpRemotePackage(catalog: Catalog): CatalogPackage
{
    const packageSpec = catalog.byId.get('sentry')?.routes.bridge?.package;
    if (!packageSpec) throw new Error("the catalog has no sentry bridge route, whose package is mcp-remote's pin");
    return packageSpec;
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


// The plain http form of a shared sign-in entry (sign-in-direct, 0.13.0): its URL, with the key only Claude Code reads
// (alwaysLoad) kept as read. null for any other entry.
export function directFormOf(entry: ServerEntry | null | undefined): ServerEntry | null
{
    const parts = signInParts(entry);
    if (!entry || !parts) return null;
    return { type: 'http', url: parts.url, ...(Object.hasOwn(entry, ALWAYS_LOAD_KEY) ? { [ALWAYS_LOAD_KEY]: entry[ALWAYS_LOAD_KEY] } : {}) };
}

// What the move to plain http drops from a shared sign-in entry: the mcp-remote arguments the plugin did not write, as one
// item, then each env name it did not write. [] for an entry with none, or one in another form.
export function droppedOptions(entry: ServerEntry | null | undefined): string[]
{
    const parts = signInParts(entry);
    if (!entry || !parts) return [];
    let args = (entry.args || []).map(String);
    if (throughCmd(entry.command || '', args)) args = args.slice(2);
    const own = new Set<string>([SIGN_IN_FORM.yes, parts.pin, parts.url]);
    const extra = args.filter((argument) => !own.has(argument));
    const env = Object.keys(entry.env || {}).filter((name) => !(SIGN_IN_FORM.env as readonly string[]).includes(name));
    return [...(extra.length ? [extra.join(' ')] : []), ...env];
}

// The note for those dropped options, '' when there are none: '; it drops a and b, which plain http cannot carry'.
export function droppedText(entry: ServerEntry | null | undefined): string
{
    const dropped = droppedOptions(entry);
    if (!dropped.length) return '';
    const named = dropped.length > 1 ? `${dropped.slice(0, -1).join(', ')} and ${dropped.at(-1)}` : dropped.join('');
    return `; it drops ${named}, which plain http cannot carry`;
}
