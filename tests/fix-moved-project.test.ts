// project-moved (0.13.10): a project folder the user renamed. Every entry that names the old folder is re-pointed at the
// new one, and the old folder is never made again.
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CHOICE } from '../scripts/core/constants.ts';
import { helperArgv } from '../scripts/entries/entry.ts';
import { projectMoves, relocateEntry } from '../scripts/fix/moved-project.ts';
import { cursorFileOf, inWorld, listed, listOf, planReal } from './cursor-only-helpers.ts';
import { ctxFor, gitInit, reg } from './fix-helpers.ts';
import { fakeRegistry, run } from './update-helpers.ts';
import { present, readCursor, readRootsMap, serverOf, writeJson } from './helpers.ts';
import * as cli from '../scripts/core/claude-cli.ts';
import { readRegistration } from '../scripts/core/account.ts';
import type { World } from './types.ts';
import { NAMES, BOTH, APPS, dataOf, rootOf, mcpJson, install, applied, move, fix, detected, ids, movedFinding, textOf, names, clean, snapshot, follows, editJson, withEnv } from './moved-project-helpers.ts';

const spoil = (file: string) => fs.writeFileSync(file, `// mine\n${fs.readFileSync(file, 'utf8')}`);
const unspoil = (file: string) => fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('// mine\n', ''));

function workspaceOf(w: World, members: string[])
{
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: members, ignoredChildren: [] });
    for (const name of members) writeJson(path.join(w.project, name, '.alfred', 'workspace.json'), { parent: '..' });
}
const memberFile = (w: World, name: string) => path.join(w.project, name, '.cursor', 'mcp.json');

for (const [label, clients] of APPS)
{
    test(`a moved project is followed: ${label}, at Project`, inWorld((w) =>
    {
        install(w, { clients });
        const moved = move(w);
        follows(moved, w.project);
        assert.deepStrictEqual(listed(moved).map((server) => server.clients), listed(moved).map(() => [...clients]));
    }));
}

for (const [label, clients] of [['both apps', BOTH], ['Claude Code only', ['claude']]] as const)
    test(`a moved project is followed at Local, and Claude Code has the servers under the new folder: ${label}`, inWorld((w) =>
    {
        install(w, { clients, scope: 'local' });
        const moved = move(w);
        follows(moved, w.project);
        for (const name of NAMES) assert.ok(readRegistration(name, 'local', moved.project, moved.env), name);
    }));

test('at Local, a server the user removed from Claude Code before the move is not added again', inWorld((w) =>
{
    install(w, { scope: 'local' });
    assert.strictEqual(cli.runClaude(['mcp', 'remove', 'memory', '-s', 'local'], { cwd: w.project, env: w.env }).status, 0);
    const moved = move(w);
    assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
    assert.strictEqual(readRegistration('memory', 'local', moved.project, moved.env), undefined);
    assert.ok(readRegistration('serena', 'local', moved.project, moved.env));
    const drift = present(detected(moved).found.find((finding) => finding.id === 'client-drift' && finding.name === 'memory'), 'the drift');
    assert.strictEqual(drift.change, 'missing');
}));

test('a helper deleted from the moved root is written at the new path by the next run', inWorld((w) =>
{
    install(w);
    const moved = move(w);
    const helper = path.join(rootOf(moved), 'mcp-headers.js');
    fs.rmSync(helper);
    assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
    assert.ok(!fs.existsSync(helper) && !fs.existsSync(w.project));
    const missing = present(detected(moved).found.find((finding) => finding.id === 'helper-missing' && finding.path === helper), 'helper-missing at the new path');
    assert.strictEqual(fix(moved, ['--apply', missing.id]).code, 0);
    assert.ok(fs.existsSync(helper) && !fs.existsSync(w.project));
}));

for (const [label, name] of [['a space', 'a new place'], ['a quote', 'it\'s-here']] as const)
    test(`the helper stays one argument where the new folder holds ${label}`, inWorld((w) =>
    {
        install(w, { clients: ['claude'] });
        const moved = move(w, name);
        assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
        const entry = present(readRegistration('context7', 'project', moved.project, moved.env), 'context7');
        assert.ok(helperArgv(entry.headersHelper).includes(path.join(rootOf(moved), 'mcp-headers.js')), entry.headersHelper as string);
    }));

