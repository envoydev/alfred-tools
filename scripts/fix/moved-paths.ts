// The paths project-moved reads and rewrites, by their text alone: which root folders an entry's values run through, and
// an entry with the old project folder's path replaced by the new one. On Windows any case and either separator match.
import { helperArgv, shellArg } from '../entries/entry.ts';
import { pathFor, slashes } from '../entries/platform.ts';
import * as roots from '../roots/roots.ts';
import { BEFORE_PATH, HOME_WRITTEN, JOINED_FLAG, NEW_POSIX_PATH, NEW_WINDOWS_PATH, PARENT_STEP, PATH_START, PLUGIN_PATH } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Machine } from '../entries/types.ts';
import type { PathPart, ProjectMove, RootMention } from './types.ts';

// A path as it is compared: on Windows `/` and any case. Each character stays at its place.
export const comparable = (text: string, platform: string): string => (platform === 'win32' ? slashes(text).toLowerCase() : text);

// Every value of an entry that may be a path: `command`, each argument (a flag's value after `=`), each `env` value and the
// words of `headersHelper`.
export function pathValues(entry: ServerEntry): string[]
{
    const args = (entry.args ?? []).filter((argument): argument is string => typeof argument === 'string').map((argument) => JOINED_FLAG.exec(argument)?.[2] ?? argument);
    const env = Object.values(entry.env ?? {}).filter((value): value is string => typeof value === 'string');
    const helper = typeof entry.headersHelper === 'string' ? helperArgv(entry.headersHelper) : [];
    return [typeof entry.command === 'string' ? entry.command : '', ...args, ...env, ...helper].filter(Boolean);
}

// A project folder as written, made absolute: `~` and `${HOME}` read, anything else relative or with a `${...}` is none.
function folderOf(written: string, machine: Machine): string | null
{
    const expands = HOME_WRITTEN.test(written);
    const folder = expands ? roots.absOf(written, machine) : written;
    return folder !== '' && !folder.includes('${') && pathFor(machine.platform).isAbsolute(folder) ? pathFor(machine.platform).normalize(folder) : null;
}

// A value as the paths it lists, each with its written span and its absolute folder. It is split at the platform's list
// delimiter only where a new path or an empty part follows, never at `://`, never before a root of `rels` and never inside
// a path of `whole` that starts the part: a folder with a `:` in its name stays whole, and on Windows a drive's `C:` is
// never a delimiter.
export function pathParts(value: string, machine: Machine, rels: readonly string[] = [], whole: readonly string[] = [machine.project]): PathPart[]
{
    const windows = machine.platform === 'win32';
    const delimiter = windows ? ';' : ':';
    const cuts: number[] = [];
    for (let at = value.indexOf(delimiter); at >= 0; at = value.indexOf(delimiter, at + 1))
    {
        const rest = value.slice(at + 1);
        if (!windows && rest.startsWith('//')) continue;
        const start = (cuts.at(-1) ?? -1) + 1;
        if (whole.some((folder) => at < start + folder.length && isUnder(value.slice(start), folder, machine.platform))) continue;
        if (rels.some((rel) => slashes(rest).startsWith(`/${slashes(rel)}/`))) continue;
        if (rest === '' || rest.startsWith(delimiter) || (windows ? NEW_WINDOWS_PATH : NEW_POSIX_PATH).test(rest)) cuts.push(at);
    }
    return [...cuts, value.length].map((end, i) =>
    {
        const before = cuts[i - 1];
        const start = before === undefined ? 0 : before + 1;
        const written = value.slice(start, end);
        return { start, end, written, folder: folderOf(written, machine) };
    });
}

// Is the path `inner` the folder `outer`, or a path below it? By their text.
export function isUnder(inner: string, outer: string, platform: string): boolean
{
    const folder = comparable(slashes(outer).replace(/(?<=.)\/+$/, ''), platform);
    const text = comparable(slashes(inner), platform);
    return text === folder || text.startsWith(folder.endsWith('/') ? folder : `${folder}/`);
}

