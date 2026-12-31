// The settings-file guards: Claude Code's settings file, the deny rules and MCP_TIMEOUT that go in it, and the config dirs
// the start limit reaches. Logic only: the file text and the folder reads are handed in (effects.ts holds the reads).
import path from 'node:path';
import { pathFor } from '../entries/platform.ts';
import { signInParts } from '../entries/sign-in.ts';
import { isCursorOnly } from './asks-keys.ts';
import * as roots from '../roots/roots.ts';
import { stripBom } from '../core/json-file.ts';
import { isRecord } from '../core/shapes.ts';
import { fetchStep } from '../entries/names.ts';
import { SETTINGS_ENV_KEY, START_TIMEOUT, START_TIMEOUT_WORDS } from './start-timeout-constants.ts';
import { ACCOUNT_FILE, CONFIG_DIR_NAME, INSTALLED_PLUGINS_FILE, PLUGINS_DIR, PLUGIN_KEY_PREFIXES, SETTINGS_FILE } from './read-guard-constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { DenyReadStep, DirProbe, PlanOut, PlanStep, ReadGuard, RegistrationStep, SettingsCtx, SettingsEnvStep, SettingsReads, StartTimeoutRead, TextReader } from './types.ts';

// Claude Code's settings file: `dir`'s, else CLAUDE_CONFIG_DIR's, else <home>/.claude's - the one read guard and the start limit guard share.
function settingsFileOf(context: SettingsCtx, dir?: string): string
{
    const pathApi = pathFor(context.platform);
    const env = context.env || {};
    return dir ? pathApi.join(dir, SETTINGS_FILE) : env.CLAUDE_CONFIG_DIR ? pathApi.resolve(env.CLAUDE_CONFIG_DIR, SETTINGS_FILE) : pathApi.join(context.home, CONFIG_DIR_NAME, SETTINGS_FILE);
}

// The settings file the deny rules go in, and which of `want` it lacks - `bad` for one that is not a settings object. Shared by
// install and configure (denyReadStepsWith) and fix's read-guard row. Claude Code's own settings: CLAUDE_CONFIG_DIR, else
// ~/.claude - from context.home, so a test never reads the real one. `dir` is another config dir (pluginConfigDirs): its
// settings.json is read the same way, and one it has not got yet is created with the rules, as the current dir's is. `read`
// gives the file's text: null when absent, `unreadable` when it is there and cannot be read.
export function readGuardWith(read: TextReader, context: SettingsCtx, want: string[], dir?: string): ReadGuard
{
    const file = settingsFileOf(context, dir);
    const { text, unreadable } = read(file);
    // absent: {}; there but unreadable: no file to write, so bad, never rules to add
    if (unreadable) return { file, bad: true };
    let deny: string[] = [];
    if (text !== null)
    {
        let doc: unknown = null;
        try { doc = JSON.parse(stripBom(text)); } catch { /* below */ }
        const permissions = isRecord(doc) ? doc['permissions'] : undefined;
        const listed = isRecord(permissions) ? permissions['deny'] : undefined;
        if (!isRecord(doc) || (permissions !== undefined && !isRecord(permissions)) || (listed !== undefined && !Array.isArray(listed))) return { file, bad: true };
        // a rule that is not a string matches none of `want`
        deny = Array.isArray(listed) ? listed.filter((rule) => typeof rule === 'string') : [];
    }
    return { file, rules: want.filter((rule) => !deny.includes(rule)) };
}

// The config dirs under `home` other than `current` that `wanted` accepts: each folder directly under `home` named `.claude`
// or `.claude-<suffix>`. Dirs are compared by real path, so a symlink to the current dir or to a dir already listed is no
// dir of its own (the first name in sort order is the one listed); `platform` (the caller's context) says whether case is
// folded. `wanted` runs only on a dir that passed those checks.
function configDirsWhere(probe: DirProbe, home: string, current: string, platform: string, wanted: (dir: string) => boolean): string[]
{
    const realKey = (dir: string) =>
    {
        // not there, or a loop: the resolved form
        const real = probe.realPath(dir) ?? path.resolve(dir);
        return platform === 'win32' ? real.toLowerCase() : real;
    };
    const currentKey = realKey(current);
    const listed = new Set<string>();
    const names = probe.names(home);
    if (names === null) return [];
    const found: string[] = [];
    for (const name of names.sort())
    {
        if (name !== CONFIG_DIR_NAME && !name.startsWith(`${CONFIG_DIR_NAME}-`)) continue;
        const dir = path.join(home, name);
        const key = realKey(dir);
        if (key === currentKey || listed.has(key)) continue;
        if (wanted(dir)) { found.push(dir); listed.add(key); }
    }
    return found;
}