test('an old folder that came back with only the plugin\'s own files counts as moved and is left', inWorld((w) =>
{
    install(w);
    const moved = move(w);
    const back = path.join(w.project, '.alfred-tools');
    writeJson(path.join(back, 'package.json'), { type: 'commonjs' });
    fs.writeFileSync(path.join(back, 'mcp-headers.js'), '// old\n');
    fs.mkdirSync(path.join(back, 'serena'));
    const before = snapshot(w.project);
    assert.deepStrictEqual(ids(detected(moved).found), ['project-moved']);
    const applied_ = fix(moved, ['--apply', 'all']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    assert.match(applied_.text, /is left.*can be deleted|left as it is - you can delete it/);
    assert.deepStrictEqual(snapshot(w.project), before);
    clean(moved, w.project);
    assert.ok(!ids(detected(moved).found).includes('project-moved'));
}));

test('an env path under the old folder but outside its root is relocated too', inWorld((w) =>
{
    install(w, { clients: ['claude'] });
    editJson(mcpJson(w), 'memory', withEnv({ NOTES: path.join(w.project, 'docs', 'notes') }));
    const moved = move(w);
    assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
    assert.strictEqual(serverOf(readCursor(mcpJson(moved)).mcpServers, 'memory').env?.['NOTES'], path.join(moved.project, 'docs', 'notes'));
}));

for (const app of ['claude', 'cursor'] as const)
    for (const answer of ['keep', 'restore'] as const)
        test(`an edit in one app's copy stays there through the move, then drift asks: ${app}, ${answer}`, inWorld((w) =>
        {
            install(w);
            const fileOf = (of: World, which: 'claude' | 'cursor') => (which === 'claude' ? mcpJson(of) : cursorFileOf(of, 'project'));
            // context7 has two forms, memory one
            for (const name of ['memory', 'context7']) editJson(fileOf(w, app), name, withEnv({ MINE: '1' }));
            const moved = move(w);
            assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
            clean(moved, w.project);
            const other = app === 'claude' ? 'cursor' : 'claude';
            for (const name of ['memory', 'context7'])
            {
                assert.strictEqual(serverOf(readCursor(fileOf(moved, app)).mcpServers, name).env?.['MINE'], '1');
                assert.strictEqual(serverOf(readCursor(fileOf(moved, other)).mcpServers, name).env?.['MINE'], undefined);
            }
            const input = ['memory', 'context7'].flatMap((name) => ['--input', `drift:${app}:${name}~project=${answer}`]);
            const answered = fix(moved, ['--apply', 'client-drift', ...input]);
            assert.strictEqual(answered.code, 0, answered.text);
            const mine = answer === 'keep' ? '1' : undefined;
            assert.strictEqual(serverOf(readCursor(fileOf(moved, app)).mcpServers, 'memory').env?.['MINE'], mine, answered.text);
            if (answer === 'keep') assert.strictEqual(serverOf(readCursor(fileOf(moved, other)).mcpServers, 'memory').env?.['MINE'], '1', answered.text);
            clean(moved, w.project);
        }));

test('a plain secret added to .mcp.json of a both-apps server stays in that file alone', inWorld((w) =>
{
    install(w);
    const value = ['v', crypto.randomBytes(12).toString('hex')].join('-');
    editJson(mcpJson(w), 'memory', withEnv({ MY_TOKEN: value }));
    const moved = move(w);
    const first = fix(moved, ['--detect', '--json']).text;
    const applied_ = fix(moved, ['--apply', 'all']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    clean(moved, w.project);
    assert.strictEqual(serverOf(readCursor(mcpJson(moved)).mcpServers, 'memory').env?.['MY_TOKEN'], value);
    for (const text of [first, applied_.text, textOf(listOf(moved, 'project')), textOf(cursorFileOf(moved, 'project')), fix(moved, ['--detect', '--json']).text, fix(moved, ['--questions']).text]) assert.ok(!text.includes(value));
    const questions = JSON.parse(fix(moved, ['--questions']).text) as { drift: { answers: Record<string, string> }[][] };
    assert.deepStrictEqual(Object.values(present(questions.drift[0]?.[0], 'the drift question').answers).sort(), ['leave', 'restore']);
}));

test('a Cursor file with a comment is named and left, the rest is followed, and the finding is never fixed', inWorld((w) =>
{
    install(w);
    const moved = move(w);
    const file = cursorFileOf(moved, 'project');
    spoil(file);
    const kept = fs.readFileSync(file, 'utf8');
    const first = fix(moved, ['--apply', 'all']);
    assert.strictEqual(first.code, 0, first.text);
    assert.ok(first.text.includes(`${file} is not JSON`), first.text);
    assert.match(first.text, /STILL FOUND +project-moved/);
    assert.doesNotMatch(first.text, /fixed +project-moved/);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), kept);
    for (const other of [listOf(moved, 'project'), mcpJson(moved)]) assert.ok(!names(textOf(other), w.project), textOf(other));
    const again = detected(moved);
    const finding = present(again.found.find((candidate) => candidate.id === 'project-moved'), 'the finding');
    assert.ok(finding.blocked?.includes(`${file} is not JSON`), finding.blocked);
    assert.ok(!again.afterMove, 'a blocked finding holds back no other');
    unspoil(file);
    follows(moved, w.project);
}));

