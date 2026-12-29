// project-moved where the project's list is lost and the old folder is gone: Cursor's copies of catalog servers follow the
// project as Claude Code's do, and an entry of the user's that still names the old root keeps the finding alive.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { cursorFileOf, inWorld } from './cursor-only-helpers.ts';
import { readCursor, writeJson } from './helpers.ts';
import type { World } from './types.ts';
import { BOTH, NAMES, rootOf, mcpJson, install, move, fix, detected, ids, movedFinding, snapshot, names, textOf, editJson, withEnv } from './moved-project-helpers.ts';

const IN_CURSOR = [['both apps', BOTH], ['Cursor only', ['cursor']]] as const;
const SERVERS = [['context7', ['context7']], ['memory, context7 and serena', NAMES], ['memory', ['memory']]] as const;
const loseFiles = (w: World) => { for (const file of ['mcps.json', '.mcps-secrets']) fs.rmSync(path.join(rootOf(w), file), { force: true }); };
const LOST = [['the list lost', loseFiles], ['the root lost', (w: World) => fs.rmSync(rootOf(w), { recursive: true })]] as const;
const listFile = (w: World) => path.join(rootOf(w), 'mcps.json');
const cursorServers = (w: World) => readCursor(cursorFileOf(w, 'project')).mcpServers;
const inJson = (text: string) => JSON.stringify(text).slice(1, -1);
const relocated = (text: string, from: string, to: string): unknown => JSON.parse(text.replaceAll(inJson(from), inJson(to)));
const addToCursor = (w: World, name: string, entry: unknown, file = cursorFileOf(w, 'project')) =>
{
    const doc = readCursor(file);
    writeJson(file, { ...doc, mcpServers: { [name]: entry, ...doc.mcpServers } });
};
const applyAll = (w: World): string =>
{
    const { code, text } = fix(w, ['--apply', 'all']);
    assert.strictEqual(code, 0, text);
    return text;
};
// the runs the RECHECK asks for, each checked: 'fixed project-moved' is never said while an entry names the old folder
function settle(w: World, old: string)
{
    for (let run = 1; run <= 4; run++)
    {
        const text = applyAll(w);
        if (/^fixed +project-moved/m.test(text)) for (const file of [mcpJson(w), cursorFileOf(w, 'project')]) assert.ok(!names(textOf(file), old), `run ${run}: ${text}`);
        if (!text.includes('RECHECK')) return;
    }
    assert.fail('the runs ask for a check again each time');
}

for (const [label, clients] of IN_CURSOR)
    for (const [which, servers] of SERVERS)
        for (const [lost, lose] of LOST)
            test(`${which}, ${label}, ${lost}: Cursor's copies follow the project`, inWorld((w) =>
            {
                install(w, { clients, servers: [...servers] });
                editJson(cursorFileOf(w, 'project'), servers[0], withEnv({ MINE: '1' }));
                addToCursor(w, 'mine', { command: 'node', args: ['/elsewhere/server.js'] });
                const moved = move(w);
                lose(moved);
                const expected = relocated(textOf(cursorFileOf(moved, 'project')), w.project, moved.project);
                settle(moved, w.project);
                const now = JSON.parse(textOf(cursorFileOf(moved, 'project'))) as { mcpServers: object };
                assert.deepStrictEqual(now, expected);
                assert.deepStrictEqual(Object.keys(now.mcpServers), Object.keys((expected as typeof now).mcpServers));
                assert.ok(!names(textOf(mcpJson(moved)), w.project));
                assert.ok(!fs.existsSync(w.project));

                const before = snapshot(moved.project);
                const text = applyAll(moved);
                assert.deepStrictEqual(snapshot(moved.project), before, text);
                assert.ok(!ids(detected(moved).found).includes('project-moved'));
            }));

