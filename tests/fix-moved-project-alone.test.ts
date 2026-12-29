// project-moved with one server at a time, so no other server's plugin file says the folder moved for it: serena's is in
// its own folder under the root. Each case checks the old folder after each run.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { readRegistration } from '../scripts/core/account.ts';
import { cursorFileOf, inWorld } from './cursor-only-helpers.ts';
import { gitInit } from './fix-helpers.ts';
import { fakeRegistry, run } from './update-helpers.ts';
import { writeJson } from './helpers.ts';
import type { World } from './types.ts';
import { APPS, BOTH, dataOf, mcpJson, textOf, clean, install, move, moveDown, fix, detected, ids, movedFinding, snapshot, follows, written } from './moved-project-helpers.ts';

const ALONE = [['memory and serena', ['memory', 'serena']], ['memory', ['memory']], ['context7', ['context7']], ['serena', ['serena']]] as const;
// memory alone runs no file of the plugin's: a clone's folder and an old folder that holds more say nothing by it
const runsPluginFile = (servers: readonly string[]) => servers.some((name) => name !== 'memory');
const movedIds = (w: World) => ids(detected(w).found).filter((id) => id === 'project-moved');
const applyAll = (w: World) =>
{
    const result = fix(w, ['--apply', 'all']);
    assert.strictEqual(result.code, 0, result.text);
    return result.text;
};
const nothingChanges = (w: World) =>
{
    const before = written(w);
    assert.deepStrictEqual(movedIds(w), [], fix(w, ['--detect']).text);
    assert.strictEqual(fix(w, ['--apply', 'project-moved']).code, 0);
    assert.deepStrictEqual(written(w), before);
};

for (const [alone, servers] of ALONE)
    for (const [label, clients] of APPS)
    {
        const setUp = { clients, servers: [...servers] };

        test(`${alone}, ${label}: a moved project is followed`, inWorld((w) =>
        {
            install(w, setUp);
            const moved = move(w);
            follows(moved, w.project);
        }));

        test(`${alone}, ${label}: a project moved into a folder of its old one`, inWorld((w) =>
        {
            install(w, setUp);
            const moved = moveDown(w);
            const oldRoot = path.join(w.project, '.alfred-tools');
            assert.strictEqual(movedFinding(moved).blocked, undefined);
            for (const run of [1, 2])
            {
                const text = applyAll(moved);
                assert.ok(!fs.existsSync(oldRoot), `run ${run}: ${text}`);
            }
            for (const text of written(moved)) assert.ok(!text.includes(`${oldRoot}/`), text);
            assert.deepStrictEqual(movedIds(moved), []);
        }));

        test(`${alone}, ${label}: an old folder that came back with one plugin file`, inWorld((w) =>
        {
            install(w, setUp);
            const moved = move(w);
            // serena's context file in its own folder, else a copied file in the root
            const file = servers.some((name) => name === 'serena') ? path.join('serena', 'serena-context.yml') : clients.length === 1 && clients[0] === 'cursor' ? 'mcp-bridge.js' : 'mcp-headers.js';
            fs.mkdirSync(path.dirname(path.join(w.project, '.alfred-tools', file)), { recursive: true });
            fs.writeFileSync(path.join(w.project, '.alfred-tools', file), '# old\n');
            const before = snapshot(w.project);
            const finding = movedFinding(moved);
            assert.strictEqual(finding.blocked, undefined);
            assert.match(finding.note ?? '', /left as it is - you can delete it/);
            for (const run of [1, 2])
            {
                const text = applyAll(moved);
                assert.deepStrictEqual(snapshot(w.project), before, `run ${run}: ${text}`);
            }
            assert.deepStrictEqual(movedIds(moved), []);
        }));

        test(`${alone}, ${label}: an old folder that keeps src/`, inWorld((w) =>
        {
            install(w, setUp);
            const moved = move(w);
            fs.mkdirSync(path.join(w.project, 'src'), { recursive: true });
            fs.writeFileSync(path.join(w.project, 'src', 'a'), 'a\n');
            if (!runsPluginFile(servers)) return nothingChanges(moved);
            const before = snapshot(w.project);
            assert.match(movedFinding(moved).blocked ?? '', /which is not this project/);
            const paths = written(moved);
            const text = applyAll(moved);
            assert.deepStrictEqual(snapshot(w.project), before, text);
            assert.deepStrictEqual(written(moved), paths, text);
        }));
    }

