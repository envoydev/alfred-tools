// A value the list masks is never written to Cursor's file as the marker: the write takes it back from the file's own copy
// of the server, else from Claude Code's registration, and with neither leaves that server's entry out of the write.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { applyIn, cursorFileOf, familyOfScope, inCursor, inWorld, listOf, planReal, seedKept } from './cursor-only-helpers.ts';
import { noMachine } from './fix-helpers.ts';
import { present, writeJson } from './helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { cursorWrite } from '../scripts/cursor/cursor-mcp.ts';
import * as kept from '../scripts/core/kept.ts';
import type { PickAnswer, Plan } from '../scripts/plan/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const FIELD = 'MY_TOKEN';
const made = (): string => randomBytes(12).toString('hex');
const fix = (w: World, argv: string[]) =>
{
    const lines: string[] = [];
    const code = runFixCommand([...argv, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    return { code, text: lines.join('\n') };
};
const install = (w: World, row: string, pick: PickAnswer, clients: string[]) =>
{
    const planned = planReal(w, { picks: { [row]: pick }, clients });
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
    return { planned, text };
};
const fileText = (w: World, scope: string): string => fs.readFileSync(cursorFileOf(w, familyOfScope(scope)), 'utf8');
const editCopy = (w: World, scope: string, name: string, value: string) =>
{
    const family = familyOfScope(scope);
    const copy = present(inCursor(w, family)[name], 'the copy');
    writeJson(cursorFileOf(w, family), { mcpServers: { ...inCursor(w, family), [name]: { ...copy, env: { ...copy.env, [FIELD]: value } } } });
};
// the server installed, a secret added in Cursor's file, and fix's drift answered with 'keep the change in Cursor'; in
// both apps at Project scope that state is seeded instead (seedKept says why)
function kepted(w: World, scope: string, clients: string[]): string
{
    const value = made();
    install(w, 'memory', { name: 'mem', scope }, clients);
    if (!seedKept(w, 'mem', FIELD, value))
    {
        editCopy(w, scope, 'mem', value);
        const applied = fix(w, ['--apply', 'client-drift', '--input', `drift:cursor:mem~${scope}=keep`]);
        assert.strictEqual(applied.code, 0, applied.text);
        assert.ok(!applied.text.includes(value), 'fix prints no value');
    }
    assert.ok(!fs.readFileSync(listOf(w, familyOfScope(scope)), 'utf8').includes(value), 'the list holds no value');
    return value;
}
const assertKept = (w: World, scope: string, value: string, planned: Plan, text: string) =>
{
    assert.strictEqual(inCursor(w, familyOfScope(scope))['mem']?.env?.[FIELD], value);
    assert.ok(!fileText(w, scope).includes(kept.MARKER), 'no marker in Cursor\'s file');
    assert.ok(!`${text}${JSON.stringify(planned)}`.includes(value), 'no value in the plan or the output');
};

for (const [label, scope, clients] of [['Cursor only, project', 'project', ['cursor']], ['Cursor only, user', 'user', ['cursor']], ['both apps', 'project', ['claude', 'cursor']]] as const)
    test(`the next install keeps a secret added in Cursor's file: ${label}`, inWorld((w) =>
    {
        const value = kepted(w, scope, [...clients]);
        const { planned, text } = install(w, 'context7', { route: 'local', name: 'c7', scope }, [...clients]);
        assert.ok(Object.hasOwn(inCursor(w, familyOfScope(scope)), 'c7'));
        assertKept(w, scope, value, planned, text);
    }));

// a write of the list's server alone, as a plan's cursor-write step makes it
const writeOnly = (w: World, mustWrite?: string[]) => cursorWrite({ file: cursorFileOf(w, 'project'), lists: [{ file: listOf(w, 'project'), scopes: ['local', 'project'] }], before: ['mem'], ...(mustWrite ? { mustWrite } : {}) }, { env: w.env, project: w.project });

test('a masked value with no source leaves the server out of the write, and says which field', inWorld((w) =>
{
    const value = kepted(w, 'project', ['cursor']);
    writeJson(cursorFileOf(w, 'project'), { mcpServers: {} });
    const outcome = writeOnly(w);
    assert.strictEqual(outcome.ok, true, outcome.detail);
    assert.match(outcome.detail ?? '', /mem.*env\.MY_TOKEN/);
    assert.ok(!(outcome.detail ?? '').includes(value));
    assert.ok(!Object.hasOwn(inCursor(w, 'project'), 'mem'));
    assert.ok(!fileText(w, 'project').includes(kept.MARKER));
    const must = writeOnly(w, ['mem']);
    assert.strictEqual(must.ok, false);
    assert.match(must.detail ?? '', /env\.MY_TOKEN/);
    assert.ok(!(must.detail ?? '').includes(value));
}));

test('a copy that lacks the value keeps what it holds', inWorld((w) =>
{
    kepted(w, 'project', ['cursor']);
    const copy = present(inCursor(w, 'project')['mem'], 'the copy');
    const { [FIELD]: _gone, ...env } = copy.env ?? {};
    const lacking: ServerEntry = { ...copy, env };
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { mem: lacking } });
    const outcome = writeOnly(w);
    assert.strictEqual(outcome.ok, true, outcome.detail);
    assert.deepStrictEqual(inCursor(w, 'project')['mem'], lacking);
}));

test('a masked value Cursor lacks comes from Claude Code\'s registration', inWorld((w) =>
{
    const value = kepted(w, 'project', ['claude', 'cursor']);
    writeJson(cursorFileOf(w, 'project'), { mcpServers: {} });
    const outcome = writeOnly(w);
    assert.strictEqual(outcome.ok, true, outcome.detail);
    assert.strictEqual(inCursor(w, 'project')['mem']?.env?.[FIELD], value);
}));

test('a server renamed in both apps takes the value from the copy under its old name', inWorld((w) =>
{
    const value = kepted(w, 'project', ['claude', 'cursor']);
    const planned = planReal(w, { change: { 'mcp:mem~project': { name: 'mem2' } } });
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
    assert.strictEqual(inCursor(w, 'project')['mem2']?.env?.[FIELD], value);
    assert.ok(!Object.hasOwn(inCursor(w, 'project'), 'mem'));
    assert.ok(!fileText(w, 'project').includes(kept.MARKER));
    assert.ok(!text.includes(value), 'the apply prints no value');
}));
