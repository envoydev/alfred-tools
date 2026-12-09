// scripts/plan/cursor-steps.ts heldCopies: the names a Cursor write leaves alone, and the note each gets.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { heldCopies } from '../scripts/plan/cursor-steps.ts';
import type { Managed } from '../scripts/cursor/types.ts';

const ENTRY = { type: 'http', url: 'https://mcp.context7.com/mcp' };
const managed = (): Managed => ({ entry: ENTRY, scope: 'project', list: '/work/shop/.alfred-tools/mcps.json', row: 'context7', route: 'remote', key: null });
const MANAGED = new Map([['context7', managed()]]);

// a Cursor file holding `servers`, removed after the test
function cursorFile(t: { after: (cleanup: () => void) => void }, servers: Record<string, unknown>): string
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-held-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'mcp.json');
    fs.writeFileSync(file, JSON.stringify({ mcpServers: servers }));
    return file;
}

test('a listed name the Cursor file lacks (removed by hand) is held back, and the note says to run fix', (t) => {
    const file = cursorFile(t, {});
    const out = { notes: [] as string[] };
    assert.deepStrictEqual(heldCopies(file, MANAGED, MANAGED, {}, out), ['context7']);
    assert.deepStrictEqual(out.notes, [`context7 is on the list for Cursor but not in ${file} - left; run /alfred-tools:fix`]);
});

test('a name whose Cursor copy equals its list entry is not held and gets no note', (t) => {
    const file = cursorFile(t, { context7: ENTRY });
    const out = { notes: [] as string[] };
    assert.deepStrictEqual(heldCopies(file, MANAGED, MANAGED, {}, out), []);
    assert.deepStrictEqual(out.notes, []);
});

test('a name the write drops is neither held nor noted, even when the Cursor file lacks it', (t) => {
    const file = cursorFile(t, {});
    const out = { notes: [] as string[] };
    assert.deepStrictEqual(heldCopies(file, MANAGED, new Map(), {}, out), []);
    assert.deepStrictEqual(out.notes, []);
});
