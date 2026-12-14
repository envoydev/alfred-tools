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

// a copy that is only behind its list entry - an older pin of the same package and an older cut-off - is brought up to the
// list by the write, not held as 'changed by hand'
const PINNED = (version: string, cutoff: string, extra: string[] = []) => ({ command: 'npx', args: ['-y', `mcp-remote@${version}`, 'https://mcp.example.test/mcp', ...extra], env: { npm_config_before: cutoff, MCP_REMOTE_CONFIG_DIR: '/work/shop/.alfred-tools/sign-in' } });
const LISTED = new Map([['acme', { ...managed(), entry: PINNED('0.17.4', '2026-12-08T23:59:59Z'), row: null }]]);

test('a copy behind its list entry only by an older pin and cut-off is not held and gets no note', (t) => {
    const file = cursorFile(t, { acme: PINNED('0.16.0', '2026-11-01T23:59:59Z') });
    const out = { notes: [] as string[] };
    assert.deepStrictEqual(heldCopies(file, LISTED, LISTED, {}, out), []);
    assert.deepStrictEqual(out.notes, []);
});

test('a copy with an older pin and the same cut-off is a hand-pinned downgrade: held, never moved up silently', (t) => {
    const file = cursorFile(t, { acme: PINNED('0.16.6', '2026-12-08T23:59:59Z') });
    const out = { notes: [] as string[] };
    assert.deepStrictEqual(heldCopies(file, LISTED, LISTED, {}, out), ['acme']);
    assert.strictEqual(out.notes.length, 1);
});

test('a copy with an older pin and no cut-off on either side is behind', (t) => {
    const bare = (version: string) => ({ command: 'npx', args: ['-y', `mcp-remote@${version}`, 'https://mcp.example.test/mcp'] });
    const listed = new Map([['acme', { ...managed(), entry: bare('0.17.4'), row: null }]]);
    assert.deepStrictEqual(heldCopies(cursorFile(t, { acme: bare('0.16.0') }), listed, listed, {}, { notes: [] }), []);
});

test('a copy that differs in anything besides the older pin and cut-off is still held as changed by hand', (t) => {
    const cases: [string, unknown][] = [
        ['an extra argument', PINNED('0.16.0', '2026-11-01T23:59:59Z', ['--mine'])],
        ['a newer pin', PINNED('0.18.0', '2026-12-08T23:59:59Z')],
        ['an older pin with a newer cut-off', PINNED('0.16.0', '2026-12-09T23:59:59Z')],
        ['another env value', { ...PINNED('0.16.0', '2026-11-01T23:59:59Z'), env: { npm_config_before: '2026-11-01T23:59:59Z', MCP_REMOTE_CONFIG_DIR: '/elsewhere' } }],
        ['another package', { ...PINNED('0.16.0', '2026-11-01T23:59:59Z'), args: ['-y', 'other-remote@0.16.0', 'https://mcp.example.test/mcp'] }],
        ['another command', { ...PINNED('0.16.0', '2026-11-01T23:59:59Z'), command: 'node' }],
    ];
    for (const [what, copy] of cases)
    {
        const file = cursorFile(t, { acme: copy });
        const out = { notes: [] as string[] };
        assert.deepStrictEqual(heldCopies(file, LISTED, LISTED, {}, out), ['acme'], what);
        assert.deepStrictEqual(out.notes, [`acme: Cursor's copy in ${file} was changed by hand - left; run /alfred-tools:fix`], what);
    }
});
