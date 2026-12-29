// project-moved where this project's own root lost its list and its key file, or is gone: the old folder that is there may
// be another project's, so it is held and nothing is written in it.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { inWorld } from './cursor-only-helpers.ts';
import type { World } from './types.ts';
import { APPS, NAMES, rootOf, mcpJson, install, move, moveDown, fix, detected, ids, movedFinding, snapshot, written, names, textOf } from './moved-project-helpers.ts';

const LISTED_IN_CLAUDE = APPS.filter(([label]) => label !== 'Cursor only');
const SERVERS = [['context7', ['context7']], ['memory, context7 and serena', NAMES], ['serena', ['serena']]] as const;
const LOST = [
    ['without its list and key file', (w: World) => { for (const file of ['mcps.json', '.mcps-secrets']) fs.rmSync(path.join(rootOf(w), file), { force: true }); }],
    ['gone', (w: World) => fs.rmSync(rootOf(w), { recursive: true })],
] as const;
const LEFT = [
    ['keeps src/', (old: string) => { fs.mkdirSync(path.join(old, 'src'), { recursive: true }); fs.writeFileSync(path.join(old, 'src', 'a'), 'a\n'); }],
    ['holds only its root', (old: string) => fs.mkdirSync(path.join(old, '.alfred-tools'), { recursive: true })],
] as const;
// the folders too: an empty one made there is a write
const stateOf = (folder: string) => [fs.readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort(), snapshot(folder)];
const movedIds = (w: World) => ids(detected(w).found).filter((id) => id === 'project-moved');

for (const [label, clients] of LISTED_IN_CLAUDE)
    for (const [which, servers] of SERVERS)
        for (const [lost, lose] of LOST)
            for (const [left, leave] of LEFT)
                test(`${which}, ${label}: the own root ${lost}, an old folder that ${left} is held and not written in`, inWorld((w) =>
                {
                    install(w, { clients, servers: [...servers] });
                    const moved = move(w);
                    lose(moved);
                    leave(w.project);
                    const before = stateOf(w.project);
                    const paths = written(moved);
                    for (const run of [1, 2])
                    {
                        const { code, text } = fix(moved, ['--apply', 'all']);
                        assert.strictEqual(code, 0, text);
                        assert.deepStrictEqual(text.split('\n').filter((line) => line.startsWith('fixed') && line.includes(w.project)), [], `run ${run}`);
                        assert.deepStrictEqual(stateOf(w.project), before, `run ${run}: ${text}`);
                        assert.deepStrictEqual(written(moved), paths, `run ${run}: ${text}`);
                    }
                    assert.match(movedFinding(moved).blocked ?? '', /which is not this project - if you moved the project here/);

                    // what the line says to do: with the old folder deleted, the project is followed
                    fs.rmSync(w.project, { recursive: true });
                    assert.strictEqual(movedFinding(moved).blocked, undefined);
                    const { code, text } = fix(moved, ['--apply', 'all']);
                    assert.strictEqual(code, 0, text);
                    assert.ok(!fs.existsSync(w.project), text);
                    assert.ok(!names(textOf(mcpJson(moved)), w.project), text);
                    assert.deepStrictEqual(movedIds(moved), []);
                }));

const [, loseFiles] = LOST[0];
const [, leaveRoot] = LEFT[1];

for (const [label, clients] of LISTED_IN_CLAUDE)
{
    // no plugin file is named, so with the old folder gone only this project's list says it moved
    test(`memory alone, ${label}: the line says that fix runs twice, and the second run follows the project`, inWorld((w) =>
    {
        install(w, { clients, servers: ['memory'] });
        const moved = move(w);
        loseFiles(moved);
        leaveRoot(w.project);
        const before = stateOf(w.project);
        assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0);
        assert.deepStrictEqual(stateOf(w.project), before);
        assert.match(movedFinding(moved).blocked ?? '', /then run fix again, and once more after it writes this project's list$/);

        fs.rmSync(w.project, { recursive: true });
        for (const run of [1, 2]) assert.strictEqual(fix(moved, ['--apply', 'all']).code, 0, `run ${run}`);
        assert.ok(!names(textOf(mcpJson(moved)), w.project));
        assert.ok(!fs.existsSync(w.project));
    }));

    test(`a folder below a project that was never set up is no moved project: ${label}`, inWorld((w) =>
    {
        install(w, { clients });
        const moved = moveDown(w);
        loseFiles(moved);
        assert.deepStrictEqual(movedIds(moved), [], fix(moved, ['--detect']).text);
    }));

    test(`a serena home shared on purpose, with no list here, is no moved project: ${label}`, inWorld((w) =>
    {
        install(w, { clients, servers: ['serena'] });
        const home = path.join(w.dir, 'elsewhere', 'shared', '.alfred-tools', 'serena');
        fs.mkdirSync(home, { recursive: true });
        fs.writeFileSync(path.join(home, 'serena_config.yml'), 'projects: []\n');
        const inJson = (folder: string) => JSON.stringify(folder).slice(1, -1);
        fs.writeFileSync(mcpJson(w), textOf(mcpJson(w)).replaceAll(inJson(path.join(rootOf(w), 'serena')), inJson(home)));
        assert.ok(textOf(mcpJson(w)).includes(inJson(home)));
        loseFiles(w);
        assert.deepStrictEqual(movedIds(w), [], fix(w, ['--detect']).text);
    }));
}
