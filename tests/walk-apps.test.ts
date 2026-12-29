// The walk when Cursor only is among the apps (spec D2, D3): configure asks the apps second, and the scope, key and root
// questions that follow are the ones the plan will accept.
import test from 'node:test';
import assert from 'node:assert';
import { load } from '../scripts/catalog/catalog.ts';
import { allQuestions } from '../scripts/plan/asks-all.ts';
import { targetClientsQuestion } from '../scripts/plan/asks-other.ts';
import { nextQuestion } from '../scripts/plan/walk.ts';
import { plan } from '../scripts/plan/plan.ts';
import { MAC, PROJECT_LIST_FILE, planOptions, registrationOf } from './plan-helpers.ts';
import { advanceTo, inv, record, start, stepOf } from './record-helpers.ts';
import type { State } from './record-helpers.ts';
import type { Inventory } from '../scripts/inventory/types.ts';
import type { ListServer } from '../scripts/mcps-list/types.ts';
import type { Picks, Question } from '../scripts/plan/types.ts';

const catalog = load();
const OPTIONS = { env: {}, home: '/Users/me' };
const HTTP = { type: 'http', url: 'https://mcp.context7.com/mcp' };
const GITHUB_HTTP = { type: 'http', url: 'https://api.githubcopilot.com/mcp/' };
const KEY = 'mcp:c7~project';

const listed = (clients: string[], scope = 'project'): ListServer => ({ name: 'c7', scope, row: 'context7', route: 'remote', clients, entry: HTTP, key: null });
// c7 as a registration, as a list entry with these apps, or both
const c7 = (clients: string[]): Inventory => inv(MAC, {
    registrations: clients.includes('claude') ? [registrationOf('c7', 'project', HTTP, 'context7', 'remote')] : [],
    lists: { project: { file: PROJECT_LIST_FILE, servers: [listed(clients)], own: [] }, global: null },
});

// every step id the walk gives, the first option of each question taken
const stepIds = (inventory: Inventory, picks: Picks): string[] =>
{
    let state: State = start(inventory, picks);
    const ids: string[] = [];
    for (let count = 0; count < 20; count++)
    {
        const { step } = stepOf(state);
        if (step.id === 'done') return ids;
        ids.push(step.id);
        state = record(state);
    }
    throw new Error(`no end: ${ids.join(', ')}`);
};

const textsOf = (...questions: (Question | null | undefined)[]): string => questions.flatMap((question) => (question ? [question.question, ...question.options.flatMap((option) => [option.label, option.description])] : [])).join('\n');
const labelsOf = (question: Question | undefined): string[] => (question?.options ?? []).map((option) => option.label);
const CLAUDE_ONLY_WORDS = /~\/\.claude\.json|mcp-headers\.js|\/mcp(?![\w.])/;

test('configure lists what the server has now first, then the other two', () =>
{
    const labels = (current: string[]) => labelsOf(targetClientsQuestion(KEY, 'c7', current).question);
    assert.deepStrictEqual(labels(['claude', 'cursor']), ['Claude Code and Cursor (Recommended)', 'Claude Code only', 'Cursor only']);
    assert.deepStrictEqual(labels(['claude']), ['Claude Code only (Recommended)', 'Claude Code and Cursor', 'Cursor only']);
    assert.deepStrictEqual(labels(['cursor']), ['Cursor only (Recommended)', 'Claude Code and Cursor', 'Claude Code only']);
    const built = allQuestions(c7(['cursor']), { targets: [KEY] }, catalog, OPTIONS);
    assert.deepStrictEqual(labelsOf(built.targets[KEY]!.clients!.question), labels(['cursor']));
});

test('configure asks the apps second, and first for a Cursor-only server', () =>
{
    assert.deepStrictEqual(stepIds(c7(['claude']), { targets: [KEY] }).slice(0, 2), [`${KEY}:own`, `${KEY}:clients`]);
    const only = stepIds(c7(['cursor']), { targets: [KEY] });
    assert.strictEqual(only[0], `${KEY}:clients`);
    assert.ok(!only.includes(`${KEY}:own`), only.join(', '));
});

test('the scope question follows the apps: no Local, and Cursor\'s files named', () =>
{
    const asked = (clients: string[]) => allQuestions(c7(['claude']), { targets: [KEY], apps: { [KEY]: clients } }, catalog, OPTIONS).targets[KEY]!.questions!.find((question) => question.id === 'scope-context7');
    assert.deepStrictEqual(labelsOf(asked(['claude'])), ['Project (Recommended)', 'Global', 'Local']);
    const only = allQuestions(c7(['cursor']), { targets: [KEY] }, catalog, OPTIONS).targets[KEY]!;
    const scope = only.questions!.find((question) => question.id === 'scope-context7');
    assert.deepStrictEqual(labelsOf(scope), ['Project (Recommended)', 'Global']);
    assert.ok(scope!.options[0]!.description.includes('.cursor/mcp.json'), scope!.options[0]!.description);
    assert.ok(scope!.options[1]!.description.includes('~/.cursor/mcp.json'), scope!.options[1]!.description);
    const texts = textsOf(...only.questions!);
    assert.doesNotMatch(texts, CLAUDE_ONLY_WORDS);
    assert.match(texts, /mcp-bridge\.js reads it/);
});

