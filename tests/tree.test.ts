// core/tree.ts: the copy and the removal that stand in for Node's own recursive ones.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { TestContext } from 'node:test';
import { copyTree, removeFile, removeTree } from '../scripts/core/tree.ts';

const noModes = process.platform === 'win32' && 'Windows has no POSIX modes';
const noFileLinks = process.platform === 'win32' && 'a file symlink needs a privilege on Windows';

// a folder of the test's own; its read-only folders are opened again so the removal cannot fail on them
function scratchFolder(t: TestContext): string
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-tree-ї-'));
    const open = (folder: string): void =>
    {
        fs.chmodSync(folder, 0o700);
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) if (entry.isDirectory()) open(path.join(folder, entry.name));
    };
    t.after(() => { open(dir); fs.rmSync(dir, { recursive: true, force: true }); });
    return dir;
}

const write = (file: string, text: string): void =>
{
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
};
const read = (file: string): string => fs.readFileSync(file, 'utf8');
const modeOf = (file: string): number => fs.statSync(file).mode & 0o777;

test('copyTree copies nested folders and files with non-ASCII names', (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'звідки', 'вкладена', 'глибше', 'файл.txt'), 'deep');
    write(path.join(dir, 'звідки', 'é.txt'), 'top');
    fs.mkdirSync(path.join(dir, 'звідки', 'порожня'));

    copyTree(path.join(dir, 'звідки'), path.join(dir, 'куди'));

    assert.strictEqual(read(path.join(dir, 'куди', 'вкладена', 'глибше', 'файл.txt')), 'deep');
    assert.strictEqual(read(path.join(dir, 'куди', 'é.txt')), 'top');
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'куди', 'порожня')), []);
    assert.strictEqual(read(path.join(dir, 'звідки', 'é.txt')), 'top');
});

test('copyTree copies one file', (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'файл.txt'), 'one');
    copyTree(path.join(dir, 'файл.txt'), path.join(dir, 'копія.txt'));
    assert.strictEqual(read(path.join(dir, 'копія.txt')), 'one');
});

test('copyTree keeps 0700 and read-only folder modes under any umask', { skip: noModes }, (t) =>
{
    const dir = scratchFolder(t);
    const from = path.join(dir, 'from');
    write(path.join(from, 'private', 'tokens.json'), 'x');
    write(path.join(from, 'locked', 'kept.txt'), 'y');
    write(path.join(from, 'shared', 'open.txt'), 'z');
    fs.chmodSync(path.join(from, 'private'), 0o700);
    fs.chmodSync(path.join(from, 'locked'), 0o500);
    fs.chmodSync(path.join(from, 'shared'), 0o775);
    const before = process.umask(0o077);
    t.after(() => process.umask(before));

    copyTree(from, path.join(dir, 'to'));

    assert.deepStrictEqual(['private', 'locked', 'shared'].map((name) => modeOf(path.join(dir, 'to', name))), [0o700, 0o500, 0o775]);
    assert.strictEqual(read(path.join(dir, 'to', 'locked', 'kept.txt')), 'y');
});

test('copyTree recreates a link with the same target and follows none', { skip: noFileLinks }, (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'outside', 'secret.txt'), 's');
    const from = path.join(dir, 'from');
    write(path.join(from, 'real.txt'), 'r');
    fs.symlinkSync(path.join(dir, 'outside'), path.join(from, 'folder-link'), 'dir');
    fs.symlinkSync('real.txt', path.join(from, 'file-link'), 'file');
    fs.symlinkSync('nowhere', path.join(from, 'dangling'));

    copyTree(from, path.join(dir, 'to'));

    for (const name of ['folder-link', 'file-link', 'dangling'])
    {
        assert.ok(fs.lstatSync(path.join(dir, 'to', name)).isSymbolicLink(), name);
        assert.strictEqual(fs.readlinkSync(path.join(dir, 'to', name)), fs.readlinkSync(path.join(from, name)), name);
    }
});