// never by its name: a server of the user's called context7 is the user's
for (const [label, clients] of IN_CURSOR)
    for (const name of ['my-server', 'context7'])
        test(`the user's own server '${name}' in the old root stays as it is and keeps the finding: ${label}`, inWorld((w) =>
        {
            install(w, { clients, servers: ['memory', 'serena'] });
            const mine = { command: 'node', args: [path.join(rootOf(w), 'my-server.js')], env: { MY_TOKEN: ['not', 'printed'].join('-') } };
            addToCursor(w, name, mine);
            const moved = move(w);
            loseFiles(moved);
            for (const run of [1, 2, 3])
            {
                const text = applyAll(moved);
                assert.doesNotMatch(text, /fixed +project-moved/, `run ${run}`);
                assert.ok(!text.includes('not-printed'), text);
                assert.deepStrictEqual(cursorServers(moved)[name], mine);
                const line = movedFinding(moved).blocked ?? '';
                assert.ok(line.includes(name) && line.includes(cursorFileOf(moved, 'project')) && line.includes(w.project), line);
                assert.ok(!fs.existsSync(w.project), text);
            }
            // only the user's entry is left there
            for (const [other, entry] of Object.entries(cursorServers(moved))) if (other !== name) assert.ok(!names(JSON.stringify(entry), w.project), other);
            assert.ok(!names(textOf(mcpJson(moved)), w.project));

            const doc = readCursor(cursorFileOf(moved, 'project'));
            writeJson(cursorFileOf(moved, 'project'), { ...doc, mcpServers: Object.fromEntries(Object.entries(doc.mcpServers).filter(([other]) => other !== name)) });
            settle(moved, w.project);
            assert.ok(!ids(detected(moved).found).some((id) => ['project-moved', 'list-import'].includes(id)), fix(moved, ['--detect']).text);
        }));

