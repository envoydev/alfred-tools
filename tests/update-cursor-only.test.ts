// Update and Cursor's files for a server set up for Cursor only (spec D8, AC6, AC9): its pin offer, a failed Cursor write,
// its bridge, its root's context file, and a key only Cursor's file holds.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, cursorFileOf, inCursor, inWorld, listed, listOf, planReal, rootsOf } from './cursor-only-helpers.ts';
import { ago, fakeRegistry, run } from './update-helpers.ts';
import { present, readJson, writeJson } from './helpers.ts';
import { buildInventory } from '../scripts/inventory/inventory.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { bumpEntry } from '../scripts/update/offers-plugins.ts';
import { pinnedVersion } from '../scripts/inventory/fingerprint.ts';
import { retireContextSteps } from '../scripts/plan/retire-context.ts';
import * as roots from '../scripts/roots/roots.ts';
import * as kept from '../scripts/core/kept.ts';
import { cursorWrite } from '../scripts/cursor/cursor-mcp.ts';
import { renderPlan } from '../scripts/plan/render.ts';
import { CURSOR_RESTART } from '../scripts/plan/constants.ts';
import { BRIDGE_VERSION } from '../scripts/copied/mcp-bridge.js';
import type { PickAnswer } from '../scripts/plan/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const catalog = load();
const packageOf = (row: string, route: string) => present(catalog.byId.get(row)?.routes[route]?.package, `${row}'s package`);
const MEMORY = packageOf('memory', 'local').name;
const SENTRY = packageOf('sentry', 'local').name;
const NEWER = '9999.0.0';
const registryOf = (name: string, from: string) => fakeRegistry({ [`${name === MEMORY ? packageOf('memory', 'local').registry : 'npm'}:${name}`]: [{ version: from, time: ago(60) }, { version: NEWER, time: ago(8) }] });
const restartLines = (text: string) => text.split('\n').filter((line) => /restart/i.test(line));

// A Cursor-only install, applied: nothing of it is in Claude Code.
function install(w: World, row: string, pick: PickAnswer, clients: string[] = ['cursor']): void
{
    const planned = planReal(w, { picks: { [row]: pick }, clients });
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
}

// The server's entry in the list and in Cursor's file, rewritten alike, as an older install left it.
function rewrite(w: World, family: 'project' | 'global', change: (entry: ServerEntry) => ServerEntry, copy: (entry: ServerEntry) => ServerEntry = change): void
{
    const list = present(listed(w).find((server) => server.scope === (family === 'global' ? 'user' : 'project')), 'the listed server');
    writeJson(listOf(w, family), { version: 1, servers: listed(w).map((server) => (server.name === list.name ? { ...server, entry: change(server.entry) } : server)), own: [] });
    writeJson(cursorFileOf(w, family), { mcpServers: { ...inCursor(w, family), [list.name]: copy(present(inCursor(w, family)[list.name], 'the copy')) } });
}
const pinned = (name: string, version: string) => (entry: ServerEntry): ServerEntry => present(bumpEntry(entry, name, version, '2026-01-01T00:00:00Z'), `an entry that pins ${name}`);
const pinOf = (name: string, entry: ServerEntry | undefined): string | null => (entry ? pinnedVersion(entry, name) : null);
const onlyListed = (w: World) => present(listed(w)[0], 'the listed server');

test('update offers and writes a Cursor-only pin', inWorld(async (w) =>
{
    install(w, 'memory', { scope: 'project' });
    rewrite(w, 'project', pinned(MEMORY, '0.0.1'));
    const registry = registryOf(MEMORY, '0.0.1');
    const written = w.writes().length;
    const checked = await run(w, ['--check', '--no-refresh'], { registry });
    assert.match(checked.text, /memory \(project, Cursor\)\s+0\.0\.1 -> 9999\.0\.0/);
    const applied = await run(w, ['--apply', 'cursor-pin:memory~project'], { registry });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(pinOf(MEMORY, onlyListed(w).entry), NEWER);
    assert.deepStrictEqual(onlyListed(w).clients, ['cursor']);
    assert.strictEqual(onlyListed(w).cursorEntry, undefined);
    assert.strictEqual(pinOf(MEMORY, inCursor(w, 'project')['memory']), NEWER);
    assert.strictEqual(w.writes().length, written, 'no claude write');
    assert.deepStrictEqual(restartLines(applied.text), [CURSOR_RESTART]);
}));