// The config dirs other than `current` that have this plugin installed (Part E): each folder directly under `home` named
// `.claude` or `.claude-<suffix>` whose plugins/installed_plugins.json is JSON with a key of the plugin's ids. Names
// only - the file's content is never kept, and one that is absent, not JSON or without a `plugins` object skips the dir.
export function pluginConfigDirs(probe: DirProbe, home: string, current: string, platform: string): string[]
{
    return configDirsWhere(probe, home, current, platform, (dir) =>
    {
        try
        {
            const text = probe.text(path.join(dir, PLUGINS_DIR, INSTALLED_PLUGINS_FILE));
            if (text === null) return false;
            const doc: unknown = JSON.parse(stripBom(text));
            const plugins = isRecord(doc) ? doc['plugins'] : null;
            return isRecord(plugins) && Object.keys(plugins).some((pluginKey) => PLUGIN_KEY_PREFIXES.some((prefix) => pluginKey.startsWith(prefix)));
        }
        catch { return false; /* no record, or not JSON: skipped */ }
    });
}

// The config dirs other than `current` that Claude Code has used, with or without this plugin: the same folders, kept when
// they hold `.claude.json` or plugins/installed_plugins.json - for `.claude` itself, the `.claude.json` beside it in the
// home. Existence only - no file is read. A Project-scope server runs in every such profile that opens the project, so
// the start limit reaches them all (start-timeout).
export function usedConfigDirs(probe: DirProbe, home: string, current: string, platform: string): string[]
{
    const there = probe.isFile;
    // the default profile keeps its account file beside it, in the home, not inside it (core/account.ts)
    return configDirsWhere(probe, home, current, platform, (dir) => there(path.join(dir, ACCOUNT_FILE)) || there(path.join(dir, PLUGINS_DIR, INSTALLED_PLUGINS_FILE)) || (path.basename(dir) === CONFIG_DIR_NAME && there(path.join(home, ACCOUNT_FILE))));
}

// The deny-read step as one plan line - or none when the file has every rule.
export function denyReadStep(file: string, rules: string[]): DenyReadStep
{
    return { op: 'deny-read', file, rules, why: `${file}: keeps an AI session's Read tool out of ${rules.map((rule) => (rule === roots.READ_GUARD.signIns ? 'the sign-in tokens' : 'the key file')).join(' and ')}` };
}

// The read guard (ruling 13): one deny-read for the plan, with the sign-in rule when it writes the shared sign-in form
// and the key-file rule when it writes a key name - each only when Claude Code's settings file lacks it. A settings file
// that is not a JSON object is a note: the rest of the plan is still written.
export function denyReadStepsWith(read: TextReader, steps: PlanStep[], context: SettingsCtx, out: Pick<PlanOut, 'notes'>): DenyReadStep[]
{
    // a Cursor-only sign-in has no registration step: its list entry says so, and its tokens sit in the same folder
    const writesSignIn = steps.some((step) => ((step.op === 'mcp-add' || step.op === 'mcp-replace' || step.op === 'mcp-move') && signInParts(step.entry))
        || (step.op === 'list-write' && step.upserts.some(({ server }) => isCursorOnly(server.clients) && server.entry !== null && signInParts(server.entry))));
    const writesKeyName = steps.some((step) => step.op === 'ensure-key-name');
    const want = [...(writesSignIn ? [roots.READ_GUARD.signIns] : []), ...(writesKeyName ? [roots.READ_GUARD.secrets] : [])];
    if (!want.length) return [];
    const readGuard = readGuardWith(read, context, want);
    if (readGuard.bad)
    {
        out.notes.push(`${readGuard.file} is not a settings object alfred-tools can read - add ${want.join(' and ')} to permissions.deny yourself`);
        return [];
    }
    return readGuard.rules.length ? [denyReadStep(readGuard.file, readGuard.rules)] : [];
}