// the other moved-project cases that install all three, each with one server
for (const name of ['memory', 'context7', 'serena'] as const)
{
    const servers = [name];
    const gone = (w: World, moved: World, extra: string[] = [], rel?: string) =>
    {
        follows(moved, w.project, { extra, ...(rel ? { rel } : {}) });
        assert.ok(!fs.existsSync(w.project));
    };

    for (const [label, clients] of [['both apps', BOTH], ['Claude Code only', ['claude']]] as const)
        test(`${name} alone, ${label}: followed at Local`, inWorld((w) =>
        {
            install(w, { clients, servers, scope: 'local' });
            const moved = move(w);
            gone(w, moved);
            assert.ok(readRegistration(name, 'local', moved.project, moved.env));
        }));

    test(`${name} alone: a named root is followed`, inWorld((w) =>
    {
        const rel = path.join('tools', 'ai');
        install(w, { servers, named: 'tools/ai' });
        gone(w, move(w), [], rel);
    }));

    test(`${name} alone: a project inside a git repository that was moved whole`, inWorld((w) =>
    {
        const repo = path.join(w.dir, 'repo');
        gitInit(repo);
        const inner = { ...w, project: path.join(repo, 'app') };
        fs.mkdirSync(inner.project);
        install(inner, { servers, scope: 'local' });
        fs.renameSync(repo, path.join(w.dir, 'moved repo'));
        const moved = { ...w, project: path.join(w.dir, 'moved repo', 'app') };
        applyAll(moved);
        assert.ok(readRegistration(name, 'local', moved.project, moved.env));
        assert.ok(!fs.existsSync(repo));
        assert.deepStrictEqual(movedIds(moved), []);
    }));

    test(`${name} alone: a member's Cursor file follows the workspace root`, inWorld((w) =>
    {
        writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a'], ignoredChildren: [] });
        writeJson(path.join(w.project, 'a', '.alfred', 'workspace.json'), { parent: '..' });
        install(w, { servers, clients: ['cursor'] });
        const moved = move(w);
        gone(w, moved, [path.join(moved.project, 'a', '.cursor', 'mcp.json')]);
    }));

    test(`${name} alone: a copy is left as it is`, inWorld((w) =>
    {
        install(w, { servers });
        const copy = { ...w, project: path.join(w.dir, 'copy') };
        fs.cpSync(w.project, copy.project, { recursive: true });
        nothingChanges(copy);
    }));

    // a clone holds no list: only a plugin file named in it says the folder is another machine's
    test(`${name} alone: a clone naming a folder that is not there`, inWorld((w) =>
    {
        install(w, { servers, clients: ['claude'] });
        const other = path.join(w.dir, 'their-machine');
        const clone = { ...w, project: path.join(w.dir, 'clone') };
        fs.mkdirSync(clone.project);
        const file = path.join(clone.project, '.mcp.json');
        fs.writeFileSync(file, textOf(mcpJson(w)).replaceAll(w.project.replaceAll('\\', '\\\\'), other.replaceAll('\\', '\\\\')));
        if (!runsPluginFile(servers)) return assert.deepStrictEqual(movedIds(clone), []);
        applyAll(clone);
        assert.ok(!textOf(file).includes(`${other}/`) && !fs.existsSync(other), textOf(file));
    }));

    test(`${name} alone: update offers the move and applies it`, inWorld(async (w) =>
    {
        install(w, { servers });
        const moved = move(w);
        const argv = ['--no-refresh', '--data', dataOf(w)];
        const offered = await run(moved, ['--check', '--json', ...argv], { registry: fakeRegistry({}) });
        assert.ok(offered.text.includes(JSON.stringify(`upgrade:project-moved:${w.project}`)), offered.text);
        const applied = await run(moved, ['--apply', 'all', ...argv], { registry: fakeRegistry({}) });
        assert.strictEqual(applied.code, 0, applied.text);
        clean(moved, w.project);
        assert.ok(!fs.existsSync(w.project), applied.text);
    }));
}