// Each `<folder>/<rel>/` a path of a value runs through, for the relative roots `rels`. Where the folder is one this
// project is in, a path already in the project is none: the move would leave it as it is.
export function mentionsIn(value: string, rels: readonly string[], machine: Machine): RootMention[]
{
    const { platform, project } = machine;
    const out: RootMention[] = [];
    const parts = pathParts(value, machine, rels);
    for (const { folder } of parts)
    {
        if (folder === null) continue;
        const hay = comparable(slashes(folder), platform);
        for (const rel of rels)
        {
            const needle = `/${comparable(slashes(rel), platform)}/`;
            for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + 1))
            {
                const from = folder.slice(0, at);
                if (!pathFor(platform).isAbsolute(from)) continue;
                if (isUnder(project, from, platform) && !isUnder(from, project, platform) && isUnder(folder, project, platform)) continue;
                const rest = slashes(folder.slice(at + needle.length));
                out.push({ from, rel, rest, plugin: PLUGIN_PATH.test(rest), split: parts.length > 1 });
            }
        }
    }
    return out;
}

// The same for a file the reader refuses: each quoted run of its text, JSON's doubled backslash read as one.
export function mentionsInText(text: string, rels: readonly string[], machine: Machine): RootMention[]
{
    return text.replaceAll('\\\\', '\\').split('"').flatMap((run) =>
    {
        // a command line inside the run: the path starts after its quote, or after a flag's `=`
        const start = PATH_START.test(run) ? run : run.replace(BEFORE_PATH, '');
        return mentionsIn(start, rels, machine);
    });
}

// One path of a value re-pointed: a leading `from` replaced by `to`, in the separators it was written with. A path written
// from the home, or through `..`, is written as the new absolute path. A path already in a new folder inside the old one
// stays, so a second pass changes nothing.
function relocatePart({ written, folder }: PathPart, move: Pick<ProjectMove, 'from' | 'to'>, platform: string): string
{
    if (folder === null || !isUnder(folder, move.from, platform)) return written;
    if (isUnder(move.to, move.from, platform) && isUnder(folder, move.to, platform)) return written;
    const from = comparable(move.from.replace(/(?<=.)[\\/]+$/, ''), platform);
    const tail = written.slice(from.length);
    const asWritten = comparable(written, platform).startsWith(from) && /^(?:[\\/]|$)/.test(tail) && !PARENT_STEP.test(tail);
    const moved = move.to + (asWritten ? tail : folder.slice(from.length));
    return platform === 'win32' && written.includes('/') && !written.includes('\\') ? slashes(moved) : moved;
}

// A value with each of its paths re-pointed; the text between them and every other path stay as written.
function relocateValue(value: string, move: Pick<ProjectMove, 'from' | 'to'>, machine: Machine): string
{
    let out = '';
    let last = 0;
    for (const part of pathParts(value, machine, [], [machine.project, move.from]))
    {
        out += value.slice(last, part.start) + relocatePart(part, move, machine.platform);
        last = part.end;
    }
    return out + value.slice(last);
}

// One entry with the old project folder's path replaced by the new one, in `command`, `args` (whole, and after a flag's
// `=`), `env` values and the arguments of `headersHelper`. Nothing else changes.
export function relocateEntry(entry: ServerEntry, move: Pick<ProjectMove, 'from' | 'to'>, machine: Machine): ServerEntry
{
    const one = (value: string): string => relocateValue(value, move, machine);
    const argument = (value: string): string =>
    {
        const [, flag, joined] = JOINED_FLAG.exec(value) ?? [];
        return flag !== undefined && joined !== undefined ? `${flag}=${one(joined)}` : one(value);
    };
    const out: ServerEntry = { ...entry };
    if (typeof entry.command === 'string') out.command = one(entry.command);
    if (Array.isArray(entry.args)) out.args = entry.args.map((value) => (typeof value === 'string' ? argument(value) : value));
    if (entry.env) out.env = Object.fromEntries(Object.entries(entry.env).map(([key, value]) => [key, typeof value === 'string' ? one(value) : value]));
    if (typeof entry.headersHelper === 'string')
    {
        const words = helperArgv(entry.headersHelper);
        const moved = words.map(argument);
        // built again only where an argument changed, so a line written by hand keeps its quoting
        if (moved.some((word, i) => word !== words[i])) out.headersHelper = moved.map((word) => shellArg(word, machine.platform === 'win32' ? 'win32' : 'posix')).join(' ');
    }
    return out;
}
