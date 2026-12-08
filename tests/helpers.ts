// Shared test scaffolding: a throwaway project and account dir, and the fake `claude` on PATH.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { load } from '../scripts/catalog/catalog.ts';
import { accountFile } from '../scripts/core/account.ts';
import { shellArg } from '../scripts/entries/entry.ts';
import { folderValue } from '../scripts/apply/serena-config.ts';
import { fetchStep } from '../scripts/entries/names.ts';
import { CURSOR_COMMANDS } from '../scripts/cursor/constants.ts';
import { KEYCHAIN_STUB } from './dist-world.mjs';
import type { ServerMap } from '../scripts/core/types.ts';
import type { World } from './types.ts';

// The value a test expects to be there: a missing one fails as an assertion that says what is missing, where a `!`
// would let a TypeError name nothing.
// the value after `flag` on a command line, or undefined when the flag is not there
export const flagValue = (argv: string[], flag: string): string | undefined => { const at = argv.indexOf(flag); return at >= 0 ? argv[at + 1] : undefined; };

export function present<Value>(value: Value | null | undefined, what = 'a value the test expects'): Value
{
    assert.ok(value !== null && value !== undefined, `${what} is missing`);
    return value;
}

// A launch's fetch step, which the test expects it to have
export const stepOf = (...args: Parameters<typeof fetchStep>) => present(fetchStep(...args), `${args[0]}'s fetch step`);

// every ${VAR} a catalog route reads its key from
export const TOKEN_VARS = [...new Set(load().tools.flatMap((r) => Object.values(r.routes || {}).map((x) => x.tokenVar).filter((name): name is string => Boolean(name))))];

const FAKE = path.join(import.meta.dirname, 'fake-claude.ts');
const RUNTIME = path.join(import.meta.dirname, 'fake-runtime.ts');
const SHIMMED = ['claude', 'npm', 'uvx', 'docker'];

// The PATH a world puts after its `bin`. On Windows a spawn looks for `<name>.exe` or `.com` on PATH and never for the
// `.cmd` shims in `bin`, so a real claude.exe (the native installer's) would answer instead of the fake: the folders
// holding a real one are left out, the spawn fails, and claude-cli.ts takes its cmd.exe route to the shim.
// A folder holding a real Cursor command is left out too: cursorFound would see Cursor on this machine, and a world has
// none unless its test sets one up (2026-12-01: a cursor-agent install in ~/.local/bin turned on update's Cursor offer).
function basePath(platform = process.platform, envPath = process.env.PATH || '')
{
    const exts = platform === 'win32' ? ['', '.exe', '.cmd'] : [''];
    const parts = envPath.split(path.delimiter).filter((d) => !CURSOR_COMMANDS.some((n) => exts.some((x) => fs.existsSync(path.join(d, `${n}${x}`)))));
    if (platform !== 'win32') return parts.join(path.delimiter);
    return parts.filter((d) => !SHIMMED.some((n) => ['.exe', '.com'].some((x) => fs.existsSync(path.join(d, `${n}${x}`))))).join(path.delimiter);
}

