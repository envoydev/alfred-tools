// client-drift's Keep never copies a new secret into the other app's committed file: at Project scope, for a server in
// both apps, a credential field one copy gained - whatever its value looks like - leaves Restore and Leave only.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { cursorFileOf, inWorld, listOf } from './cursor-only-helpers.ts';
import { present, readCursor, serverOf, writeJson, readMcpsList, listedOf } from './helpers.ts';
import { ctxOf, noMachine } from './fix-helpers.ts';
import { buildInventory } from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { forCursor } from '../scripts/cursor/cursor-mcp.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { detectAll, questions } from '../scripts/fix/fix.ts';
import { MARKER } from '../scripts/core/kept.ts';
import { newCredentialIn } from '../scripts/fix/keep-guard.ts';
import type { PickAnswer } from '../scripts/plan/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

// a secret with no key shape, built at run time
const VALUE = 'plain-' + 'x'.repeat(12);
const OLD_VALUE = 'older-' + 'y'.repeat(12);

type App = 'claude' | 'cursor';
interface Case
{
    row?: 'memory' | 'context7';
    scope?: 'project' | 'local' | 'user';
    clients?: App[];
    route?: 'remote' | 'local';
}

const HOSTED: PickAnswer = { route: 'remote', scope: 'project' };

