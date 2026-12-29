// KEPT - no live credential in a file a command line names.
//
// alfred-code's secret guard (v3.2.1 stack/hooks/guard-secret-value.js) refuses a script run that names a JSON file
// holding a live credential, and its Stop guard asks for a rotation once one shows in a tool result. So the files the
// commands hand from one script to the next - inventory, plan, rollback - carry each credential value as MARKER, and
// apply.ts puts the real one back in its own process from the registration it was read from.
//
// Masked whole: every `headers` value; a value under a key the guard's file-key test names (its credKey, :154-156), or
// below one; an arg after a flag that test names (`--api-key <v>`, `--token=<v>`). Masked as that part only, anywhere
// else: a known token shape, a PEM private key, a connection string's `Password=` and a URL's userinfo password. Never
// masked: a value of nothing but ${NAME} / ${NAME:-default} placeholders after at most one scheme word (`Bearer
// ${CONTEXT7_API_KEY}`), and a catalog row's location keys, which configure reads.
import { isRecord } from './guards.ts';
import type { Path, RowOf, ServerEntry } from './types.ts';

export const MARKER = '${ALFRED_TOOLS_KEPT}';
// The marker the plugin wrote under its former name (spec D2): a stored list holding it is read as MARKER.
export const OLD_MARKER = '${PREFERRED_TOOLS_KEPT}';

// the guard's tests (v3.2.1 :63-67, :143-156), copied so this file masks at least what it blocks
const SECRET_KEY_RE = /(TOKEN|SECRET|KEY|PASSWORD|PASSWD|DSN|CREDENTIAL|AUTH)$/i;
const FILE_KEY_EXTRA = /(?:^|[._-])pass(?:phrase)?$|(?:^|[._-])(?:client|private)[-_]?key[-_]?data$|^requirepass$/i;
const CAMEL_PASS = /[a-z0-9](?:Pass(?:phrase)?|PWD|Pwd)$/;
export const credKey = (key: string): boolean => SECRET_KEY_RE.test(key) || FILE_KEY_EXTRA.test(key) || CAMEL_PASS.test(key);
const SHAPE = /\b(?:sntryu_[0-9a-f]{16,}|ctx7sk-[0-9a-f-]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|sq[upa]_[0-9a-f]{40}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g;
const PRIVATE_KEY_BLOCK = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/g;
const PAIR = /((?:^|[;,])\s*(?:password|pwd)\s*=\s*)([^;,]*)/gi;
const USERINFO = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:)([^@\s/]+)(?=@)/gi;
// a value of nothing but ${NAME} / ${NAME:-default} placeholders after at most one scheme word: never a live credential
export const PLACEHOLDER = /^\s*(?:[A-Za-z][\w-]*\s+)?(?:\$\{[A-Za-z_][A-Za-z0-9_]*(?::-[^}]*)?\})+\s*$/;

const live = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '' && !PLACEHOLDER.test(value);
const maskParts = (text: string): string => text.replace(PRIVATE_KEY_BLOCK, MARKER).replace(SHAPE, MARKER)
    .replace(PAIR, (all: string, head: string, value: string) => (live(value) ? head + MARKER : all))
    .replace(USERINFO, (all: string, head: string, value: string) => (live(value) ? head + MARKER : all));
const keepString = (text: string, whole: boolean): string => (!live(text) ? text : whole ? MARKER : maskParts(text));
// `--api-key` -> 'api-key'; a bare value or a lone dash -> null
const flagName = (argument: unknown): string | null => (typeof argument === 'string' && /^--?[A-Za-z]/.test(argument) ? argument.replace(/^--?/, '').split('=')[0] ?? '' : null);

function locationKeys(row: RowOf): { env: Set<string>; arg: Set<string> }
{
    const derived = (row && row.locations && row.locations.derived) || [];
    return { env: new Set(derived.filter((derivedLocation) => derivedLocation.in === 'env').map((derivedLocation) => derivedLocation.key)), arg: new Set(derived.filter((derivedLocation) => derivedLocation.in === 'arg').map((derivedLocation) => derivedLocation.key)) };
}

// an argument list: a value after a credential flag is masked whole, one after a location flag never
function keepArgs(args: unknown[], whole: boolean, locArgs: Set<string> = new Set()): unknown[]
{
    return args.map((argument, i) =>
    {
        if (typeof argument !== 'string') return keepNode(argument, '', whole);
        const prev = i > 0 ? args[i - 1] : null;
        if (typeof prev === 'string' && locArgs.has(prev)) return argument;
        const equalsIndex = argument.indexOf('=');
        // flagName stops at the first `=`, so the name of `--api-key=<v>` is its flag's
        const name = flagName(argument);
        if (name !== null && equalsIndex > 0)
        {
            const flag = argument.slice(0, equalsIndex);
            if (locArgs.has(flag)) return argument;
            const value = argument.slice(equalsIndex + 1);
            return `${flag}=${keepString(value, whole || credKey(name))}`;
        }
        if (name !== null) return argument;
        const prevName = flagName(prev);
        return keepString(argument, whole || Boolean(prevName !== null && typeof prev === 'string' && !prev.includes('=') && credKey(prevName)));
    });
}

function keepNode(node: unknown, key: string, whole: boolean): unknown
{
    if (typeof node === 'string') return keepString(node, whole || credKey(key));
    if (Array.isArray(node)) return keepArgs(node, whole || credKey(key));
    if (!node || typeof node !== 'object') return node;
    const below = whole || credKey(key);
    return Object.fromEntries(Object.entries(node).map(([childKey, value]) => [childKey, keepNode(value, childKey, below)]));
}

