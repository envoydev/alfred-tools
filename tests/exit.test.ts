// core/exit.ts: the end of an async entry - its command's exit code, or one line and exit 1 when the command rejects.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const SCRIPTS = path.join(import.meta.dirname, '..', 'scripts');
const EXIT_URL = pathToFileURL(path.join(SCRIPTS, 'core', 'exit.ts')).href;
// a spawn that outlives this is a hang: far above the grace, so a loaded machine does not trip it
const HANG_MS = 60000;

// `body` run in a Node of its own, with exitWhenSettled imported
const run = (body: string) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { exitWhenSettled } from ${JSON.stringify(EXIT_URL)}; ${body}`], { encoding: 'utf8', timeout: HANG_MS });

test('a command that rejects ends on one line naming the script and exit 1, not an unhandled-rejection trace', () =>
{
    const rejected = run("exitWhenSettled(Promise.reject(new Error('the registry did not answer')), 'update');");
    assert.deepStrictEqual([rejected.status, rejected.stderr], [1, 'update: the registry did not answer\n']);
    const settled = run("exitWhenSettled(Promise.resolve(3), 'update');");
    assert.deepStrictEqual([settled.status, settled.stderr], [3, '']);
});

test('work still pending when the command settles finishes before the end, which keeps the exit code', () =>
{
    const pending = "setTimeout(() => console.log('pending work done'), 100);";
    const settled = run(`${pending} exitWhenSettled(Promise.resolve(3), 'update');`);
    assert.deepStrictEqual([settled.status, settled.stdout], [3, 'pending work done\n']);
    const rejected = run(`${pending} exitWhenSettled(Promise.reject(new Error('no answer')), 'update');`);
    assert.deepStrictEqual([rejected.status, rejected.stdout, rejected.stderr], [1, 'pending work done\n', 'update: no answer\n']);
});

test('a handle that never closes does not hang the entry: it ends with the command\'s code', () =>
{
    const held = run("setInterval(() => {}, 1000); exitWhenSettled(Promise.resolve(3), 'update');");
    assert.deepStrictEqual([held.status, held.signal, held.stderr], [3, null, '']);
});

test('each async entry ends through exitWhenSettled, named for its script', () =>
{
    for (const [entry, command] of [['fetch', 'runFetchCommand'], ['refresh-pins', 'runRefreshPinsCommand'], ['sign-in', 'runSignInCommand'], ['update', 'runUpdateCommand']])
        assert.ok(fs.readFileSync(path.join(SCRIPTS, `${entry}.ts`), 'utf8').includes(`exitWhenSettled(${command}(process.argv.slice(2)), '${entry}');`), String(entry));
});
