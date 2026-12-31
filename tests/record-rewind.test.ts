// rewindPick and skipPick (spec D1b, D1c): going back to a pick drops its steps and what they wrote, skipping a tool
// takes its entries out, and the question that asks which pick to change.
import test from 'node:test';
import assert from 'node:assert';
import { resolveSkipTarget, rewindPick, skipPick } from '../scripts/plan/record.ts';
import { rewindQuestion } from '../scripts/plan/asks-other.ts';
import { sendsToOther } from './ask-texts.ts';
import { advanceTo, installed, inv, MAC, record, start, stepOf } from './record-helpers.ts';
import type { State } from './record-helpers.ts';
import { emptyInventory, inWorld, planIn } from './cursor-only-helpers.ts';
import type { World } from './types.ts';
import type { Answers, Picks, RecordResult } from '../scripts/plan/types.ts';

const inventory = inv(MAC);

// the walk to its end, the first option of every question
function walked(rows: string[], extra: Picks = {}, from: State = start(inventory, { rows, ...extra })): State
{
    return advanceTo(from, 'done');
}
const eachWalk = (rows: string[], extra: Picks = {}) => walked(rows, { walk: 'each', done: ['clients', 'settings'], ...extra });
// the whole walk from the first question, each tool set up in turn
const everything = (rows: string[]): State => walked([], {}, record(record(start(inventory, { rows })), { settings: rows.length === 1 ? `Set ${rows[0]} up` : 'Set each tool' }));
const files = (result: RecordResult): { picks: Picks; answers: Answers } =>
{
    assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
    return result;
};
const stepsOf = (picks: Picks, tool: string) => Object.entries(picks.recorded ?? {}).filter(([, step]) => step.tool === tool).map(([id]) => id);

test('rewinding a tool drops its steps and what they wrote, and keeps another tool\'s', () => {
    const state = eachWalk(['gitlab', 'sentry']);
    const before = stepsOf(state.picks, 'gitlab');
    assert.ok(before.length > 0 && state.picks.routes?.['sentry'] !== undefined && state.picks.scopes?.['gitlab'] !== undefined);
    const after = files(rewindPick(state.picks, state.answers, 'gitlab'));
    for (const id of before)
    {
        assert.ok(!after.picks.done!.includes(id), id);
        assert.strictEqual(after.picks.recorded![id], undefined, id);
    }
    assert.strictEqual(after.picks.scopes?.['gitlab'], undefined);
    assert.strictEqual(after.picks.names?.['gitlab'], undefined);
    assert.strictEqual(after.picks.tokens?.['gitlab'], undefined);
    assert.deepStrictEqual(after.answers.picks!['gitlab'], {});
    assert.deepStrictEqual(after.picks.scopes, { sentry: state.picks.scopes['sentry'] });
    assert.deepStrictEqual(after.answers.picks!['sentry'], state.answers.picks!['sentry']);
    assert.deepStrictEqual(stepsOf(after.picks, 'sentry'), stepsOf(state.picks, 'sentry'));
    assert.ok(stepsOf(state.picks, 'sentry').every((id) => after.picks.done!.includes(id)));
    assert.deepStrictEqual(Object.keys(after.picks.routes ?? {}), ['sentry']);
});

test('rewinding does not change its inputs', () => {
    const state = eachWalk(['gitlab']);
    const before = structuredClone({ picks: state.picks, answers: state.answers });
    files(rewindPick(state.picks, state.answers, 'gitlab'));
    assert.deepStrictEqual({ picks: state.picks, answers: state.answers }, before);
});

test('rewinding settings drops every step', () => {
    const state = everything(['gitlab', 'sentry']);
    assert.ok(state.picks.done!.includes('gitlab:questions'));
    const after = files(rewindPick(state.picks, state.answers, 'settings'));
    assert.deepStrictEqual(after.picks.done, []);
    assert.deepStrictEqual(after.picks.recorded, {});
    assert.strictEqual(after.picks.walk, undefined);
    assert.strictEqual(after.picks.clients, undefined);
    assert.strictEqual(after.answers.clients, undefined);
});

