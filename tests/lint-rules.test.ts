// The lint's command rules (tests/lint-rules.ts): each one fires on a bad line and stays quiet on a good one.
import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import ts from 'typescript';
import { CALL, FIRST_CALL, LOCAL_PATH, NODE_TREE_CALL, OLD_ENTRY_CALL, OLD_NODE, PLUGIN_ROOT_CALL, WRITES, dataCallProblems, isIndex, isManualCommand, localPathProblem } from './lint-rules.ts';

test('PLUGIN_ROOT_CALL flags a call that skips the plugin root', () =>
{
    assert.ok(PLUGIN_ROOT_CALL.test('node dist/plan.mjs --questions x'));
    assert.ok(PLUGIN_ROOT_CALL.test('node ./dist/plan.mjs'));
    assert.ok(PLUGIN_ROOT_CALL.test('node scripts/plan.ts'));
    assert.strictEqual(PLUGIN_ROOT_CALL.test('node "${CLAUDE_PLUGIN_ROOT}/dist/plan.mjs"'), false);
});

test('WRITES flags a pre-approved call that changes an install', () =>
{
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/apply.mjs")'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/fetch.mjs" *)'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/sign-in.mjs" *)'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" --apply)'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" *)'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs")'));
});

test('WRITES passes the read-only flags', () =>
{
    assert.strictEqual(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" --detect)'), false);
    assert.strictEqual(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" --detect *)'), false);
    assert.strictEqual(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --questions --no-refresh)'), false);
    assert.strictEqual(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --questions --no-refresh *)'), false);
    assert.strictEqual(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" --questions *)'), false);
    assert.strictEqual(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/plan.mjs" *)'), false);
});

test('WRITES flags a pre-approved update call that refreshes the marketplaces', () =>
{
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --check)'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --check *)'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --questions)'));
    assert.ok(WRITES.test('Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --questions *)'));
});

test('isManualCommand needs disable-model-invocation: true in the frontmatter', () =>
{
    assert.ok(isManualCommand('---\ndescription: x\ndisable-model-invocation: true\n---\n# body\n'));
    assert.strictEqual(isManualCommand('---\ndescription: x\n---\n# body\n'), false);
    assert.strictEqual(isManualCommand('---\ndisable-model-invocation: false\n---\n'), false);
    assert.strictEqual(isManualCommand('---\ndescription: x\n---\ndisable-model-invocation: true\n'), false);
    assert.strictEqual(isManualCommand('disable-model-invocation: true\n'), false);
});

test('CALL finds the entries that read the roots map and the flag after them', () =>
{
    const found = [...'node "${CLAUDE_PLUGIN_ROOT}/dist/plan.mjs" --questions x'.matchAll(CALL)];
    assert.strictEqual(found.length, 1);
    const [first] = found;
    assert.ok(first);
    assert.strictEqual(first[1], 'plan');
    assert.strictEqual(first[2], '--questions x');
    assert.strictEqual([...'`fix.mjs` --detect'.matchAll(CALL)].length, 0);
    assert.strictEqual([...'node "${CLAUDE_PLUGIN_ROOT}/dist/table.mjs" x.json'.matchAll(CALL)].length, 0);
});

test('OLD_ENTRY_CALL flags a call left on a source entry', () =>
{
    assert.ok(OLD_ENTRY_CALL.test('node "${CLAUDE_PLUGIN_ROOT}/scripts/plan.ts"'));
    assert.ok(OLD_ENTRY_CALL.test('run node scripts/sign-in.ts now'));
    assert.strictEqual(OLD_ENTRY_CALL.test('node "${CLAUDE_PLUGIN_ROOT}/dist/plan.mjs"'), false);
    assert.strictEqual(OLD_ENTRY_CALL.test('`apply.ts` calls it'), false);
});

test('FIRST_CALL is the start of a bundle call', () =>
{
    assert.strictEqual(FIRST_CALL, 'node "${CLAUDE_PLUGIN_ROOT}/dist/');
});

test('NODE_TREE_CALL catches a call of cpSync or rmSync, never the name in prose or another call', () =>
{
    for (const line of ['fs.cpSync(from, to, { recursive: true });', 'rmSync (folder);', 'try { fs.rmSync(file, { force: true }); }'])
        assert.match(line, NODE_TREE_CALL, line);
    for (const line of ['copyTree(from, to);', 'fs.rmdirSync(folder);', '// why cpSync and rmSync are not used', 'removeTree(folder);'])
        assert.doesNotMatch(line, NODE_TREE_CALL, line);
});

test('OLD_NODE names the Node 22.18 floor', () =>
{
    assert.strictEqual(
        OLD_NODE,
        'If a script fails to start with a `SyntaxError`, a `TypeError` that names a missing function, or an error naming a `node:` module, stop and tell the user: alfred-tools needs Node 22.18 or newer - `node --version` shows yours.',
    );
});

test('LOCAL_PATH catches a home folder of any user name on macOS, Linux and Windows, never a placeholder', () =>
{
    for (const text of ['/Users/Alice/x', '/Users/a.b-2/x', '/home/alice/x', 'C:\\Users\\a.b\\x']) assert.match(text, LOCAL_PATH, text);
    for (const text of ['${CLAUDE_PLUGIN_ROOT}/x', 'C:\\Users\\<you>\\x', '/Users/<you>/x', '/home/${USER}/x', '~/x']) assert.doesNotMatch(text, LOCAL_PATH, text);
});

const DATA = '--data "${CLAUDE_PLUGIN_DATA}"';

test('dataCallProblems passes a call that carries the data folder, with or without a read-only flag first', () =>
{
    assert.deepStrictEqual(dataCallProblems(`node "\${CLAUDE_PLUGIN_ROOT}/dist/plan.mjs" ${DATA} --out x`), []);
    assert.deepStrictEqual(dataCallProblems(`node "\${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" --detect ${DATA}`), []);
    assert.deepStrictEqual(dataCallProblems('node "${CLAUDE_PLUGIN_ROOT}/dist/table.mjs" x.json'), []);
    assert.deepStrictEqual(dataCallProblems('no call on this line'), []);
});

test('dataCallProblems names a call without the data folder', () =>
{
    assert.deepStrictEqual(dataCallProblems('node "${CLAUDE_PLUGIN_ROOT}/dist/apply.mjs" --plan x'), [`apply.mjs call without ${DATA}`]);
    assert.deepStrictEqual(dataCallProblems('run `inventory.mjs --json`'), [`inventory.mjs call without ${DATA}`]);
});

test('dataCallProblems names a read-only flag that is not the first argument', () =>
{
    assert.deepStrictEqual(
        dataCallProblems(`node "\${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" ${DATA} --detect`),
        ['fix.mjs call - --detect must be its first argument'],
    );
    assert.deepStrictEqual(
        dataCallProblems('node "${CLAUDE_PLUGIN_ROOT}/dist/update.mjs" --check'),
        [`update.mjs call without ${DATA}`],
    );
});

test('dataCallProblems reports both problems of one call and each call of a line', () =>
{
    assert.deepStrictEqual(
        dataCallProblems('node "${CLAUDE_PLUGIN_ROOT}/dist/plan.mjs" x --questions'),
        [`plan.mjs call without ${DATA}`, 'plan.mjs call - --questions must be its first argument'],
    );
    assert.strictEqual(dataCallProblems('`plan.mjs x` and `apply.mjs y`').length, 2);
});

test('dataCallProblems skips the allowed-tools line', () =>
{
    assert.deepStrictEqual(dataCallProblems('allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/fix.mjs" --detect *)'), []);
});

test('localPathProblem names a shipped file that holds a home folder', () =>
{
    assert.strictEqual(localPathProblem('commands/fix.md', 'see /Users/alice/x'), 'commands/fix.md: absolute local path /Users/alice/');
    assert.strictEqual(localPathProblem('catalog/tools.json', '"/home/bob/x"'), 'catalog/tools.json: absolute local path /home/bob/');
    assert.strictEqual(localPathProblem('README.md', 'C:\\Users\\carol\\x'), 'README.md: absolute local path C:\\Users\\carol\\');
});

test('localPathProblem passes a clean body and a placeholder', () =>
{
    assert.strictEqual(localPathProblem('commands/fix.md', 'see ${CLAUDE_PLUGIN_ROOT}/x and /Users/<you>/x and ~/x'), undefined);
});

test('localPathProblem leaves tests, docs and .claude alone', () =>
{
    for (const folder of ['tests', 'docs', '.claude']) assert.strictEqual(localPathProblem(path.join(folder, 'x.md'), '/Users/alice/x'), undefined, folder);
    assert.ok(localPathProblem(path.join('scripts', 'x.ts'), '/Users/alice/x'));
    assert.ok(localPathProblem('testsx.md', '/Users/alice/x'));
});

const findBinding = (source: string, name: string): ts.Node =>
{
    const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true);
    let found: ts.Node | undefined;
    const visit = (node: ts.Node): void =>
    {
        if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) && ts.isIdentifier(node.name) && node.name.text === name && !found) found = node;
        ts.forEachChild(node, visit);
    };
    visit(file);
    assert.ok(found, `no binding ${name} in ${source}`);
    return found;
};

