// sign-in-name and atlassian-v2 wait for a changed Cursor copy, as key-to-launcher does: a hand edit, an answer of leave or
// keep, and a copy the user removed all stand. And a Cursor-only key move a failed Cursor write leaves the list as it was.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as cli from '../scripts/core/claude-cli.ts';
import { applyIn, inWorld, planReal } from './cursor-only-helpers.ts';
import { ctxOf, logged, noMachine } from './fix-helpers.ts';
import { ATLASSIAN_V1, ATLASSIAN_V2, bridged, globalList, globalRoot, inline, seedAtlassian, userCursor, userEntry } from './atlassian-name-helpers.ts';
import { GITHUB_KEY, keyValue, plainGithub, secrets, tmpOf, firstFinding } from './launcher-helpers.ts';
import { installPlain } from './update-helpers.ts';
import { present, readCursor, readMcpsList, serverOf, writeJson } from './helpers.ts';
import { runFixCommand } from '../scripts/fix/command.ts';
import { applyFixes, detectAll } from '../scripts/fix/fix.ts';
import { keyToLauncherCursorSteps } from '../scripts/fix/key-to-launcher.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

const DRIFT = 'drift:cursor:atlassian~user';
const fix = (w: World, argv: string[]) =>
{
    const lines: string[] = [];
    const code = runFixCommand([...argv, '--project', w.project], { env: w.env, out: (line) => lines.push(line), machine: noMachine() });
    return { code, text: lines.join('\n') };
};
const copy = (w: World): ServerEntry | undefined => readCursor(userCursor(w)).mcpServers['atlassian'];
const editCopy = (w: World) =>
{
    const doc = readCursor(userCursor(w));
    const entry = serverOf(doc.mcpServers, 'atlassian');
    writeJson(userCursor(w), { ...doc, mcpServers: { ...doc.mcpServers, atlassian: { ...entry, env: { ...entry.env, MINE: '1' } } } });
};
const removeCopy = (w: World) =>
{
    const doc = readCursor(userCursor(w));
    const { atlassian: _gone, ...rest } = doc.mcpServers;
    writeJson(userCursor(w), { ...doc, mcpServers: rest });
};

const ROWS = [
    ['atlassian-v2', (w: World) => bridged(ATLASSIAN_V1, globalRoot(w))],
    ['sign-in-name', (w: World) => inline(ATLASSIAN_V2, globalRoot(w), 'Claude Code')],
] as const;

for (const [id, seeded] of ROWS)
    for (const [label, change, answer] of [['left', editCopy, 'leave'], ['kept', editCopy, 'keep'], ['removed', removeCopy, undefined]] as const)
        test(`${id} waits while Cursor's copy is ${label}`, inWorld((w) =>
        {
            seedAtlassian(w, seeded(w));
            change(w);
            const before = copy(w);
            const registration = userEntry(w, 'atlassian');
            const applied = fix(w, ['--apply', id, ...(answer ? ['--input', `${DRIFT}=${answer}`] : [])]);
            assert.strictEqual(applied.code, 0, applied.text);
            assert.match(applied.text, new RegExp(`skipped ${id} on .*client-drift is open on it`));
            assert.deepStrictEqual(copy(w), before, applied.text);
            // keep takes the edit into Claude Code's entry too, on the URL and client it had
            assert.deepStrictEqual(userEntry(w, 'atlassian'), answer === 'keep' ? { ...registration, env: before?.env } : registration);
        }));

test('a Cursor write that fails leaves a Cursor-only key move\'s list as it was', inWorld((w) =>
{
    const key = keyValue();
    secrets(globalRoot(w), { [GITHUB_KEY]: key });
    installPlain(w, 'github', 'user', plainGithub(key));
    assert.strictEqual(cli.runClaude(['mcp', 'remove', 'github', '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
    const out = logged();
    assert.strictEqual(applyFixes(ctxOf(w), ['none'], { tmp: tmpOf(w), log: out.log, input: { 'drift:claude:github~user': 'drop' } }).failed, null, out.text());
    const before = present(readMcpsList(globalList(w)).servers[0], 'github');
    const context = ctxOf(w);
    const steps = keyToLauncherCursorSteps(firstFinding(w), context);
    const at = steps.findIndex((step) => step.op === 'cursor-write');
    fs.writeFileSync(path.join(w.dir, 'blocker'), '');
    const failing = steps.toSpliced(at, 0, { op: 'ensure-dir', path: path.join(w.dir, 'blocker', 'below'), why: 'fails' });
    const { report, text } = applyIn(w, planReal(w, {}), failing);
    assert.ok(report.failed, text);
    assert.deepStrictEqual(present(readMcpsList(globalList(w)).servers[0], 'github'), before, text);
    assert.ok(detectAll(ctxOf(w), { only: 'key-to-launcher' }).found.length > 0, 'the move is offered again');
}));