test('rewinding clients drops that step and each step that depends on the apps', () => {
    const state = everything(['gitlab']);
    const after = files(rewindPick(state.picks, state.answers, 'clients'));
    const kept = Object.keys(state.picks.recorded!).filter((id) => id !== 'clients' && !/^root:|:(first|questions|keys)$/.test(id));
    assert.deepStrictEqual(Object.keys(after.picks.recorded!), kept);
    assert.ok(kept.includes('settings'), kept.join(', '));
    assert.deepStrictEqual(after.picks.done, state.picks.done!.filter((id) => kept.includes(id)));
    assert.deepStrictEqual([after.picks.walk, after.picks.rows], ['each', ['gitlab']]);
    assert.deepStrictEqual([after.picks.clients, after.answers.clients, after.picks.scopes?.['gitlab']], [undefined, undefined, undefined]);
    assert.deepStrictEqual([after.picks.roots ?? {}, after.answers.roots ?? {}], [{}, {}]);
});

test('rewinding a pick skipped before any of its steps were recorded un-skips it', () => {
    const state = start(inventory, { rows: ['gitlab', 'sentry'], walk: 'each', done: ['clients', 'settings'] });
    const skipped = files(skipPick(state.picks, state.answers, 'gitlab'));
    const back = files(rewindPick(skipped.picks, skipped.answers, 'gitlab'));
    assert.deepStrictEqual(back.picks.skipped, []);
    assert.deepStrictEqual(back.picks.done, skipped.picks.done);
    assert.deepStrictEqual(back.answers, skipped.answers);
    const again = walked([], {}, start(inventory, back.picks, back.answers));
    assert.notStrictEqual(again.answers.picks?.['gitlab'], undefined);
});

test('rewinding a pick that is neither recorded nor skipped is still refused', () => {
    const state = start(inventory, { rows: ['gitlab', 'sentry'], walk: 'each', done: ['clients', 'settings'], skipped: ['sentry'] });
    assert.deepStrictEqual(rewindPick(state.picks, state.answers, 'memory'), { refused: "'memory' has no recorded answer to change" });
});

test('rewinding a pick with no recorded step is refused', () => {
    const state = eachWalk(['gitlab']);
    assert.deepStrictEqual(rewindPick(state.picks, state.answers, 'memory'), { refused: "'memory' has no recorded answer to change" });
    assert.ok('refused' in rewindPick({}, {}, 'settings'));
});

test('a skipped tool is not seeded again after a rewind and a record', () => {
    const state = start(inventory, { rows: ['gitlab', 'sentry'], walk: 'each', done: ['clients', 'settings'] });
    const skipped = files(skipPick(state.picks, state.answers, 'gitlab'));
    const walkedOn = walked([], {}, start(inventory, skipped.picks, skipped.answers));
    const rewound = files(rewindPick(walkedOn.picks, walkedOn.answers, 'sentry'));
    const again = walked([], {}, start(inventory, rewound.picks, rewound.answers));
    assert.strictEqual(again.answers.picks?.['gitlab'], undefined);
    assert.notStrictEqual(again.answers.picks?.['sentry'], undefined);
});

test('rewinding a skipped tool un-skips it, and its record writes it again', () => {
    const state = start(inventory, { rows: ['gitlab'], walk: 'each', done: ['clients', 'settings'] });
    const skipped = files(skipPick(state.picks, state.answers, 'gitlab'));
    const once = walked([], {}, start(inventory, skipped.picks, skipped.answers));
    assert.strictEqual(once.answers.picks?.['gitlab'], undefined);
    const rewound = files(rewindPick(once.picks, once.answers, 'gitlab'));
    assert.deepStrictEqual(rewound.picks.skipped, []);
    const again = walked([], {}, start(inventory, rewound.picks, rewound.answers));
    assert.strictEqual(again.answers.picks!['gitlab']!.scope, 'project');
});

