// project-moved: what is a real move - a list of paths, a path from the home, data shared with a folder that is not the old
// project, a project moved into its own folder - and an apply that stopped half way.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { readRegistration } from '../scripts/core/account.ts';
import { cursorFileOf, inWorld } from './cursor-only-helpers.ts';
import { readCursor, serverOf, writeJson } from './helpers.ts';
import type { World } from './types.ts';
import { NAMES, BOTH, APPS, rootOf, mcpJson, install, move, moveDown, fix, detected, ids, movedFinding, textOf, snapshot, follows, clean, editJson, withEnv, written } from './moved-project-helpers.ts';

const listFile = (w: World) => path.join(rootOf(w), 'mcps.json');
const filesOf = (w: World) => [listFile(w), mcpJson(w), cursorFileOf(w, 'project')];
const rewrite = (files: string[], from: string, to: string) =>
{
    for (const file of files.filter((candidate) => fs.existsSync(candidate))) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll(JSON.stringify(from).slice(1, -1), to));
};
const movedIds = (w: World) => ids(detected(w).found).filter((id) => id === 'project-moved');
const noAnswer = (w: World) =>
{
    const before = snapshot(w.project);
    assert.deepStrictEqual(movedIds(w), [], fix(w, ['--detect']).text);
    assert.strictEqual(fix(w, ['--apply', 'project-moved']).code, 0);
    assert.deepStrictEqual(snapshot(w.project), before);
};
const pathEnv = (w: World) => serverOf(readCursor(mcpJson(w)).mcpServers, 'memory').env?.['PATH'];

test('a PATH value in a project that did not move is no moved project', inWorld((w) =>
{
    install(w, { clients: ['claude'] });
    editJson(mcpJson(w), 'memory', withEnv({ PATH: ['/usr/bin', path.join(rootOf(w), 'bin')].join(path.delimiter) }));
    noAnswer(w);
}));

test('in a moved project only the part of a PATH value that names the old folder changes', inWorld((w) =>
{
    install(w, { clients: ['claude'] });
    editJson(mcpJson(w), 'memory', withEnv({ PATH: ['/usr/bin', path.join(rootOf(w), 'bin')].join(path.delimiter) }));
    const moved = move(w);
    assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
    assert.strictEqual(pathEnv(moved), ['/usr/bin', path.join(rootOf(moved), 'bin')].join(path.delimiter));
}));

for (const home of ['~', '${HOME}'])
    test(`a path written from the home as ${home} is re-pointed, and the old folder is not made again`, { skip: process.platform === 'win32' }, inWorld((w) =>
    {
        const project = path.join(w.home, 'code', 'old');
        fs.mkdirSync(project, { recursive: true });
        const old = { ...w, project };
        install(old);
        rewrite(filesOf(old), project, `${home}/code/old`);
        const moved = move(old);
        const result = fix(moved, ['--apply', 'all']);
        assert.strictEqual(result.code, 0, result.text);
        assert.ok(!fs.existsSync(project), result.text);
        for (const text of written(moved)) assert.ok(!text.includes('code/old'), text);
        assert.deepStrictEqual(movedIds(moved), []);
        assert.ok(!ids(detected(moved).found).includes('helper-missing'), fix(moved, ['--detect']).text);
    }));

test('data kept in another folder\'s root, with no plugin file run from it, is no moved project', inWorld((w) =>
{
    install(w);
    const shared = path.join(w.dir, 'elsewhere', 'shared', '.alfred-tools');
    fs.mkdirSync(path.join(shared, 'memory'), { recursive: true });
    fs.writeFileSync(path.join(shared, 'memory', 'memory.db'), '');
    rewrite(filesOf(w), path.join(rootOf(w), 'memory', 'memory.db'), JSON.stringify(path.join(shared, 'memory', 'memory.db')).slice(1, -1));
    assert.ok(textOf(mcpJson(w)).includes('shared'));
    noAnswer(w);
}));

test('a folder left behind that holds a file of the user\'s is not offered for deletion', inWorld((w) =>
{
    install(w);
    const moved = move(w);
    fs.mkdirSync(path.join(w.project, '.alfred-tools', 'memory'), { recursive: true });
    fs.writeFileSync(path.join(w.project, '.alfred-tools', 'memory', 'memory.json'), '{}\n');
    const note = movedFinding(moved).note ?? '';
    assert.ok(note.includes(`it holds ${path.join('.alfred-tools', 'memory', 'memory.json')}, which may be newer than this project's: check them before you delete it`), note);
    assert.doesNotMatch(note, /you can delete it/);
}));

for (const [label, clients] of APPS)
    test(`a project moved into a folder of its old one is followed: ${label}`, inWorld((w) =>
    {
        install(w, { clients });
        const moved = moveDown(w);
        const oldRoot = path.join(w.project, '.alfred-tools');
        const finding = movedFinding(moved);
        assert.strictEqual(finding.blocked, undefined);
        assert.doesNotMatch(`${finding.found} ${finding.note ?? ''}`, /delete|empty/);
        const result = fix(moved, ['--apply', 'all']);
        assert.strictEqual(result.code, 0, result.text);
        assert.doesNotMatch(result.text, /delete it|delete them/);
        assert.ok(!fs.existsSync(oldRoot), result.text);
        for (const text of written(moved)) assert.ok(!text.includes(`${oldRoot}/`), text);
        // the RECHECK round: serena's own config still names the folder it was set up in
        const before = written(moved);
        assert.deepStrictEqual(movedIds(moved), [], fix(moved, ['--detect']).text);
        assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
        assert.deepStrictEqual(written(moved), before);
        assert.ok(!fs.existsSync(oldRoot));
    }));