function install(w: World, { row = 'memory', scope = 'project', clients = ['claude', 'cursor'], route = 'remote' }: Case = {})
{
    const pick: PickAnswer = row === 'context7' ? { ...HOSTED, route, scope } : { scope };
    const planned = plan(buildInventory({ project: w.project, env: w.env }), { clients, picks: { [row]: pick } }, { home: w.home, env: w.env });
    assert.deepStrictEqual(planned.errors, []);
    assert.strictEqual(apply(planned, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
    const family = scope === 'user' ? 'global' : 'project';
    return { row, scope, list: listOf(w, family), cursor: cursorFileOf(w, family), claude: path.join(w.project, '.mcp.json') };
}
type Installed = ReturnType<typeof install>;

function edit(file: string, name: string, change: (entry: ServerEntry) => void)
{
    const doc = readCursor(file);
    change(serverOf(doc.mcpServers, name));
    writeJson(file, doc);
}
const addEnv = (name: string, value: string) => (entry: ServerEntry) => { entry.env = { ...entry.env, [name]: value }; };
const addHeader = (name: string, value: string) => (entry: ServerEntry) => { entry.headers = { ...entry.headers, [name]: value }; };
const addKeyArg = (entry: ServerEntry) => { entry.args = [...(entry.args ?? []), '--api-key', VALUE]; };

function offered(w: World): string[]
{
    const asked = questions(detectAll(ctxOf(w), { only: 'client-drift' })).drift.flat();
    assert.strictEqual(asked.length, 1);
    return present(asked[0], 'the drift question').options.map((option) => option.label);
}
function answer(w: World, at: Installed, app: App, value: string): string
{
    const lines: string[] = [];
    const code = runFixCommand(['--apply', 'none', '--input', `drift:${app}:${at.row}~${at.scope}=${value}`, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    const text = lines.join('\n');
    assert.strictEqual(code, 0, text);
    assert.ok(!text.includes(VALUE), 'a printed line holds the value');
    assert.ok(!fs.readFileSync(at.list, 'utf8').includes(VALUE), 'the list holds the value');
    return text;
}
const bytes = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
const listed = (at: Installed) => listedOf(readMcpsList(at.list), at.row);

// keep is not offered and is refused, and the other app's file and the list stay byte for byte
function assertRefused(w: World, at: Installed, app: App, untouched: string)
{
    const labels = offered(w);
    assert.deepStrictEqual(labels.map((label) => label.split(' ')[0]), ['Restore', 'Leave'], labels.join(' | '));
    const before = [bytes(untouched), bytes(at.list)];
    assert.match(answer(w, at, app, 'keep'), /Keep is not offered/);
    assert.deepStrictEqual([bytes(untouched), bytes(at.list)], before);
}
function assertKept(w: World, at: Installed, app: App): void
{
    assert.ok(offered(w).some((label) => label.startsWith('Keep')));
    assert.doesNotMatch(answer(w, at, app, 'keep'), /skipped client-drift/);
}

for (const [label, change] of [['env.MY_TOKEN', addEnv('MY_TOKEN', VALUE)], ['an --api-key arg', addKeyArg]] as const)
    test(`keep is refused at Project scope for a new secret in Cursor: ${label}`, inWorld((w) =>
    {
        const at = install(w);
        edit(at.cursor, 'memory', change);
        assertRefused(w, at, 'cursor', at.claude);
    }));

test('restore puts Cursor\'s copy back to the list\'s', inWorld((w) =>
{
    const at = install(w);
    edit(at.cursor, 'memory', addEnv('MY_TOKEN', VALUE));
    answer(w, at, 'cursor', 'restore');
    assert.deepStrictEqual(readCursor(at.cursor).mcpServers['memory'], forCursor(listed(at).entry));
}));

test('keep is refused at Project scope for a new secret in .mcp.json, and Cursor\'s file stays', inWorld((w) =>
{
    const at = install(w);
    edit(at.claude, 'memory', addEnv('MY_TOKEN', VALUE));
    assertRefused(w, at, 'claude', at.cursor);
}));

test('keep stays for a new ordinary field at Project scope', inWorld((w) =>
{
    const at = install(w);
    edit(at.cursor, 'memory', addEnv('MY_LABEL', 'x'));
    assertKept(w, at, 'cursor');
    assert.strictEqual(serverOf(readCursor(at.claude).mcpServers, 'memory').env?.['MY_LABEL'], 'x');
}));

test('keep stays where both apps already hold the secret', inWorld((w) =>
{
    const at = install(w);
    for (const file of [at.claude, at.cursor]) edit(file, 'memory', addEnv('MY_TOKEN', VALUE));
    const list = readMcpsList(at.list);
    addEnv('MY_TOKEN', MARKER)(listedOf(list, 'memory').entry);
    writeJson(at.list, list);
    edit(at.cursor, 'memory', addEnv('MY_LABEL', 'x'));
    assertKept(w, at, 'cursor');
}));

for (const scope of ['local', 'user'] as const)
    test(`keep stays at ${scope} scope`, inWorld((w) =>
    {
        const at = install(w, { scope });
        edit(at.cursor, 'memory', addEnv('MY_TOKEN', VALUE));
        assertKept(w, at, 'cursor');
    }));

test('keep stays for a Cursor-only server, and the list holds the marker', inWorld((w) =>
{
    const at = install(w, { clients: ['cursor'] });
    edit(at.cursor, 'memory', addEnv('MY_TOKEN', VALUE));
    assertKept(w, at, 'cursor');
    assert.strictEqual(listed(at).entry.env?.['MY_TOKEN'], MARKER);
}));

test('two forms: keep is refused for a new secret in Cursor\'s bridge copy', inWorld((w) =>
{
    const at = install(w, { row: 'context7' });
    assert.ok(listed(at).cursorEntry);
    edit(at.cursor, 'context7', addEnv('MY_TOKEN', VALUE));
    assertRefused(w, at, 'cursor', at.claude);
}));

test('two forms: keep stays for an ordinary field in Cursor\'s bridge copy', inWorld((w) =>
{
    const at = install(w, { row: 'context7' });
    edit(at.cursor, 'context7', addEnv('MY_LABEL', 'x'));
    assertKept(w, at, 'cursor');
}));

test('two forms: keep stays for an ordinary header, and Cursor\'s copy is as before', inWorld((w) =>
{
    const at = install(w, { row: 'context7' });
    const copy = readCursor(at.cursor).mcpServers['context7'];
    edit(at.claude, 'context7', addHeader('X-MCP-Toolsets', 'repos'));
    assertKept(w, at, 'claude');
    assert.strictEqual(listed(at).entry.headers?.['X-MCP-Toolsets'], MARKER);
    assert.deepStrictEqual(readCursor(at.cursor).mcpServers['context7'], copy);
}));

test('two forms: a field the list already holds as the marker is not new', inWorld((w) =>
{
    const at = install(w, { row: 'context7' });
    edit(at.claude, 'context7', addEnv('MY_TOKEN', VALUE));
    const list = readMcpsList(at.list);
    addEnv('MY_TOKEN', MARKER)(listedOf(list, 'context7').entry);
    writeJson(at.list, list);
    edit(at.claude, 'context7', addHeader('X-MCP-Toolsets', 'repos'));
    assertKept(w, at, 'claude');
    assert.ok(!fs.readFileSync(at.cursor, 'utf8').includes(VALUE), 'Cursor\'s file holds the value');
}));

for (const header of ['X-Api-Token', 'Authorization'])
    test(`two forms: keep is refused for a new ${header} header in .mcp.json`, inWorld((w) =>
    {
        const at = install(w, { row: 'context7' });
        edit(at.claude, 'context7', addHeader(header, VALUE));
        assertRefused(w, at, 'claude', at.cursor);
    }));

test('a kept arg the other copy holds is not new, and a second one after the same flag is', () =>
{
    const other = { command: 'x', args: ['--api-key', MARKER] };
    const known = { command: 'x', args: ['--api-key', MARKER], headers: { 'X-Label': 'a' } };
    assert.strictEqual(newCredentialIn(known, other, null, null), false);
    assert.strictEqual(newCredentialIn({ ...known, args: [...known.args, '--api-key', VALUE] }, other, null, null), true);
});

// both apps hold the same field with the list's marker for it
function seedBoth(at: Installed, change: (value: string) => (entry: ServerEntry) => void, listValue = MARKER)
{
    for (const file of [at.claude, at.cursor]) edit(file, at.row, change(OLD_VALUE));
    const list = readMcpsList(at.list);
    change(listValue)(listedOf(list, at.row).entry);
    writeJson(at.list, list);
}
const secretEnv = (value: string) => addEnv('MY_TOKEN', value);
const flagArg = (flag: string, value: string) => (entry: ServerEntry) => { entry.args = [...(entry.args ?? []), flag, value]; };

for (const [label, options, second] of [
    ['memory with a new header', {}, addHeader('X-Label', 'a')],
    ['context7 local with its key field filled', { row: 'context7', route: 'local' }, addEnv('CONTEXT7_API_KEY', 'filled-' + 'z'.repeat(12))],
] as const)
    test(`keep is refused for a changed secret that would be copied: ${label}`, inWorld((w) =>
    {
        const at = install(w, options);
        seedBoth(at, secretEnv);
        edit(at.cursor, at.row, (entry) => { secretEnv(VALUE)(entry); second(entry); });
        assertRefused(w, at, 'cursor', at.claude);
    }));

test('keep stays for a changed secret where the other app keeps its old value', inWorld((w) =>
{
    const at = install(w);
    seedBoth(at, secretEnv);
    edit(at.cursor, 'memory', (entry) => { secretEnv(VALUE)(entry); addEnv('MY_LABEL', 'x')(entry); });
    assertKept(w, at, 'cursor');
    assert.strictEqual(serverOf(readCursor(at.claude).mcpServers, 'memory').env?.['MY_TOKEN'], OLD_VALUE);
}));

test('keep is refused for a credential flag that replaces another', inWorld((w) =>
{
    const at = install(w);
    seedBoth(at, (value) => flagArg('--a-token', value));
    edit(at.cursor, 'memory', (entry) => { entry.args = [...(entry.args ?? []).slice(0, -2), '--b-token', VALUE]; });
    assertRefused(w, at, 'cursor', at.claude);
}));

// names and headers the mask does not know: their values would be written as they are
const addArgs = (...args: string[]) => (entry: ServerEntry) => { entry.args = [...(entry.args ?? []), ...args]; };
const UNKNOWN = [
    ['env.MY_PAT', addEnv('MY_PAT', VALUE)],
    ['a --my-pat arg', addArgs('--my-pat', VALUE)],
    ['a joined --my-pat arg', addArgs(`--my-pat=${VALUE}`)],
    ['an Authorization --header arg', addArgs('--header', `Authorization: Bearer ${VALUE}`)],
    ['a cookie -H arg', addArgs('-H', `Cookie:${VALUE}`)],
    ['a joined --header arg', addArgs(`--header=X-Api-Key: ${VALUE}`)],
    ['a joined -H arg', addArgs(`-H=Authorization: Bearer ${VALUE}`)],
] as const;

for (const [label, change] of UNKNOWN)
    for (const app of ['cursor', 'claude'] as const)
        test(`keep is refused at Project scope for a new secret in ${app}'s copy: ${label}`, inWorld((w) =>
        {
            const at = install(w);
            edit(at[app], 'memory', change);
            assertRefused(w, at, app, app === 'cursor' ? at.claude : at.cursor);
        }));

// the mask does not know these names, so the list holds the kept value as it is: only the offer and the apply are checked
function assertOffersKeep(w: World, at: Installed, app: App): void
{
    assert.ok(offered(w).some((label) => label.startsWith('Keep')));
    const lines: string[] = [];
    const code = runFixCommand(['--apply', 'none', '--input', `drift:${app}:memory~${at.scope}=keep`, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    assert.strictEqual(code, 0, lines.join('\n'));
    assert.doesNotMatch(lines.join('\n'), /skipped client-drift|Keep is not offered/);
    assert.ok(!lines.join('\n').includes(VALUE), 'a printed line holds the value');
}

for (const [label, change] of [['env.MY_PAT', addEnv('MY_PAT', VALUE)], ['a header arg', addArgs('--header', `Authorization: Bearer ${VALUE}`)]] as const)
{
    test(`keep stays at local scope: ${label}`, inWorld((w) =>
    {
        const at = install(w, { scope: 'local' });
        edit(at.cursor, 'memory', change);
        assertOffersKeep(w, at, 'cursor');
    }));

    test(`keep stays for a Cursor-only server: ${label}`, inWorld((w) =>
    {
        const at = install(w, { clients: ['cursor'] });
        edit(at.cursor, 'memory', change);
        assertOffersKeep(w, at, 'cursor');
    }));
}

test('keep stays for names that only end in the letters pat, a placeholder and an ordinary header', inWorld((w) =>
{
    const at = install(w);
    edit(at.cursor, 'memory', (entry) =>
    {
        addEnv('PATH', 'x')(entry);
        addEnv('COMPAT', 'x')(entry);
        addEnv('MY_PAT', '${MY_PAT}')(entry);
        addArgs('--path', 'x', '--header', 'Authorization: Bearer ${env:TOKEN}', '--header', 'X-Label: a')(entry);
    });
    assertKept(w, at, 'cursor');
}));

test('keep stays for a launch whose --header both apps hold, with an ordinary field changed', inWorld((w) =>
{
    const at = install(w);
    const headers = (value: string) => addArgs('--header', `Authorization: Bearer ${value}`, '--header', 'SONARQUBE_ORG:acme', `--my-pat=${value}`);
    seedBoth(at, headers, OLD_VALUE);
    edit(at.cursor, 'memory', addEnv('MY_LABEL', 'x'));
    assertKept(w, at, 'cursor');
}));

test('keep is refused for a changed header value the other copy still holds old', inWorld((w) =>
{
    const at = install(w);
    seedBoth(at, (value) => addArgs('--header', 'X-Label: a', '--header', `Authorization: Bearer ${value}`), OLD_VALUE);
    edit(at.cursor, 'memory', (entry) => { entry.args = [...(entry.args ?? []).slice(0, -1), `Authorization: Bearer ${VALUE}`]; });
    assertRefused(w, at, 'cursor', at.claude);
}));
