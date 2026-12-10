// The Windows command line a runtime or client is started with: argument quoting for cmd.exe, shared by every script that
// spawns something through the shell (claude-cli.ts, fetch, sign-in).
import path from 'node:path';
import { CMD_META_PATTERN, CMD_PROGRAM_PATTERN, CMD_RUN_FLAG_PATTERN, DEFAULT_PATHEXT, PATH_LIST_SEPARATOR, PATH_SEPARATOR_PATTERN, QUOTED_PATH_ENTRY_PATTERN, SHELL_RUN_PATTERN, SHIM_FILE_PATTERN, SHIM_NAME_PATTERN } from './constants.ts';

// One argument as the Windows argv rules read it - the node npm's claude.cmd starts parses its line this way: wrapped in
// quotes, a run of backslashes before a quote doubled plus one for the quote, a run before the closing quote doubled,
// others kept (https://learn.microsoft.com/en-us/cpp/c-language/parsing-c-command-line-arguments).
export function argvQuote(arg: string): string
{
    let out = '"';
    let slashes = 0;
    for (const character of String(arg))
    {
        if (character === '\\') { slashes++; continue; }
        out += character === '"' ? `${'\\'.repeat(slashes * 2 + 1)}"` : `${'\\'.repeat(slashes)}${character}`;
        slashes = 0;
    }
    return `${out}${'\\'.repeat(slashes * 2)}"`;
}

// cmd.exe reads the line once for the program it starts. A .cmd or .bat shim (npm's `npm.cmd`, `npx.cmd`) reads it a second
// time through its `%*`, so each metacharacter is caret-escaped twice (cmdArg); a real .exe (`uvx`, `docker`) gets only the
// first read, so one level (cmdArgOnce) - two would reach its argv as `^--help^`. This is cross-spawn 7.0.6's
// `escapeArgument(arg, doubleEscapeMetaChars)`: double only for a shim (docs/sources.md). cross-spawn 8.0.0 (2026-11-29)
// quotes a batch file's arguments instead of escaping them with carets.
export const cmdArgOnce = (arg: string): string => argvQuote(arg).replace(CMD_META_PATTERN, '^$1');
export const cmdArg = (arg: string): string => cmdArgOnce(arg).replace(CMD_META_PATTERN, '^$1');

// An environment variable as a Windows environment block has it: the name in any case, and the last of the keys that match.
function envValue(env: Record<string, string | undefined>, name: string): string | undefined
{
    const last = Object.keys(env).filter((key) => key.toUpperCase() === name).at(-1);
    return last === undefined ? undefined : env[last];
}

// The file a command name runs on Windows, as cmd.exe finds it: a name with a path or an extension is looked up as written
// (and, with no path, in each PATH directory), a bare name in `cwd` first and then in each PATH directory, with each PATHEXT
// extension in turn. A relative name is taken from `cwd` - the directory the program will be started in - not from this
// process's. `exists` is the file system, so the lookup itself holds none. -> the first file that exists, or null
export function resolveOnPath(name: string, env: Record<string, string | undefined>, exists: (file: string) => boolean, cwd?: string): string | null
{
    const hasPath = PATH_SEPARATOR_PATTERN.test(name);
    const hasExtension = path.extname(name) !== '';
    const asWritten = cwd === undefined || path.isAbsolute(name) ? name : path.resolve(cwd, name);
    if ((hasPath || hasExtension) && exists(asWritten)) return asWritten;
    if (hasPath) return null;
    const extensions = [...(hasExtension ? [''] : []), ...(envValue(env, 'PATHEXT') || DEFAULT_PATHEXT).split(PATH_LIST_SEPARATOR).filter(Boolean)];
    const directories = [...(cwd === undefined ? [] : [cwd]), ...(envValue(env, 'PATH') ?? '').split(PATH_LIST_SEPARATOR).map((directory) => directory.replace(QUOTED_PATH_ENTRY_PATTERN, '$1')).filter(Boolean)];
    for (const directory of directories)
    {
        for (const extension of extensions)
        {
            const file = path.join(directory, `${name}${extension}`);
            if (exists(file)) return file;
        }
    }
    return null;
}

// A launch written through cmd.exe - `cmd /c <program> ...` - which starts the program named after the /c.
export const throughCmd = (command: string, args: readonly string[]): boolean => CMD_PROGRAM_PATTERN.test(command) && CMD_RUN_FLAG_PATTERN.test(args[0] || '');

// The program a launch starts: the command, or - when the command is `cmd /c` - what follows it, which cmd would start.
function launchOf(command: string, args: string[]): { name: string; rest: string[] }
{
    const [name = command, ...rest] = throughCmd(command, args) ? args.slice(1) : [command, ...args];
    return { name, rest };
}

// Whether the file a launch's program resolves to is a shim: true for a .cmd or .bat, false for any other file (a Volta
// `npm.exe` is a real program), undefined when nothing resolves - spawnArgs then goes by the name.
export function shimOfLaunch(command: string, args: string[], env: Record<string, string | undefined>, exists: (file: string) => boolean, cwd?: string): boolean | undefined
{
    const resolved = resolveOnPath(launchOf(command, args).name, env, exists, cwd);
    return resolved === null ? undefined : SHIM_FILE_PATTERN.test(resolved);
}

// How a runtime or client is spawned. Windows: ONE command line run through the shell with no args array. Node runs it as
// `cmd.exe /d /s /c "<line>"`, which reads the command name once and so keeps it bare; each ARGUMENT is escaped for the
// reads it gets - cmdArg for a shim, cmdArgOnce for anything else. `shim` is the caller's answer when it has resolved the
// file (shimOfLaunch, as cross-spawn decides by the resolved file); absent, the name decides (npm, npx, pnpm or yarn, or a
// name ending in .cmd or .bat). A `cmd /c` in front is dropped: it would add another read that leaves a `&`, `|` or `%`
// live. POSIX: the plain array, no shell.
export function spawnArgs(command: string, args: string[], platform: string, shim?: boolean): { file: string; args: string[]; shell: boolean }
{
    if (platform !== 'win32') return { file: command, args, shell: false };
    const { name, rest } = launchOf(command, args);
    const doubled = shim ?? SHIM_NAME_PATTERN.test(name);
    return { file: [name, ...rest.map(doubled ? cmdArg : cmdArgOnce)].join(' '), args: [], shell: true };
}

// How the machine probe runs a command: npm and npx on Windows go through the shell as spawnArgs' one escaped line, since
// an args array with `shell: true` is joined unescaped (Node's DEP0190); `shim` is shimOfLaunch's answer, so a real
// npm.exe gets one caret level. Any other command runs plain, with no shell.
export function machineLaunchOf(command: string, args: string[], platform: string, shim?: boolean): { file: string; args: string[]; shell: boolean }
{
    if (platform === 'win32' && SHELL_RUN_PATTERN.test(command)) return spawnArgs(command, args, platform, shim);
    return { file: command, args, shell: false };
}
