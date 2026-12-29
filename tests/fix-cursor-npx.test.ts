// npx-cache-entry for what Cursor runs (spec D7, D8) - a server set up for Cursor only, and Cursor's copy of one set up
// for both apps: its broken npx download is found and removed, the fetch after it reads Cursor's file, and the run's
// lines name the apps that run it.
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, familyOfScope, inCursor, inWorld, planReal, rootsOf, setUp } from './cursor-only-helpers.ts';
import { noMachine } from './fix-helpers.ts';
import { present, readJson } from './helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { fetchStep } from '../scripts/entries/names.ts';
import { mcpRemotePackage } from '../scripts/entries/sign-in.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { cursorCopyRuns } from '../scripts/inventory/cursor-only.ts';
import { CURSOR_RESTART_AFTER_FETCH } from '../scripts/plan/constants.ts';
import type { PickAnswer } from '../scripts/plan/types.ts';
import type { FetchJob } from '../scripts/apply/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const CLAUDE_TEXT = 'Restart Claude Code so the repaired registrations and the language server start fresh - after the fetch reports, so a session start does not download the same package beside it.';
const lastLine = (text: string) => present(text.trim().split('\n').at(-1), 'a line');

function install(w: World, row: string, pick: PickAnswer, clients: string[]): void
{
    const { report, text } = applyIn(w, planReal(w, { picks: { [row]: pick }, clients }));
    assert.strictEqual(report.failed, null, text);
}
function fix(w: World, argv: string[]): string
{
    const lines: string[] = [];
    const code = runFixCommand([...argv, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine({ exists: (file) => fs.existsSync(file) }) });
    assert.strictEqual(code, 0, lines.join('\n'));
    return lines.join('\n');
}
// npx's folder for what `name` in Cursor's file runs, without its package.json: the world's own npm cache
function breakCache(w: World, name: string, scope = 'project'): { folder: string; spec: string }
{
    const spec = present(fetchStep(name, present(inCursor(w, familyOfScope(scope))[name], `Cursor's ${name}`))?.what, `what ${name} fetches`);
    return { folder: breakFolder(w, spec), spec };
}
function breakFolder(w: World, spec: string): string
{
    const cache = path.join(w.home, '.npm');
    w.env['npm_config_cache'] = cache;
    const folder = path.join(cache, '_npx', crypto.createHash('sha512').update(spec).digest('hex').slice(0, 16));
    fs.mkdirSync(path.join(folder, 'node_modules'), { recursive: true });
    return folder;
}
// the fetch job a run wrote, removed with its temporary folder
function takeJob(text: string): FetchJob
{
    const file = present(/(\S+fetch\.json)/.exec(text)?.[1], `a fetch file in:\n${text}`);
    const job = readJson(file) as FetchJob;
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
    return job;
}
// detect, then apply: the finding's line and the run's output, the folder gone, and the job
function repair(w: World, folder: string): { found: string; text: string; job: FetchJob }
{
    const found = fix(w, ['--detect', '--only', 'npx-cache-entry']);
    const text = fix(w, ['--apply', 'npx-cache-entry']);
    assert.ok(!fs.existsSync(folder), text);
    return { found, text, job: takeJob(text) };
}
const occurrences = (text: string, part: string) => text.split(part).length - 1;

for (const [title, row, pick] of [
    ['an npx server', 'playwright-chrome', { scope: 'project' }],
    ['a hosted keyed server, whose bridge runs mcp-remote through npx', 'context7', { route: 'remote', scope: 'project' }],
    ['a hosted keyed server on a row the fix names no tool for', 'github', { route: 'remote', scope: 'project' }],
] as const)
{
    test(`Cursor only, ${title}: the broken download is found, removed and fetched for Cursor`, inWorld((w) =>
    {
        install(w, row, pick, ['cursor']);
        const { folder, spec } = breakCache(w, row);
        const { found, text, job } = repair(w, folder);
        assert.match(found, /every start in Cursor fails with ENOENT/);
        assert.ok(found.includes(spec), found);
        assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app, step.scope, step.what]), [[row, 'cursor', 'project', spec]]);
        assert.deepStrictEqual(job.check, [], 'no claude mcp get for a server Claude Code does not have');
        assert.deepStrictEqual(job.apps, ['cursor']);
        assert.strictEqual(lastLine(text), CURSOR_RESTART_AFTER_FETCH);
        assert.doesNotMatch(`${found}\n${text}`, /Claude Code|claude mcp get/);
    }));
}

