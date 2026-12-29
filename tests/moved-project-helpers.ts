// The worlds the project-moved tests share: an install, the folder renamed, the fix command in it, and what must name no
// old folder afterwards.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { apply } from '../scripts/apply/run.ts';
import { accountFile } from '../scripts/core/account.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { cursorFileOf, planReal } from './cursor-only-helpers.ts';
import { noMachine } from './fix-helpers.ts';
import { present, readCursor, serverOf, writeJson } from './helpers.ts';
import type { Answers, PickAnswer } from '../scripts/plan/types.ts';
import type { Finding, Detected } from '../scripts/fix/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

export const NAMES = ['memory', 'context7', 'serena'];
export const BOTH = ['claude', 'cursor'];
export const APPS = [['Cursor only', ['cursor']], ['both apps', BOTH], ['Claude Code only', ['claude']]] as const;

export const dataOf = (w: World) => path.join(w.dir, 'data');
export const rootOf = (w: World, rel = '.alfred-tools') => path.join(w.project, rel);
export const mcpJson = (w: World) => path.join(w.project, '.mcp.json');

export interface Setup { clients?: readonly string[]; scope?: 'project' | 'local'; named?: string | undefined; servers?: string[] }
export function install(w: World, { clients = BOTH, scope = 'project', named, servers = NAMES }: Setup = {})
{
    const pick = (name: string): PickAnswer => ({ scope, ...(name === 'context7' ? { route: 'remote', token: true } : {}) });
    const answers: Answers = { picks: Object.fromEntries(servers.map((name) => [name, pick(name)])), clients: [...clients], ...(named ? { roots: { project: { id: 'named', path: named } } } : {}) };
    applied(w, planReal(w, answers));
}
export function applied(w: World, planned: ReturnType<typeof planReal>)
{
    const lines: string[] = [];
    const report = apply(planned, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: (...parts) => lines.push(parts.join(' ')), fetchFile: false, data: dataOf(w) });
    assert.strictEqual(report.failed, null, lines.join('\n'));
}
export function move(w: World, name = 'moved here'): World
{
    const project = path.join(w.dir, name);
    fs.renameSync(w.project, project);
    return { ...w, project };
}
// the project moved into a folder of its old one
export function moveDown(w: World): World
{
    const aside = path.join(w.dir, 'aside');
    fs.renameSync(w.project, aside);
    fs.mkdirSync(w.project);
    const project = path.join(w.project, 'app');
    fs.renameSync(aside, project);
    return { ...w, project };
}
export const fix = (w: World, argv: string[]) =>
{
    const lines: string[] = [];
    const code = runFixCommand([...argv, '--project', w.project, '--data', dataOf(w)], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    return { code, text: lines.join('\n') };
};
export const detected = (w: World): Detected => JSON.parse(fix(w, ['--detect', '--json']).text) as Detected;
export const ids = (findings: Finding[]) => findings.map((finding) => finding.id);
export const movedFinding = (w: World): Finding => present(detected(w).found.find((finding) => finding.id === 'project-moved'), 'a project-moved finding');

// The text of every file that may name a project folder: the lists, .mcp.json, Cursor's files and this project's account entry.
export const accountEntry = (w: World): string =>
{
    const doc = JSON.parse(fs.readFileSync(accountFile(w.env), 'utf8')) as { projects?: Record<string, unknown> };
    return JSON.stringify(doc.projects?.[w.project.replaceAll('\\', '/')] ?? {});
};
export const textOf = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
export const written = (w: World, extra: string[] = [], rel = '.alfred-tools') => [path.join(rootOf(w, rel), 'mcps.json'), mcpJson(w), cursorFileOf(w, 'project'), ...extra].map(textOf).concat(fs.existsSync(accountFile(w.env)) ? [accountEntry(w)] : []);
export const names = (text: string, folder: string) => text.includes(`${folder}${path.sep}`.replaceAll('\\', '\\\\')) || text.includes(`${folder}/`);
export function clean(w: World, old: string, extra: string[] = [], rel?: string)
{
    for (const text of written(w, extra, rel)) assert.ok(!names(text, old), text);
}
export const snapshot = (dir: string): Record<string, string> => Object.fromEntries(fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((relative) => fs.statSync(path.join(dir, relative)).isFile()).sort().map((relative) => [relative, fs.readFileSync(path.join(dir, relative), 'utf8')]));

// detect gives the one finding, the apply follows the folder, and nothing about paths is left
export function follows(w: World, old: string, { extra = [] as string[], rel = '.alfred-tools' } = {}): string
{
    assert.deepStrictEqual(ids(detected(w).found), ['project-moved'], fix(w, ['--detect']).text);
    assert.ok(!fs.existsSync(old), 'detect makes no old folder');
    const applied_ = fix(w, ['--apply', 'all']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    assert.match(applied_.text, /fixed +project-moved/);
    assert.match(applied_.text, /RECHECK/);
    assert.ok(!fs.existsSync(old), applied_.text);
    clean(w, old, extra, rel);
    const after = ids(detected(w).found);
    for (const id of ['project-moved', 'helper-missing', 'client-drift', 'list-import']) assert.ok(!after.includes(id), `${id} is found again: ${fix(w, ['--detect']).text}`);
    return applied_.text;
}

export const editJson = (file: string, name: string, change: (entry: ServerEntry) => ServerEntry) =>
{
    const doc = readCursor(file);
    writeJson(file, { ...doc, mcpServers: { ...doc.mcpServers, [name]: change(serverOf(doc.mcpServers, name)) } });
};
export const withEnv = (env: Record<string, string>) => (entry: ServerEntry): ServerEntry => ({ ...entry, env: { ...entry.env, ...env } });