test('serena\'s folder with a file of its own beside the context file is named, not called deletable', inWorld((w) =>
{
    install(w, { servers: ['memory', 'serena'] });
    const moved = move(w);
    const serena = path.join(w.project, '.alfred-tools', 'serena');
    fs.mkdirSync(serena, { recursive: true });
    fs.writeFileSync(path.join(serena, 'serena-context.yml'), '# old\n');
    fs.writeFileSync(path.join(serena, 'serena_config.yml'), 'projects: []\n');
    const note = movedFinding(moved).note ?? '';
    assert.ok(note.includes(`it holds ${path.join('.alfred-tools', 'serena', 'serena_config.yml')}, which may be newer`), note);
}));

// a stop at the last Local add, after the others are in: the whole list still names the old folder
for (const [last, servers] of [['serena', ['memory', 'context7', 'serena']], ['playwright-chrome', ['context7', 'memory', 'playwright-chrome']]] as const)
    for (const old of ['gone', 'there'] as const)
        test(`an apply that stops at the last Local add (${last}) is finished by the next run, the old folder ${old}`, inWorld((w) =>
        {
            install(w, { clients: ['claude'], scope: 'local', servers: [...servers] });
            const moved = move(w);
            // there: the folder holds only a plugin file, which is how it is still told apart after the stop
            if (old === 'there')
            {
                fs.mkdirSync(path.join(w.project, '.alfred-tools'), { recursive: true });
                fs.writeFileSync(path.join(w.project, '.alfred-tools', 'mcp-headers.js'), '// old\n');
            }
            const before = old === 'there' ? snapshot(w.project) : null;
            const unchanged = () => (before ? assert.deepStrictEqual(snapshot(w.project), before) : assert.ok(!fs.existsSync(w.project)));
            const stopped = fix({ ...moved, env: { ...moved.env, FAKE_CLAUDE_FAIL: `add-json ${last}` } }, ['--apply', 'all']);
            assert.strictEqual(stopped.code, 1, stopped.text);
            unchanged();
            assert.deepStrictEqual(movedIds(moved), ['project-moved'], fix(moved, ['--detect']).text);
            applyAll(moved);
            unchanged();
            for (const text of written(moved)) assert.ok(!text.includes(`${w.project}/`), text);
            const left = ids(detected(moved).found).filter((id) => ['project-moved', 'client-drift', 'list-import'].includes(id));
            assert.deepStrictEqual(left, [], fix(moved, ['--detect']).text);
        }));

test('a member\'s refused file keeps naming the old project, not the folder above it', inWorld((w) =>
{
    const old = { ...w, project: path.join(w.dir, 'from', 'project') };
    fs.mkdirSync(path.join(old.project, 'project'), { recursive: true });
    writeJson(path.join(old.project, '.alfred', 'workspace.json'), { role: 'root', children: ['project'], ignoredChildren: [] });
    writeJson(path.join(old.project, 'project', '.alfred', 'workspace.json'), { parent: '..' });
    install(old);
    fs.writeFileSync(path.join(w.dir, 'from', 'unrelated'), 'mine\n');
    fs.mkdirSync(path.join(w.dir, 'to'));
    const moved = { ...w, project: path.join(w.dir, 'to', 'renamed') };
    fs.renameSync(old.project, moved.project);
    const member = path.join(moved.project, 'project', '.cursor', 'mcp.json');
    fs.writeFileSync(member, `// mine\n${fs.readFileSync(member, 'utf8')}`);

    assert.match(applyAll(moved), /STILL FOUND project-moved/);
    const blocked = movedFinding(moved);
    assert.strictEqual(blocked.name, old.project);
    assert.ok(blocked.blocked?.includes(member), blocked.blocked);
    assert.ok(blocked.blocked?.endsWith(`it names ${old.project}`), blocked.blocked);
    fs.writeFileSync(member, fs.readFileSync(member, 'utf8').replace('// mine\n', ''));
    applyAll(moved);
    assert.ok(!fs.readFileSync(member, 'utf8').includes(`${old.project}/`));
    assert.deepStrictEqual(movedIds(moved), []);
    assert.ok(fs.existsSync(cursorFileOf(moved, 'project')));
}));
