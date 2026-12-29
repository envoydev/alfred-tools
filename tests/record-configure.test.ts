// recordStep, configure side (spec D1): each configure answer recordStep writes to `change` as one test - the answer that changes
// something is written to the target's `change` entry, the one that keeps what it has now is not.
import test from 'node:test';
import assert from 'node:assert';
import { recordStep } from '../scripts/plan/record.ts';
import { advanceTo, answersFor, installed, inv, MAC, record, recorded, start, stepOf } from './record-helpers.ts';
import { emptyInventory, inWorld, planIn, rootsOf, setUp } from './cursor-only-helpers.ts';
import { planOptions } from './plan-helpers.ts';
import { plan } from '../scripts/plan/plan.ts';
import type { State } from './record-helpers.ts';
import type { PickAnswer } from '../scripts/plan/types.ts';

// a configure walk over one installed row, its own question already answered
function target(row: string, answers: PickAnswer = {}, extra: Record<string, unknown> = {}): { state: State; key: string; change: (state: State) => PickAnswer | null | undefined }
{
    const registration = installed(row, answers);
    const key = `mcp:${registration.name}~${registration.scope}`;
    const state = start(inv(MAC, { registrations: [registration], ...extra }), { targets: [key], done: [`${key}:own`], existing: { [key]: 'manage' } });
    return { state, key, change: (next) => next.answers.change?.[key] };
}

test('route, when it is not current.route', () => {
    const { state, key, change } = target('sentry', { route: 'bridge', scope: 'user' });
    const route = advanceTo(state, `${key}:route`);
    assert.deepStrictEqual(change(record(route, { 'route-sentry': 'Hosted' })), { row: 'sentry', route: 'remote' });
    const kept = record(route, { 'route-sentry': 'Bridge' });
    assert.strictEqual(change(kept), undefined);
    assert.deepStrictEqual(kept.picks.routes, { [key]: 'bridge' });
});

test('scope, when it is not current.scope', () => {
    const { state, key, change } = target('gitlab', { scope: 'user', token: false });
    const questions = advanceTo(state, `${key}:questions`);
    assert.deepStrictEqual(change(record(questions, { 'scope-gitlab': 'Project' })), { row: 'gitlab', scope: 'project' });
    assert.deepStrictEqual(record(questions, { 'scope-gitlab': 'Project' }).picks.scopes, { [key]: 'project' });
});

test("name 'Keep ...' writes nothing; 'Use `x`' and a name typed write the name", () => {
    const { state, key, change } = target('gitlab', { scope: 'user', token: false });
    const questions = advanceTo(state, `${key}:questions`);
    const kept = record(questions);
    assert.deepStrictEqual([change(kept), kept.picks.names], [undefined, { [key]: 'keep' }]);
    assert.deepStrictEqual(change(record(questions, { 'name-gitlab': 'Use `shop-gitlab`' })), { row: 'gitlab', name: 'shop-gitlab' });
    assert.deepStrictEqual(change(record(questions, { 'name-gitlab': { other: 'my-gitlab' } })), { row: 'gitlab', name: 'my-gitlab' });
});

test("location 'The folder it uses now' writes nothing, another label writes its entry, a folder typed is a path", () => {
    const { state, key, change } = target('playwright-chrome', { scope: 'local', location: { side: 'path', path: '/work/shop/tools/pw' } });
    const questions = advanceTo(state, `${key}:questions`);
    const labels = stepOf(questions).step.call!.find((question) => question.id === 'location-playwright-chrome')!.options.map((option) => option.label);
    assert.strictEqual(labels[0], 'The folder it uses now (Recommended)');
    assert.strictEqual(change(record(questions)), undefined);
    assert.deepStrictEqual(change(record(questions, { 'location-playwright-chrome': labels[1]! })), { row: 'playwright-chrome', location: { side: 'project' } });
});

