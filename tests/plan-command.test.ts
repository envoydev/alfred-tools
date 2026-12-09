// plan.ts's argument refusals (scripts/plan/command.ts): each exits 2 with its line on stderr, the usage under it where the
// line is about the arguments, and writes nothing. The files a refused call names need not exist - the arguments are read first.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { makePlanRunner } from './plan-helpers.ts';

const USAGE_HEAD = 'usage: plan.mjs <inventory.json> <answers.json> [--out plan.json] [--data <dir>]';
const REFUSED = 2;

// the stderr of a call that must have exited 2: its first line, and whether the usage follows
function refusedWith(result: { status: number | null; stdout: string; stderr: string }): { line: string; usage: boolean }
{
    assert.strictEqual(result.status, REFUSED, result.stderr);
    assert.strictEqual(result.stdout, '');
    const [line = '', ...rest] = result.stderr.trimEnd().split('\n');
    return { line, usage: rest[0] === USAGE_HEAD };
}

test("an unknown flag is refused by name, with the usage", (t) => {
    const w = makePlanRunner(t);
    assert.deepStrictEqual(refusedWith(w.run('--questions', 'inventory.json', '--bogus')), { line: "plan.mjs: unknown flag '--bogus'", usage: true });
    assert.deepStrictEqual(refusedWith(w.run('inventory.json', 'answers.json', '--bogus')), { line: "plan.mjs: unknown flag '--bogus'", usage: true });
});

test('a flag that takes a value, last on the line, is refused by name', (t) => {
    const w = makePlanRunner(t);
    for (const flag of ['--data', '--connectors', '--out'])
        assert.deepStrictEqual(refusedWith(w.run('inventory.json', 'answers.json', flag)), { line: `plan.mjs: ${flag} needs a value`, usage: true }, flag);
});

test('--rewind with fewer than the three walk files is refused, and --skip with no pick', (t) => {
    const w = makePlanRunner(t);
    assert.deepStrictEqual(refusedWith(w.run('--rewind', 'inventory.json', 'picks.json')), { line: 'plan.mjs: --rewind takes an inventory, picks and answers file and an optional pick', usage: true });
    assert.deepStrictEqual(refusedWith(w.run('--skip', 'inventory.json', 'picks.json', 'answers.json')), { line: 'plan.mjs: --skip takes an inventory, picks and answers file and a pick', usage: true });
    assert.deepStrictEqual(refusedWith(w.run('--skip', 'inventory.json', 'picks.json')), { line: 'plan.mjs: --skip takes an inventory, picks and answers file and a pick', usage: true });
});

test('--record with other than four files is refused', (t) => {
    const w = makePlanRunner(t);
    const line = 'plan.mjs: --record takes an inventory, picks, answers and step file';
    assert.deepStrictEqual(refusedWith(w.run('--record', 'inventory.json', 'picks.json', 'answers.json')), { line, usage: true });
    assert.deepStrictEqual(refusedWith(w.run('--record', 'inventory.json', 'picks.json', 'answers.json', 'step.json', 'extra.json')), { line, usage: true });
});

test('a plan or --questions call with a third file is refused, naming what it takes', (t) => {
    const w = makePlanRunner(t);
    assert.deepStrictEqual(refusedWith(w.run('inventory.json', 'answers.json', 'extra.json')), { line: 'plan.mjs: one inventory file and one answers file, not 3 files', usage: true });
    assert.deepStrictEqual(refusedWith(w.run('--questions', 'inventory.json', 'picks.json', 'extra.json')), { line: 'plan.mjs: one inventory file and one picks file, not 3 files', usage: true });
});

test('a plan call with no files, or with an inventory and no answers file, prints the usage alone', (t) => {
    const w = makePlanRunner(t);
    for (const args of [[], ['inventory.json']])
    {
        const result = w.run(...args);
        assert.strictEqual(result.status, REFUSED, args.join(' '));
        assert.ok(result.stderr.startsWith(`${USAGE_HEAD}\n`), result.stderr);
        assert.ok(!result.stderr.includes('plan.mjs: '), `no refusal line before the usage: ${result.stderr}`);
    }
    assert.strictEqual(w.run('--questions').status, REFUSED);
});

test('a plan call whose inventory or answers file is no JSON object is refused with its path', (t) => {
    const w = makePlanRunner(t);
    const inventory = path.join(w.dir, 'inventory.json');
    const answers = path.join(w.dir, 'answers.json');
    assert.deepStrictEqual(refusedWith(w.run(inventory, answers)), { line: `plan.mjs: ${inventory}: is not a JSON file this run wrote`, usage: false });
    fs.writeFileSync(inventory, '[]');
    assert.deepStrictEqual(refusedWith(w.run(inventory, answers)), { line: `plan.mjs: ${inventory}: is not a JSON object`, usage: false });
    fs.writeFileSync(inventory, JSON.stringify({ os: 'darwin', registrations: [] }));
    assert.deepStrictEqual(refusedWith(w.run(inventory, answers)), { line: `plan.mjs: ${answers}: is not a JSON file this run wrote`, usage: false });
});
