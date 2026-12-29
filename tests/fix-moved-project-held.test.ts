// project-moved where nothing is to be re-pointed, or not by this row: an old folder that may be a project of its own, a
// copy, data kept elsewhere on purpose, and the rows that act after a move (serena's project folders, cursor-bridge).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { accountFile } from '../scripts/core/account.ts';
import { projectMoves } from '../scripts/fix/moved-project.ts';
import { folderValue } from '../scripts/apply/serena-config.ts';
import { cursorFileOf, inCursor, inWorld, listed, listOf, planReal } from './cursor-only-helpers.ts';
import { ctxOf, gitInit } from './fix-helpers.ts';
import { fakeRegistry, run } from './update-helpers.ts';
import { present, writeJson } from './helpers.ts';
import * as cli from '../scripts/core/claude-cli.ts';
import type { World } from './types.ts';
import { NAMES, APPS, dataOf, rootOf, install, applied, move, fix, detected, ids, movedFinding, textOf, clean, snapshot, follows } from './moved-project-helpers.ts';

for (const [label, clients] of APPS)
    for (const [where, scope, named, kept] of [['Project', 'project', undefined, 'src'], ['Project', 'project', undefined, '.idea'], ['Local', 'local', undefined, '.idea'], ['a named root', 'project', 'tools/ai', 'src']] as const)
        // a server set up for Cursor only is at Project or Global scope: it has no Local case
        if (!(label === 'Cursor only' && scope === 'local')) test(`an old folder that keeps ${kept}/ is unclear and nothing is written: ${label}, ${where}`, inWorld((w) =>
        {
            const rel = named ? path.join('tools', 'ai') : '.alfred-tools';
            install(w, { clients, scope, named });
            const moved = move(w);
            fs.mkdirSync(path.join(w.project, kept), { recursive: true });
            fs.writeFileSync(path.join(w.project, kept, 'a'), 'a\n');
            const files = () => [snapshot(moved.project), snapshot(w.project), textOf(accountFile(w.env))];
            const before = files();
            const finding = movedFinding(moved);
            assert.match(finding.blocked ?? '', /which is not this project - if you moved the project here, take what is left out of .* and delete it, then run fix again/);
            for (const other of detected(moved).found) assert.ok(other.blocked || !JSON.stringify(other).includes(path.join(w.project, rel)), JSON.stringify(other));
            assert.strictEqual((JSON.parse(fix(moved, ['--questions']).text) as { choose: unknown; drift: unknown[] }).choose, null);
            const inputs = NAMES.flatMap((name) => ['claude', 'cursor'].flatMap((app) => ['--input', `drift:${app}:${name}~${scope}=restore`]));
            for (const argv of [['--apply', 'all'], ['--apply', 'client-drift', ...inputs]])
            {
                const applied_ = fix(moved, argv);
                assert.strictEqual(applied_.code, 0, applied_.text);
                assert.doesNotMatch(applied_.text, /^fixed /m);
                assert.deepStrictEqual(files(), before, applied_.text);
            }
            fs.rmSync(path.join(w.project, kept), { recursive: true });
            fs.rmdirSync(w.project);
            assert.strictEqual(movedFinding(moved).blocked, undefined);
        }));

test('a copied project is left as it is: the old root still holds its list', inWorld((w) =>
{
    install(w);
    const copy = { ...w, project: path.join(w.dir, 'copy') };
    fs.cpSync(w.project, copy.project, { recursive: true });
    assert.deepStrictEqual(projectMoves(ctxOf(copy)), { moved: [], unclear: [] });
    assert.ok(!ids(detected(copy).found).includes('project-moved'));
}));

