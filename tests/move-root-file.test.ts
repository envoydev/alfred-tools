// apply/file-steps.ts moveRootFile across two devices (EXDEV), where the move is a copy and a removal.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { moveRootFile } from '../scripts/apply/file-steps.ts';

// Node 26.0-26.8 copies a 0700 folder as 0755, and the moved folder can be the sign-in folder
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