const BOTH_APPS = ['claude', 'cursor'];
const BOTH_TEXT = `${CLAUDE_TEXT} ${CURSOR_RESTART_AFTER_FETCH}`;

for (const [row, scope] of [['context7', 'project'], ['github', 'project'], ['atlassian', 'project'], ['context7', 'local'], ['context7', 'user']] as const)
{
    test(`both apps, a hosted keyed ${row} at ${scope} scope: only Cursor's bridge runs the broken download`, inWorld((w) =>
    {
        install(w, row, { route: 'remote', scope }, BOTH_APPS);
        const { folder, spec } = breakCache(w, row, scope);
        const { found, text, job } = repair(w, folder);
        assert.strictEqual(occurrences(found, 'has no package.json'), 1, found);
        assert.match(found, /every start in Cursor fails with ENOENT/);
        assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app, step.scope, step.what]), [[row, 'cursor', scope, spec]]);
        assert.deepStrictEqual(job.check, []);
        assert.deepStrictEqual(job.apps, ['cursor']);
        assert.strictEqual(lastLine(text), CURSOR_RESTART_AFTER_FETCH);
        assert.doesNotMatch(`${found}\n${text}`, /Claude Code|claude mcp get/);
    }));
}

test('two hosted keyed servers in both apps share one finding and one fetch', inWorld((w) =>
{
    install(w, 'context7', { route: 'remote', scope: 'project' }, BOTH_APPS);
    install(w, 'github', { route: 'remote', scope: 'project' }, BOTH_APPS);
    const { folder, spec } = breakCache(w, 'context7');
    const { found, job } = repair(w, folder);
    assert.strictEqual(occurrences(found, 'has no package.json'), 1, found);
    assert.deepStrictEqual(job.fetch.map((step) => [step.app, step.what]), [['cursor', spec]]);
}));

test('a hosted keyed server in both apps and a Claude Code one share the download: found once, both apps named', inWorld((w) =>
{
    install(w, 'context7', { route: 'remote', scope: 'project' }, BOTH_APPS);
    install(w, 'sentry', { route: 'bridge', scope: 'project' }, ['claude']);
    const { folder } = breakCache(w, 'context7');
    const { found, text, job } = repair(w, folder);
    assert.strictEqual(occurrences(found, 'has no package.json'), 1, found);
    assert.match(found, /every start fails with ENOENT/);
    assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app]), [['sentry', undefined]]);
    assert.deepStrictEqual(job.check, ['sentry']);
    assert.deepStrictEqual(job.apps, BOTH_APPS);
    assert.strictEqual(lastLine(text), BOTH_TEXT);
}));

test('both apps, an npx server: one finding and one fetch, and both apps are named', inWorld((w) =>
{
    install(w, 'playwright-chrome', { scope: 'project' }, BOTH_APPS);
    const { folder } = breakCache(w, 'playwright-chrome');
    const { found, text, job } = repair(w, folder);
    assert.strictEqual(occurrences(found, 'has no package.json'), 1, found);
    assert.match(found, /every start fails with ENOENT/);
    assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app]), [['playwright-chrome', undefined]]);
    assert.deepStrictEqual(job.check, ['playwright-chrome']);
    assert.deepStrictEqual(job.apps, BOTH_APPS);
    assert.strictEqual(lastLine(text), BOTH_TEXT);
}));

test('both apps, a shared sign-in through npx, on a row the fix names no tool for: both apps are named', inWorld((w) =>
{
    install(w, 'gitlab', { scope: 'project', token: false }, BOTH_APPS);
    const { folder } = breakCache(w, 'gitlab');
    const { found, text, job } = repair(w, folder);
    assert.match(found, /every start fails with ENOENT/);
    assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app]), [['gitlab', undefined]]);
    assert.deepStrictEqual(job.apps, BOTH_APPS);
    assert.strictEqual(lastLine(text), BOTH_TEXT);
}));

test('Claude Code only: the finding, the job and the last line are Claude Code\'s, as before', inWorld((w) =>
{
    install(w, 'playwright-chrome', { scope: 'project' }, ['claude']);
    const { mcpServers } = readJson(path.join(w.project, '.mcp.json')) as { mcpServers: Record<string, ServerEntry> };
    const folder = breakFolder(w, present(fetchStep('playwright-chrome', mcpServers['playwright-chrome'])?.what, 'what it fetches'));
    const { found, text, job } = repair(w, folder);
    assert.match(found, /every start fails with ENOENT/);
    assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app]), [['playwright-chrome', undefined]]);
    assert.deepStrictEqual(job.apps, ['claude']);
    assert.strictEqual(lastLine(text), CLAUDE_TEXT);
    assert.doesNotMatch(`${found}\n${text}`, /Cursor/);
}));