// The start limit guard: the settings file MCP_TIMEOUT goes in, and whether its env lacks it - `bad` for a file that
// is not a JSON object or whose env is not one. Shared by install and configure (startTimeoutStepsWith) and fix's
// start-timeout row; `dir` is another config dir (pluginConfigDirs, usedConfigDirs). A value the file holds, of any kind,
// counts as set. `read` gives the file's text: null when absent, `unreadable` when it is there and cannot be read.
export function startTimeoutWith(read: TextReader, context: SettingsCtx, dir?: string): StartTimeoutRead
{
    const file = settingsFileOf(context, dir);
    // a value the environment holds already - a shell's export, or the settings' env a session hands its commands - counts
    // as set for the current config dir, so a limit the user chose is never overridden; it is this session's, not another
    // profile's, so for another dir its own settings file decides
    if (!dir && (context.env || {})[START_TIMEOUT.name]) return { file, missing: false };
    const { text, unreadable } = read(file);
    // absent: {}; there but unreadable: no file to write, so bad, never missing
    if (unreadable) return { file, bad: true };
    if (text === null) return { file, missing: true };
    let doc: unknown = null;
    try { doc = JSON.parse(stripBom(text)); } catch { /* below */ }
    const held = isRecord(doc) ? doc[SETTINGS_ENV_KEY] : undefined;
    if (!isRecord(doc) || (held !== undefined && !isRecord(held))) return { file, bad: true };
    return { file, missing: !Object.hasOwn(held ?? {}, START_TIMEOUT.name) };
}

// The settings-env step as one plan line.
export function settingsEnvStep(file: string): SettingsEnvStep
{
    return { op: 'settings-env', file, env: { [START_TIMEOUT.name]: START_TIMEOUT.value }, why: `${file}: ${START_TIMEOUT_WORDS.effect}, where ${START_TIMEOUT_WORDS.reason}` };
}

// Whether a launch resolves a package at every start - npx, uvx, docker or the bridge, through cmd /c too: the launches
// fetchStep knows.
export const launchesPackage = (name: string, entry: ServerEntry | null | undefined): boolean => fetchStep(name, entry) !== null;

// The start limit guard: one settings-env for Claude Code's settings file when a registration the plan writes launches
// through npx, uvx or docker and the file lacks MCP_TIMEOUT. A step that writes Project scope adds one for each other
// profile under the home (usedConfigDirs) that lacks it: the project's .mcp.json is read by every profile that opens
// it. A settings file that is not a JSON object is a note: the rest of the plan is still written.
export function startTimeoutStepsWith(reads: SettingsReads, steps: PlanStep[], context: SettingsCtx, out: Pick<PlanOut, 'notes'>): SettingsEnvStep[]
{
    const launching = steps.filter((step): step is RegistrationStep => (step.op === 'mcp-add' || step.op === 'mcp-replace' || step.op === 'mcp-move') && launchesPackage(step.op === 'mcp-move' ? step.to.name : step.name, step.entry));
    if (!launching.length) return [];
    const badNote = (file: string) => out.notes.push(`${file} is not a settings object alfred-tools can read - add ${START_TIMEOUT.name}=${START_TIMEOUT.value} to ${SETTINGS_ENV_KEY} yourself`);
    const result: SettingsEnvStep[] = [];
    const current = startTimeoutWith(reads.readText, context);
    if (current.bad) badNote(current.file);
    else if (current.missing) result.push(settingsEnvStep(current.file));
    if (!launching.some((step) => (step.op === 'mcp-move' ? step.to.scope : step.scope) === 'project')) return result;
    for (const dir of usedConfigDirs(reads.dirProbe, context.home, pathFor(context.platform).dirname(current.file), context.platform))
    {
        const other = startTimeoutWith(reads.readText, context, dir);
        if (other.bad) badNote(other.file);
        else if (other.missing) result.push(settingsEnvStep(other.file));
    }
    return result;
}
