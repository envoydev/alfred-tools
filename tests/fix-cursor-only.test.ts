// Fix for a server set up for Cursor only (spec D7, D8, AC9): its bridge, a drifted copy kept, and the one restart line.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { applyIn, cursorFileOf, inCursor, inWorld, listed, planReal, registered, rootsOf } from './cursor-only-helpers.ts';
import { ctxOf, noMachine } from './fix-helpers.ts';
import { present, readJson, writeJson } from './helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { detectAll, questions } from '../scripts/fix/fix.ts';
import { clientDriftSteps } from '../scripts/fix/lists.ts';
import * as roots from '../scripts/roots/roots.ts';
import * as cli from '../scripts/core/claude-cli.ts';
import { GITHUB_KEY, globalRoot, keyValue, plainGithub, secrets } from './launcher-helpers.ts';
import { installPlain } from './update-helpers.ts';
import { CURSOR_RESTART } from '../scripts/plan/constants.ts';
import type { PickAnswer } from '../scripts/plan/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const CLAUDE_TEXT = /^Restart Claude Code so the repaired registrations and the language server start fresh/;
const KEEP = 'drift:cursor:memory~project';
const lastLine = (text: string) => present(text.trim().split('\n').at(-1), 'a line');

function install(w: World, row: string, pick: PickAnswer, clients: string[] = ['cursor']): void
{
    const { report, text } = applyIn(w, planReal(w, { picks: { [row]: pick }, clients }));
    assert.strictEqual(report.failed, null, text);
}
function fix(w: World, argv: string[]): { code: number; text: string }
{
    const lines: string[] = [];
    const code = runFixCommand([...argv, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    return { code, text: lines.join('\n') };
}
// the fetch file a run left for fetch.ts, in the run's own temporary folder, removed with it
function takeJob(text: string): { apps?: string[] }
{
    const file = present(/(\S+fetch\.json)/.exec(text)?.[1], 'the fetch file');
    const job = readJson(file) as { apps?: string[] };
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
    return job;
}
const editCopy = (w: World, name: string, change: (entry: ServerEntry) => ServerEntry) =>
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { ...inCursor(w, 'project'), [name]: change(present(inCursor(w, 'project')[name], 'the copy')) } });
const mine = (entry: ServerEntry): ServerEntry => ({ ...entry, env: { ...entry.env, MINE: '1' } });

test('a missing bridge of a Cursor-only hosted keyed server is found and written', inWorld((w) =>
{
    install(w, 'context7', { route: 'remote', scope: 'project' });
    const bridge = path.join(rootsOf(w).project, roots.FILES.bridge);
    fs.rmSync(bridge);
    const found = fix(w, ['--detect', '--only', 'helper-missing']);
    assert.match(found.text, /mcp-bridge\.js is missing - context7 \(project\) does not start in Cursor/);
    assert.doesNotMatch(found.text, /Claude Code/);
    const applied = fix(w, ['--apply', 'helper-missing']);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(fs.readFileSync(bridge, 'utf8'), roots.shippedSource('bridge'));
    assert.strictEqual(lastLine(applied.text), CURSOR_RESTART);
}));

test('keep on a Cursor-only drift writes the list alone', inWorld((w) =>
{
    install(w, 'memory', { scope: 'project' });
    editCopy(w, 'memory', mine);
    const context = ctxOf(w);
    const detected = detectAll(context, { only: 'client-drift' });
    const finding = present(detected.found[0], 'the drift');
    assert.strictEqual(questions(detected).drift[0]?.[0]?.options[0]?.description, 'the list takes the edited entry');
    assert.deepStrictEqual(clientDriftSteps(finding, context, { [KEEP]: 'keep' }).map((step) => step.op), ['list-write']);
    const written = w.writes().length;
    const applied = fix(w, ['--apply', 'client-drift', '--input', `${KEEP}=keep`]);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.strictEqual(present(listed(w)[0], 'the server').entry.env?.['MINE'], '1');
    assert.deepStrictEqual(present(listed(w)[0], 'the server').clients, ['cursor']);
    assert.deepStrictEqual(registered(w), []);
    assert.strictEqual(w.writes().length, written, 'no claude write');
    assert.strictEqual(lastLine(applied.text), CURSOR_RESTART);
}));

