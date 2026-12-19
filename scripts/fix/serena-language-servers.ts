// serena-empty-language-servers: a project's serena project.yml (or project.local.yml, which overrides it) that leaves
// `language_servers` an empty list. serena then starts no language server and every symbol tool fails. The fix sets the list
// from the languages the project's tracked files hold, and rewrites that one key's line and nothing else.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { eolOf, stripBom } from '../core/json-file.ts';
import { replaceFile } from '../core/replace-file.ts';
import { errorMessage } from '../core/guards.ts';
import * as serenaConfig from '../apply/serena-config.ts';
import { destinationOf } from '../apply/serena-folder-move.ts';
import { fieldOf, isManaged } from './common.ts';
import { FIX_ID, LANGUAGE_BY_EXTENSION, LANGUAGE_MIN_FILES, SERENA_PROJECT_FILES } from './constants.ts';
import type { Finding, FixCtx, MachineFixResult } from './types.ts';

const KEY = /^language_servers[ \t]*:(.*?)(\r?)$/;
const SERENA_FOLDER = '.serena';
const GIT_LIST_LIMIT = 256 * 1024 * 1024;

const isFolder = (folder: string): boolean => { try { return fs.statSync(folder).isDirectory(); } catch { return false; } };
const readText = (file: string): string | null => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };

// The lines of a text with their endings: [[body, eol]].
function linesOf(text: string): [string, string][]
{
    const out: [string, string][] = [];
    const pattern = /([^\n]*?)(\r?\n|$)/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null)
    {
        const [whole, body = '', ending = ''] = match;
        if (whole === '') break;
        out.push([body, ending]);
    }
    return out;
}

// Where the key sits: its line, the line after its flow list closes, and the key line's own text after the colon. An empty
// value must be a flow list `[]`, on one line or across several, with spaces and comments allowed inside.
function locate(lines: [string, string][]): { at: number; end: number; value: string; comment: string } | null
{
    const at = lines.findIndex(([body]) => KEY.test(body));
    const keyLine = lines[at];
    if (!keyLine) return null;
    const [, raw = ''] = KEY.exec(keyLine[0]) ?? [];
    const first = raw.replace(/\s+#.*$/, '').trim();
    const comment = (/\s+#.*$/.exec(raw) ?? [''])[0];
    let end = at + 1;
    let value = first;
    if (first.startsWith('[') && !first.includes(']'))
    {
        // a flow list over several lines: up to the line that closes it
        while (end < lines.length && !(lines[end] ?? ['', ''])[0].includes(']'))
        {
            value += (lines[end] ?? ['', ''])[0].replace(/(^|\s)#.*$/, '').trim();
            end += 1;
        }
        if (end < lines.length) { value += (lines[end] ?? ['', ''])[0].replace(/(^|\s)#.*$/, '').trim(); end += 1; }
    }
    return { at, end, value, comment: end === at + 1 ? comment : '' };
}

// -> 'absent' (no file or no key) | 'empty' (language_servers: []) | 'set' (anything else)
function stateOf(file: string): 'absent' | 'empty' | 'set'
{
    const text = readText(file);
    if (text === null) return 'absent';
    const found = locate(linesOf(stripBom(text)));
    if (!found) return 'absent';
    return /^\[\s*\]$/.test(found.value) ? 'empty' : 'set';
}

// The folders whose project files serena reads for this project. serena uses the folder a managed home's
// project_serena_folder_location names when that folder exists, else the project's own .serena (Context7 /oraios/serena,
// 'Per-Project Serena Folder Location'), so an in-tree folder that serena-project-folder left in place is the one read.
function projectFolders(context: FixCtx): string[]
{
    const project = context.inventory.project;
    const inTree = path.join(project, SERENA_FOLDER);
    const folders = new Set<string>();
    for (const registration of context.inventory.registrations || [])
    {
        if (registration.rowId !== 'serena' || !isManaged(registration) || registration.scope === 'inherited') continue;
        const home = registration.entry && registration.entry.env && registration.entry.env.SERENA_HOME;
        if (home && serenaConfig.folderState(serenaConfig.configOf(home), home) === 'same')
        {
            const homed = destinationOf(project, home);
            folders.add(isFolder(homed) ? homed : inTree);
        }
    }
    return folders.size ? [...folders] : [inTree];
}

export function serenaLanguageServersDetect(context: FixCtx): Finding[]
{
    const out: Finding[] = [];
    for (const folder of projectFolders(context))
    {
        // the local file wins where it sets the key
        const files = SERENA_PROJECT_FILES.map((name) => path.join(folder, name));
        const setBy = files.find((file) => stateOf(file) !== 'absent');
        if (!setBy || stateOf(setBy) !== 'empty') continue;
        out.push({ id: FIX_ID.serenaLanguageServers, name: setBy, scope: null, file: setBy, found: `${setBy} leaves language_servers an empty list - serena starts no language server, so every symbol tool fails` });
    }
    return out;
}

// The languages with LANGUAGE_MIN_FILES or more tracked files, most files first (a tie keeps the map's order).
function languagesOf(project: string): string[] | string
{
    const listed = spawnSync('git', ['ls-files', '-z'], { cwd: project, encoding: 'utf8', maxBuffer: GIT_LIST_LIMIT, windowsHide: true });
    if (listed.error || listed.status !== 0) return `git could not list the tracked files in ${project}`;
    const counts = new Map<string, number>();
    for (const name of listed.stdout.split('\0'))
    {
        const language = LANGUAGE_BY_EXTENSION.get(path.extname(name).toLowerCase());
        if (language) counts.set(language, (counts.get(language) ?? 0) + 1);
    }
    const order = [...new Set(LANGUAGE_BY_EXTENSION.values())];
    return order.filter((language) => (counts.get(language) ?? 0) >= LANGUAGE_MIN_FILES).sort((left, right) => (counts.get(right) ?? 0) - (counts.get(left) ?? 0));
}

export function serenaLanguageServersFix(finding: Finding, context: FixCtx): MachineFixResult
{
    const file = fieldOf(finding, 'file');
    if (stateOf(file) !== 'empty') return { ok: true, restart: false, detail: `${file}: language_servers is not an empty list any more - nothing changed` };
    const languages = languagesOf(context.inventory.project);
    if (typeof languages === 'string') return { ok: false, detail: languages };
    if (!languages.length) return { ok: true, detail: `no language with ${LANGUAGE_MIN_FILES} or more tracked files - nothing changed` };
    try
    {
        const text = readText(file) ?? '';
        const lines = linesOf(text);
        const found = locate(lines.map(([body, ending], index): [string, string] => [index === 0 ? stripBom(body) : body, ending]));
        if (!found) return { ok: true, restart: false, detail: `${file}: no language_servers key - nothing changed` };
        const last = lines[found.end - 1] ?? ['', eolOf(text)];
        const bom = text.length !== stripBom(text).length && found.at === 0 ? text.slice(0, 1) : '';
        const next = lines.flatMap(([body, ending], index) =>
        {
            if (index === found.at) return [`${bom}language_servers: [${languages.join(', ')}]${found.comment}${last[1]}`];
            return index > found.at && index < found.end ? [] : [body + ending];
        }).join('');
        replaceFile(file, next, fs.statSync(file).mode & 0o777);
        return { ok: true, detail: `set language_servers to [${languages.join(', ')}] in ${file}` };
    }
    catch (caught) { return { ok: false, detail: `could not write ${file}: ${errorMessage(caught)}` }; }
}
