// context7's hosted route keeps its two tools behind tool search: a fresh install writes
// "alwaysLoad": false, and the context7-always-load row in fix and update adds it to a registration an older alfred-tools wrote.
import test from 'node:test';
import assert from 'node:assert';
import * as catalogLib from '../scripts/catalog/catalog.ts';
import { plan } from '../scripts/plan/plan.ts';
import { MAC, inventoryFor, planOptions, pickOne, addStep } from './plan-helpers.ts';
import { world } from './helpers.ts';
import * as fixFunctions from '../scripts/fix/fix-functions.ts';
import { detectAll, applyFixes } from '../scripts/fix/fix.ts';
import { reg as fixReg, ctxFor, detect, seed, ctxOf, localEntry, logged } from './fix-helpers.ts';
import { run, fakeRegistry, reAdd, localReg } from './update-helpers.ts';
import path from 'node:path';
import { buildInventory } from '../scripts/inventory/inventory.ts';
import { apply } from '../scripts/apply/run.ts';
import { repairTail } from '../scripts/plan/effects.ts';
import type { CursorWritePlanStep } from '../scripts/plan/types.ts';

const catalog = catalogLib.load();
const ROW = 'context7-always-load';
const context7Remote = catalog.byId.get('context7')?.routes['remote'];
assert.ok(context7Remote?.url, 'the catalog has a context7 hosted route');
const HOSTED = { type: 'http', url: context7Remote.url };
const KEYED = { ...HOSTED, headersHelper: 'node /home/me/.alfred-tools/mcp-headers.js CONTEXT7_API_KEY Bearer' };
const LOCAL = { command: 'npx', args: ['-y', '@upstash/context7-mcp@4.9.2'], env: { npm_config_before: '2026-12-08T23:59:59Z' } };
const found = (registrations: ReturnType<typeof fixReg>[]) => detect(ctxFor({ registrations })).found.filter((finding) => finding.id === ROW);

test('only context7 hosted route sets alwaysLoad false in the catalog, and the row is an upgrade step', () => {
    const withIt = [...catalog.byId.values()].flatMap((row) => Object.entries(row.routes).filter(([, route]) => route.alwaysLoad !== undefined).map(([id, route]) => [row.id, id, route.alwaysLoad]));
    assert.deepStrictEqual(withIt, [['context7', 'remote', false]]);
    const fixRow = catalog.fixes.find((candidate) => candidate.id === ROW);
    assert.deepStrictEqual([fixRow?.kind, fixRow?.upgrade, fixRow?.tool], ['registration', '0.11.0', ['context7']]);
});

test('a fresh hosted context7 install writes alwaysLoad false, with or without a key, and its local route does not', () => {
    for (const token of [false, true])
    {
        const p = plan(inventoryFor(MAC), pickOne('context7', { route: 'remote', scope: 'local', token }), planOptions('/Users/me'));
        assert.deepStrictEqual(p.errors, [], `token ${token}`);
        assert.strictEqual(addStep(p).entry['alwaysLoad'], false, `token ${token}`);
        assert.strictEqual(addStep(p).entry.url, HOSTED.url);
    }
    const local = plan(inventoryFor(MAC), pickOne('context7', { route: 'local', scope: 'local', token: false }), planOptions('/Users/me'));
    assert.ok(!('alwaysLoad' in addStep(local).entry));
    const other = plan(inventoryFor(MAC), pickOne('gitlab', { route: 'remote', scope: 'local' }), planOptions('/Users/me'));
    assert.ok(!('alwaysLoad' in addStep(other).entry), 'a hosted server of another row keeps the default');
});

test('context7-always-load finds a hosted registration without the field, and leaves a set one, either value, and the local route', () => {
    assert.deepStrictEqual(found([fixReg('context7', HOSTED, { route: 'remote' })]).map((finding) => finding.name), ['context7']);
    assert.deepStrictEqual(found([fixReg('context7', KEYED, { route: 'remote', scope: 'user' })]).map((finding) => finding.scope), ['user']);
    assert.deepStrictEqual(found([fixReg('context7', { ...HOSTED, alwaysLoad: false }, { route: 'remote' })]), [], 'already off');
    assert.deepStrictEqual(found([fixReg('context7', { ...HOSTED, alwaysLoad: true }, { route: 'remote' })]), [], "the user's own 'true' stays");
    assert.deepStrictEqual(found([fixReg('context7', LOCAL, { route: 'local' })]), [], 'its npm package marks no tool, so nothing to defer');
});

