// npx-cache-entry for a server set up for Cursor only (spec D7, D8): its broken npx download is found and removed, the
// fetch after it reads Cursor's file, and the run's lines name Cursor.
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, inCursor, inWorld, planReal } from './cursor-only-helpers.ts';
import { noMachine } from './fix-helpers.ts';
import { present, readJson } from './helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { fetchStep } from '../scripts/entries/names.ts';
import { CURSOR_RESTART_AFTER_FETCH } from '../scripts/plan/constants.ts';
import type { PickAnswer } from '../scripts/plan/types.ts';
import type { FetchJob } from '../scripts/apply/types.ts';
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
// npx's folder for what `name` in Cursor's project file runs, without its package.json: the world's own npm cache
function breakCache(w: World, name: string): { folder: string; spec: string }
{
    const spec = present(fetchStep(name, present(inCursor(w, 'project')[name], `Cursor's ${name}`))?.what, `what ${name} fetches`);
    const cache = path.join(w.home, '.npm');
    w.env['npm_config_cache'] = cache;
    const folder = path.join(cache, '_npx', crypto.createHash('sha512').update(spec).digest('hex').slice(0, 16));
    fs.mkdirSync(path.join(folder, 'node_modules'), { recursive: true });
    return { folder, spec };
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

test('both apps: the finding, the job and the last line are Claude Code\'s, as before', inWorld((w) =>
{
    install(w, 'playwright-chrome', { scope: 'project' }, ['claude', 'cursor']);
    const { folder } = breakCache(w, 'playwright-chrome');
    const { found, text, job } = repair(w, folder);
    assert.match(found, /every start fails with ENOENT/);
    assert.deepStrictEqual(job.fetch.map((step) => [step.name, step.app]), [['playwright-chrome', undefined]]);
    assert.deepStrictEqual(job.check, ['playwright-chrome']);
    assert.deepStrictEqual(job.apps, ['claude']);
    assert.strictEqual(lastLine(text), CLAUDE_TEXT);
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
