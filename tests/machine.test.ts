// core/machine.ts: the PATH walk that `which` and Cursor's detection share.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findOnPath, realMachine } from '../scripts/core/machine.ts';
import { machineLaunchOf, spawnArgs } from '../scripts/core/cmd-line.ts';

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

// Node 24+ warns (DEP0190) when an args array goes with `shell: true`: the args are joined, not escaped. On Windows
// npm and npx are shims that need the shell, so they run as one escaped command line with no args array.
test('a run of npm or npx on Windows passes one escaped command line and no args array to the shell', () =>
{
    const args = ['config', 'ls', '-l'];
    assert.deepStrictEqual(machineLaunchOf('npm', args, 'win32'), { ...spawnArgs('npm', args, 'win32'), args: [], shell: true });
    assert.deepStrictEqual(machineLaunchOf('npx', ['a&b'], 'win32').args, []);
    assert.deepStrictEqual(machineLaunchOf('git', args, 'win32'), { file: 'git', args, shell: false });
    assert.deepStrictEqual(machineLaunchOf('npm', args, 'darwin'), { file: 'npm', args, shell: false });
});

test('a Windows npm that resolves to a real program, not a shim, gets one caret level, as fetch and the sign-in start give it', () =>
{
    const args = ['audit', '--json'];
    assert.deepStrictEqual(machineLaunchOf('npm', args, 'win32', false), spawnArgs('npm', args, 'win32', false));
    assert.notStrictEqual(machineLaunchOf('npm', args, 'win32', false).file, machineLaunchOf('npm', args, 'win32', true).file);
});

test('a run of npm on Windows raises no DEP0190 warning', { skip: process.platform === 'win32' ? false : 'Windows only: npm needs the shell there' }, async () =>
{
    const warnings: string[] = [];
    const listen = (warning: Error & { code?: string }): void => { warnings.push(String(warning.code)); };
    process.on('warning', listen);
    try
    {
        const result = realMachine().run('npm', ['--version']);
        await new Promise((resolve) => setImmediate(resolve));
        assert.strictEqual(result?.status, 0, String(result?.stderr));
        assert.ok(!warnings.includes('DEP0190'), `warnings: ${warnings.join(', ')}`);
    }
    finally { process.off('warning', listen); }
});