test('with a Claude Code server repaired in the same run the restart line names both apps', inWorld((w) =>
{
    install(w, 'memory', { scope: 'project' });
    install(w, 'context7', { route: 'local', scope: 'local' }, ['claude']);
    editCopy(w, 'memory', mine);
    const account = path.join(w.account, '.claude.json');
    const doc = readJson(account) as { projects: Record<string, { mcpServers: Record<string, ServerEntry> }> };
    for (const held of Object.values(doc.projects)) if (held.mcpServers['context7']) held.mcpServers['context7'] = mine(held.mcpServers['context7']);
    writeJson(account, doc);
    const applied = fix(w, ['--apply', 'client-drift', '--input', `${KEEP}=keep`, '--input', 'drift:claude:context7~local=restore']);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.match(lastLine(applied.text), CLAUDE_TEXT);
    assert.ok(lastLine(applied.text).endsWith(` ${CURSOR_RESTART}`), applied.text);
}));

// the run the review reproduced: Cursor's entry rewritten beside a change in Claude Code's settings
test('key-to-launcher of a Cursor-only server with read-guard names both apps', inWorld((w) =>
{
    const key = keyValue();
    secrets(globalRoot(w), { [GITHUB_KEY]: key });
    installPlain(w, 'github', 'user', plainGithub(key));
    assert.strictEqual(cli.runClaude(['mcp', 'remove', 'github', '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    assert.strictEqual(fix(w, ['--apply', 'none', '--input', 'drift:claude:github~user=drop']).code, 0);
    fs.rmSync(path.join(w.account, 'settings.json'), { force: true });
    const applied = fix(w, ['--apply', 'key-to-launcher,read-guard']);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.match(applied.text, /fixed +key-to-launcher/);
    assert.match(applied.text, /fixed +read-guard/);
    assert.match(lastLine(applied.text), CLAUDE_TEXT);
    assert.ok(lastLine(applied.text).endsWith(` ${CURSOR_RESTART}`), applied.text);
    assert.ok(!applied.text.includes(key));
}));

// a run that fetches: the job keeps both apps, so the fetch run's last line names both
test('the fetch job of a mixed run keeps both apps', inWorld((w) =>
{
    install(w, 'memory', { scope: 'local' }, ['claude']);
    install(w, 'context7', { route: 'remote', scope: 'project' });
    const older = (entry: ServerEntry): ServerEntry => ({ ...entry, args: (entry.args ?? []).filter((argument, at, all) => argument !== '--python' && all[at - 1] !== '--python') });
    const account = path.join(w.account, '.claude.json');
    const doc = readJson(account) as { projects: Record<string, { mcpServers: Record<string, ServerEntry> }> };
    for (const held of Object.values(doc.projects)) if (held.mcpServers['memory']) held.mcpServers['memory'] = older(held.mcpServers['memory']);
    writeJson(account, doc);
    writeJson(path.join(rootsOf(w).project, roots.FILES.list), { version: 1, own: [], servers: listed(w).map((server) => (server.name === 'memory' ? { ...server, entry: older(server.entry) } : server)) });
    editCopy(w, 'context7', mine);
    const applied = fix(w, ['--apply', 'uvx-python', '--input', 'drift:cursor:context7~project=keep']);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.match(applied.text, /After the fetch reports, restart Cursor|restart Cursor/i);
    assert.deepStrictEqual(takeJob(applied.text).apps, ['claude', 'cursor']);
}));

// the fetch run's last line comes from the job's apps: it says the same app as fix's own
test('a repair of a server in both apps gives one restart line, Claude Code\'s', inWorld((w) =>
{
    install(w, 'memory', { scope: 'local' }, ['claude', 'cursor']);
    // the two files and the list without memory's python request, as an older install left them
    const older = (entry: ServerEntry): ServerEntry => ({ ...entry, args: (entry.args ?? []).filter((argument, at, all) => argument !== '--python' && all[at - 1] !== '--python') });
    const account = path.join(w.account, '.claude.json');
    const doc = readJson(account) as { projects: Record<string, { mcpServers: Record<string, ServerEntry> }> };
    for (const held of Object.values(doc.projects)) if (held.mcpServers['memory']) held.mcpServers['memory'] = older(held.mcpServers['memory']);
    writeJson(account, doc);
    writeJson(path.join(rootsOf(w).project, roots.FILES.list), { version: 1, own: [], servers: listed(w).map((server) => ({ ...server, entry: older(server.entry) })) });
    editCopy(w, 'memory', older);
    const applied = fix(w, ['--apply', 'uvx-python']);
    assert.strictEqual(applied.code, 0, applied.text);
    assert.ok(inCursor(w, 'project')['memory']?.args?.includes('--python'), 'Cursor\'s copy was written too');
    assert.match(lastLine(applied.text), CLAUDE_TEXT);
    assert.doesNotMatch(applied.text, /restart Cursor/i);
    assert.deepStrictEqual(takeJob(applied.text).apps, ['claude']);
}));
