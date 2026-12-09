// scripts/plan/repair-tail.ts's repairTail: what a repair says when Cursor's file cannot take a name it was to write.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { apply } from '../scripts/apply/run.ts';
import { buildInventory } from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { repairTail } from '../scripts/plan/repair-tail.ts';
import { world, writeJson } from './helpers.ts';
import type { McpReplaceStep } from '../scripts/plan/types.ts';

test("a repair that would set a server up for Cursor under a name Cursor's file holds says so and writes no Cursor step", () => {
    const w = world();
    try
    {
        const first = plan(buildInventory({ project: w.project, env: w.env }), { clients: ['claude'], picks: { context7: { route: 'remote', scope: 'user', token: false } } }, { home: w.home, env: w.env });
        assert.deepStrictEqual(first.errors, []);
        assert.strictEqual(apply(first, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
        const cursorFile = path.join(w.home, '.cursor', 'mcp.json');
        fs.mkdirSync(path.dirname(cursorFile), { recursive: true });
        writeJson(cursorFile, { mcpServers: { context7: { command: 'my-context7' } } });
        const inventory = buildInventory({ project: w.project, env: w.env });
        const registration = inventory.registrations.find((candidate) => candidate.name === 'context7');
        assert.ok(registration, 'context7 is installed');
        const step: McpReplaceStep = { op: 'mcp-replace', name: 'context7', scope: 'user', old: registration.entry, entry: { ...registration.entry }, row: 'context7', route: 'remote', why: 'a repair' };
        const notes: string[] = [];
        const tail = repairTail(inventory, { platform: process.platform, project: w.project, home: w.home, env: w.env, notes }, [step], { clientsFor: new Map([['mcp:context7~user', ['claude', 'cursor']]]) });
        assert.deepStrictEqual(tail.filter((planStep) => planStep.op === 'cursor-write'), []);
        assert.deepStrictEqual(notes, [`cursor: ${cursorFile} already has context7 - answer cursor-name-context7@${cursorFile} - Cursor's file is left; run /alfred-tools:configure`]);
    }
    finally { w.clean(); }
});