for (const [label, rel, mapped] of [['~/.alfred-tools', '.alfred-tools', false], ['~/.alfred', '.alfred', false], ['a mapped global root', path.join('keys', '.alfred-tools'), true]] as const)
    test(`data kept in ${label} on purpose is no moved project`, inWorld(async (w) =>
    {
        const root = path.join(w.home, rel);
        for (const scope of ['project', 'local'] as const)
        {
            const entry = { command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory@2026.1.26'], env: { MEMORY_FILE_PATH: path.join(root, 'memory', 'memory.json') } };
            assert.strictEqual(cli.runClaude(['mcp', 'add-json', `memory-${scope}`, JSON.stringify(entry), '-s', scope], { cwd: w.project, env: w.env }).status, 0);
        }
        fs.mkdirSync(root, { recursive: true });
        if (mapped) writeJson(path.join(dataOf(w), 'roots.json'), { version: 1, global: root, projects: {} });
        const before = [snapshot(w.project), textOf(accountFile(w.env))];
        assert.ok(!ids(detected(w).found).includes('project-moved'), fix(w, ['--detect']).text);
        const offered = await run(w, ['--check', '--json', '--no-refresh', '--data', dataOf(w)], { registry: fakeRegistry({}) });
        assert.doesNotMatch(offered.text, /project-moved/);
        assert.deepStrictEqual([snapshot(w.project), textOf(accountFile(w.env))], before);
    }));

const serenaConfigOf = (w: World) => path.join(rootOf(w), 'serena', 'serena_config.yml');
const folderLine = (home: string) => { const value = folderValue(home); assert.ok('value' in value); return `project_serena_folder_location: ${value.value}`; };
const configured = (w: World, line: string) => { fs.mkdirSync(path.dirname(serenaConfigOf(w)), { recursive: true }); fs.writeFileSync(serenaConfigOf(w), `projects: []\nbase_modes: []\n${line}\n`); };
const serenaFolder = (w: World) => detected(w).found.filter((finding) => finding.id === 'serena-project-folder');

test('a moved Cursor-only serena gets its config\'s project folders re-pointed by the next run', inWorld((w) =>
{
    install(w, { clients: ['cursor'], servers: ['serena'] });
    configured(w, folderLine(path.dirname(serenaConfigOf(w))));
    const moved = move(w);
    follows(moved, w.project);
    assert.strictEqual(serenaFolder(moved)[0]?.onCursorOnly, true, fix(moved, ['--detect']).text);
    const applied_ = fix(moved, ['--apply', 'serena-project-folder']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    assert.ok(textOf(serenaConfigOf(moved)).includes(folderLine(path.dirname(serenaConfigOf(moved)))), textOf(serenaConfigOf(moved)));
    assert.deepStrictEqual(serenaFolder(moved), []);
    assert.ok(!fs.existsSync(w.project));
}));

for (const [label, prepare] of [
    ['as installed', (_w: World) => {}],
    ['with a .serena folder in the project', (w: World) => { gitInit(w.project); configured(w, folderLine(path.dirname(serenaConfigOf(w)))); fs.mkdirSync(path.join(w.project, '.serena')); fs.writeFileSync(serenaConfigOf(w), `projects:\n- ${w.project}\n${folderLine(path.dirname(serenaConfigOf(w)))}\n`); }],
    ['with the user\'s own folder in the config', (w: World) => configured(w, 'project_serena_folder_location: \'/elsewhere/serena-folders/$projectFolderName\'')],
    ['with no config', (w: World) => fs.rmSync(serenaConfigOf(w), { force: true })],
] as const)
    test(`a Cursor-only serena that did not move is not asked about its project folders: ${label}`, inWorld((w) =>
    {
        install(w, { clients: ['cursor'], servers: ['serena'] });
        prepare(w);
        assert.deepStrictEqual(serenaFolder(w), []);
    }));

const seededCursorOnly = (w: World): string =>
{
    applied(w, planReal(w, { picks: { atlassian: { route: 'remote', scope: 'project', token: true } }, clients: ['cursor'] }));
    const [server] = listed(w);
    const { cursorEntry, ...broken } = present(server, 'atlassian');
    writeJson(listOf(w, 'project'), { version: 1, servers: [broken], own: [] });
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { atlassian: broken.entry } });
    return w.project;
};

test('a moved Cursor-only atlassian with no bridge is followed first, then cursor-bridge writes it at the new path', inWorld((w) =>
{
    const old = seededCursorOnly(w);
    const moved = move(w);
    follows(moved, old);
    const bridge = present(detected(moved).found.find((finding) => finding.id === 'cursor-bridge'), 'cursor-bridge');
    assert.strictEqual(bridge.blocked, undefined);
    const applied_ = fix(moved, ['--apply', 'cursor-bridge']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    assert.ok(JSON.stringify(inCursor(moved, 'project')['atlassian']).includes(JSON.stringify(path.join(rootOf(moved), 'mcp-bridge.js')).slice(1, -1)));
    clean(moved, old);
    assert.ok(!fs.existsSync(old));
}));

test('a Cursor-only atlassian in the unclear case blocks cursor-bridge and writes nothing', inWorld((w) =>
{
    const old = seededCursorOnly(w);
    const moved = move(w);
    fs.mkdirSync(path.join(old, 'src'), { recursive: true });
    const before = snapshot(moved.project);
    const bridge = present(detected(moved).found.find((finding) => finding.id === 'cursor-bridge'), 'cursor-bridge');
    assert.match(bridge.blocked ?? '', /which is not this project/);
    const applied_ = fix(moved, ['--apply', 'cursor-bridge']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    assert.deepStrictEqual(snapshot(moved.project), before);
}));
