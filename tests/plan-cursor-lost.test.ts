// A Cursor-only change that would stop half way, or lose a value, is refused when it is planned: a plain keyed server
// with an empty key field, a value only Cursor's file holds, a workspace member's refused Cursor file, and the home
// folder's one list before it exists.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import * as cli from '../scripts/core/claude-cli.ts';
import * as kept from '../scripts/core/kept.ts';
import { readRegistration } from '../scripts/core/account.ts';
import { applyIn, cursorFileOf, familyOfScope, inCursor, inWorld, listed, listOf, planReal, rootsOf, seedKept } from './cursor-only-helpers.ts';
import { ctxOf, logged, noMachine } from './fix-helpers.ts';
import { GITHUB_KEY, globalRoot, keyValue, plainGithub, secrets, tmpOf } from './launcher-helpers.ts';
import { installPlain } from './update-helpers.ts';
import { present, writeJson } from './helpers.ts';
import { applyFixes } from '../scripts/fix/fix.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import type { Answers, Plan } from '../scripts/plan/types.ts';
import type { World } from './types.ts';

const CURSOR = ['cursor'];
const BOTH = ['claude', 'cursor'];
const applied = (w: World, planned: Plan) =>
{
    assert.deepStrictEqual(planned.errors, []);
    const { report, text } = applyIn(w, planned);
    assert.strictEqual(report.failed, null, text);
    return text;
};
const change = (key: string, answers: Record<string, unknown>) => ({ change: { [`mcp:${key}`]: answers } });
const refused = (planned: Plan, error: RegExp) =>
{
    assert.match(planned.errors.join('\n'), error);
    assert.deepStrictEqual(planned.steps.filter((step) => step.op === 'cursor-write' || step.op.startsWith('mcp-')), []);
};

// ---- a plain keyed server whose key field is empty (I5) ----------------------------------------------------------------

function plainAt(w: World, field: string): void
{
    const entry = plainGithub(field);
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', 'github', JSON.stringify(entry), '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
}

for (const [label, field] of [['empty', ''], ['a placeholder', `\${${GITHUB_KEY}}`]] as const)
    test(`a plain github whose key field is ${label}, with the key filled in the key file, is refused for Cursor only`, inWorld((w) =>
    {
        const key = keyValue();
        secrets(globalRoot(w), { [GITHUB_KEY]: key });
        plainAt(w, field);
        const planned = planReal(w, change('github~user', { clients: CURSOR }), { errors: true });
        refused(planned, /github.*key-to-launcher/);
        assert.ok(!JSON.stringify(planned).includes(key));
    }));

test('a plain github with an empty key field and no key in the key files changes as before', inWorld((w) =>
{
    plainAt(w, '');
    applied(w, planReal(w, change('github~user', { clients: CURSOR })));
}));

// ---- a value only Cursor's file holds (M1) -----------------------------------------------------------------------------

