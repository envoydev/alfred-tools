// A Cursor-only pin move works from the list and Cursor's file as they stand at its turn (spec D8): an upgrade earlier in
// the same run stays, and a server that needs no move any more is left.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, cursorFileOf, inCursor, inWorld, listed, listOf, planReal, rootsOf } from './cursor-only-helpers.ts';
import { ago, fakeRegistry, run } from './update-helpers.ts';
import { present, writeJson } from './helpers.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { bumpEntry } from '../scripts/update/offers-plugins.ts';
import { pinnedVersion } from '../scripts/inventory/fingerprint.ts';
import { mcpRemotePackage } from '../scripts/entries/sign-in.ts';
import * as roots from '../scripts/roots/roots.ts';
import { launcherParts } from '../scripts/entries/launcher.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { PickAnswer } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const BRIDGE = mcpRemotePackage(load()).name;
const SENTRY = present(load().byId.get('sentry')?.routes['local']?.package, "sentry's package").name;
const NEWER = '9999.0.0';
const V1 = 'https://mcp.atlassian.com/v1/mcp';
const V2 = /https:\/\/mcp\.atlassian\.com\/v2\//;
const versions = { [`npm:${BRIDGE}`]: [{ version: '0.0.1', time: ago(60) }, { version: NEWER, time: ago(8) }] };
const registry = () => fakeRegistry(versions);
// the files changed after the check read them: at the registry lookup, which follows the read
const changedMeanwhile = (change: () => void) =>
{
    const base = registry();
    return { ...base, versionsOf: async (registryName: string, name: string) => { change(); return base.versionsOf(registryName, name); } };
};
const pinned = (version: string) => (entry: ServerEntry): ServerEntry => present(bumpEntry(entry, BRIDGE, version, '2026-01-01T00:00:00Z'), 'an entry that pins mcp-remote');

// A Cursor-only atlassian as an older install left it: mcp-remote at an old pin and, for `url`, the endpoint of then.
function installOld(w: World, url: (argument: string) => string = (argument) => argument): void
{
    fs.mkdirSync(rootsOf(w).project, { recursive: true });
    fs.writeFileSync(path.join(rootsOf(w).project, roots.FILES.secrets), 'ATLASSIAN_CLIENT_NAME=Ann\n');
    const pick: PickAnswer = { token: false, scope: 'project' };
    const { report, text } = applyIn(w, planReal(w, { picks: { atlassian: pick }, clients: ['cursor'] }));
    assert.strictEqual(report.failed, null, text);
    rewrite(w, (entry) => pinned('0.0.1')({ ...entry, args: (entry.args ?? []).map((argument) => url(String(argument))) }));
}
function rewrite(w: World, change: (entry: ServerEntry) => ServerEntry): void
{
    writeJson(listOf(w, 'project'), { version: 1, own: [], servers: listed(w).map((server) => ({ ...server, entry: change(server.entry) })) });
    writeJson(cursorFileOf(w, 'project'), { mcpServers: Object.fromEntries(Object.entries(inCursor(w, 'project')).map(([name, entry]) => [name, change(entry)])) });
}
const bothFiles = (w: World): ServerEntry[] => [present(listed(w)[0], 'the listed server').entry, present(inCursor(w, 'project')['atlassian'], 'the copy')];
const textOfFiles = (w: World): string => [listOf(w, 'project'), cursorFileOf(w, 'project')].map((file) => fs.readFileSync(file, 'utf8')).join('');

const textOfGlobal = (w: World): string => [listOf(w, 'global'), cursorFileOf(w, 'global')].map((file) => fs.readFileSync(file, 'utf8')).join('');

test('a pin move after an upgrade in the same run keeps the upgrade', inWorld(async (w) =>
{
    installOld(w, (argument) => (V2.test(argument) ? V1 : argument));
    assert.ok(textOfFiles(w).includes(V1), 'the old endpoint');
    const applied = await run(w, ['--apply', 'all'], { registry: registry() });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.match(applied.text, /atlassian-v2/);
    for (const entry of bothFiles(w))
    {
        assert.match(JSON.stringify(entry.args), V2);
        assert.strictEqual(pinnedVersion(entry, BRIDGE), NEWER);
    }
}));

test('a pin already at the offered version by its turn is left as written', inWorld(async (w) =>
{
    installOld(w);
    let after = '';
    const applied = await run(w, ['--apply', 'cursor-pin:atlassian~project'], { registry: changedMeanwhile(() => { rewrite(w, pinned(NEWER)); after = textOfFiles(w); }) });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.match(applied.text, /atlassian \(project, Cursor\): already done by an earlier step in this run/);
    assert.strictEqual(textOfFiles(w), after);
}));

test('a server gone by the pin move\'s turn is left', inWorld(async (w) =>
{
    installOld(w);
    let after = '';
    const gone = (): void => { writeJson(listOf(w, 'project'), { version: 1, own: [], servers: [] }); after = textOfFiles(w); };
    const applied = await run(w, ['--apply', 'cursor-pin:atlassian~project'], { registry: changedMeanwhile(gone) });
    assert.strictEqual(applied.code, 1, applied.text);
    assert.match(applied.text, /atlassian \(project, Cursor\): rewritten earlier in this run and no longer pins mcp-remote - left/);
    assert.strictEqual(textOfFiles(w), after);
}));