test('a Cursor-only entry with a masked key gets no pin offer', inWorld(async (w) =>
{
    install(w, 'sentry', { route: 'local', scope: 'user' });
    const secret = ['fake', 'sentry', 'value'].join('-');
    const plain = (value: string) => (): ServerEntry => ({ command: 'npx', args: ['-y', `${SENTRY}@0.0.1`], env: { SENTRY_AUTH_TOKEN: value } });
    rewrite(w, 'global', plain(kept.MARKER), plain(secret));
    const before = fs.readFileSync(cursorFileOf(w, 'global'), 'utf8');
    const checked = await run(w, ['--check', '--no-refresh'], { registry: registryOf(SENTRY, '0.0.1') });
    assert.doesNotMatch(checked.text, /cursor-pin|0\.0\.1 ->/);
    assert.match(checked.text, /sentry \(user\): .*\/alfred-tools:fix/);
    assert.ok(!checked.text.includes(secret));
    assert.strictEqual(fs.readFileSync(cursorFileOf(w, 'global'), 'utf8'), before);
}));

test('a Cursor-only entry with a secret of the user\'s own is not sent to key-to-launcher', inWorld(async (w) =>
{
    install(w, 'memory', { scope: 'project' });
    const secret = ['fake', 'own', 'value'].join('-');
    const own = (value: string) => (entry: ServerEntry): ServerEntry => ({ ...pinned(MEMORY, '0.0.1')(entry), env: { ...entry.env, MY_TOKEN: value } });
    rewrite(w, 'project', own(kept.MARKER), own(secret));
    const checked = await run(w, ['--check', '--no-refresh'], { registry: registryOf(MEMORY, '0.0.1') });
    assert.doesNotMatch(checked.text, /cursor-pin|key-to-launcher/);
    assert.match(checked.text, /memory \(project\): .*remove it and install it again, then add the key to Cursor's entry/);
    assert.ok(!checked.text.includes(secret));
}));

test('a renamed key variable moves with the pin', inWorld(async (w) =>
{
    install(w, 'sentry', { route: 'local', scope: 'user' });
    const former = (entry: ServerEntry): ServerEntry => pinned(SENTRY, '0.0.1')({ ...entry, args: (entry.args ?? []).map((argument) => String(argument).replace('SENTRY_AUTH_TOKEN=', 'SENTRY_ACCESS_TOKEN=')) });
    rewrite(w, 'global', former);
    assert.ok(JSON.stringify(onlyListed(w).entry).includes('SENTRY_ACCESS_TOKEN='), 'the old launcher slot');
    const applied = await run(w, ['--apply', 'cursor-pin:sentry~user'], { registry: registryOf(SENTRY, '0.0.1') });
    assert.strictEqual(applied.code, 0, applied.text);
    for (const entry of [onlyListed(w).entry, present(inCursor(w, 'global')['sentry'], 'the copy')])
    {
        assert.strictEqual(pinOf(SENTRY, entry), NEWER);
        assert.ok(JSON.stringify(entry.args).includes('SENTRY_AUTH_TOKEN='), JSON.stringify(entry.args));
        assert.ok(!JSON.stringify(entry.args).includes('SENTRY_ACCESS_TOKEN='), JSON.stringify(entry.args));
    }
}));

test('a failed Cursor write keeps the server at its old pin', inWorld(async (w) =>
{
    install(w, 'memory', { scope: 'project' });
    rewrite(w, 'project', pinned(MEMORY, '0.0.1'));
    const before = fs.readFileSync(cursorFileOf(w, 'project'), 'utf8');
    // the writer's temporary file cannot be written over a folder, on every OS
    fs.mkdirSync(`${cursorFileOf(w, 'project')}.${process.pid}.tmp`);
    const applied = await run(w, ['--apply', 'cursor-pin:memory~project'], { registry: registryOf(MEMORY, '0.0.1') });
    assert.strictEqual(applied.code, 1, applied.text);
    assert.strictEqual(fs.readFileSync(cursorFileOf(w, 'project'), 'utf8'), before);
    assert.deepStrictEqual(onlyListed(w).clients, ['cursor']);
    assert.strictEqual(pinOf(MEMORY, onlyListed(w).entry), '0.0.1');
}));

test('a stale bridge of a Cursor-only hosted keyed server is offered', inWorld(async (w) =>
{
    install(w, 'context7', { route: 'remote', scope: 'project' });
    const bridge = path.join(rootsOf(w).project, roots.FILES.bridge);
    fs.writeFileSync(bridge, roots.shippedSource('bridge').replace(/^\/\/ alfred-tools mcp-bridge \d+/, '// alfred-tools mcp-bridge 0'));
    const registry = fakeRegistry({ 'npm:mcp-remote': [] });
    const checked = await run(w, ['--check', '--no-refresh'], { registry });
    assert.match(checked.text, new RegExp(`mcp-bridge\\.js in .* +0 -> ${BRIDGE_VERSION}`));
    const applied = await run(w, ['--apply', `bridge:${bridge}`], { registry });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(fs.readFileSync(bridge, 'utf8'), roots.shippedSource('bridge'));
}));

test('a Cursor-only serena keeps the root\'s context file', inWorld((w) =>
{
    const file = path.join(rootsOf(w).project, roots.FILES.serenaContext);
    const entry = { command: 'uvx', args: ['serena', '--context', file] };
    writeJson(listOf(w, 'project'), { version: 1, own: [], servers: [{ name: 'quiet', scope: 'project', row: 'serena', route: 'local', clients: ['cursor'], entry, key: null }] });
    const inventory = buildInventory({ project: w.project, env: w.env });
    const steps = retireContextSteps({ inventory, platform: process.platform, home: w.home, catalog }, [{ name: 'serena', scope: 'local', old: entry, entry: { command: 'uvx', args: ['serena'] } }]);
    assert.deepStrictEqual(steps.map((step) => step.namedBy), [['quiet']]);
}));

test('a key only Cursor\'s file holds survives another Cursor-only install at Global', inWorld((w) =>
{
    install(w, 'sentry', { route: 'local', scope: 'user' });
    const secret = ['fake', 'sentry', 'value', String(process.pid)].join('-');
    const plain = (value: string) => (): ServerEntry => ({ command: 'npx', args: ['-y', `${SENTRY}@0.0.1`], env: { SENTRY_AUTH_TOKEN: value } });
    rewrite(w, 'global', plain(kept.MARKER), plain(secret));
    const planned = planReal(w, { picks: { memory: { scope: 'user' } }, clients: ['cursor'] });
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
    assert.strictEqual(inCursor(w, 'global')['sentry']?.env?.['SENTRY_AUTH_TOKEN'], secret);
    assert.ok(inCursor(w, 'global')['memory'], 'the new server');
    for (const said of [text, renderPlan(planned), JSON.stringify(planned), JSON.stringify(report), JSON.stringify(readJson(listOf(w, 'global')))])
        assert.ok(!said.includes(secret));

    // another server's entry under the name gives the write no key: it is written empty, with today's note
    writeJson(cursorFileOf(w, 'global'), { mcpServers: { ...inCursor(w, 'global'), sentry: { command: 'npx', args: ['-y', 'another-package@1.0.0'], env: { SENTRY_AUTH_TOKEN: secret } } } });
    const write = present(planned.steps.flatMap((step) => (step.op === 'cursor-write' ? [step] : []))[0], 'the cursor write');
    const outcome = cursorWrite({ ...write, before: ['sentry', 'memory'] }, { env: w.env, project: w.project });
    assert.strictEqual(inCursor(w, 'global')['sentry']?.env?.['SENTRY_AUTH_TOKEN'], '');
    assert.match(outcome.detail, /written empty/);
    assert.ok(!outcome.detail.includes(secret));
}));

test('a pin move names no key of a server it does not write', inWorld(async (w) =>
{
    // sentry is in both apps with no key anywhere: a write of its Cursor copy says it is written empty
    install(w, 'sentry', { route: 'local', scope: 'user' }, ['claude', 'cursor']);
    install(w, 'memory', { scope: 'user' });
    const plain = (value: string): ServerEntry => ({ command: 'npx', args: ['-y', `${SENTRY}@0.0.1`], env: { SENTRY_AUTH_TOKEN: value } });
    writeJson(listOf(w, 'global'), { version: 1, own: [], servers: listed(w).map((server) => ({ ...server, entry: server.name === 'memory' ? pinned(MEMORY, '0.0.1')(server.entry) : plain(kept.MARKER) })) });
    writeJson(cursorFileOf(w, 'global'), { mcpServers: { sentry: plain(''), memory: pinned(MEMORY, '0.0.1')(present(inCursor(w, 'global')['memory'], 'the copy')) } });
    const applied = await run(w, ['--apply', 'cursor-pin:memory~user'], { registry: registryOf(MEMORY, '0.0.1') });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.doesNotMatch(applied.text, /for 'sentry'|written empty/);
}));
