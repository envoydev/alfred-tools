// project-moved and folders that are not the old project: a serena home shared on purpose, memory's data made again, and
// folder names that end in ':', which a list of paths would split.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { cursorFileOf, inWorld } from './cursor-only-helpers.ts';
import { fakeRegistry, run } from './update-helpers.ts';
import type { World } from './types.ts';
import { APPS, dataOf, rootOf, mcpJson, install, move, fix, detected, ids, textOf, snapshot, follows, written } from './moved-project-helpers.ts';

const filesOf = (w: World) => [path.join(rootOf(w), 'mcps.json'), mcpJson(w), cursorFileOf(w, 'project')].filter((file) => fs.existsSync(file));
const movedIds = (w: World) => ids(detected(w).found).filter((id) => id === 'project-moved');

for (const [label, clients] of APPS)
    for (const holds of ['only its root', 'more'] as const)
        test(`a serena home shared on purpose is no moved project, its folder holding ${holds}: ${label}`, inWorld(async (w) =>
        {
            install(w, { clients, servers: ['serena'] });
            const shared = path.join(w.dir, 'elsewhere', 'shared');
            const home = path.join(shared, '.alfred-tools', 'serena');
            fs.mkdirSync(home, { recursive: true });
            fs.writeFileSync(path.join(home, 'serena_config.yml'), 'projects: []\n');
            if (holds === 'more') fs.writeFileSync(path.join(shared, 'notes'), 'mine\n');
            const own = JSON.stringify(path.join(rootOf(w), 'serena')).slice(1, -1);
            for (const file of filesOf(w)) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll(`"SERENA_HOME": "${own}"`, `"SERENA_HOME": ${JSON.stringify(home)}`));
            const notMoved = () => assert.deepStrictEqual(movedIds(w), [], fix(w, ['--detect']).text);
            const applyAll = () => assert.strictEqual(fix(w, ['--apply', 'all']).code, 0);

            notMoved();
            applyAll();
            notMoved();
            const before = written(w);
            applyAll();
            assert.deepStrictEqual(written(w), before);
            const argv = ['--no-refresh', '--data', dataOf(w)];
            const offered = await run(w, ['--check', '--json', ...argv], { registry: fakeRegistry({}) });
            assert.doesNotMatch(offered.text, /project-moved/);
            assert.strictEqual((await run(w, ['--apply', 'all', ...argv], { registry: fakeRegistry({}) })).code, 0);
            assert.deepStrictEqual(written(w), before);
        }));

for (const [label, clients] of APPS)
{
    test(`memory alone, the old folder left empty, is followed: ${label}`, inWorld((w) =>
    {
        install(w, { clients, servers: ['memory'] });
        const moved = move(w);
        fs.mkdirSync(w.project);
        assert.deepStrictEqual(movedIds(moved), ['project-moved'], fix(moved, ['--detect']).text);
        for (const run of [1, 2]) assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0, `run ${run}`);
        assert.deepStrictEqual(fs.readdirSync(w.project), []);
        for (const text of written(moved)) assert.ok(!text.includes(`${w.project}/`), text);
        assert.deepStrictEqual(movedIds(moved), []);
    }));

    test(`memory alone, its data made again in the old folder, is left on purpose: ${label}`, inWorld((w) =>
    {
        install(w, { clients, servers: ['memory'] });
        const moved = move(w);
        const data = path.join(w.project, '.alfred-tools', 'memory');
        fs.mkdirSync(data, { recursive: true });
        fs.writeFileSync(path.join(data, 'memory.db'), 'new\n');
        const state = () => [written(moved), snapshot(w.project)];
        const before = state();
        assert.deepStrictEqual(movedIds(moved), [], fix(moved, ['--detect']).text);
        assert.strictEqual(fix(moved, ['--apply', 'project-moved']).code, 0);
        assert.deepStrictEqual(state(), before);
    }));
}

test('a folder whose name ends in a colon is followed', { skip: process.platform === 'win32' }, inWorld((w) =>
{
    const old = { ...w, project: path.join(w.dir, 'x', 'old:') };
    fs.mkdirSync(old.project, { recursive: true });
    install(old);
    const moved = move(old);
    follows(moved, old.project);
}));

// read as a list, its paths end in a folder that is no folder of this project's: nothing is written for it
test('a folder moved from a name with a colon inside its path is left as it is, with nothing corrupted', { skip: process.platform === 'win32' }, inWorld((w) =>
{
    const old = { ...w, project: path.join(w.dir, 'o:', 'p') };
    fs.mkdirSync(old.project, { recursive: true });
    install(old);
    const moved = { ...w, project: path.join(w.dir, 'n:', 'p') };
    fs.mkdirSync(path.dirname(moved.project));
    fs.renameSync(old.project, moved.project);
    const before = written(moved);
    assert.deepStrictEqual(movedIds(moved), [], fix(moved, ['--detect']).text);
    assert.strictEqual(fix(moved, ['--apply', 'project-moved']).code, 0);
    assert.deepStrictEqual(written(moved), before);
    assert.ok(textOf(mcpJson(moved)).includes(old.project));
}));
