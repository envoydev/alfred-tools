// Refusals of the plan that no other test pins: scripts/plan/change.ts (a configure change of a registration the plan must
// leave alone, and a root change with nothing to move) and scripts/plan/pick/target.ts's unknown scope.
import test from 'node:test';
import assert from 'node:assert';
import { plan } from '../scripts/plan/plan.ts';
import { changeOf, inventoryFor, MAC, pickOne, planOptions, registrationOf, usedRoots } from './plan-helpers.ts';

const NPX = { command: 'npx', args: ['-y', 'some-server'] };
const planned = (registration: ReturnType<typeof registrationOf>) => plan(inventoryFor(MAC, { registrations: [registration] }), changeOf(registration, { scope: 'local' }), planOptions('/Users/me'));

test("a change of a managed server whose row the catalog retired is refused: fix removes it", () => {
    const retired = registrationOf('old-server', 'user', NPX, null, null, { own: false, retiredRow: 'serena-old' });
    const p = planned(retired);
    assert.deepStrictEqual(p.errors, ["change: 'old-server' runs serena-old, which the catalog retired - /alfred-tools:fix removes it; it is not changed here"]);
    assert.deepStrictEqual(p.steps, []);
});

test("a change of alfred-code's retired server is refused and left alone", () => {
    const retired = registrationOf('chrome-control', 'local', NPX, 'playwright-chrome', 'local', { alfredRetired: true });
    const p = planned(retired);
    assert.deepStrictEqual(p.errors, ["change: 'chrome-control' is alfred-code's (retired) - left alone"]);
    assert.deepStrictEqual(p.steps, []);
});

test('a change of a registration that names a row the catalog lacks throws the line that names both', () => {
    const lost = registrationOf('ghost', 'user', NPX, 'no-such-row', 'local');
    assert.throws(() => planned(lost), { message: "change: 'ghost' names the catalog row 'no-such-row', which the catalog lacks" });
});

test("a root change for a family that is not 'project' or 'global' is a plan error", () => {
    const p = plan(inventoryFor(MAC), { rootChange: ['nowhere'] }, planOptions('/Users/me'));
    assert.deepStrictEqual(p.errors, ["rootChange: 'nowhere' is not a root family - project or global"]);
    assert.deepStrictEqual(p.steps, []);
});

test('a root change for a family with no root in use says there is nothing to move', () => {
    const inventory = inventoryFor(MAC, { roots: usedRoots(null) });
    const p = plan(inventory, { rootChange: ['project'], roots: { project: { id: 'named', path: 'tools' } } }, planOptions('/Users/me'));
    assert.deepStrictEqual(p.errors, []);
    assert.deepStrictEqual(p.steps, []);
    assert.ok(p.unchanged.includes('rootChange: no project root is in use here - nothing to move'), p.unchanged.join('\n'));
});

test('a pick at a scope that is none of user, project and local is refused by name', () => {
    const p = plan(inventoryFor(MAC), pickOne('gitlab', { scope: 'galaxy' }), planOptions('/Users/me'));
    assert.deepStrictEqual(p.errors, ["gitlab: unknown scope 'galaxy'"]);
    assert.deepStrictEqual(p.steps, []);
});