test("next.set with side 'keep' writes nothing: the folder it uses now stays", () => {
    const { state, key, change } = target('playwright-chrome', { scope: 'user' });
    const questions = advanceTo(state, `${key}:questions`);
    assert.deepStrictEqual(stepOf(questions).step.set, { location: { side: 'keep' } });
    const next = record(questions);
    assert.strictEqual(change(next), undefined);
    assert.deepStrictEqual(next.picks.recorded![`${key}:questions`]!.answers, []);
});

test("next.set of another side is written as the target's location", () => {
    const { state, key, change } = target('playwright-chrome', { scope: 'user' });
    const questions = advanceTo(state, `${key}:questions`);
    const { step, built } = stepOf(questions);
    const moved = recordStep({ step: { ...step, set: { location: { side: 'project' } } }, built, picks: questions.picks, answers: questions.answers, chosen: { id: step.id, answers: answersFor(step) } });
    assert.deepStrictEqual(recorded(moved).answers.change?.[key], { row: 'playwright-chrome', location: { side: 'project' } });
    assert.strictEqual(change(questions), undefined);
});

test("browser 'A browser binary I name' writes the path typed; 'Default for this engine' empties a binary it has now", () => {
    const fresh = target('playwright-chrome', { scope: 'user' });
    const named = record(advanceTo(fresh.state, `${fresh.key}:questions`), { 'browser-playwright-chrome': { label: 'A browser binary I name', typed: '/opt/chrome' } });
    assert.strictEqual(fresh.change(named)?.executablePath, '/opt/chrome');
    const has = target('playwright-chrome', { scope: 'user', executablePath: '/opt/chrome' });
    const questions = advanceTo(has.state, `${has.key}:questions`);
    assert.strictEqual(has.change(record(questions, { 'browser-playwright-chrome': 'Default for this engine' }))?.executablePath, '');
    assert.strictEqual(has.change(record(questions)), undefined);
});

test('API key, when it is not first', () => {
    const { state, key, change } = target('gitlab', { scope: 'user', token: false });
    const questions = advanceTo(state, `${key}:questions`);
    const keyed = record(questions, { 'token-gitlab': 'Use a key from .mcps-secrets' });
    assert.deepStrictEqual([change(keyed), keyed.picks.tokens], [{ row: 'gitlab', token: true }, { [key]: true }]);
    assert.deepStrictEqual([change(record(questions)), record(questions).picks.tokens], [undefined, { [key]: false }]);
});

test('host: a self-managed host typed, the hosted host or a region when it is not first', () => {
    const fresh = target('gitlab', { scope: 'user', token: false });
    const typed = record(advanceTo(fresh.state, `${fresh.key}:questions`), { 'host-gitlab': { label: 'A self-managed host', typed: 'git.corp.example' } });
    assert.deepStrictEqual(fresh.change(typed), { row: 'gitlab', params: { host: 'git.corp.example' } });
    const own = target('gitlab', { scope: 'user', token: false, params: { host: 'git.corp.example' } });
    const questions = advanceTo(own.state, `${own.key}:questions`);
    assert.deepStrictEqual(own.change(record(questions, { 'host-gitlab': 'gitlab.com' })), { row: 'gitlab', params: { host: 'gitlab.com' } });
    assert.strictEqual(own.change(record(questions)), undefined);
    const sonar = target('sonarqube', { scope: 'user', params: { host: 'api.sonarqube.us' } });
    const region = advanceTo(sonar.state, `${sonar.key}:questions`);
    assert.deepStrictEqual(sonar.change(record(region, { 'host-sonarqube': 'SonarQube Cloud' })), { row: 'sonarqube', params: { host: 'api.sonarcloud.io' } });
    assert.strictEqual(sonar.change(record(region)), undefined);
});

test('key name, when it is not first: a name typed goes to keyNames, and no change entry is made', () => {
    const { state, key, change } = target('gitlab', { scope: 'user', token: true });
    const keys = advanceTo(state, `${key}:keys`);
    assert.deepStrictEqual(record(keys, { 'keyname-gitlab': { label: 'A name you choose', typed: 'MY_GITLAB' } }).answers.keyNames, { [key]: 'MY_GITLAB' });
    assert.strictEqual(change(record(keys, { 'keyname-gitlab': { label: 'A name you choose', typed: 'MY_GITLAB' } })), undefined);
    assert.strictEqual(record(keys).answers.keyNames, undefined);
});