test('a record for a skipped key writes no answers entry', () => {
    const state = eachWalk(['gitlab']);
    const skipped = files(skipPick(state.picks, state.answers, 'gitlab'));
    assert.deepStrictEqual(skipped.picks.skipped, ['gitlab']);
    assert.strictEqual(skipped.answers.picks?.['gitlab'], undefined);
    const again = files(skipPick(skipped.picks, skipped.answers, 'gitlab'));
    assert.deepStrictEqual(again.picks.skipped, ['gitlab']);
    assert.notStrictEqual(state.answers.keyNames?.['gitlab'], undefined);
    const redone = walked([], {}, start(inventory, { rows: ['gitlab'], skipped: ['gitlab'], walk: 'each', done: ['clients', 'settings'] }));
    assert.strictEqual(redone.answers.picks?.['gitlab'], undefined);
    assert.strictEqual(redone.answers.keyNames?.['gitlab'], undefined);
    assert.strictEqual(redone.answers.settings?.['gitlab'], undefined);
    assert.strictEqual(redone.answers.urlNames?.['gitlab'], undefined);
});

test('skipping removes its install and configure entries, and a pick that is not asked is refused', () => {
    const answers: Answers = { picks: { gitlab: { scope: 'user' }, sentry: {} }, change: { 'mcp:a~local': { row: 'a', route: 'remote' } } };
    const installSkip = files(skipPick({ rows: ['gitlab', 'sentry'] }, answers, 'gitlab'));
    assert.deepStrictEqual(installSkip.answers.picks, { sentry: {} });
    const configureSkip = files(skipPick({ targets: ['mcp:a~local'] }, answers, 'mcp:a~local'));
    assert.deepStrictEqual(configureSkip.answers.change, {});
    assert.deepStrictEqual(skipPick({ rows: ['gitlab'] }, answers, 'memory'), { refused: "'memory' is not a pick of this run" });
});

test('rewinding a configure root change takes it out of the array without a hole', () => {
    const picks: Picks = { done: ['root-project', 'root-global'], recorded: {
        'root-project': { tool: 'mcp:a~local', picks: [['roots', 'project']], answers: [['roots', 'project'], ['rootChange', 'project']] },
        'root-global': { tool: null, picks: [['roots', 'global']], answers: [['roots', 'global'], ['rootChange', 'global']] },
    } };
    const answers: Answers = { roots: { project: { id: 'x' }, global: { id: 'y' } }, rootChange: ['project', 'global'] };
    const after = files(rewindPick(picks, answers, 'mcp:a~local'));
    assert.deepStrictEqual(after.answers.rootChange, ['global']);
    assert.deepStrictEqual(after.answers.roots, { global: { id: 'y' } });
});

test('rewinding tolerates a path whose parent is already gone', () => {
    const picks: Picks = { done: ['a:questions'], recorded: { 'a:questions': { tool: 'a', picks: [['routes', 'a']], answers: [['change', 'k', 'route'], ['rootChange', 'project']] } } };
    const after = files(rewindPick(picks, {}, 'a'));
    assert.deepStrictEqual(after, { picks: { done: [], recorded: {} }, answers: {} });
});

const ids = (picks: string[]): Picks => ({ recorded: Object.fromEntries(picks.map((tool) => [`${tool}:questions`, { tool, picks: [], answers: [] }])) });
const labelOf = (pick: string) => pick.toUpperCase();

test('rewindQuestion offers the last recorded pick first, then Change nothing, in at most four options', () => {
    const asked = rewindQuestion(ids(['a', 'b', 'c']), labelOf)!;
    assert.deepStrictEqual(asked.question.options.map((option) => option.label), ['C (Recommended)', 'B', 'A', 'Change nothing']);
    assert.deepStrictEqual([asked.question.id, asked.question.header, asked.question.multiSelect, asked.question.question], ['rewind', 'Change', false, 'Which answers do you want to change?']);
    assert.deepStrictEqual(asked.answers, { 'C (Recommended)': 'c', B: 'b', A: 'a', 'Change nothing': '' });
    assert.strictEqual(rewindQuestion(ids(['a', 'b', 'c', 'd']), labelOf)!.question.options.length, 4);
});

