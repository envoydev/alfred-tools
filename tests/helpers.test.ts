// The scaffolding's own removal: Windows refuses a folder another process still uses, which must not fail a test.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { removeTemp, world } from './helpers.ts';

const failure = (code: string) => Object.assign(new Error(`${code}: fake`), { code });

for (const code of ['EBUSY', 'EPERM'])
{
    test(`removeTemp tries again while the folder is in use (${code})`, () =>
    {
        let calls = 0;
        removeTemp('unused', () => { calls += 1; if (calls < 3) throw failure(code); });
        assert.equal(calls, 3);
    });
}

test('removeTemp throws any other error at once', () =>
{
    let calls = 0;
    assert.throws(() => removeTemp('unused', () => { calls += 1; throw failure('EACCES'); }), { code: 'EACCES' });
    assert.equal(calls, 1);
});

test('removeTemp gives up on a folder that stays busy, with its error', () =>
{
    let calls = 0;
    assert.throws(() => removeTemp('unused', () => { calls += 1; throw failure('EBUSY'); }, 1), { code: 'EBUSY' });
    assert.ok(calls > 1);
});

test('clean() removes a world a child process is still leaving', { skip: process.platform !== 'win32' && 'only Windows refuses a folder in use' }, async () =>
{
    const w = world();
    const child = spawn(process.execPath, ['-e', 'process.stdout.write("in"); setTimeout(() => {}, 700)'], { cwd: w.project, stdio: ['ignore', 'pipe', 'inherit'] });
    const closed = once(child, 'close');
    await once(child.stdout, 'data');
    w.clean();
    assert.equal(fs.existsSync(w.dir), false);
    await closed;
});
