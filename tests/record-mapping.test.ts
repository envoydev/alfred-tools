// recordStep's refusals of a shape the walk never builds (scripts/plan/record.ts and record-resolve.ts): a question, or the
// map of what each label answers, that is not what the walk gives, and an answer that is no label. The steps are made by
// hand - a step with its question replaced - except where a real step already shows the shape.
import test from 'node:test';
import assert from 'node:assert';
import { recordStep } from '../scripts/plan/record.ts';
import { isPicksFile } from '../scripts/plan/files/shapes.ts';
import { advanceTo, attempt, inv, MAC, start, stepOf } from './record-helpers.ts';
import type { State } from './record-helpers.ts';
import type { Picks, Question, WalkStep } from '../scripts/plan/types.ts';

const everyTool = (rows: string[]): State => start(inv(MAC), { rows, walk: 'each', done: ['clients', 'settings'] });
const gitlab = (): State => advanceTo(everyTool(['gitlab']), 'gitlab:questions');
const STATE = gitlab();
const TOOL = 'gitlab';

const question = (id: string, labels: string[]): Question => ({ id, header: id, multiSelect: false, question: id, options: labels.map((label) => ({ label, description: '' })) });

// the result of recordStep for a step of `tool` that asks one question, answered with its first label
function refusalOf(id: string, labels: string[], map: Record<string, unknown> = {}, { tool = TOOL, picks = STATE.picks }: { tool?: string | null; picks?: Picks } = {}): unknown
{
    const asked = question(id, labels);
    const step: WalkStep = { id: 'gitlab:questions', tool, call: [asked], answers: { [id]: map } };
    const { built } = stepOf(STATE);
    return recordStep({ step, built, picks, answers: STATE.answers, chosen: { id: step.id, answers: { [id]: labels[0]! } } });
}

test("a route label that names no route is refused: 'is not a route'", () => {
    assert.deepStrictEqual(refusalOf('route-gitlab', ['Teleport']), { refused: "route-gitlab: 'Teleport' is not a route" });
});

test("a scope label that names no scope is refused: 'is not a scope'", () => {
    assert.deepStrictEqual(refusalOf('scope-gitlab', ['Moon']), { refused: "scope-gitlab: 'Moon' is not a scope" });
});

test('a name label with no backticked name and no Keep is refused', () => {
    assert.deepStrictEqual(refusalOf('name-gitlab', ['Plain words']), { refused: "name-gitlab: 'Plain words' names no registration name" });
});

test('a location label whose map value is no location answer is refused', () => {
    assert.deepStrictEqual(refusalOf('location-gitlab', ['Elsewhere'], { Elsewhere: 'junk' }), { refused: "location-gitlab: 'Elsewhere' has no location entry" });
});

test('a key-name label with no name in its map is refused', () => {
    assert.deepStrictEqual(refusalOf('keyname-gitlab', ['Mystery']), { refused: "keyname-gitlab: 'Mystery' has no key name" });
});

test('a URL-name question the step does not build for its tool is refused', () => {
    assert.deepStrictEqual(refusalOf('urlname-gitlab', ['Mystery'], { Mystery: 'NAME' }), { refused: "urlname-gitlab: 'Mystery' has no URL name" });
});

test('a settings label whose map value is neither keep, change nor an object is refused', () => {
    assert.deepStrictEqual(refusalOf('settings-gitlab', ['Odd'], { Odd: 5 }), { refused: "settings-gitlab: 'Odd' has no settings entry" });
});

test('a root label whose map value names no family and id is refused', () => {
    assert.deepStrictEqual(refusalOf('root-project', ['Odd'], { Odd: 'junk' }), { refused: "root-project: 'Odd' has no root entry" });
    assert.deepStrictEqual(refusalOf('root-project', ['Odd'], { Odd: { family: 'nowhere', id: 'x' } }), { refused: "root-project: 'Odd' has no root entry" });
});

test('an own-server label whose map value has no key and choice is refused', () => {
    assert.deepStrictEqual(refusalOf('own-gitlab', ['Odd'], { Odd: { key: 'mcp:x~user' } }), { refused: "own-gitlab: 'Odd' has no looked-after entry" });
});

test('an apps label whose map value is no list of names is refused, asked for all tools or for one', () => {
    assert.deepStrictEqual(refusalOf('clients', ['Odd'], { Odd: 'claude' }), { refused: "clients: 'Odd' has no list of apps" });
    assert.deepStrictEqual(refusalOf('clients-gitlab', ['Odd'], { Odd: 'claude' }), { refused: "clients-gitlab: 'Odd' has no list of apps" });
});

test('a Shell label whose map value is no boolean is refused', () => {
    assert.deepStrictEqual(refusalOf('exclude-gitlab', ['Odd'], { Odd: 'yes' }), { refused: "exclude-gitlab: 'Odd' has no Shell answer" });
});

test('a walk-settings label whose map value is no string is refused', () => {
    assert.deepStrictEqual(refusalOf('settings', ['Odd'], { Odd: 5 }), { refused: "settings: 'Odd' has no walk entry" });
});

test('a question id with no known prefix is refused', () => {
    assert.deepStrictEqual(refusalOf('mystery-gitlab', ['Odd']), { refused: 'mystery-gitlab: no mapping for this question' });
});

test('a tool question in a step that belongs to no tool is refused', () => {
    assert.deepStrictEqual(refusalOf('route-gitlab', ['Hosted'], {}, { tool: null }), { refused: 'route-gitlab: the step belongs to no tool' });
});

test('an answer that is no label, no label with typed and no other is refused', () => {
    const line = (id: string) => ({ refused: `${id}: an answer is a label, a label with typed, or other` });
    assert.deepStrictEqual(attempt(gitlab(), { 'scope-gitlab': 5 as never }), line('scope-gitlab'));
    assert.deepStrictEqual(attempt(gitlab(), { 'scope-gitlab': true as never }), line('scope-gitlab'));
    assert.deepStrictEqual(attempt(gitlab(), { 'scope-gitlab': { typed: 'x' } as never }), line('scope-gitlab'));
    assert.deepStrictEqual(attempt(gitlab(), { 'scope-gitlab': { label: 5 } as never }), line('scope-gitlab'));
});

test('an Other answer on a question whose one typed option takes settings is refused', () => {
    const state = advanceTo(everyTool(['playwright-chrome']), 'playwright-chrome:keys');
    assert.deepStrictEqual(attempt(state, { 'settings-playwright-chrome': { other: 'A=1' } }), { refused: "settings-playwright-chrome: 'Other' cannot hold settings - give the label and the typed object" });
});

test('a configure step for a target the questions did not build is refused before any answer is read', () => {
    const picks: Picks = { ...STATE.picks, targets: ['mcp:ghost~user'] };
    assert.deepStrictEqual(refusalOf('scope-gitlab', ['Global'], {}, { tool: 'mcp:ghost~user', picks }), { refused: 'mcp:ghost~user: no questions are built for this target' });
});

test('a picks file with a wrong apps field is refused', () =>
{
    assert.strictEqual(isPicksFile({ apps: 'cursor' }), false);
    assert.strictEqual(isPicksFile({ apps: { 'mcp:c7~project': ['cursor'] } }), true);
});
