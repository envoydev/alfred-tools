// A scope move of a server set up for both apps changes Cursor's file, and a secret the user added to Cursor's copy
// stays behind unless the new place or Claude Code's registration can give it: the plan refuses that move.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { applyIn, cursorFileOf, familyOfScope, inCursor, inWorld, listOf, planReal, seedKept } from './cursor-only-helpers.ts';
import { noMachine } from './fix-helpers.ts';
import { present, writeJson } from './helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import * as kept from '../scripts/core/kept.ts';
import type { PickAnswer, Plan } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const BOTH = ['claude', 'cursor'];
const FIELD = 'MY_TOKEN';
const made = (): string => randomBytes(12).toString('hex');
const applied = (w: World, planned: Plan) =>
{
    assert.deepStrictEqual(planned.errors, []);
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
};
const install = (w: World, row: string, pick: PickAnswer) => applied(w, planReal(w, { picks: { [row]: pick }, clients: BOTH }));
const move = (w: World, name: string, from: string, to: string, errors = false) => planReal(w, { change: { [`mcp:${name}~${from}`]: { scope: to } } }, { errors });
const valueOf = (w: World, name: string, scope: string) => inCursor(w, familyOfScope(scope))[name]?.env?.[FIELD];
// a secret added in Cursor's file, and fix's drift answered with 'keep the change in Cursor'; in both apps at Project
// scope that state is seeded instead (seedKept says why)
function keptInCursor(w: World, name: string, scope: string, value: string): void
{
    if (scope === 'project' && seedKept(w, name, FIELD, value)) return;
    const family = familyOfScope(scope);
    const copy = present(inCursor(w, family)[name], 'the copy');
    writeJson(cursorFileOf(w, family), { mcpServers: { ...inCursor(w, family), [name]: { ...copy, env: { ...copy.env, [FIELD]: value } } } });
    const lines: string[] = [];
    const code = runFixCommand(['--apply', 'client-drift', '--input', `drift:cursor:${name}~${scope}=keep`, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    assert.strictEqual(code, 0, lines.join('\n'));
}
const REMOTE: PickAnswer = { route: 'remote', name: 'c7' };

for (const [from, to] of [['project', 'user'], ['user', 'project']] as const)
    test(`a hosted keyed server with a secret only Cursor's copy holds is not moved from ${from} to ${to}, and the remedy works`, inWorld((w) =>
    {
        const value = made();
        install(w, 'context7', { ...REMOTE, scope: from });
        keptInCursor(w, 'c7', from, value);
        const before = fs.readFileSync(cursorFileOf(w, familyOfScope(from)), 'utf8');
        const planned = move(w, 'c7', from, to, true);
        assert.match(planned.errors.join('\n'), /c7: its entry in Cursor's file holds a key.*remove it and install it again at the new scope, then add the key to Cursor's entry/);
        assert.deepStrictEqual(planned.steps.filter((step) => step.op === 'cursor-write' || step.op.startsWith('mcp-')), []);
        assert.strictEqual(fs.readFileSync(cursorFileOf(w, familyOfScope(from)), 'utf8'), before);
        applied(w, planReal(w, { remove: [{ kind: 'mcp', name: 'c7', scope: from, clients: BOTH }] }));
        install(w, 'context7', { ...REMOTE, scope: to });
        keptInCursor(w, 'c7', to, value);
        assert.strictEqual(valueOf(w, 'c7', to), value);
    }));

for (const [from, to] of [['project', 'user'], ['user', 'project']] as const)
    test(`in the home folder, where both scopes share one Cursor file, a move from ${from} to ${to} keeps the secret`, inWorld((w) =>
    {
        const home = { ...w, project: w.home };
        const value = made();
        install(home, 'context7', { ...REMOTE, scope: from });
        keptInCursor(home, 'c7', from, value);
        applied(home, move(home, 'c7', from, to));
        assert.strictEqual(valueOf(home, 'c7', to), value);
    }));

// towards Project the committed .mcp.json refuses the value itself, so only this direction moves
test('a stdio server whose value Claude Code\'s registration has moves from project to user', inWorld((w) =>
{
    const value = made();
    install(w, 'memory', { name: 'mem', scope: 'project' });
    keptInCursor(w, 'mem', 'project', value);
    applied(w, move(w, 'mem', 'project', 'user'));
    assert.strictEqual(valueOf(w, 'mem', 'user'), value);
    assert.ok(!fs.readFileSync(cursorFileOf(w, 'global'), 'utf8').includes(kept.MARKER));
    assert.ok(!fs.readFileSync(listOf(w, 'global'), 'utf8').includes(value));
}));