// a plain keyed entry whose field is a ${VAR} reference holds no key the list masks, so it has both offers
test('a pin move after key-to-launcher in the same run keeps the launcher', inWorld(async (w) =>
{
    const root = path.join(w.home, '.alfred-tools');
    const secret = ['fake', 'sentry', 'value', String(process.pid)].join('-');
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, roots.FILES.secrets), `SENTRY_ACCESS_TOKEN=${secret}\n`);
    const { report, text } = applyIn(w, planReal(w, { picks: { sentry: { route: 'local', scope: 'user' } }, clients: ['cursor'] }));
    assert.strictEqual(report.failed, null, text);
    const plain: ServerEntry = { command: 'npx', args: ['-y', `${SENTRY}@0.0.1`], env: { SENTRY_ACCESS_TOKEN: '${SENTRY_ACCESS_TOKEN}' } };
    writeJson(listOf(w, 'global'), { version: 1, own: [], servers: listed(w).map((server) => ({ ...server, entry: plain, key: 'SENTRY_ACCESS_TOKEN' })) });
    writeJson(cursorFileOf(w, 'global'), { mcpServers: { sentry: plain } });
    const both = { [`npm:${SENTRY}`]: [{ version: '0.0.1', time: ago(60) }, { version: NEWER, time: ago(8) }], ...versions };
    const applied = await run(w, ['--apply', 'upgrade:key-to-launcher:sentry~user,cursor-pin:sentry~user'], { registry: fakeRegistry(both) });
    assert.strictEqual(applied.code, 0, applied.text);
    for (const entry of [present(listed(w)[0], 'sentry').entry, present(inCursor(w, 'global')['sentry'], 'the copy')])
    {
        assert.ok(launcherParts(entry), JSON.stringify(entry.args));
        assert.strictEqual(pinnedVersion(entry, SENTRY), NEWER);
    }
    assert.ok(!applied.text.includes(secret) && !textOfGlobal(w).includes(secret));
}));

// Cursor's file as the user left it after the check: the pin move writes nothing over it
const changedCopy: [string, (servers: Record<string, ServerEntry>) => Record<string, ServerEntry>, RegExp][] = [
    ['edited', (servers) => ({ ...servers, atlassian: { ...present(servers['atlassian'], 'the copy'), env: { ...servers['atlassian']?.env, MINE: '1' } } }), /was changed by hand/],
    ['removed', () => ({}), /is gone from/],
];
for (const [how, change, reason] of changedCopy)
    test(`a copy ${how} in Cursor's file after the check is left: nothing is written and the offer is not done`, inWorld(async (w) =>
    {
        installOld(w);
        let after = '';
        const meanwhile = () =>
        {
            writeJson(cursorFileOf(w, 'project'), { mcpServers: change(inCursor(w, 'project')) });
            after = textOfFiles(w);
        };
        const applied = await run(w, ['--apply', 'cursor-pin:atlassian~project'], { registry: changedMeanwhile(meanwhile) });
        assert.strictEqual(applied.code, 1, applied.text);
        const line = present(applied.text.split('\n').find((candidate) => candidate.startsWith('CHECK  atlassian (project, Cursor)')), applied.text);
        assert.match(line, reason);
        assert.match(line, /\/alfred-tools:fix/);
        assert.strictEqual(textOfFiles(w), after);
    }));

test('a pin move leaves another server\'s copy changed by hand as it is', inWorld(async (w) =>
{
    installOld(w);
    const { report, text } = applyIn(w, planReal(w, { picks: { memory: { scope: 'project' } }, clients: ['cursor'] }));
    assert.strictEqual(report.failed, null, text);
    const servers = inCursor(w, 'project');
    const edited = { ...present(servers['atlassian'], 'the copy'), env: { ...servers['atlassian']?.env, MINE: '1' } };
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { ...servers, atlassian: edited } });
    const listedMemory = present(listed(w).find((server) => server.name === 'memory'), 'memory on the list').entry;
    const memoryPackage = present(load().byId.get('memory')?.routes[present(listed(w).find((server) => server.name === 'memory')?.route, 'its route')]?.package, 'memory\'s package');
    const installed = present(pinnedVersion(listedMemory, memoryPackage.name), 'memory is pinned');
    const releases = fakeRegistry({ ...versions, [`${memoryPackage.registry}:${memoryPackage.name}`]: [{ version: installed, time: ago(60) }, { version: NEWER, time: ago(8) }] });
    const applied = await run(w, ['--apply', 'all'], { registry: releases });
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(pinnedVersion(present(inCursor(w, 'project')['memory'], 'memory\'s copy'), memoryPackage.name), NEWER, applied.text);
    assert.deepStrictEqual(inCursor(w, 'project')['atlassian'], edited);
}));
