// Would client-drift's Keep write a secret into a file it is not in yet? At Project scope the other app's file is
// committed, and a value with no key shape passes lists.ts's shape test - so a credential field one copy gained is
// judged here by where it sits. No value leaves this file.
import * as kept from '../core/kept.ts';
import * as keys from '../keys/keys.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import { ARGS_PREFIX, CREDENTIAL_HEADER, ENV_PREFIX, FLAG, HEADER_ARG, HEADER_ARG_FLAGS, HEADERS_PREFIX, JOINED_FLAG, PAT_NAME } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { CatalogRow } from '../catalog/types.ts';
import type { ArgField, KeepQuestion, UnknownField } from './types.ts';

// A masked field counts by being masked; a header is masked whatever it is, so its name or its value has to say so.
function isCredential(path: string, copy: ServerEntry): boolean
{
    if (!path.startsWith(HEADERS_PREFIX)) return true;
    const name = path.slice(HEADERS_PREFIX.length);
    return kept.credKey(name) || CREDENTIAL_HEADER.test(name) || kept.looksLikeKey(copy.headers?.[name]);
}

// The name each arg goes by - its flag, or for one with no flag before it its masked text - and the value it gives.
function argFields(entry: ServerEntry | undefined, row: CatalogRow | null | undefined): ArgField[]
{
    const args = entry?.args ?? [];
    const masked = kept.maskCredentials(entry ?? {}, row).args ?? [];
    return args.map((argument, i) =>
    {
        const text = String(argument);
        const joined = JOINED_FLAG.exec(text);
        if (joined) return { name: joined[1] ?? '', value: joined[2] };
        const before = String(args[i - 1] ?? '');
        return FLAG.test(before) && !before.includes('=') ? { name: before, value: argument } : { name: String(masked[i]), value: argument };
    });
}

// A value the list holds as the marker stands for any value.
const holds = (other: unknown, value: unknown): boolean => other === value || (typeof other === 'string' && other.includes(kept.MARKER));

// The value `other` holds for the field at `path`: env and headers by name, which may hold a dot.
function valueByName(other: ServerEntry | undefined, path: string): unknown
{
    if (path.startsWith(HEADERS_PREFIX)) return other?.headers?.[path.slice(HEADERS_PREFIX.length)];
    if (path.startsWith(ENV_PREFIX)) return other?.env?.[path.slice(ENV_PREFIX.length)];
    return kept.valueAt(other, path.split('.'));
}

// The credential a header argument gives, or undefined where its header name says it carries none.
function headerSecret(argument: string): string | undefined
{
    const [, name, value] = HEADER_ARG.exec(argument) ?? [];
    return name !== undefined && (kept.credKey(name.trim()) || CREDENTIAL_HEADER.test(name)) ? value : undefined;
}

// The env values and args the mask does not know by their name: a `*_PAT` one and a credential header's.
function unknownFields(entry: ServerEntry | undefined, row: CatalogRow | null | undefined): UnknownField[]
{
    const env = Object.entries(entry?.env ?? {}).filter(([name]) => PAT_NAME.test(name))
        .map(([name, value]) => ({ path: `${ENV_PREFIX}${name}`, id: `${ENV_PREFIX}${name}`, value, secret: value }));
    const args = argFields(entry, row).flatMap(({ name, value }, i) =>
    {
        const path = `${ARGS_PREFIX}${i}`;
        if (HEADER_ARG_FLAGS.has(name)) return [{ path, id: 'header', value, secret: headerSecret(String(value)) }];
        return FLAG.test(name) && PAT_NAME.test(name) ? [{ path, id: name, value, secret: value }] : [];
    });
    return [...env, ...args];
}

// A reference in either app's form is no secret.
const isSecret = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '' && !kept.PLACEHOLDER.test(value.replaceAll('${env:', '${'));

// The mask would write such a value as it is, so one that `other` does not hold exactly is copied. A field the mask does
// reach (a key-shaped value) is left to the test of the masked ones.
function newUnknownIn(copy: ServerEntry, other: ServerEntry | undefined, row: CatalogRow | null | undefined, skipped: ReadonlySet<string>): boolean
{
    const masked = new Set(kept.credentialPaths(copy, row));
    const held = unknownFields(other, row);
    return unknownFields(copy, row)
        .filter((field) => isSecret(field.secret) && !skipped.has(field.path) && !masked.has(field.path))
        .some((field) => !held.some((candidate) => candidate.id === field.id && holds(candidate.value, field.value)));
}

// Would Keep of `copy` take a credential, outside its route's key field, to where it is not yet? One `other` has no
// field for is new; one it holds with another value is new where `other` cannot fill the copy, since the copy itself is
// then what gets written.
export function newCredentialIn(copy: ServerEntry, other: ServerEntry | undefined, row: CatalogRow | null | undefined, routeId: string | null | undefined): boolean
{
    const route = row && row.routes && routeId ? row.routes[routeId] : null;
    const keyFields = new Set(keys.tokenFields(copy, route).map((field) => field.at.join('.')));
    const writtenRaw = kept.restore(kept.maskCredentials(copy, row), other, row).error !== undefined;
    const paths = kept.credentialPaths(copy, row).filter((path) => !keyFields.has(path) && isCredential(path, copy));
    const copyArgs = argFields(copy, row);
    const spare = argFields(other, row);
    const args = paths.filter((path) => path.startsWith(ARGS_PREFIX)).map((path) => copyArgs[Number(path.slice(ARGS_PREFIX.length))]);
    // the args `other` holds as they are leave first, so a repeated flag's changed one is matched with what is left
    const unmatched = args.filter((arg) =>
    {
        const at = spare.findIndex((candidate) => candidate.name === arg?.name && holds(candidate.value, arg?.value));
        if (at >= 0) spare.splice(at, 1);
        return at < 0;
    });
    const newArg = unmatched.some((arg) =>
    {
        const at = spare.findIndex((candidate) => candidate.name === arg?.name);
        if (at < 0) return true;
        spare.splice(at, 1);
        return writtenRaw;
    });
    return newArg || newUnknownIn(copy, other, row, keyFields) || paths.filter((path) => !path.startsWith(ARGS_PREFIX)).some((path) =>
    {
        const held = valueByName(other, path);
        return held === undefined || (writtenRaw && !holds(held, valueByName(copy, path)));
    });
}

// The other app's copy is compared where the app's copy is the list's own entry; a server with two forms is compared with
// the list's form for the changed app. A Cursor file the writer refuses counts as holding no copy.
export function keepWouldCopy({ server, app, copy, row, rowGone, inherited, registrations, place }: KeepQuestion): boolean
{
    const clients = server.clients || ['claude'];
    if (server.scope !== 'project' || !clients.includes('claude') || !clients.includes('cursor') || inherited || rowGone) return false;
    const otherApp = (): ServerEntry | undefined => (app === 'claude'
        ? cursorMcp.cursorEntryOf(server.name, server.scope, place)
        : registrations.find((candidate) => candidate.name === server.name && candidate.scope === server.scope)?.entry);
    const other = !server.cursorEntry ? otherApp() : app === 'claude' ? server.entry : server.cursorEntry;
    return newCredentialIn(copy, other, row, server.route);
}