test('copyTree refuses anything already at the destination and leaves it as it was', (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'from', 'a.txt'), 'new');
    write(path.join(dir, 'taken-folder', 'a.txt'), 'old');
    write(path.join(dir, 'taken-file'), 'old');
    fs.mkdirSync(path.join(dir, 'empty-folder'));

    for (const to of ['taken-folder', 'taken-file', 'empty-folder'])
        assert.throws(() => copyTree(path.join(dir, 'from'), path.join(dir, to)), { code: 'EEXIST' }, to);
    assert.throws(() => copyTree(path.join(dir, 'from', 'a.txt'), path.join(dir, 'taken-file')), { code: 'EEXIST' });

    assert.strictEqual(read(path.join(dir, 'taken-folder', 'a.txt')), 'old');
    assert.strictEqual(read(path.join(dir, 'taken-file')), 'old');
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'empty-folder')), []);
});

test('copyTree throws on a fifo instead of waiting on it', { skip: process.platform === 'win32' && 'no fifo on Windows' }, (t) =>
{
    const dir = scratchFolder(t);
    assert.strictEqual(spawnSync('mkfifo', [path.join(dir, 'pipe')]).status, 0);
    assert.throws(() => copyTree(path.join(dir, 'pipe'), path.join(dir, 'to')), /not a file, a folder or a link/);
    assert.strictEqual(fs.existsSync(path.join(dir, 'to')), false);
});

test('removeTree removes a nested folder with non-ASCII names, and a single file', (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'тека', 'вкладена', 'файл.txt'), 'x');
    write(path.join(dir, 'файл.txt'), 'x');
    removeTree(path.join(dir, 'тека'));
    removeTree(path.join(dir, 'файл.txt'));
    assert.deepStrictEqual(fs.readdirSync(dir), []);
});

test('removeTree removes a link and never what it points at', (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'outside', 'kept.txt'), 'k');
    fs.mkdirSync(path.join(dir, 'tree'));
    // a junction needs no privilege on Windows; elsewhere the type is ignored
    fs.symlinkSync(path.join(dir, 'outside'), path.join(dir, 'tree', 'link'), 'junction');
    fs.symlinkSync(path.join(dir, 'outside'), path.join(dir, 'top-link'), 'junction');

    removeTree(path.join(dir, 'tree'));
    removeTree(path.join(dir, 'top-link'));

    assert.deepStrictEqual(fs.readdirSync(dir), ['outside']);
    assert.strictEqual(read(path.join(dir, 'outside', 'kept.txt')), 'k');
});

test('removeTree and removeFile pass over a missing target', (t) =>
{
    const dir = scratchFolder(t);
    removeTree(path.join(dir, 'gone'));
    removeFile(path.join(dir, 'gone'));
});

test('removeTree takes the read-only mark off a folder Windows refuses, then removes it', (t) =>
{
    const dir = scratchFolder(t);
    const folder = path.join(dir, 'marked');
    fs.mkdirSync(folder);
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    t.after(() => Object.defineProperty(process, 'platform', platform));
    const rmdir = fs.rmdirSync;
    const chmod = fs.chmodSync;
    const opened = new Set<fs.PathLike>();
    t.mock.method(fs, 'chmodSync', (target: fs.PathLike, mode: fs.Mode) => { opened.add(target); chmod(target, mode); });
    t.mock.method(fs, 'rmdirSync', (target: fs.PathLike) =>
    {
        if (!opened.has(target)) throw Object.assign(new Error('read-only'), { code: 'EPERM' });
        rmdir(target);
    });

    removeTree(folder);

    assert.strictEqual(fs.existsSync(folder), false);
});

test('removeFile removes a file and throws on a folder, which stays', (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'file'), 'x');
    write(path.join(dir, 'folder', 'kept'), 'x');
    removeFile(path.join(dir, 'file'));
    assert.throws(() => removeFile(path.join(dir, 'folder')));
    assert.deepStrictEqual(fs.readdirSync(dir), ['folder']);
    assert.strictEqual(read(path.join(dir, 'folder', 'kept')), 'x');
});

test('copyTree makes a junction again with its target', (t) =>
{
    const dir = scratchFolder(t);
    write(path.join(dir, 'outside', 'kept.txt'), 'k');
    fs.mkdirSync(path.join(dir, 'from'));
    fs.symlinkSync(path.join(dir, 'outside'), path.join(dir, 'from', 'link'), 'junction');

    copyTree(path.join(dir, 'from'), path.join(dir, 'to'));

    assert.ok(fs.lstatSync(path.join(dir, 'to', 'link')).isSymbolicLink());
    assert.strictEqual(fs.readlinkSync(path.join(dir, 'to', 'link')), fs.readlinkSync(path.join(dir, 'from', 'link')));
    assert.strictEqual(read(path.join(dir, 'to', 'link', 'kept.txt')), 'k');
});

