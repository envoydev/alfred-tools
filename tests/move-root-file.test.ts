// apply/file-steps.ts moveRootFile across two devices (EXDEV), where the move is a copy and a removal.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { moveRootFile } from '../scripts/apply/file-steps.ts';
import { moveFolder } from '../scripts/apply/serena-folder-move.ts';

// Some Node versions' cpSync copies a 0700 folder as 0755 (core/tree.ts does not use it), and the moved folder can be the sign-in folder
test('a 0700 folder moved across devices stays 0700', { skip: process.platform === 'win32' && 'Windows has no POSIX modes' }, (t) =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-move-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const from = path.join(dir, 'old-root', 'mcp-remote-v1');
    const to = path.join(dir, 'new-root', 'mcp-remote-v1');
    fs.mkdirSync(from, { recursive: true });
    fs.writeFileSync(path.join(from, 'tokens.json'), 'x');
    fs.chmodSync(from, 0o700);
    t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); });

    const result = moveRootFile(from, to);

    assert.strictEqual(result.ok, true);
    assert.deepStrictEqual([fs.existsSync(from), fs.readFileSync(path.join(to, 'tokens.json'), 'utf8')], [false, 'x']);
    assert.strictEqual(fs.statSync(to).mode & 0o777, 0o700);
});

test('moveFolder keeps a 0700 folder 0700 across devices', { skip: process.platform === 'win32' && 'Windows has no POSIX modes' }, (t) =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-move-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const from = path.join(dir, 'project', '.serena');
    const to = path.join(dir, 'home', 'projects', 'project');
    fs.mkdirSync(path.join(from, 'private'), { recursive: true });
    fs.writeFileSync(path.join(from, 'private', 'memory.md'), 'x');
    fs.chmodSync(path.join(from, 'private'), 0o700);
    fs.chmodSync(from, 0o700);

    const stuck = moveFolder(from, to, { rename: () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); } });

    assert.strictEqual(stuck, null);
    assert.strictEqual(fs.existsSync(from), false);
    assert.deepStrictEqual([fs.statSync(to).mode & 0o777, fs.statSync(path.join(to, 'private')).mode & 0o777], [0o700, 0o700]);
});

test('a copy across devices that fails leaves the source whole and nothing at the destination', (t) =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-move-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const from = path.join(dir, 'old-root', 'mcp-remote-v1');
    const to = path.join(dir, 'new-root', 'mcp-remote-v1');
    fs.mkdirSync(from, { recursive: true });
    fs.writeFileSync(path.join(from, 'first.json'), '1');
    fs.writeFileSync(path.join(from, 'second.json'), '2');
    t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); });
    const copyFile = fs.copyFileSync;
    let copied = 0;
    t.mock.method(fs, 'copyFileSync', (source: string, target: string, flags?: number) =>
    {
        if (++copied > 1) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
        copyFile(source, target, flags);
    });

    assert.throws(() => moveRootFile(from, to), { code: 'ENOSPC' });
    assert.deepStrictEqual([fs.readdirSync(from).sort(), fs.existsSync(to)], [['first.json', 'second.json'], false]);
});

test('a destination that appears while the move starts is not removed', (t) =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-move-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const from = path.join(dir, 'old-root', 'mcp-remote-v1');
    const to = path.join(dir, 'new-root', 'mcp-remote-v1');
    fs.mkdirSync(from, { recursive: true });
    fs.writeFileSync(path.join(from, 'tokens.json'), 'x');
    t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); });
    const mkdir = fs.mkdirSync;
    t.mock.method(fs, 'mkdirSync', (folder: string, options?: fs.MakeDirectoryOptions) =>
    {
        if (folder === to) { mkdir(to); fs.writeFileSync(path.join(to, 'theirs.json'), 't'); }
        return mkdir(folder, options);
    });

    assert.throws(() => moveRootFile(from, to), { code: 'EEXIST' });
    assert.deepStrictEqual([fs.readdirSync(to), fs.readdirSync(from)], [['theirs.json'], ['tokens.json']]);
});

test('a source that cannot be removed after a whole copy is named and the run goes on', (t) =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-move-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const from = path.join(dir, 'old-root', 'mcp-remote-v1');
    const to = path.join(dir, 'new-root', 'mcp-remote-v1');
    fs.mkdirSync(from, { recursive: true });
    fs.writeFileSync(path.join(from, 'tokens.json'), 'x');
    t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); });
    t.mock.method(fs, 'unlinkSync', () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); });

    const result = moveRootFile(from, to);

    assert.deepStrictEqual(result, { ok: true, detail: `copied to ${to}; ${from} could not be removed - EBUSY: remove it by hand` });
    assert.strictEqual(fs.readFileSync(path.join(to, 'tokens.json'), 'utf8'), 'x');
});
