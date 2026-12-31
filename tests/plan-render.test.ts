// scripts/plan/render.ts's text that no other test pins: a plan that cannot be made, and the line of a key by its state.
import test from 'node:test';
import assert from 'node:assert';
import { plan } from '../scripts/plan/plan.ts';
import { renderPlan, restartLine, appsWritten } from '../scripts/plan/render.ts';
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

// ---- after the apply (spec D7) -----------------------------------------------------------------------------------------

const CURSOR_LINE = 'Restart Cursor, and approve the server when it asks.';
const AFTER_FETCH_LINE = 'After the fetch reports, restart Cursor, and approve the server when it asks.';

test('restartLine gives the caller\'s text for Claude Code, Cursor\'s sentence for Cursor, and both for both', () => {
    assert.strictEqual(restartLine(['claude'], 'Claude text.'), 'Claude text.');
    assert.strictEqual(restartLine(['claude'], 'Claude text.', true), 'Claude text.');
    assert.strictEqual(restartLine([], 'Claude text.'), 'Claude text.');
    assert.strictEqual(restartLine(['cursor'], 'Claude text.'), CURSOR_LINE);
    assert.strictEqual(restartLine(['cursor'], 'Claude text.', true), AFTER_FETCH_LINE);
    assert.strictEqual(restartLine(['claude', 'cursor'], 'Claude text.'), `Claude text. ${CURSOR_LINE}`);
    assert.strictEqual(restartLine(['claude', 'cursor'], 'Claude text.', true), `Claude text. ${AFTER_FETCH_LINE}`);
});

test('appsWritten counts Claude Code for a registration step and Cursor for a cursor-write', () => {
    assert.deepStrictEqual(appsWritten([{ op: 'list-write' }]), []);
    assert.deepStrictEqual(appsWritten([{ op: 'mcp-remove' }]), ['claude']);
    assert.deepStrictEqual(appsWritten([{ op: 'cursor-write' }]), ['cursor']);
    assert.deepStrictEqual(appsWritten([{ op: 'cursor-write' }, { op: 'mcp-add' }, { op: 'mcp-move' }]), ['claude', 'cursor']);
});

const forCursorOnly = (row: string, pick = {}): Plan => plan(inv(MAC), { ...pickOne(row, pick), clients: ['cursor'] }, planOptions('/Users/me'));
const oauthLineOf = (made: Plan): string => renderPlan(made).split('\n').find((line) => line.startsWith('OAuth: ')) ?? '';

test('the plan names Cursor: its apps line, and the sign-in line of a Cursor-only sign-in', () => {
    const made = forCursorOnly('atlassian', { token: false });
    assert.deepStrictEqual(made.errors, []);
    assert.ok(renderPlan(made).split('\n').includes('Apps: Cursor'), renderPlan(made));
    const line = oauthLineOf(made);
    assert.ok(line.includes('in Cursor') && !line.includes('Claude Code'), line);
    const sentry = oauthLineOf(forCursorOnly('sentry', { token: false }));
    assert.ok(sentry.includes('in Cursor') && !sentry.includes('Claude Code'), sentry);
});

test('a root\'s helper needed for Cursor alone is not explained by Claude Code connecting', () => {
    const only = renderPlan(forCursorOnly('context7', { route: 'remote', token: true }));
    assert.ok(only.includes('mcp-headers.js'), only);
    assert.ok(!/each time Claude Code connects/.test(only), only);
    const both = renderPlan(plan(inv(MAC), { ...pickOne('context7', { route: 'remote', token: true }), clients: ['claude', 'cursor'] }, planOptions('/Users/me')));
    assert.ok(both.includes('which reads a hosted key from .mcps-secrets each time Claude Code connects'), both);
});

test('restartLine asks a plain Cursor restart where its file only lost servers, and nothing where it did not change', () => {
    assert.strictEqual(restartLine(['cursor-removed'], 'Claude text.'), 'Restart Cursor.');
    assert.strictEqual(restartLine(['cursor-removed'], 'Claude text.', true), 'After the fetch reports, restart Cursor.');
    assert.strictEqual(restartLine(['claude', 'cursor-removed'], 'Claude text.'), 'Claude text. Restart Cursor.');
    assert.strictEqual(restartLine(['cursor-removed', 'cursor'], 'Claude text.'), CURSOR_LINE);
    assert.strictEqual(restartLine(['cursor-unchanged'], 'Claude text.'), '');
    assert.strictEqual(restartLine(['claude', 'cursor-unchanged'], 'Claude text.'), 'Claude text.');
});

test('appsWritten takes the most a run\'s Cursor writes did', () => {
    const write = (cursor?: string) => ({ op: 'cursor-write', ...(cursor ? { cursor } : {}) });
    assert.deepStrictEqual(appsWritten([write('cursor-unchanged')]), ['cursor-unchanged']);
    assert.deepStrictEqual(appsWritten([write('cursor-unchanged'), write('cursor-removed')]), ['cursor-removed']);
    assert.deepStrictEqual(appsWritten([write('cursor-removed'), write('cursor'), { op: 'mcp-remove' }]), ['claude', 'cursor']);
});