// maskCredentials(entry, row) -> a copy with every credential value as MARKER. `row` is the catalog row the
// registration matched, for its location keys; null for the user's own.
export function maskCredentials<Entry>(entry: Entry, row?: RowOf): Entry
{
    // structuredClone keeps the caller's type; the copy's values are then replaced in place
    const out = structuredClone(entry);
    if (Array.isArray(out)) { out.forEach((value: unknown, i) => { out[i] = keepNode(value, String(i), false); }); return out; }
    if (!isRecord(out)) return out;
    const fields: Record<string, unknown> = out;
    const locations = locationKeys(row);
    for (const [key, value] of Object.entries(fields))
    {
        if (key === 'args' && Array.isArray(value)) fields[key] = keepArgs(value, false, locations.arg);
        else if (key === 'headers' && isRecord(value)) fields[key] = Object.fromEntries(Object.entries(value).map(([headerName, headerValue]) => [headerName, keepNode(headerValue, headerName, true)]));
        else if (key === 'env' && isRecord(value)) fields[key] = Object.fromEntries(Object.entries(value).map(([variableName, variableValue]) => [variableName, locations.env.has(variableName) ? variableValue : keepNode(variableValue, variableName, false)]));
        else fields[key] = keepNode(value, key, false);
    }
    return out;
}

// The child of a JSON array or object at one segment of a path; undefined for anything else.
const childAt = (node: unknown, segment: string | number): unknown => (Array.isArray(node) ? node[Number(segment)] : isRecord(node) ? node[String(segment)] : undefined);
// The value at a path of keys and indexes in a JSON value, or undefined where the path leaves it.
export const valueAt = (node: unknown, path: Path): unknown => path.reduce<unknown>(childAt, node);

// restore(entry, source, row) -> { entry } | { error, partial }, `partial` with every value the source does hold. Each string holding MARKER takes the string at the same place in
// `source` (the registration as it is now) whose kept text equals it; an arg takes the first unused source arg whose
// kept text equals it, in order, so an arg a splice moved still finds its value.
export function restore<Entry>(entry: Entry, source: ServerEntry | null | undefined, row?: RowOf): { entry: Entry; error?: undefined; partial?: undefined } | { error: string; entry?: undefined; partial: Entry }
{
    const kept: { args?: unknown[] | undefined } = maskCredentials(source || {}, row);
    const sourceArgs = source && Array.isArray(source.args) ? source.args : [];
    const used = new Set<number>();
    let error: string | null = null;
    // the string at `path`, or its source value where it holds MARKER; a list or object below has its children filled
    const fill = (node: unknown, path: Path): unknown =>
    {
        if (typeof node === 'string')
        {
            if (!node.includes(MARKER)) return node;
            if (path.length === 2 && path[0] === 'args')
            {
                const j = (kept.args || []).findIndex((keptArg, i) => !used.has(i) && keptArg === node);
                if (j < 0) { error = error || `args[${path[1]}] holds a kept value the registration no longer has`; return node; }
                used.add(j);
                return sourceArgs[j];
            }
            if (valueAt(kept, path) !== node) { error = error || `${path.join('.')} holds a kept value the registration no longer has`; return node; }
            return valueAt(source, path);
        }
        fillChildren(node, path);
        return node;
    };
    const fillChildren = (node: unknown, path: Path): void =>
    {
        if (Array.isArray(node)) node.forEach((item: unknown, i) => { node[i] = fill(item, [...path, i]); });
        else if (isRecord(node)) for (const [key, value] of Object.entries(node)) node[key] = fill(value, [...path, key]);
    };
    // structuredClone keeps the caller's type; the copy's strings are then filled in place (an entry is an object)
    const out = structuredClone(entry);
    fillChildren(out, []);
    return error ? { error, partial: out } : { entry: out };
}

export const holdsKept = (node: unknown): boolean => JSON.stringify(node === undefined ? null : node).includes(MARKER);

// The dotted path of every string that holds MARKER ('env.API_TOKEN', 'args.3'): names a note can say, never a value.
export function markerPaths(node: unknown, path: string[] = []): string[]
{
    if (typeof node === 'string') return node.includes(MARKER) ? [path.join('.')] : [];
    return node && typeof node === 'object' ? Object.keys(node).flatMap((key) => markerPaths(childAt(node, key), [...path, key])) : [];
}

// credentialPaths(entry, row) -> the dotted path of every credential value the entry holds, live or already MARKER
// ('headers.X-API-Key', 'args.3', 'url'), for the check that a committed file never gets one.
export function credentialPaths(entry: unknown, row?: RowOf): string[]
{
    const masked = maskCredentials(entry, row);
    const out: string[] = [];
    const walk = (node: unknown, kept: unknown, path: string[]): void =>
    {
        if (typeof node === 'string') { if (node !== kept || node.includes(MARKER)) out.push(path.join('.')); return; }
        if (node && typeof node === 'object') for (const key of Object.keys(node)) walk(childAt(node, key), childAt(kept, key), [...path, key]);
    };
    walk(entry, masked, []);
    return out;
}

// A value shaped like a known key (SHAPE) or a PEM block - tested in this process, never returned.
export const looksLikeKey = (value: unknown): boolean => new RegExp(SHAPE.source).test(String(value)) || new RegExp(PRIVATE_KEY_BLOCK.source).test(String(value));