test('a moved workspace root leaves each member\'s Cursor file on the new folder', inWorld((w) =>
{
    workspaceOf(w, ['a', 'b']);
    install(w, { clients: ['cursor'] });
    const moved = move(w);
    assert.ok(names(textOf(memberFile(moved, 'a')), w.project), 'the install wrote the member');
    follows(moved, w.project, { extra: [memberFile(moved, 'a'), memberFile(moved, 'b')] });
}));

test('a refused member file is named; the other is clean, and the next run finds and repairs it', inWorld((w) =>
{
    workspaceOf(w, ['a', 'b']);
    install(w, { clients: ['cursor'] });
    const moved = move(w);
    spoil(memberFile(moved, 'a'));
    const first = fix(moved, ['--apply', 'all']);
    assert.ok(first.text.includes(`${memberFile(moved, 'a')} is not JSON`), first.text);
    assert.match(first.text, /STILL FOUND +project-moved/);
    clean(moved, w.project, [memberFile(moved, 'b')]);
    assert.ok(movedFinding(moved).blocked);
    unspoil(memberFile(moved, 'a'));
    follows(moved, w.project, { extra: [memberFile(moved, 'a'), memberFile(moved, 'b')] });
}));

test('at Local, a project inside a git repository that was moved whole has the servers under the new git root', inWorld((w) =>
{
    const repo = { ...w, project: path.join(w.dir, 'repo') };
    gitInit(repo.project);
    const inner = { ...w, project: path.join(repo.project, 'app') };
    fs.mkdirSync(inner.project);
    install(inner, { scope: 'local' });
    const movedRepo = path.join(w.dir, 'moved repo');
    fs.renameSync(repo.project, movedRepo);
    const moved = { ...w, project: path.join(movedRepo, 'app') };
    assert.deepStrictEqual(ids(detected(moved).found), ['project-moved']);
    const applied_ = fix(moved, ['--apply', 'all']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    for (const name of NAMES) assert.ok(readRegistration(name, 'local', moved.project, moved.env), `${name}: ${applied_.text}`);
    assert.ok(!fs.existsSync(repo.project));
    assert.ok(!ids(detected(moved).found).some((id) => id === 'project-moved' || id === 'client-drift'));
}));

test('the user\'s own server and one left on its own are byte-equal and named', inWorld((w) =>
{
    install(w);
    const own = { command: 'node', args: [path.join(w.project, 'mine.js')] };
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', 'mine', JSON.stringify(own), '-s', 'project'], { cwd: w.project, env: w.env }).status, 0);
    applied(w, planReal(w, { existing: { 'mcp:memory~project': CHOICE.own } }));
    const held = [serverOf(readCursor(mcpJson(w)).mcpServers, 'mine'), serverOf(readCursor(mcpJson(w)).mcpServers, 'memory')];
    const moved = move(w);
    const applied_ = fix(moved, ['--apply', 'all']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    assert.deepStrictEqual([serverOf(readCursor(mcpJson(moved)).mcpServers, 'mine'), serverOf(readCursor(mcpJson(moved)).mcpServers, 'memory')], held);
    for (const name of ['mine', 'memory']) assert.match(applied_.text, new RegExp(`note: .*${name}.*yours`));
}));

for (const [label, clients] of [['Cursor only', ['cursor']], ['both apps', BOTH]] as const)
    test(`a named root is followed, and the roots map names the new one: ${label}`, inWorld((w) =>
    {
        const rel = path.join('tools', 'ai');
        install(w, { clients, named: 'tools/ai' });
        const moved = move(w);
        follows(moved, w.project, { rel });
        assert.ok(Object.values(readRootsMap(path.join(dataOf(w), 'roots.json')).projects).includes(rootOf(moved, rel)));
    }));

test('a clone naming a folder that is not there is re-pointed, with a note for the tracked file', inWorld((w) =>
{
    install(w, { clients: ['claude'], servers: ['context7'] });
    const other = path.join(w.dir, 'their-machine');
    const clone = { ...w, project: path.join(w.dir, 'clone') };
    gitInit(clone.project);
    fs.writeFileSync(mcpJson(clone), textOf(mcpJson(w)).replaceAll(w.project.replaceAll('\\', '\\\\'), other.replaceAll('\\', '\\\\')));
    assert.strictEqual(spawnGit(clone.project, ['add', '.mcp.json']), 0);
    assert.deepStrictEqual(ids(detected(clone).found), ['project-moved']);
    const applied_ = fix(clone, ['--apply', 'all']);
    assert.strictEqual(applied_.code, 0, applied_.text);
    assert.ok(applied_.text.includes(`git tracks ${mcpJson(clone)}, so the new paths show there as a change`), applied_.text);
    clean(clone, other);
    assert.ok(!fs.existsSync(other));
    assert.ok(detected(clone).found.some((finding) => finding.id === 'helper-missing' && finding.path === path.join(rootOf(clone), 'mcp-headers.js')));
}));
function spawnGit(cwd: string, args: string[]): number | null { return spawnSync('git', args, { cwd }).status; }

for (const [label, clients] of [['Cursor only', ['cursor']], ['both apps', BOTH]] as const)
    test(`update offers the move, applies it and names the apps whose copies changed: ${label}`, inWorld(async (w) =>
    {
        install(w, { clients });
        const moved = move(w);
        const argv = ['--no-refresh', '--data', dataOf(w)];
        const offered = await run(moved, ['--check', '--json', ...argv], { registry: fakeRegistry({}) });
        const id = `upgrade:project-moved:${w.project}`;
        assert.ok(offered.text.includes(JSON.stringify(id)), offered.text);
        const applied_ = await run(moved, ['--apply', 'all', ...argv], { registry: fakeRegistry({}) });
        assert.strictEqual(applied_.code, 0, applied_.text);
        assert.match(applied_.text, /RECHECK/);
        clean(moved, w.project);
        assert.ok(!fs.existsSync(w.project), applied_.text);
        const restart = present(applied_.text.split('\n').find((line) => line.startsWith('Restart')), applied_.text);
        assert.match(restart, /Cursor/);
        if (clients.length === 1) assert.doesNotMatch(restart, /Claude Code/);
        else assert.match(restart, /Claude Code/);
    }));

test('relocateEntry rewrites a Windows path written in another case or with forward slashes', () =>
{
    const context = ctxFor({ platform: 'win32', project: 'C:\\Work\\New' });
    const machine = { platform: 'win32', project: context.inventory.project, home: context.home };
    const move_ = { from: 'C:\\Work\\Old', to: 'C:\\Work\\New' };
    const entry = { command: 'c:\\work\\old\\run.cmd', args: ['--dir=c:/work/old/x', 'C:\\Work\\Older\\y', 'C:\\Work\\Old'], env: { A: 'C:/Work/Old/.alfred-tools/a' }, headersHelper: 'node c:/work/old/.alfred-tools/mcp-headers.js KEY Bearer' };
    assert.deepStrictEqual(relocateEntry(entry, move_, machine), { command: 'C:\\Work\\New\\run.cmd', args: ['--dir=C:/Work/New/x', 'C:\\Work\\Older\\y', 'C:\\Work\\New'], env: { A: 'C:/Work/New/.alfred-tools/a' }, headersHelper: 'node C:/Work/New/.alfred-tools/mcp-headers.js KEY Bearer' });
});

test('relocateEntry leaves an entry that names the old folder nowhere as it is', () =>
{
    const machine = { platform: 'darwin', project: '/new', home: '/home/dev' };
    const entry = { command: 'node', args: ['/old-other/x'], headersHelper: 'node "/elsewhere/mcp-headers.js" KEY Bearer' };
    assert.deepStrictEqual(relocateEntry(entry, { from: '/old', to: '/new' }, machine), entry);
});

test('a registration that names another project\'s plugin file with nothing else there is a move', () =>
{
    const context = ctxFor({ platform: 'darwin', project: '/proj', registrations: [reg('context7', { type: 'http', url: 'https://mcp.context7.com/mcp', headersHelper: 'node /gone/.alfred-tools/mcp-headers.js CONTEXT7_API_KEY Bearer' }, { route: 'remote' })] });
    assert.deepStrictEqual(projectMoves(context).moved, [{ from: '/gone', to: '/proj', root: '/proj/.alfred-tools' }]);
});
