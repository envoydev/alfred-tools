// project-moved where no list says which files a re-pointed Cursor copy runs: the absent ones are written with the move.
// And what an entry that cannot be re-pointed leaves: a line on every run.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { cursorFileOf, inWorld } from './cursor-only-helpers.ts';
import { readCursor, serverOf, writeJson } from './helpers.ts';
import type { World } from './types.ts';
import { BOTH, rootOf, mcpJson, install, move, fix, detected, ids, movedFinding, snapshot, names, textOf } from './moved-project-helpers.ts';

const IN_CURSOR = [['both apps', BOTH], ['Cursor only', ['cursor']]] as const;
const loseFiles = (w: World, rel = '.alfred-tools') => { for (const file of ['mcps.json', '.mcps-secrets']) fs.rmSync(path.join(rootOf(w, rel), file), { force: true }); };
const loseRoot = (w: World, rel = '.alfred-tools') => fs.rmSync(rootOf(w, rel), { recursive: true });
const applyAll = (w: World): string =>
{
    const { code, text } = fix(w, ['--apply', 'all']);
    assert.strictEqual(code, 0, text);
    return text;
};
function settle(w: World): void
{
    for (let run = 1; run <= 4; run++) if (!applyAll(w).includes('RECHECK')) return;
    assert.fail('the runs ask for a check again each time');
}

// every file Cursor's copy of `name` runs is there, and serena's home keeps its projects in the new folder
function runs(w: World, name: 'context7' | 'serena', old: string, rel = '.alfred-tools'): void
{
    const root = rootOf(w, rel);
    const entry = serverOf(readCursor(cursorFileOf(w, 'project')).mcpServers, name);
    assert.ok(!names(JSON.stringify(entry), old), JSON.stringify(entry));
    const needed = name === 'context7' ? ['mcp-bridge.js', 'mcp-headers.js'] : [path.join('serena', 'serena-context.yml'), path.join('serena', 'serena_config.yml')];
    for (const file of needed) assert.ok(fs.existsSync(path.join(root, file)), `${file} is missing: ${fix(w, ['--detect']).text}`);
    if (name === 'serena') assert.ok(!names(textOf(path.join(root, 'serena', 'serena_config.yml')), old), textOf(path.join(root, 'serena', 'serena_config.yml')));
    if (path.basename(root) !== '.alfred') assert.ok(fs.existsSync(path.join(root, '.gitignore')), 'no .gitignore');
}
function writesNothingMore(w: World, old: string): void
{
    const before = snapshot(w.project);
    const text = applyAll(w);
    assert.deepStrictEqual(snapshot(w.project), before, text);
    assert.ok(!fs.existsSync(old), text);
}

for (const [label, clients] of IN_CURSOR)
    for (const name of ['context7', 'serena'] as const)
        test(`${name}, ${label}, the root and the list lost: the files Cursor's copy runs are written`, inWorld((w) =>
        {
            install(w, { clients, servers: [name] });
            const moved = move(w);
            loseRoot(moved);
            settle(moved);
            runs(moved, name, w.project);
            writesNothingMore(moved, w.project);
        }));

for (const name of ['context7', 'serena'] as const)
    test(`${name}, both apps, the list there and Cursor's file of it absent: it is written`, inWorld((w) =>
    {
        install(w, { servers: [name] });
        const moved = move(w);
        fs.rmSync(path.join(rootOf(moved), name === 'context7' ? 'mcp-bridge.js' : path.join('serena', 'serena-context.yml')));
        settle(moved);
        runs(moved, name, w.project);
        writesNothingMore(moved, w.project);
    }));

test('a lost .alfred root is made again where the entry names it', inWorld((w) =>
{
    install(w, { servers: ['context7'], named: '.alfred' });
    const moved = move(w);
    loseRoot(moved, '.alfred');
    settle(moved);
    runs(moved, 'context7', w.project, '.alfred');
    assert.ok(!fs.existsSync(rootOf(moved)), 'a second root was made');
    writesNothingMore(moved, w.project);
}));

for (const [label, clients] of IN_CURSOR)
    test(`a stop at the Cursor write is finished by the next run: ${label}`, inWorld((w) =>
    {
        install(w, { clients, servers: ['context7'] });
        const moved = move(w);
        loseRoot(moved);
        const file = cursorFileOf(moved, 'project');
        const before = textOf(file);
        // a folder where the writer puts its temporary file
        const inTheWay = `${file}.${process.pid}.tmp`;
        fs.mkdirSync(path.join(inTheWay, 'x'), { recursive: true });
        const stopped = fix(moved, ['--apply', 'all']);
        assert.strictEqual(stopped.code, 1, stopped.text);
        assert.strictEqual(textOf(file), before);
        fs.rmSync(inTheWay, { recursive: true });
        settle(moved);
        runs(moved, 'context7', w.project);
        writesNothingMore(moved, w.project);
    }));

// a user's entry whose only old path sits inside a list value
for (const [label, clients] of IN_CURSOR)
    test(`a user's list value in the old root keeps its line: ${label}`, inWorld((w) =>
    {
        install(w, { clients, servers: ['context7'] });
        const mine = { command: 'node', args: ['/elsewhere/server.js'], env: { PATH: [path.join(rootOf(w), 'bin'), path.join(path.parse(w.dir).root, 'usr', 'bin')].join(path.delimiter) } };
        const file = cursorFileOf(w, 'project');
        writeJson(file, { ...readCursor(file), mcpServers: { ...readCursor(file).mcpServers, mine } });
        const moved = move(w);
        loseFiles(moved);
        for (const run of [1, 2, 3])
        {
            const text = applyAll(moved);
            assert.doesNotMatch(text, /fixed +project-moved/, `run ${run}`);
            assert.deepStrictEqual(readCursor(cursorFileOf(moved, 'project')).mcpServers['mine'], mine);
            const line = movedFinding(moved).blocked ?? '';
            assert.ok(line.includes('mine') && line.includes(w.project), `run ${run}: ${fix(moved, ['--detect']).text}`);
        }
        assert.ok(!names(textOf(mcpJson(moved)), w.project));
    }));

for (const [which, keep] of [['only its root, no key file here', false], ['src/ beside its root, the key file here', true]] as const)
    test(`Cursor only, the list lost, the old folder there again with ${which}: the unclear line, nothing written`, inWorld((w) =>
    {
        install(w, { clients: ['cursor'], servers: ['context7'] });
        const moved = move(w);
        loseFiles(moved);
        if (keep) fs.writeFileSync(path.join(rootOf(moved), '.mcps-secrets'), '');
        fs.mkdirSync(rootOf(w), { recursive: true });
        fs.writeFileSync(path.join(rootOf(w), 'mcp-headers.js'), '// old\n');
        if (keep) fs.mkdirSync(path.join(w.project, 'src'));
        const before = [snapshot(moved.project), snapshot(w.project)];
        for (const run of [1, 2])
        {
            const text = applyAll(moved);
            assert.doesNotMatch(text, /fixed |No known problem/, `run ${run}`);
            assert.deepStrictEqual([snapshot(moved.project), snapshot(w.project)], before, text);
            assert.match(movedFinding(moved).blocked ?? '', /which is not this project - if you moved the project here, take what is left out of/);
            assert.ok((movedFinding(moved).blocked ?? '').startsWith('context7 names'), movedFinding(moved).blocked);
        }
        fs.rmSync(w.project, { recursive: true });
        settle(moved);
        runs(moved, 'context7', w.project);
        assert.ok(!ids(detected(moved).found).includes('project-moved'));
    }));