test('rewindQuestion with more than three picks offers two, Another one and Change nothing, and no text sendsToOther', () => {
    const asked = rewindQuestion(ids(['a', 'b', 'c', 'd', 'e']), labelOf)!;
    assert.deepStrictEqual(asked.question.options.map((option) => option.label), ['E (Recommended)', 'D', 'Another one', 'Change nothing']);
    assert.strictEqual(asked.question.options[2]!.description, 'named next');
    assert.strictEqual(asked.answers['Another one'], 'another');
    assert.strictEqual(asked.answers['Change nothing'], '');
    assert.deepStrictEqual(rewindQuestion(ids(['a', 'b', 'c', 'd']), labelOf)!.question.options.map((option) => option.label), ['D (Recommended)', 'C', 'Another one', 'Change nothing']);
    const texts = [asked.question.question, asked.question.header, ...asked.question.options.flatMap((option) => [option.label, option.description])];
    assert.ok(texts.every((text) => !sendsToOther(text)));
});

test('rewindQuestion with one pick offers Change nothing, and with none returns null', () => {
    const asked = rewindQuestion(ids(['a']), labelOf)!;
    assert.deepStrictEqual(asked.question.options.map((option) => option.label), ['A (Recommended)', 'Change nothing']);
    assert.strictEqual(asked.question.options[1]!.description, 'go back to the plan');
    assert.strictEqual(asked.answers['Change nothing'], '');
    assert.strictEqual(rewindQuestion({}, labelOf), null);
});

test('rewindQuestion lists a pick once even when it has several steps', () => {
    const picks: Picks = { recorded: { 'a:route': { tool: 'a', picks: [], answers: [] }, 'b:questions': { tool: 'b', picks: [], answers: [] }, 'a:questions': { tool: 'a', picks: [], answers: [] }, clients: { tool: null, picks: [], answers: [] }, settings: { tool: null, picks: [], answers: [] } } };
    assert.deepStrictEqual(rewindQuestion(picks, labelOf)!.question.options.map((option) => option.label), ['SETTINGS (Recommended)', 'CLIENTS', 'Another one', 'Change nothing']);
    const { 'b:questions': _left, ...rest } = picks.recorded!;
    const three: Picks = { recorded: rest };
    assert.deepStrictEqual(rewindQuestion(three, labelOf)!.question.options.map((option) => option.label), ['SETTINGS (Recommended)', 'CLIENTS', 'A', 'Change nothing']);
});

test('rewindQuestion keeps every label unique, so each pick maps to its own value', () => {
    const asked = rewindQuestion(ids(['a', 'b', 'c']), () => 'same')!;
    const labels = asked.question.options.map((option) => option.label.replace(' (Recommended)', ''));
    assert.strictEqual(new Set(labels).size, 4);
    assert.deepStrictEqual(Object.values(asked.answers).sort(), ['', 'a', 'b', 'c']);
    assert.ok(labels.slice(1, 3).every((label) => label.startsWith('same')));
});

test('rewinding settings also clears the skipped tools, so a skipped tool can come back', () => {
    const state = start(inventory, { rows: ['gitlab', 'sentry'], walk: 'each', done: ['clients', 'settings'] });
    const skipped = files(skipPick(state.picks, state.answers, 'gitlab'));
    const walkedOn = walked([], {}, start(inventory, skipped.picks, skipped.answers));
    assert.deepStrictEqual(walkedOn.picks.skipped, ['gitlab']);
    const rewound = files(rewindPick(walkedOn.picks, walkedOn.answers, 'settings'));
    assert.deepStrictEqual(rewound.picks.skipped, []);
    const again = walked([], {}, start(inventory, rewound.picks, rewound.answers));
    assert.notStrictEqual(again.answers.picks?.['gitlab'], undefined);
});