test('URL name, when it is not first', () => {
    const { state, key } = target('sentry', { route: 'bridge', scope: 'user' });
    const keys = advanceTo(state, `${key}:keys`);
    const next = record(keys, { 'urlname-sentry-SENTRY_ORG': { label: 'A name you choose', typed: 'ACME_ORG' } });
    assert.deepStrictEqual(next.answers.urlNames, { [key]: { SENTRY_ORG: 'ACME_ORG' } });
    assert.strictEqual(record(keys).answers.urlNames, undefined);
});

test("settings: pairs typed after 'Change or add a setting'; 'Keep these settings' nothing", () => {
    const { state, key } = target('serena', { scope: 'local' });
    const keys = advanceTo(state, `${key}:keys`);
    assert.deepStrictEqual(record(keys, { 'settings-serena': { label: 'Change or add a setting', typed: { SERENA_LOG: 'debug' } } }).answers.settings, { [key]: { SERENA_LOG: 'debug' } });
    assert.strictEqual(record(keys).answers.settings, undefined);
});

test('tools (sonarqube), when it is not first: the answer, toolsets typed in', () => {
    const { state, key } = target('sonarqube', { scope: 'user' });
    const keys = advanceTo(state, `${key}:keys`);
    assert.strictEqual(record(keys).answers.settings, undefined);
    assert.deepStrictEqual(record(keys, { 'settings-sonarqube': 'Read and write' }).answers.settings, { [key]: {} });
    assert.deepStrictEqual(record(keys, { 'settings-sonarqube': { label: 'Read-only, chosen toolsets', typed: 'rules,issues' } }).answers.settings, { [key]: { SONARQUBE_READ_ONLY: 'true', SONARQUBE_TOOLSETS: 'rules,issues' } });
});

test("root: another root than the one in use is written with rootChange; the one in use writes nothing but picks.json", () => {
    const used = { map: null, project: { path: '/work/shop/.alfred-tools', from: 'registration' }, global: null };
    const state = start(inv(MAC, { roots: used }), { targets: ['root:project'] });
    const named = record(state, { 'root-project': { label: 'A folder you name', typed: 'tools' } });
    assert.deepStrictEqual([named.picks.roots, named.answers.roots, named.answers.rootChange], [{ project: { id: 'named', path: 'tools' } }, { project: { id: 'named', path: 'tools' } }, ['project']]);
    assert.strictEqual(named.answers.change, undefined);
    assert.deepStrictEqual(named.picks.recorded!['root:project']!.answers, [['roots', 'project'], ['rootChange', 'project']]);
    const kept = record(state);
    assert.deepStrictEqual([kept.picks.roots, kept.answers], [{ project: { id: 'alfred-tools' } }, {}]);
});

test('own: the choice goes to existing in both files and makes no change entry', () => {
    const { state, key, change } = target('gitlab', { scope: 'user' });
    const own = start(state.inventory, { targets: [key] });
    const left = record(own, { [`own-${key}`]: 'Leave it on its own' });
    assert.deepStrictEqual([left.picks.existing, left.answers.existing, change(left)], [{ [key]: 'own' }, { [key]: 'own' }, undefined]);
});

test('apps: the list when it is not current.clients', () => {
    const { state, key, change } = target('gitlab', { scope: 'user' });
    const clients = advanceTo(state, `${key}:clients`);
    assert.deepStrictEqual(change(record(clients, { [`clients-${key}`]: 'Claude Code and Cursor' })), { row: 'gitlab', clients: ['claude', 'cursor'] });
    assert.strictEqual(change(record(clients)), undefined);
});