test('with the list there, an entry it does not hold stays the user\'s and the run says what it said', inWorld((w) =>
{
    install(w, { servers: ['context7', 'serena'] });
    const bridge = cursorServers(w)['context7'];
    addToCursor(w, 'second', bridge);
    addToCursor(w, 'my-server', { command: 'node', args: [path.join(rootOf(w), 'my-server.js')] });
    const unlisted = [cursorServers(w)['second'], cursorServers(w)['my-server']];
    const moved = move(w);
    const text = applyAll(moved);
    assert.match(text, /fixed +project-moved/);
    assert.match(text, /my-server \(Cursor's .*\) names .* - not re-pointed, yours to change/);
    assert.deepStrictEqual([cursorServers(moved)['second'], cursorServers(moved)['my-server']], unlisted);
    assert.ok(!ids(detected(moved).found).includes('project-moved'));
}));

test('a list that is there and cannot be read is no lost list', inWorld((w) =>
{
    install(w, { clients: ['cursor'] });
    const moved = move(w);
    fs.writeFileSync(listFile(moved), '{ not json');
    const before = snapshot(moved.project);
    applyAll(moved);
    assert.deepStrictEqual(snapshot(moved.project), before);
}));

test('an old folder that is there keeps Cursor\'s unlisted copy as it is, and with the folder deleted it follows', inWorld((w) =>
{
    install(w, { servers: ['context7'] });
    const moved = move(w);
    // the list alone is lost: the key file still says this root is the user's
    fs.writeFileSync(path.join(rootOf(moved), '.mcps-secrets'), '');
    fs.rmSync(listFile(moved));
    fs.mkdirSync(rootOf(w), { recursive: true });
    fs.writeFileSync(path.join(rootOf(w), 'mcp-headers.js'), '// old\n');
    const cursor = textOf(cursorFileOf(moved, 'project'));
    for (const run of [1, 2])
    {
        const text = applyAll(moved);
        assert.doesNotMatch(text, /fixed +project-moved/, `run ${run}`);
        assert.strictEqual(textOf(cursorFileOf(moved, 'project')), cursor);
        assert.ok((movedFinding(moved).blocked ?? '').includes(cursorFileOf(moved, 'project')));
        assert.deepStrictEqual(fs.readdirSync(rootOf(w)), ['mcp-headers.js']);
    }
    fs.rmSync(w.project, { recursive: true });
    settle(moved, w.project);
    assert.ok(!names(textOf(cursorFileOf(moved, 'project')), w.project));
}));

test('a refused Cursor file with the list lost is followed once it can be read', inWorld((w) =>
{
    install(w, { servers: ['context7'] });
    const moved = move(w);
    loseFiles(moved);
    const file = cursorFileOf(moved, 'project');
    const text = textOf(file);
    fs.writeFileSync(file, `// mine\n${text}`);
    for (const _run of [1, 2]) assert.doesNotMatch(applyAll(moved), /fixed +project-moved/);
    fs.writeFileSync(file, text);
    settle(moved, w.project);
    assert.ok(!names(textOf(file), w.project));
}));

for (const [label, clients] of IN_CURSOR)
    test(`a member's Cursor file follows too, and a member's own server is left to the member: ${label}`, inWorld((w) =>
    {
        writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a'], ignoredChildren: [] });
        writeJson(path.join(w.project, 'a', '.alfred', 'workspace.json'), { parent: '..' });
        install(w, { clients, servers: ['context7'] });
        const member = (of: World) => path.join(of.project, 'a', '.cursor', 'mcp.json');
        // the member's own install, with its list in its own root
        writeJson(path.join(w.project, 'a', '.alfred-tools', 'mcps.json'), { version: 1, servers: [], own: [] });
        const own = { command: 'node', args: [path.join(w.project, 'a', '.alfred-tools', 'mcp-bridge.js'), 'https://mcp.context7.com/mcp', 'CONTEXT7_API_KEY', 'Bearer', 'mcp-remote@0.17.2'] };
        addToCursor(w, 'own', own, member(w));
        const moved = move(w);
        loseFiles(moved);
        settle(moved, w.project);
        const servers = readCursor(member(moved)).mcpServers;
        assert.ok(!names(JSON.stringify(servers['context7']), w.project), JSON.stringify(servers));
        assert.deepStrictEqual(servers['own'], own);
    }));

test('the home folder\'s Cursor file is never written by this rule', inWorld((w) =>
{
    install(w, { clients: ['cursor'], servers: ['context7'] });
    const home = { ...w, project: w.home };
    const file = path.join(w.home, '.cursor', 'mcp.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.renameSync(cursorFileOf(w, 'project'), file);
    fs.rmSync(w.project, { recursive: true });
    const before = textOf(file);
    applyAll(home);
    assert.strictEqual(textOf(file), before);
}));

// the workspace root writes its servers into a member's file: the member's run leaves them to the root's
test('fix run first in a member of a moved workspace leaves the root\'s entries to the root', inWorld((w) =>
{
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a'], ignoredChildren: [] });
    writeJson(path.join(w.project, 'a', '.alfred', 'workspace.json'), { parent: '..' });
    install(w, { servers: ['context7', 'memory'] });
    const moved = move(w);
    const member = { ...moved, project: path.join(moved.project, 'a') };
    const file = cursorFileOf(member, 'project');
    const before = textOf(file);
    assert.doesNotMatch(applyAll(member), /fixed +project-moved/);
    assert.strictEqual(textOf(file), before);
    assert.ok((movedFinding(member).blocked ?? '').includes(`if ${moved.project} was moved, run fix there first`), movedFinding(member).blocked);
    settle(moved, w.project);
    assert.deepStrictEqual(JSON.parse(textOf(file)), relocated(before, w.project, moved.project));
    assert.ok(!ids(detected(member).found).includes('project-moved'));
}));

test('a member that lost its own list follows its own copies in a moved workspace', inWorld((w) =>
{
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a'], ignoredChildren: [] });
    writeJson(path.join(w.project, 'a', '.alfred', 'workspace.json'), { parent: '..' });
    const own = { ...w, project: path.join(w.project, 'a') };
    install(own, { clients: ['cursor'], servers: ['context7'] });
    const moved = move(w);
    const member = { ...moved, project: path.join(moved.project, 'a') };
    loseFiles(member);
    settle(member, own.project);
    assert.ok(!names(textOf(cursorFileOf(member, 'project')), w.project));
}));