test('a row id names the one configure target of that row, and is refused when several share it', () => {
    const rowOf = (target: string) => ({ 'mcp:s~user': 'sentry', 'mcp:s~local': 'sentry', 'mcp:g~user': 'gitlab' })[target];
    const picks: Picks = { targets: ['mcp:s~user', 'mcp:s~local', 'mcp:g~user'] };
    assert.deepStrictEqual(resolveSkipTarget(picks, 'gitlab', rowOf), { pick: 'mcp:g~user' });
    assert.deepStrictEqual(resolveSkipTarget(picks, 'mcp:s~local', rowOf), { pick: 'mcp:s~local' });
    assert.deepStrictEqual(resolveSkipTarget({ rows: ['gitlab'] }, 'gitlab', rowOf), { pick: 'gitlab' });
    assert.deepStrictEqual(resolveSkipTarget(picks, 'sentry', rowOf), { refused: "'sentry' names 2 targets (mcp:s~user, mcp:s~local): skip one by its key" });
    assert.deepStrictEqual(resolveSkipTarget(picks, 'memory', rowOf), { refused: "'memory' is not a pick of this run" });
});

test('rewind drops the apps answer', () =>
{
    const registration = installed('gitlab', { scope: 'user' });
    const key = `mcp:${registration.name}~user`;
    const state = advanceTo(start(inv(MAC, { registrations: [registration] }), { targets: [key] }), 'done');
    assert.deepStrictEqual(state.picks.apps, { [key]: ['claude'] });
    const after = files(rewindPick(state.picks, state.answers, key));
    assert.strictEqual(after.picks.apps?.[key], undefined);
});

// the walk to its end, a label named per question in the place of its first option: the end state and what was asked
function walkOn(from: State, labels: Record<string, string>): { state: State; asked: string[] }
{
    let state = from;
    const asked: string[] = [];
    for (let count = 0; count < 60; count++)
    {
        const { step } = stepOf(state);
        if (step.id === 'done') return { state, asked };
        asked.push(...(step.call ?? []).map((question) => question.id));
        state = record(state, labels);
    }
    throw new Error(`no end: ${asked.join(', ')}`);
}

// rows installed for `first`, then the apps answered again with `second`; each walk takes `labels`, else the first option
function changedApps(w: World, rows: string[], first: string, second: string, labels: Record<string, string>): { state: State; asked: string[] }
{
    const before = walkOn(start(emptyInventory(w), { rows }), { ...labels, clients: first, settings: rows.length === 1 ? `Set ${rows[0]} up` : 'Set each tool' }).state;
    const rewound = files(rewindPick(before.picks, before.answers, 'clients'));
    const after = walkOn({ inventory: before.inventory, picks: rewound.picks, answers: rewound.answers }, { 'route-github': 'Local', 'route-context7': 'Local', clients: second });
    assert.deepStrictEqual(planIn(w, after.state.inventory, after.state.answers).errors, []);
    return after;
}

const LOCAL_ROUTES = { 'route-github': 'Local', 'route-context7': 'Local' };

test('apps changed from Claude Code only to Cursor only: each scope is asked again and the plan has no error', inWorld((w) =>
{
    const rows = ['github', 'context7', 'memory', 'playwright-chrome'];
    const { state, asked } = changedApps(w, rows, 'Claude Code only', 'Cursor only', { ...LOCAL_ROUTES, 'scope-context7': 'Local', 'scope-memory': 'Local', 'scope-playwright-chrome': 'Local' });
    for (const row of ['context7', 'memory', 'playwright-chrome']) assert.ok(asked.includes(`scope-${row}`), `${row}: ${asked.join(', ')}`);
    // one scope left: no question
    assert.ok(!asked.includes('scope-github'), asked.join(', '));
    assert.ok(!Object.values(state.picks.scopes ?? {}).includes('local'), JSON.stringify(state.picks.scopes));
}));

test('apps changed from Cursor only to Claude Code only: the scope is asked and no unused root stays in the file', inWorld((w) =>
{
    const { state, asked } = changedApps(w, ['github'], 'Cursor only', 'Claude Code only', LOCAL_ROUTES);
    assert.ok(asked.includes('scope-github'), asked.join(', '));
    assert.deepStrictEqual(Object.keys(state.picks.roots ?? {}), ['project']);
    assert.deepStrictEqual(Object.keys(state.answers.roots ?? {}), ['project']);
}));