// atlassian's shared sign-in starts through the bridge's client-name mode, which reads the name in the project's key file
function installSignIn(w: World, clients: string[]): void
{
    const root = rootsOf(w).project;
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, ['.mcps', 'secrets'].join('-')), 'ATLASSIAN_CLIENT_NAME=Ada Test\n');
    install(w, 'atlassian', { scope: 'project', token: false }, clients);
}

for (const [title, others] of [['alone', []], ['beside a hosted keyed context7 in both apps', ['context7']]] as const)
{
    test(`both apps, atlassian on the shared sign-in ${title}: found once, and both apps are named`, inWorld((w) =>
    {
        installSignIn(w, BOTH_APPS);
        for (const row of others) install(w, row, { route: 'remote', scope: 'project' }, BOTH_APPS);
        const { folder, spec } = breakCache(w, 'atlassian');
        const { found, text, job } = repair(w, folder);
        assert.strictEqual(occurrences(found, 'has no package.json'), 1, found);
        assert.match(found, /every start fails with ENOENT/);
        assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app, step.what]), [['atlassian', undefined, spec]]);
        assert.deepStrictEqual(job.apps, BOTH_APPS);
        assert.strictEqual(lastLine(text), BOTH_TEXT);
    }));
}

test('Cursor only, atlassian on the shared sign-in: found, and Cursor alone is named', inWorld((w) =>
{
    installSignIn(w, ['cursor']);
    const { folder, spec } = breakCache(w, 'atlassian');
    const { found, text, job } = repair(w, folder);
    assert.match(found, /every start in Cursor fails with ENOENT/);
    assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app, step.what]), [['atlassian', 'cursor', spec]]);
    assert.deepStrictEqual(job.apps, ['cursor']);
    assert.strictEqual(lastLine(text), CURSOR_RESTART_AFTER_FETCH);
    assert.doesNotMatch(`${found}\n${text}`, /Claude Code|claude mcp get/);
}));

test('Claude Code only, atlassian without a key connects by itself: a broken mcp-remote download is not its, as before', inWorld((w) =>
{
    installSignIn(w, ['claude']);
    const { name, version } = mcpRemotePackage(load());
    const folder = breakFolder(w, `${name}@${version}`);
    assert.strictEqual((readJson(path.join(w.project, '.mcp.json')) as { mcpServers: Record<string, ServerEntry> }).mcpServers['atlassian']?.type, 'http');
    assert.doesNotMatch(fix(w, ['--detect', '--only', 'npx-cache-entry']), /has no package\.json/);
    assert.ok(fs.existsSync(folder));
}));

test('the copy of a server in both apps drops out where Claude Code\'s registration is not one the plugin manages', inWorld((w) =>
{
    const inventory = setUp(w, [{ row: 'playwright-chrome', name: 'playwright-chrome', scope: 'project', apps: ['claude', 'cursor'] }]);
    const registration = present(inventory.registrations[0], 'the registration');
    assert.deepStrictEqual(cursorCopyRuns(inventory).map((copy) => copy.name), ['playwright-chrome']);
    for (const [label, registrations] of [
        ['no registration', []],
        ['the user\'s own', [{ ...registration, own: true }]],
        ['left on its own', [{ ...registration, choice: 'own' }]],
        ['an alfred-code leftover', [{ ...registration, alfredRetired: true }]],
    ] as const) assert.deepStrictEqual(cursorCopyRuns({ ...inventory, registrations: [...registrations] }), [], label);
}));

test('a download a Claude Code server and a Cursor-only one share is found once, and the last line names both apps', inWorld((w) =>
{
    install(w, 'playwright-chrome', { scope: 'project' }, ['claude']);
    install(w, 'playwright-msedge', { scope: 'project' }, ['cursor']);
    const { folder } = breakCache(w, 'playwright-msedge');
    const { found, text, job } = repair(w, folder);
    assert.strictEqual(occurrences(found, 'has no package.json'), 1, found);
    assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app]), [['playwright-chrome', undefined]]);
    assert.deepStrictEqual(job.apps, ['claude', 'cursor']);
    assert.strictEqual(lastLine(text), `${CLAUDE_TEXT} ${CURSOR_RESTART_AFTER_FETCH}`);
}));
