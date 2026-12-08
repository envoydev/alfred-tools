// tests/validate-plugin.ts outside a git checkout: it cannot list the files an install receives, so it says so and
// exits 2 before it copies or validates anything.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { world } from './helpers.ts';

test('validate-plugin exits 2 with one line when its folder is no git repository', () => {
    const w = world();
    try
    {
        const copy = path.join(w.dir, 'plugin');
        fs.mkdirSync(path.join(copy, 'tests'), { recursive: true });
        fs.copyFileSync(path.join(import.meta.dirname, 'validate-plugin.ts'), path.join(copy, 'tests', 'validate-plugin.ts'));
        fs.symlinkSync(path.join(import.meta.dirname, '..', 'scripts'), path.join(copy, 'scripts'), 'junction');
        // git stops at the world's folder, so a repository above the temp folder is never read
        const run = spawnSync(process.execPath, [path.join(copy, 'tests', 'validate-plugin.ts')], { encoding: 'utf8', env: { ...w.env, GIT_CEILING_DIRECTORIES: w.dir } });
        assert.strictEqual(run.status, 2, run.stderr);
        assert.match(run.stderr, /^validate: cannot list the repo's files \(/);
        assert.strictEqual(run.stdout, '');
    }
    finally { w.clean(); }
});

test('validate-plugin skips a git repository nested in the checkout, which git lists as a folder', (t) => {
    const w = world();
    try
    {
        const copy = path.join(w.dir, 'plugin');
        const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...w.env, GIT_CEILING_DIRECTORIES: w.dir } });
        fs.mkdirSync(path.join(copy, 'tests'), { recursive: true });
        fs.copyFileSync(path.join(import.meta.dirname, 'validate-plugin.ts'), path.join(copy, 'tests', 'validate-plugin.ts'));
        fs.symlinkSync(path.join(import.meta.dirname, '..', 'scripts'), path.join(copy, 'scripts'), 'junction');
        fs.writeFileSync(path.join(copy, '.gitignore'), 'scripts\n');
        assert.strictEqual(git(copy, 'init', '-q').status, 0);
        // a seat's worktree, or any checkout inside this one: `ls-files --others` names it `nested/`
        fs.mkdirSync(path.join(copy, 'nested'));
        assert.strictEqual(git(path.join(copy, 'nested'), 'init', '-q').status, 0);
        fs.writeFileSync(path.join(copy, 'nested', 'file.txt'), 'x');
        // no claude on PATH: the copy finishes, then the validate step cannot start claude - a spawn error here, and
        // cmd.exe's 'not recognized' on Windows, where claude starts through cmd.exe
        const folderOf = (command: string) => path.dirname(spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], { encoding: 'utf8' }).stdout.split(/\r?\n/)[0] ?? '');
        const gitOnly = folderOf('git');
        if (fs.existsSync(path.join(gitOnly, process.platform === 'win32' ? 'claude.exe' : 'claude')) || fs.existsSync(path.join(gitOnly, 'claude.cmd'))) return t.skip(`NOT RUN: claude shares git's folder ${gitOnly}, so a PATH with git alone still runs the real validator`);
        const run = spawnSync(process.execPath, [path.join(copy, 'tests', 'validate-plugin.ts')], { encoding: 'utf8', env: { ...w.env, PATH: gitOnly, GIT_CEILING_DIRECTORIES: w.dir } });
        assert.doesNotMatch(run.stderr, /copyfile/, 'the nested checkout is not copied');
        assert.match(run.stderr, /^validate: cannot run claude \(|not recognized as an internal or external command/, run.stderr);
        assert.notStrictEqual(run.status, 0);
    }
    finally { w.clean(); }
});