test('every Cursor-only install question is free of Claude Code\'s files and /mcp', () =>
{
    for (const row of catalog.tools.filter((candidate) => candidate.kind === 'mcp' && candidate.os.includes(MAC.os)))
        for (const routeId of Object.keys(row.routes))
        {
            const picks: Picks = { rows: [row.id], routes: { [row.id]: routeId }, clients: ['cursor'] };
            const tool = allQuestions(inv(MAC), picks, catalog, OPTIONS).tools[row.id]!;
            assert.doesNotMatch(textsOf(...(tool.first ?? []), ...(tool.questions ?? [])), CLAUDE_ONLY_WORDS, `${row.id} ${routeId}`);
        }
});

test('github local for Cursor only asks no scope, and its key name is the global root\'s', () =>
{
    const built = allQuestions(inv(MAC), { rows: ['github'], routes: { github: 'local' }, clients: ['cursor'] }, catalog, OPTIONS);
    assert.ok(!(built.tools['github']!.questions ?? []).some((question) => question.id === 'scope-github'));
    assert.ok(textsOf(built.keyNames!['github']!.question).includes('add it to /Users/me/.alfred-tools/.mcps-secrets'), textsOf(built.keyNames!['github']!.question));
});

test('a Local server with its optional key off keeps Local for Cursor only and is asked no key and no key name', () =>
{
    const entry = { type: 'stdio', command: 'npx', args: ['-y', '@upstash/context7-mcp'] };
    const key = 'mcp:c7~local';
    const server: ListServer = { name: 'c7', scope: 'local', row: 'context7', route: 'local', clients: ['cursor'], entry, key: null };
    const starts: Record<string, Inventory> = {
        'Claude Code has it': inv(MAC, { registrations: [registrationOf('c7', 'local', entry, 'context7', 'local')] }),
        'Cursor only has it': inv(MAC, { lists: { project: { file: PROJECT_LIST_FILE, servers: [server], own: [] }, global: null } }),
    };
    for (const [from, inventory] of Object.entries(starts))
    {
        let state = start(inventory, { targets: [key] });
        const asked: string[] = [];
        for (let count = 0; count < 20; count++)
        {
            const { step, built } = stepOf(state);
            if (step.id === 'done') break;
            asked.push(...(step.call ?? []).map((question) => question.id));
            if (state.picks.apps) assert.strictEqual(built.keyNames?.[key], undefined, from);
            state = record(state, { [`clients-${key}`]: 'Cursor only' });
        }
        assert.ok(asked.includes('scope-context7'), `${from}: ${asked.join(', ')}`);
        assert.deepStrictEqual(asked.filter((id) => id.startsWith('token-') || id.startsWith('keyname-')), [], from);
        assert.deepStrictEqual(state.picks.scopes, { [key]: 'local' }, from);
    }
});

test('a route with no scope in the family ends in the named error', { skip: process.platform === 'win32' && 'NOT RUN: a darwin fixture on a win32 host' }, () =>
{
    const key = 'mcp:github~project';
    const inventory = inv(MAC, {
        registrations: [registrationOf('github', 'project', GITHUB_HTTP, 'github', 'remote')],
        lists: { project: { file: PROJECT_LIST_FILE, servers: [{ name: 'github', scope: 'project', row: 'github', route: 'remote', clients: ['claude', 'cursor'], entry: GITHUB_HTTP, key: null }], own: [] }, global: null },
    });
    const apps = record(advanceTo(start(inventory, { targets: [key] }), `${key}:clients`), { [`clients-${key}`]: 'Cursor only' });
    const route = record(advanceTo(apps, `${key}:route`), { 'route-github': 'Local' });
    const { step } = stepOf(route);
    assert.ok(!(step.call ?? []).some((question) => question.id === 'scope-github'), step.id);
    const done = advanceTo(route, 'done');
    const made = plan(inventory, done.answers, planOptions('/Users/me'));
    assert.match(made.errors.join('\n'), /change the apps first/);
});

test('an install walk of github local for Cursor only asks for the global root', () =>
{
    let state = start(inv(MAC), { rows: ['github'], routes: { github: 'local' }, clients: ['cursor'], walk: 'each', done: ['clients', 'settings'] });
    const ids: string[] = [];
    for (let count = 0; count < 20; count++)
    {
        const step = nextQuestion(state.inventory, state.picks, catalog, OPTIONS);
        if (step.id === 'done') break;
        ids.push(step.id);
        state = record(state, step.id.endsWith(':route') ? { 'route-github': 'Local' } : {});
    }
    assert.ok(ids.includes('root:global'), ids.join(', '));
    assert.ok(!ids.includes('root:project'), ids.join(', '));
});
