import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnArgs } from '../scripts/core/cmd-line.ts';
import { cliLaunch, runCli } from './matrix/matrix-helpers.ts';

const ARGS = ['mcp', 'list'];

test('cliLaunch quotes a Windows .cmd path that holds a space or a & and escapes its arguments for the shim\'s second read', () =>
{
    const file = 'C:\\Tools\\a&b dir\\cursor-agent.cmd';
    assert.deepStrictEqual(cliLaunch(file, ARGS, 'win32'), spawnArgs(`"${file}"`, ARGS, 'win32', true));
    assert.ok(cliLaunch(file, ARGS, 'win32').file.startsWith(`"${file}" `), 'the path is one quoted name');
});

test('cliLaunch gives a real Windows .exe one caret level, not the shim\'s two', () =>
{
    const file = 'C:\\Tools\\cursor-agent.exe';
    assert.deepStrictEqual(cliLaunch(file, ARGS, 'win32'), spawnArgs(`"${file}"`, ARGS, 'win32', false));
    assert.notDeepStrictEqual(cliLaunch(file, ARGS, 'win32'), spawnArgs(`"${file}"`, ARGS, 'win32', true));
});

test('cliLaunch runs the plain array with no shell off Windows', () =>
{
    assert.deepStrictEqual(cliLaunch('/opt/cursor-agent', ARGS, 'darwin'), { file: '/opt/cursor-agent', args: ARGS, shell: false });
});

// A CLI that hangs after it started a process of its own: the timeout must end both, through the shell on Windows too
test('runCli stops a CLI that hangs and the process it started, and passes its arguments through a path with a space and a &', async () =>
{
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-cli-')));
    try
    {
        const folder = path.join(dir, 'a&b dir');
        fs.mkdirSync(folder);
        const pidFile = path.join(folder, 'child.pid');
        const hang = path.join(folder, 'hang.cjs');
        fs.writeFileSync(hang, 'require(\'node:fs\').writeFileSync(process.argv[2], String(process.pid)); setInterval(() => {}, 1000);\n');
        const file = path.join(folder, process.platform === 'win32' ? 'cli.cmd' : 'cli');
        fs.writeFileSync(file, process.platform === 'win32'
            ? `@echo off\r\necho args: %*\r\n"${process.execPath}" "%~dp0hang.cjs" "%~dp0child.pid"\r\n`
            : `#!/bin/sh\necho "args: $*"\n"${process.execPath}" "$(dirname "$0")/hang.cjs" "$(dirname "$0")/child.pid"\n`, { mode: 0o755 });

        const r = await runCli(cliLaunch(file, ARGS), { cwd: dir, env: process.env, timeoutMs: 5000 });

        assert.ok(r.timedOut, `the CLI hung until the timeout: ${r.out}`);
        assert.match(r.out, /args: "?mcp"? "?list"?/, 'the arguments reached the CLI');
        const pid = Number(fs.readFileSync(pidFile, 'utf8'));
        let alive = true;
        for (let i = 0; i < 40 && alive; i++)
        {
            try { process.kill(pid, 0); await new Promise((done) => setTimeout(done, 50)); }
            catch { alive = false; }
        }
        assert.ok(!alive, `the process the CLI started (pid ${pid}) is gone`);
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
