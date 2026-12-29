// update --check --json prints the offers for the command to read: a registration's secret is masked there, and only
// there - what the apply writes is what the registration holds.
import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { applyIn, inWorld, planReal } from './cursor-only-helpers.ts';
import { ago, fakeRegistry, localReg, reAdd, run } from './update-helpers.ts';
import { present, readCursor, serverOf, writeJson } from './helpers.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { bumpEntry } from '../scripts/update/offers-plugins.ts';
import { MARKER } from '../scripts/core/kept.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const catalog = load();
const memory = present(catalog.byId.get('memory')?.routes['local']?.package, 'memory\'s package');
const OLDER = '0.0.1';
const NEWER = '9999.0.0';
const registry = fakeRegistry({ [`${memory.registry}:${memory.name}`]: [{ version: OLDER, time: ago(60) }, { version: NEWER, time: ago(8) }] });
// a secret with no key shape, built at run time
const VALUE = 'plain-' + 'x'.repeat(12);
const behindWithSecret = (entry: ServerEntry): ServerEntry =>
{
    const older = present(bumpEntry(entry, memory.name, OLDER, '2026-01-01T00:00:00Z'), 'an entry with a pin');
    return { ...older, env: { ...older.env, MY_TOKEN: VALUE } };
};

const SCOPES = {
    project: (w: World) =>
    {
        const file = path.join(w.project, '.mcp.json');
        const doc = readCursor(file);
        writeJson(file, { ...doc, mcpServers: { ...doc.mcpServers, memory: behindWithSecret(serverOf(doc.mcpServers, 'memory')) } });
        return () => serverOf(readCursor(file).mcpServers, 'memory');
    },
    local: (w: World) =>
    {
        reAdd(w, 'memory', behindWithSecret(localReg(w, 'memory').entry));
        return () => localReg(w, 'memory').entry;
    },
} as const;

for (const [scope, seed] of Object.entries(SCOPES))
    test(`update --check --json prints no secret of a ${scope} registration, and the apply keeps it`, inWorld(async (w) =>
    {
        const { report, text } = applyIn(w, planReal(w, { picks: { memory: { scope } }, clients: ['claude'] }));
        assert.strictEqual(report.failed, null, text);
        const registration = seed(w);
        const checked = await run(w, ['--check', '--json', '--no-refresh'], { registry });
        assert.ok(!checked.text.includes(VALUE), 'the check prints the secret');
        const found = JSON.parse(checked.text) as { offers: { id: string; old?: ServerEntry; entry?: ServerEntry }[] };
        const offer = present(found.offers.find((candidate) => candidate.id === `mcp:memory~${scope}`), 'the pin offer');
        assert.deepStrictEqual([offer.old?.env?.['MY_TOKEN'], offer.entry?.env?.['MY_TOKEN']], [MARKER, MARKER]);
        const applied = await run(w, ['--apply', `mcp:memory~${scope}`, '--no-refresh'], { registry });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.ok(!applied.text.includes(VALUE), 'the apply prints the secret');
        assert.strictEqual(registration().env?.['MY_TOKEN'], VALUE);
        assert.ok(registration().args?.some((argument) => String(argument).includes(NEWER)), 'the pin moved');
    }));