test('a configure walk that keeps everything writes no change entry', () => {
    const { state, key } = target('gitlab', { scope: 'user', token: false });
    const next = advanceTo(start(state.inventory, { targets: [key] }), 'done');
    assert.deepStrictEqual(next.answers, { existing: { [key]: 'manage' } });
    assert.deepStrictEqual(next.picks.done, [`${key}:own`, `${key}:clients`, `${key}:questions`]);
});

test('a configure target with no current folder writes its first location', () => {
    const registration = installed('playwright-chrome', { scope: 'local' });
    const args = registration.entry.args ?? [];
    registration.entry.args = args.filter((arg) => !arg.startsWith('/work/shop')).filter((arg) => arg !== '--user-data-dir' && arg !== '--output-dir');
    const key = `mcp:${registration.name}~${registration.scope}`;
    const state = start(inv(MAC, { registrations: [registration] }), { targets: [key], done: [`${key}:own`], existing: { [key]: 'manage' } });
    const questions = advanceTo(state, `${key}:questions`);
    const { step } = stepOf(questions);
    const labels = step.call!.find((question) => question.id === 'location-playwright-chrome')?.options.map((option) => option.label);
    assert.ok(labels === undefined || !labels.some((label) => label.startsWith('The folder it uses now')));
    const next = record(questions);
    assert.deepStrictEqual(next.answers.change?.[key], { row: 'playwright-chrome', location: { side: 'project' } });
});

// spec AC7: every recommended answer of a walk that ends Cursor only gives a plan with no error
test('recommended answers end in a plan with no error: a Cursor-only server kept as it is', inWorld((w) =>
{
    const inventory = setUp(w, [{ row: 'context7', name: 'c7', scope: 'project', apps: ['cursor'] }]);
    const key = 'mcp:c7~project';
    const done = advanceTo(start(inventory, { targets: [key] }), 'done');
    assert.deepStrictEqual(done.picks.done![0], `${key}:clients`);
    assert.deepStrictEqual(done.picks.apps, { [key]: ['cursor'] });
    assert.deepStrictEqual(planIn(w, inventory, done.answers).errors, []);
}));

test('recommended answers end in a plan with no error: a Local context7 with its key on, moved to Cursor only', { skip: process.platform === 'win32' && 'NOT RUN: a darwin fixture on a win32 host' }, () =>
{
    const { state, key } = target('context7', { route: 'local', scope: 'local', token: true });
    const apps = record(advanceTo(state, `${key}:clients`), { [`clients-${key}`]: 'Cursor only' });
    const questions = advanceTo(apps, `${key}:questions`);
    const call = stepOf(questions).step.call!;
    assert.deepStrictEqual(call.find((question) => question.id === 'scope-context7')!.options.map((option) => option.label), ['Global (Recommended)', 'Project']);
    assert.strictEqual(call.find((question) => question.id === 'token-context7')!.options[0]!.label, 'Use a key from .mcps-secrets (Recommended)');
    const done = advanceTo(questions, 'done');
    const made = plan(done.inventory, done.answers, planOptions('/Users/me'));
    assert.deepStrictEqual(made.errors, []);
    assert.ok(made.steps.some((step) => step.op === 'cursor-write'));
});

test('recommended answers end in a plan with no error: github local installed for Cursor only', inWorld((w) =>
{
    const inventory = emptyInventory(w);
    const clients = record(start(inventory, { rows: ['github'] }), { clients: 'Cursor only' });
    const route = advanceTo(record(clients, { settings: 'Set github up' }), 'github:route');
    const done = advanceTo(record(route, { 'route-github': 'Local' }), 'done');
    assert.strictEqual(done.answers.picks?.['github']?.route, 'local');
    assert.ok(done.picks.done?.includes('root:global') && !done.picks.done.includes('root:project'), String(done.picks.done));
    const made = planIn(w, inventory, done.answers);
    assert.deepStrictEqual(made.errors, []);
    const names = made.steps.filter((step) => step.op === 'ensure-key-name');
    assert.ok(names.length > 0, 'the key name is written');
    for (const step of names) assert.ok(JSON.stringify(step).includes(rootsOf(w).global), JSON.stringify(step));
}));