// A throwaway world in a temp folder: `claude`, npm, uvx and docker on its PATH are the fakes, and `clean()` removes it.
export function world(prefix = 'pt-')
{
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
    const project = path.join(dir, 'project');
    const account = path.join(dir, 'account');
    const home = path.join(dir, 'home');
    const bin = path.join(dir, 'bin');
    for (const d of [project, account, home, bin, path.join(dir, 'state')]) fs.mkdirSync(d, { recursive: true });
    const shim = (name: string, script: string, ...pre: string[]) =>
    {
        const file = path.join(bin, process.platform === 'win32' ? `${name}.cmd` : name);
        if (process.platform === 'win32') fs.writeFileSync(file, `@echo off\r\nnode "${script}" ${pre.join(' ')} %*\r\n`);
        else { fs.writeFileSync(file, `#!/bin/sh\nexec "${process.execPath}" "${script}" ${pre.join(' ')} "$@"\n`); fs.chmodSync(file, 0o755); }
    };
    shim('claude', FAKE);
    // the runtimes a fetch step calls: recorded, never run (tests/fake-runtime.ts)
    for (const rt of ['npm', 'uvx', 'docker']) shim(rt, RUNTIME, rt);
    const log = path.join(dir, 'calls.jsonl');
    const fetchLog = path.join(dir, 'fetches.jsonl');
    const env = { ...process.env };
    // the catalog's key variables come from the test itself, never from the shell that runs it (the plan's defaults read them)
    for (const k of TOKEN_VARS) delete env[k];
    // the start limit too: a Claude Code session whose settings hold it passes it to every command it runs
    delete env['MCP_TIMEOUT'];
    // npm's cache is the world's, never the real one: `npm test` hands its scripts npm_config_cache, which npx-cache-entry
    // reads ahead of npm's own answer
    for (const k of Object.keys(env)) if (k.toLowerCase() === 'npm_config_cache') delete env[k];
    // Windows names it `Path`: one key only, so no child sees the PATH without `bin`
    for (const k of Object.keys(env)) if (k !== 'PATH' && k.toUpperCase() === 'PATH') delete env[k];
    Object.assign(env, {
        HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: account,
        PATH: `${bin}${path.delimiter}${basePath()}`, FAKE_CLAUDE_LOG: log, FAKE_CLAUDE_STATE: path.join(dir, 'state'), FAKE_RUNTIME_LOG: fetchLog,
    });
    delete env.FAKE_CLAUDE_FAIL;
    delete env.FAKE_RUNTIME_FAIL;
    const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).argv) : []);
    const fetches = () => (fs.existsSync(fetchLog) ? fs.readFileSync(fetchLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    const writes = () => calls().filter((a) => (a[0] === 'mcp' && ['add-json', 'remove'].includes(a[1])) || (a[0] === 'plugin' && !['list'].includes(a[1]) && !(a[1] === 'marketplace' && a[2] === 'list')));
    const clean = () => fs.rmSync(dir, { recursive: true, force: true });
    return { dir, project, account, home, bin, log, env, calls, writes, fetches, clean };
}


// On macOS the real claude reads and saves its credential through `security`. Under a throwaway HOME there is no
// default keychain, so a save opens the system's 'Keychain Not Found' dialog on the user's screen (2026-11-19). The
// env this returns puts a stub first on PATH: every lookup finds nothing and every save fails, as a Cancel would, so
// no dialog opens and the real keychain is never read. Elsewhere the env comes back as it was.
export function withKeychainStub(dir: string, env: NodeJS.ProcessEnv): NodeJS.ProcessEnv
{
    if (process.platform !== 'darwin') return env;
    const bin = path.join(dir, 'keychain-stub');
    fs.mkdirSync(bin, { recursive: true });
    const file = path.join(bin, 'security');
    fs.writeFileSync(file, KEYCHAIN_STUB);
    fs.chmodSync(file, 0o755);
    return { ...env, PATH: `${bin}${path.delimiter}${env.PATH ?? ''}` };
}

export const writeJson = (file: string, value: unknown) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`); };
export const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const put = (file: string, text: string | Buffer) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
// whether process `pid` still runs: signal 0 checks and sends nothing
export const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
// The account `projects` key the real CLI writes for a folder (docs/sources.md): its real path, or on Windows the cwd as
// typed, in `/`. fake-claude.ts writes the same.
export const accountKey = (project: string) => (process.platform === 'win32' ? path.resolve(project).replace(/\\/g, '/') : fs.realpathSync.native(project));

// The account file with these servers at user scope and, in the world's project, at local scope.
export function accountWith(w: World, { user = {}, local = {} }: { user?: ServerMap; local?: ServerMap } = {}): void
{
    writeJson(accountFile(w.env), { mcpServers: user, projects: { [accountKey(w.project)]: { mcpServers: local } } });
}

// A temp folder of the world's own, for a script run as a child: TMPDIR (TEMP and TMP on Windows) point into it, so the
// script's os.tmpdir() is there and nothing in the machine's temp folder is made, swept or removed. `made()` is a folder
// as tmpdir.ts makes one; `files(dir)` every file below a folder.
export function tempOf(w: World)
{
    const root = path.join(w.dir, 'temp');
    fs.mkdirSync(root, { recursive: true });
    const env = { ...w.env, TMPDIR: root, TEMP: root, TMP: root };
    const made = (prefix = 'alfred-tools-') => fs.mkdtempSync(path.join(fs.realpathSync(root), prefix));
    return { root, env, made };
}
// Points this process's temp folder (TMPDIR, TEMP, TMP) at `root`, for code a test runs in its own process; the function
// it returns puts the three back as they were, an unset one unset.
export function pointProcessTemp(root: string): () => void
{
    const saved = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
    Object.assign(process.env, { TMPDIR: root, TEMP: root, TMP: root });
    return () => { for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value; };
}
export function files(dir: string): string[]
{
    const out: string[] = [];
    const walk = (d: string): void => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : out.push(path.join(d, e.name))));
    if (fs.existsSync(dir)) walk(dir);
    return out;
}

// The headersHelper a registration names for the helper at `file`, as this platform's apply writes it: the path in
// forward slashes on Windows (entries/entry.ts shellArg, style 'win32'), as it is elsewhere
export const helperCmd = (file: string, name: string, scheme: string) => `node ${shellArg(file, process.platform === 'win32' ? 'win32' : 'posix')} ${name} ${scheme}`;


// The project_serena_folder_location line the product writes for a serena home: its value is single-quoted with / separators
// whatever the host, so an expectation built from the raw home breaks on Windows (`\` in the home).
export function serenaFolderLine(home: string): string
{
    const wanted = folderValue(home);
    if ('error' in wanted) throw new Error(wanted.error);
    return `project_serena_folder_location: ${wanted.value}`;
}
// The launches tests/fetch*.test.ts fetch and start: a playwright npx route and a serena uvx route.
export const FETCH_NPX = { command: 'npx', args: ['-y', '@playwright/mcp@0.0.83', '--browser', 'chrome', '--user-data-dir', '/p/a'] };
export const FETCH_UVX = { command: 'uvx', args: ['--python', '3.13', '--exclude-newer', '2026-10-20', '--from', 'serena-agent@2.1.0', 'serena', 'start-mcp-server', '--context', 'claude-code'] };
