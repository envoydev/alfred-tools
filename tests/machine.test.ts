// core/machine.ts: the PATH walk that `which` and Cursor's detection share.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findOnPath, realMachine } from '../scripts/core/machine.ts';

test('which takes the first PATH folder holding the command as a file, passes over a folder of its name, and finds no other', () =>
{
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-which-')));
    try
    {
        const [first, second] = [path.join(dir, 'first'), path.join(dir, 'second')];
        fs.mkdirSync(path.join(first, 'tool'), { recursive: true });
        fs.mkdirSync(second);
        fs.writeFileSync(path.join(second, 'tool'), '');
        fs.writeFileSync(path.join(second, 'tool.cmd'), '');
        const machine = realMachine({ env: { Path: [first, second].join(path.delimiter) }, platform: process.platform });
        assert.strictEqual(machine.which('tool'), path.join(second, 'tool'));
        assert.strictEqual(machine.which('other'), null);
        assert.strictEqual(findOnPath(['other', 'tool'], ['.cmd'], { PATH: [first, second].join(path.delimiter) }, process.platform), path.join(second, 'tool.cmd'));
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
