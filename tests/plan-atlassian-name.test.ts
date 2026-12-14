// An atlassian entry that exists moves onto the bridge form only where the name is in .mcps-secrets: configure keeps the
// working entry and says so in the plan, and adds Cursor to a Claude Code-only http entry only once the bridge can start.
// A fresh install, which has nothing working to break, writes the bridge form either way. The names are synthetic.
import test from 'node:test';
import assert from 'node:assert';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { world } from './helpers.ts';
import { ATLASSIAN_V2, KEY, NAME, bridged, fill, globalRoot, inline, rest, seedAtlassian } from './atlassian-name-helpers.ts';
import type { McpReplaceStep } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const BOTH = { 'mcp:atlassian~user': { row: 'atlassian', clients: ['claude', 'cursor'] } };
const configure = (w: World) => plan(inventory.buildInventory({ project: w.project, env: w.env }), { change: BOTH }, { home: w.home, env: w.env });
const opsOf = (planned: ReturnType<typeof configure>) => planned.steps.map((step) => step.op);
const replaced = (planned: ReturnType<typeof configure>) => planned.steps.find((step): step is McpReplaceStep => step.op === 'mcp-replace');
const waitNote = (planned: ReturnType<typeof configure>) => planned.notes.find((note) => note.includes(`write your name as ${KEY}=<your name>`));

for (const [what, value] of [['has no value', ''], ['holds only characters the bridge cuts', '&&&|'], ['has no file', null]] as const)
{
    test(`configure keeps a working hand-named atlassian entry, and says so in the plan, while the name key ${what}`, () =>
    {
        const w = world();
        try
        {
            const old = inline(ATLASSIAN_V2, globalRoot(w), 'Grace Test');
            seedAtlassian(w, old, value);
            const planned = configure(w);
            assert.deepStrictEqual(planned.errors, []);
            assert.strictEqual(replaced(planned), undefined, `the entry is not moved: ${opsOf(planned).join()}`);
            assert.ok(!opsOf(planned).includes('write-bridge'), 'no bridge for an entry that does not use it');
            assert.match(waitNote(planned) ?? '', /kept as it is/);
        }
        finally { w.clean(); }
    });
}

test('configure moves a hand-named atlassian entry to the bridge form once the name is in .mcps-secrets', () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, inline(ATLASSIAN_V2, globalRoot(w), 'Grace Test'), NAME);
        const planned = configure(w);
        assert.deepStrictEqual(planned.errors, []);
        assert.deepStrictEqual(rest(replaced(planned)?.entry ?? {}), rest(bridged(ATLASSIAN_V2, globalRoot(w))));
        assert.strictEqual(waitNote(planned), undefined);
    }
    finally { w.clean(); }
});

test('adding Cursor to a Claude Code-only http atlassian entry leaves it Claude Code only, with the note, while the name has no value', () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, { type: 'http', url: ATLASSIAN_V2 }, '', ['claude']);
        const planned = configure(w);
        assert.deepStrictEqual(planned.errors, []);
        assert.strictEqual(replaced(planned), undefined);
        assert.ok(!opsOf(planned).includes('cursor-write'), opsOf(planned).join());
        assert.match(waitNote(planned) ?? '', /Claude Code only/);
    }
    finally { w.clean(); }
});

test('adding Cursor to a Claude Code-only http atlassian entry moves it to the bridge form and adds Cursor once the name is filled', () =>
{
    const w = world();
    try
    {
        seedAtlassian(w, { type: 'http', url: ATLASSIAN_V2 }, '', ['claude']);
        fill(w);
        const planned = configure(w);
        assert.deepStrictEqual(planned.errors, []);
        assert.deepStrictEqual(rest(replaced(planned)?.entry ?? {}), rest(bridged(ATLASSIAN_V2, globalRoot(w))));
        assert.ok(opsOf(planned).includes('cursor-write'), opsOf(planned).join());
        assert.ok(planned.notes.some((note) => note.startsWith('atlassian: sign in once more - the sign-in now lives in ') && note.endsWith(`registers as the name you write in .mcps-secrets as ${KEY} (Atlassian needs one)`)), planned.notes.join('\n'));
    }
    finally { w.clean(); }
});

test('a fresh atlassian install for both apps writes the bridge form and the name line even where the name is not written yet', () =>
{
    const w = world();
    try
    {
        const planned = plan(inventory.buildInventory({ project: w.project, env: w.env }), { clients: ['claude', 'cursor'], picks: { atlassian: { route: 'remote', scope: 'user', token: false } } }, { home: w.home, env: w.env });
        assert.deepStrictEqual(planned.errors, []);
        assert.ok(opsOf(planned).includes('mcp-add') && opsOf(planned).includes('write-bridge') && opsOf(planned).includes('ensure-key-name'), opsOf(planned).join());
        assert.ok(waitNote(planned), planned.notes.join('\n'));
    }
    finally { w.clean(); }
});