// the type only counts on Windows, so the choice is read off the call, on every system
test('copyTree asks for the link type Windows needs', (t) =>
{
    let target = '';
    let found: 'folder' | 'file' | 'nothing' = 'folder';
    const types: unknown[] = [];
    t.mock.method(fs, 'lstatSync', () => ({ isSymbolicLink: () => true }));
    t.mock.method(fs, 'readlinkSync', () => target);
    t.mock.method(fs, 'statSync', () =>
    {
        if (found === 'nothing') throw Object.assign(new Error('gone'), { code: 'ENOENT' });
        return { isDirectory: () => found === 'folder' };
    });
    t.mock.method(fs, 'symlinkSync', (_target: string, _link: string, type: string) => { types.push(type); });
    const cases = [
        ['/abs/folder', 'folder', 'junction'],
        ['C:\\abs\\folder', 'folder', 'junction'],
        ['\\\\?\\C:\\abs', 'folder', 'junction'],
        ['../folder', 'folder', 'dir'],
        ['/abs/file', 'file', 'file'],
        ['/abs/gone', 'nothing', 'file'],
        ['\\\\server\\share\\folder', 'folder', 'dir'],
        ['\\\\?\\UNC\\server\\share', 'folder', 'dir'],
        ['\\\\server\\share\\unreachable', 'nothing', 'dir'],
        ['\\\\server\\share\\file.txt', 'file', 'file'],
    ] as const;

    for (const [linkTarget, kind, wanted] of cases)
    {
        target = linkTarget;
        found = kind;
        copyTree('from', 'to');
        assert.strictEqual(types.at(-1), wanted, `${linkTarget} (${kind})`);
    }
});

test('copyTree refuses a destination inside the source before it writes anything', (t) =>
{
    const dir = scratchFolder(t);
    const from = path.join(dir, 'from');
    write(path.join(from, 'sub', 'a.txt'), 'a');

    for (const to of [path.join(from, 'new'), path.join(from, 'sub', 'deeper')])
        assert.throws(() => copyTree(from, to), { code: 'EINVAL' }, to);

    assert.deepStrictEqual(fs.readdirSync(from, { recursive: true }).map(String).sort(), ['sub', path.join('sub', 'a.txt')]);
});

test('a copy that meets a file another process wrote keeps that file and removes only its own', (t) =>
{
    const dir = scratchFolder(t);
    const from = path.join(dir, 'from');
    write(path.join(from, 'a.txt'), 'a');
    write(path.join(from, 'b.txt'), 'mine');
    const to = path.join(dir, 'to');
    const copyFile = fs.copyFileSync;
    t.mock.method(fs, 'copyFileSync', (source: string, target: string, flags?: number) =>
    {
        if (source.endsWith('b.txt')) fs.writeFileSync(target, 'theirs');
        copyFile(source, target, flags);
    });

    assert.throws(() => copyTree(from, to), (caught: NodeJS.ErrnoException) => caught.code === 'EEXIST' && caught.message.endsWith(`a partial copy is left at ${to}`));

    assert.deepStrictEqual(fs.readdirSync(to), ['b.txt']);
    assert.strictEqual(read(path.join(to, 'b.txt')), 'theirs');
});

test('a copy that fails after a read-only folder was copied leaves nothing and keeps its own error', { skip: noModes }, (t) =>
{
    const dir = scratchFolder(t);
    const from = path.join(dir, 'from');
    write(path.join(from, 'a-locked', 'kept.txt'), 'y');
    write(path.join(from, 'z.txt'), 'z');
    fs.chmodSync(path.join(from, 'a-locked'), 0o500);
    const copyFile = fs.copyFileSync;
    t.mock.method(fs, 'copyFileSync', (source: string, target: string, flags?: number) =>
    {
        if (source.endsWith('z.txt')) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
        copyFile(source, target, flags);
    });

    assert.throws(() => copyTree(from, path.join(dir, 'to')), { code: 'ENOSPC', message: 'disk full' });

    assert.strictEqual(fs.existsSync(path.join(dir, 'to')), false);
});
