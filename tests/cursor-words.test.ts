// What a run says and asks about a server set up for Cursor only, and the walk after a tool was skipped.
import test from 'node:test';
import assert from 'node:assert';
import { inWorld, cursorFileOf } from './cursor-only-helpers.ts';
import { present, writeJson } from './helpers.ts';
import { advanceTo, inv, MAC, record, start, stepOf } from './record-helpers.ts';
import { rewindPick, skipPick } from '../scripts/plan/record.ts';
import { driftQuestion, STATIC } from '../scripts/plan/asks-other.ts';
import { runFetchJob } from '../scripts/apply/fetch.ts';
import type { FetchJob } from '../scripts/apply/types.ts';
import type { RecordResult, Picks, Answers } from '../scripts/plan/types.ts';

const inventory = inv(MAC);
const ok = (result: RecordResult): { picks: Picks; answers: Answers } =>
{
    assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
    return result;
};
const toolsAsked = (from: ReturnType<typeof start>): string[] =>
{
    let state = from;
    const asked: string[] = [];
    for (let count = 0; count < 60; count++)
    {
        const { step } = stepOf(state);
        if (step.id === 'done') return asked;
        asked.push(step.id);
        state = record(state);
    }
    throw new Error(`no end: ${asked.join(', ')}`);
};

test('a skipped tool is not asked again after the apps are changed', () =>
{
    const walked = advanceTo(record(record(start(inventory, { rows: ['gitlab', 'sentry'] })), { settings: 'Set each tool' }), 'done');
    const skipped = ok(skipPick(walked.picks, walked.answers, 'gitlab'));
    const rewound = ok(rewindPick(skipped.picks, skipped.answers, 'clients'));
    const asked = toolsAsked(start(inventory, rewound.picks, rewound.answers));
    assert.ok(asked.some((id) => id.startsWith('sentry:')), asked.join(', '));
    assert.deepStrictEqual(asked.filter((id) => id.startsWith('gitlab:')), []);
});

test('the root a skipped tool was asked for is asked under the next tool that needs it', () =>
{
    const walked = advanceTo(record(record(start(inventory, { rows: ['memory', 'serena'] })), { settings: 'Set each tool' }), 'done');
    const skipped = ok(skipPick(walked.picks, walked.answers, 'memory'));
    const rewound = ok(rewindPick(skipped.picks, skipped.answers, 'clients'));
    const asked = toolsAsked(start(inventory, rewound.picks, rewound.answers));
    assert.ok(asked.includes('root:project'), asked.join(', '));
    assert.deepStrictEqual(asked.filter((id) => id.startsWith('memory:')), []);
});

test('rewinding clients where no clients step was recorded drops nothing', () =>
{
    const picks: Picks = { recorded: { 'mcp:s~user:clients': { tool: 'mcp:s~user', picks: [], answers: [] }, 'mcp:s~user:questions': { tool: 'mcp:s~user', picks: [], answers: [] } } };
    assert.deepStrictEqual(rewindPick(picks, {}, 'clients'), { refused: "'clients' has no recorded answer to change" });
});

test('a failed fetch and a failed first start of a Cursor-only server name Cursor', inWorld(async (w) =>
{
    writeJson(cursorFileOf(w, 'project'), { mcpServers: { m: { command: 'uvx', args: ['thing'] } } });
    const step = { name: 'm', scope: 'project', app: 'cursor', what: 'thing', argv: ['uvx', 'thing'], row: 'memory', env: {} };
    const job = { project: w.project, fetch: [step, step], check: [], apps: ['cursor'] } as unknown as FetchJob;
    const lines: string[] = [];
    let call = 0;
    await runFetchJob(job, { env: w.env, runFetch: () => ({ status: (call += 1) === 1 ? 1 : 0 }), start: async () => ({ ok: false, why: 'no answer', ms: 1 }), log: (...parts) => lines.push(parts.join(' ')) });
    const warnings = lines.filter((line) => line.includes(' warn '));
    assert.strictEqual(warnings.length, 2, lines.join('\n'));
    for (const line of warnings) assert.match(line, /Cursor's entry stays; its next start in Cursor tries again/);
}));

test('the drop answer for a Cursor-only server says the server leaves the list', () =>
{
    const only = driftQuestion({ name: 'm', scope: 'project', app: 'cursor', change: 'missing', onCursorOnly: true }).question.options.find((option) => option.label.startsWith('Take Cursor off its list entry'));
    assert.strictEqual(present(only).description, 'the server is in no other app, so it leaves the list');
    const both = driftQuestion({ name: 'm', scope: 'project', app: 'cursor', change: 'missing' }).question.options.find((option) => option.label.startsWith('Take Cursor off its list entry'));
    assert.match(present(both).description, /stays in the other app/);
});

test('the sign-in ask names no app a server may not be in', () =>
{
    const [now, later] = STATIC.signInNow.options;
    assert.strictEqual(present(now).description, 'opens your browser and waits up to five minutes; the sign-in is kept in the root for each app');
    assert.strictEqual(present(later).description, 'its first start opens the browser; in Claude Code it has 30 seconds, then /mcp reconnects it');
});