test('a project below one that has its own list, running its helper, is no moved project', inWorld((w) =>
{
    install(w, { clients: ['claude'] });
    const child = { ...w, project: path.join(w.project, 'app') };
    fs.mkdirSync(child.project);
    install(child, { clients: ['claude'] });
    rewrite(filesOf(child), path.join(rootOf(child), 'mcp-headers.js'), JSON.stringify(path.join(rootOf(w), 'mcp-headers.js')).slice(1, -1));
    assert.ok(textOf(mcpJson(child)).includes(path.join(rootOf(w), 'mcp-headers.js')));
    noAnswer(child);
}));

for (const [label, clients] of [['both apps', BOTH], ['Claude Code only', ['claude']]] as const)
    for (const failing of ['memory', 'serena'])
        test(`an apply that stops at the Local add of ${failing} is finished by the next run: ${label}`, inWorld((w) =>
        {
            install(w, { clients, scope: 'local' });
            const moved = move(w);
            const stopped = fix({ ...moved, env: { ...moved.env, FAKE_CLAUDE_FAIL: `add-json ${failing}` } }, ['--apply', 'all']);
            assert.strictEqual(stopped.code, 1, stopped.text);
            assert.deepStrictEqual(movedIds(moved), ['project-moved'], fix(moved, ['--detect']).text);
            follows(moved, w.project);
            for (const name of NAMES) assert.ok(readRegistration(name, 'local', moved.project, moved.env), name);
        }));

test('a project named as its member is followed as one folder', inWorld((w) =>
{
    // the old project is not below a folder the new one is in: a false old folder above it would be taken as moved
    const old = { ...w, project: path.join(w.dir, 'from', 'project') };
    fs.mkdirSync(path.join(old.project, 'project'), { recursive: true });
    writeJson(path.join(old.project, '.alfred', 'workspace.json'), { role: 'root', children: ['project'], ignoredChildren: [] });
    writeJson(path.join(old.project, 'project', '.alfred', 'workspace.json'), { parent: '..' });
    install(old);
    const member = (of: World) => path.join(of.project, 'project', '.cursor', 'mcp.json');
    assert.ok(fs.existsSync(member(old)));
    fs.mkdirSync(path.join(w.dir, 'to'));
    const moved = { ...w, project: path.join(w.dir, 'to', 'renamed') };
    fs.renameSync(old.project, moved.project);
    const finding = movedFinding(moved);
    assert.strictEqual(finding.name, old.project);
    // the folder above the old project is named by no entry of the project's own
    assert.ok(!`${finding.found} ${finding.note ?? ''}`.includes(`${path.dirname(old.project)},`), finding.found);
    follows(moved, old.project, { extra: [member(moved)] });
}));

test('a Cursor-only project with a refused Cursor file is not told to restart Claude Code', inWorld((w) =>
{
    install(w, { clients: ['cursor'] });
    const moved = move(w);
    const file = cursorFileOf(moved, 'project');
    fs.writeFileSync(file, `// mine\n${fs.readFileSync(file, 'utf8')}`);
    const result = fix(moved, ['--apply', 'all']);
    assert.strictEqual(result.code, 0, result.text);
    assert.match(result.text, /STILL FOUND project-moved/);
    assert.doesNotMatch(result.text, /Restart Claude Code/);
}));

test('two old folders are followed one a run, and no run says it fixed a folder an entry still names', inWorld((w) =>
{
    install(w, { clients: ['claude'] });
    const other = path.join(w.dir, 'other');
    const data = (folder: string) => path.join(folder, '.alfred-tools', 'memory', 'memory.db');
    rewrite([listFile(w), mcpJson(w)], data(w.project), JSON.stringify(data(other)).slice(1, -1));
    const moved = move(w);
    const olds = [w.project, other];
    const named = () => olds.filter((old) => written(moved).some((text) => text.includes(`${old}${path.sep}`)));
    assert.deepStrictEqual(named(), olds);
    for (const left of [1, 0])
    {
        assert.deepStrictEqual(movedIds(moved), ['project-moved'], fix(moved, ['--detect']).text);
        const result = fix(moved, ['--apply', 'all']);
        assert.strictEqual(result.code, 0, result.text);
        assert.strictEqual(named().length, left, result.text);
        const fixed = [...result.text.matchAll(/^fixed +project-moved on (.*)$/gm)].map((match) => match[1] ?? '');
        assert.strictEqual(fixed.length, 1, result.text);
        assert.ok(!named().includes(fixed[0] as string), result.text);
    }
    clean(moved, w.project);
    assert.deepStrictEqual(movedIds(moved), []);
}));