test('isIndex accepts a for counter and the result of an index lookup', () =>
{
    assert.ok(isIndex(findBinding('for (let i = 0; i < 3; i++) {}', 'i')));
    assert.ok(isIndex(findBinding('const j = list.indexOf(x);', 'j')));
    assert.ok(isIndex(findBinding('const k = list.findLastIndex((x) => x > 1);', 'k')));
    assert.ok(isIndex(findBinding('const i = 1 + list.lastIndexOf(x);', 'i')));
});

test('isIndex accepts the index parameter of an array callback and a parameter typed number', () =>
{
    assert.ok(isIndex(findBinding('list.map((item, i) => item + i);', 'i')));
    assert.ok(isIndex(findBinding('list.forEach(function (item, j) {});', 'j')));
    assert.ok(isIndex(findBinding('list.reduce((sum, item, k) => sum + k, 0);', 'k')));
    assert.ok(isIndex(findBinding('const at = (i: number) => i;', 'i')));
});

test('isIndex accepts the index of list.entries() and refuses a key of Object.entries', () =>
{
    assert.ok(isIndex(findBinding('for (const [i, item] of list.entries()) {}', 'i')));
    assert.strictEqual(isIndex(findBinding('for (const [k, value] of Object.entries(map)) {}', 'k')), false);
    assert.strictEqual(isIndex(findBinding('for (const [item, i] of list.entries()) {}', 'i')), false);
    assert.strictEqual(isIndex(findBinding('for (const [i, item] of list) {}', 'i')), false);
    assert.strictEqual(isIndex(findBinding('for (const [i] in list.entries()) {}', 'i')), false);
});

test('isIndex refuses a name that holds no index', () =>
{
    assert.strictEqual(isIndex(findBinding('const i = 5;', 'i')), false);
    assert.strictEqual(isIndex(findBinding('list.map((i) => i);', 'i')), false);
    assert.strictEqual(isIndex(findBinding('list.reduce((sum, item) => sum, 0);', 'item')), false);
    assert.strictEqual(isIndex(findBinding('function f(j) {}', 'j')), false);
    assert.strictEqual(isIndex(findBinding('list.at((x, k) => k);', 'k')), false);
    assert.strictEqual(isIndex(findBinding('const k = (i: string) => i;', 'i')), false);
    assert.strictEqual(isIndex(ts.createSourceFile('x.ts', 'f();', ts.ScriptTarget.Latest, true)), false);
});