const FIELD = 'MY_TOKEN';
// a secret of the user's own added in Cursor's file, and fix's drift answered with 'keep the change in Cursor'; in both
// apps at Project scope that state is seeded instead (seedKept says why)
function keptInCursor(w: World, value: string): void
{
    if (seedKept(w, 'mem', FIELD, value)) return;
    const copy = present(inCursor(w, 'project')['mem'], 'the copy');
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { mem: { ...copy, env: { ...copy.env, [FIELD]: value } } } });
    const lines: string[] = [];
    assert.strictEqual(runFixCommand(['--apply', 'client-drift', '--input', 'drift:cursor:mem~project=keep', '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() }), 0, lines.join('\n'));
}
function cursorOnlyMemory(w: World): string
{
    const value = randomBytes(12).toString('hex');
    applied(w, planReal(w, { picks: { memory: { name: 'mem', scope: 'project' } }, clients: CURSOR }));
    keptInCursor(w, value);
    return value;
}

test('a Cursor-only server renamed keeps the value only its own copy holds', inWorld((w) =>
{
    const value = cursorOnlyMemory(w);
    const planned = planReal(w, change('mem~project', { name: 'mem2' }));
    const text = applied(w, planned);
    assert.strictEqual(inCursor(w, 'project')['mem2']?.env?.[FIELD], value);
    assert.ok(!Object.hasOwn(inCursor(w, 'project'), 'mem'));
    assert.ok(!`${text}${JSON.stringify(planned)}${fs.readFileSync(listOf(w, 'project'), 'utf8')}`.includes(value));
}));

for (const [label, answers] of [['to another scope', { scope: 'user' }], ['to both apps', { clients: BOTH }], ['to Claude Code', { clients: ['claude'] }]] as const)
    test(`a Cursor-only server whose copy holds a value is not moved ${label}`, inWorld((w) =>
    {
        const value = cursorOnlyMemory(w);
        const planned = planReal(w, change('mem~project', answers), { errors: true });
        refused(planned, /mem: its entry in Cursor's file holds a key/);
        assert.doesNotMatch(planned.errors.join('\n'), /only Claude Code's registration|key-to-launcher/);
        assert.ok(!JSON.stringify(planned).includes(value));
    }));

test('a server in both apps with a secret of the user\'s own is not moved to Cursor only, and the remedy named is the one that works', inWorld((w) =>
{
    const pick = { picks: { memory: { name: 'mem', scope: 'project' } }, clients: BOTH };
    applied(w, planReal(w, pick));
    const value = randomBytes(12).toString('hex');
    keptInCursor(w, value);
    const planned = planReal(w, change('mem~project', { clients: CURSOR }), { errors: true });
    refused(planned, /mem: .*remove it and install it again, then add the key to Cursor's entry/);
    assert.doesNotMatch(planned.errors.join('\n'), /key-to-launcher/);
    applied(w, planReal(w, { remove: [{ kind: 'mcp', name: 'mem', scope: 'project', clients: BOTH }] }));
    applied(w, planReal(w, { ...pick, clients: CURSOR }));
    keptInCursor(w, value);
    assert.strictEqual(inCursor(w, 'project')['mem']?.env?.[FIELD], value);
}));

// plain github at Global kept for Cursor alone, its key in Cursor's file and in no key file
function cursorOnlyGithub(w: World): string
{
    const key = keyValue();
    secrets(globalRoot(w), { [GITHUB_KEY]: key });
    installPlain(w, 'github', 'user', plainGithub(key));
    assert.strictEqual(cli.runClaude(['mcp', 'remove', 'github', '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    const out = logged();
    assert.strictEqual(applyFixes(ctxOf(w), ['none'], { tmp: tmpOf(w), log: out.log, input: { 'drift:claude:github~user': 'drop' } }).failed, null, out.text());
    fs.rmSync(path.join(globalRoot(w), ['.mcps', 'secrets'].join('-')));
    return key;
}

test('a Cursor-only plain keyed server renamed keeps the key only its own copy holds', inWorld((w) =>
{
    const key = cursorOnlyGithub(w);
    const planned = planReal(w, change('github~user', { name: 'gh2' }));
    const text = applied(w, planned);
    assert.strictEqual(inCursor(w, 'global')['gh2']?.env?.[GITHUB_KEY], key);
    assert.ok(!`${text}${JSON.stringify(planned)}`.includes(key));
    assert.ok(!fs.readFileSync(cursorFileOf(w, 'global'), 'utf8').includes(kept.MARKER));
}));

// ---- a workspace member's refused Cursor file (I4) ---------------------------------------------------------------------

function member(w: World, before?: (file: string) => void): string
{
    const child = path.join(w.project, 'child');
    writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['child'] });
    writeJson(path.join(child, '.alfred', 'workspace.json'), { parent: '..' });
    const file = path.join(child, '.cursor', 'mcp.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    before?.(file);
    applied(w, planReal(w, { picks: { memory: { name: 'm', scope: 'project' } }, clients: BOTH }));
    if (!before) fs.writeFileSync(file, `// a comment\n${fs.readFileSync(file, 'utf8')}`);
    return file;
}
const TAKES_OFF: Record<'removal' | 'rename' | 'Claude Code only', Answers> = {
    removal: { remove: [{ kind: 'mcp', name: 'm', scope: 'project', clients: BOTH }] },
    rename: change('m~project', { name: 'm2' }),
    'Claude Code only': change('m~project', { clients: ['claude'] }),
};

for (const [label, apps] of [['from Cursor', CURSOR], ['from both apps', BOTH]] as const)
    test(`a removal ${label} is refused while a member's Cursor file cannot be written`, inWorld((w) =>
    {
        const file = member(w);
        const planned = planReal(w, { remove: [{ kind: 'mcp', name: 'm', scope: 'project', clients: [...apps] }] }, { errors: true });
        assert.ok(planned.errors.some((error) => error.includes(file)), planned.errors.join('\n'));
    }));

// the member's file never held the server, so no change leaves it running there
const NEVER_HELD: [string, (file: string) => void][] = [
    ['had a comment before the install', (file) => fs.writeFileSync(file, '// mine\n{ "mcpServers": {} }\n')],
    ['is a link to the root\'s file', (file) => fs.symlinkSync(path.join('..', '..', '.cursor', 'mcp.json'), file)],
];
for (const [what, before] of NEVER_HELD)
    for (const [label, answers] of Object.entries(TAKES_OFF))
        test(`a ${label} goes on where a member's Cursor file ${what}`, inWorld((w) =>
        {
            const file = member(w, before);
            const planned = planReal(w, answers, { errors: true });
            assert.deepStrictEqual(planned.errors, []);
            assert.ok(planned.notes.some((note) => note.includes(file) && note.includes('not written')), planned.notes.join('\n'));
        }));

test('a member\'s Cursor file that cannot be read refuses a removal', inWorld((w) =>
{
    const file = member(w, (at) => fs.mkdirSync(at));
    const planned = planReal(w, TAKES_OFF.removal, { errors: true });
    assert.ok(planned.errors.some((error) => error.includes(file) && /cannot be read.*correct the file/.test(error)), planned.errors.join('\n'));
}));

test('the refusal on a member\'s file with a comment gives its remedy once', inWorld((w) =>
{
    member(w);
    const error = planReal(w, TAKES_OFF.removal, { errors: true }).errors.join('\n');
    assert.match(error, /remove them, then run the command again/);
    assert.doesNotMatch(error, /correct the file/);
}));

test('a change that takes no name off Cursor keeps the note on a member\'s refused file', inWorld((w) =>
{
    const file = member(w);
    const planned = planReal(w, { picks: { 'playwright-chrome': { name: 'pw', scope: 'project' } }, clients: BOTH });
    assert.deepStrictEqual(planned.errors, []);
    assert.ok(planned.notes.some((note) => note.includes(file) && note.includes('not written')), planned.notes.join('\n'));
}));

// ---- the home folder before its list exists (row 8) --------------------------------------------------------------------

test('the home folder with no list yet takes a Cursor-only change of one of its servers', inWorld((w) =>
{
    const home = { ...w, project: w.home };
    applied(home, planReal(home, { picks: { memory: { name: 'm', scope: 'project' } }, clients: ['claude'] }));
    applied(home, planReal(home, { picks: { 'playwright-chrome': { name: 'pw', scope: 'user' } }, clients: ['claude'] }));
    fs.rmSync(path.join(rootsOf(home).global, 'mcps.json'), { force: true });
    applied(home, planReal(home, change('pw~user', { clients: CURSOR })));
    assert.ok(Object.hasOwn(inCursor(home, familyOfScope('user')), 'pw'));
    assert.ok(!readRegistration('pw', 'user', home.project, home.env));
    assert.ok(readRegistration('m', 'project', home.project, home.env));
    assert.deepStrictEqual(listed(home).filter((server) => server.name === 'm').map((server) => server.clients).at(0), ['claude']);
}));
