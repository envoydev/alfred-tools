// scripts/plan/render.ts's text that no other test pins: a plan that cannot be made, and the line of a key by its state.
import test from 'node:test';
import assert from 'node:assert';
import { plan } from '../scripts/plan/plan.ts';
import { renderPlan } from '../scripts/plan/render.ts';
import { inv, MAC } from './record-helpers.ts';
import { pickOne, planOptions } from './plan-helpers.ts';
import type { Plan } from '../scripts/plan/types.ts';

const planFor = (row: string, pick = {}): Plan => plan(inv(MAC), pickOne(row, pick), planOptions('/Users/me'));
const keyLineOf = (made: Plan): string => renderPlan(made).split('\n').find((line) => line.startsWith('Key: ')) ?? '';

test('a plan with an error prints Cannot plan, each error under it, and no step', () => {
    const made = planFor('nope');
    assert.deepStrictEqual(made.errors, ["unknown tool 'nope'"]);
    assert.strictEqual(renderPlan(made), "Cannot plan:\n  ! unknown tool 'nope'\n");
});

test('a key line of the bridge route that is not filled says the server does not start until it is', () => {
    const made = planFor('sentry', { route: 'bridge' });
    const line = keyLineOf(made);
    assert.match(line, /^Key: sentry \(project scope\) - SENTRY_ACCESS_TOKEN; mcp-bridge\.js reads it each time the server starts, from /);
    assert.ok(line.endsWith(' - until then the server does not start.'), line);
});

test('a key line of a filled key ends in Filled and says nothing of a missing value', () => {
    const made = planFor('gitlab');
    const filled = { ...made, keys: made.keys.map((planKey) => ({ ...planKey, filled: true })) };
    const line = keyLineOf(filled);
    assert.ok(line.endsWith('The key is never printed. Filled.'), line);
    assert.ok(!line.includes('Not filled yet'), line);
});