test('context7-always-load keeps the URL, the key helper and any other field, and adds only alwaysLoad false', () => {
    const entry = { ...KEYED, timeout: 5000 };
    const ctx = ctxFor({ registrations: [fixReg('context7', entry, { route: 'remote' })] });
    const finding = detect(ctx).found.find((candidate) => candidate.id === ROW);
    assert.ok(finding, 'the row finds the registration');
    assert.deepStrictEqual(fixFunctions.context7AlwaysLoadFix(entry), { ...entry, alwaysLoad: false });
    assert.deepStrictEqual(finding.route, 'remote');
});

test('fix applies context7-always-load to the registration and a second run finds nothing', () => {
    const w = world();
    try
    {
        seed(w, 'context7', 'local', HOSTED);
        assert.deepStrictEqual(detectAll(ctxOf(w)).found.filter((finding) => finding.id === ROW).map((finding) => [finding.name, finding.scope]), [['context7', 'local']]);
        const out = logged();
        const result = applyFixes(ctxOf(w), [ROW], { log: out.log });
        assert.strictEqual(result.failed, null, out.text());
        assert.deepStrictEqual(localEntry(w, 'context7'), { ...HOSTED, alwaysLoad: false });
        assert.deepStrictEqual(detectAll(ctxOf(w)).found.filter((finding) => finding.id === ROW), []);
    }
    finally { w.clean(); }
});

test('update offers context7-always-load under New ways to pass data and writes the field', async () => {
    const w = world();
    try
    {
        reAdd(w, 'context7', HOSTED);
        const registry = fakeRegistry({});
        const check = await run(w, ['--check', '--no-refresh'], { registry });
        assert.match(check.text, /New ways to pass data:[\s\S]*context7 \(local\)\s+context7-always-load: /);
        const applied = await run(w, ['--apply', `upgrade:${ROW}:context7~local`, '--no-refresh'], { registry });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.deepStrictEqual(localReg(w, 'context7').entry, { ...HOSTED, alwaysLoad: false });
        const again = await run(w, ['--check', '--no-refresh'], { registry });
        assert.ok(!again.text.includes(ROW), again.text);
    }
    finally { w.clean(); }
});

test('a repair of a keyless hosted context7 set up for both apps asks no new Cursor approval: alwaysLoad is Claude Code\'s alone', () => {
    const w = world();
    try
    {
        const first = plan(buildInventory({ project: w.project, env: w.env }), { clients: ['claude', 'cursor'], picks: { context7: { route: 'remote', scope: 'user', token: false } } }, { home: w.home, env: w.env });
        assert.deepStrictEqual(first.errors, []);
        assert.strictEqual(apply(first, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
        const inventory = buildInventory({ project: w.project, env: w.env });
        const registration = inventory.registrations.find((candidate) => candidate.name === 'context7');
        assert.ok(registration, 'context7 is installed');
        const notes: string[] = [];
        const tail = repairTail(inventory, { platform: process.platform, project: w.project, home: w.home, env: w.env, notes }, [{ op: 'mcp-replace', name: 'context7', scope: 'user', old: registration.entry, entry: { ...registration.entry }, row: 'context7', route: 'remote', why: 'the alwaysLoad repair' }]);
        const writes = tail.filter((step): step is CursorWritePlanStep => step.op === 'cursor-write');
        assert.deepStrictEqual(writes.flatMap((step) => step.reapprove ?? []), [], 'Cursor\'s copy is the same with or without alwaysLoad');
        assert.deepStrictEqual(notes.filter((note) => /approve/.test(note)), []);
    }
    finally { w.clean(); }
});
