// The servers not used here (configure's table note): each managed server's MCP tool calls in the newest sessions Claude
// Code kept for this folder. Only tool names are read; the transcripts are built here from neutral input.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callsIn, projectFolderName, unusedServers } from '../scripts/usage/count.ts';
import { readUsage } from '../scripts/usage/effects.ts';
import { renderTable } from '../scripts/inventory/table.ts';
import { MAX_LINE_BYTES, READ_CHUNK_BYTES, SESSION_COUNT } from '../scripts/usage/constants.ts';
import type { Inventory } from '../scripts/inventory/types.ts';

const call = (name: string) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'x' }, { type: 'tool_use', id: 't', name, input: {} }] } });
const said = (text: string) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } });

test('the folder Claude Code keeps a project\'s sessions in: every character but a letter or a digit becomes a dash', () =>
{
    assert.strictEqual(projectFolderName('/Users/someone/work/my_app.v2'), '-Users-someone-work-my-app-v2');
    assert.strictEqual(projectFolderName('C:\\work\\app'), 'C--work-app');
});

test('callsIn counts tool_use calls by server, and nothing else - a tool name in a message, a broken line', () =>
{
    const lines = [call('mcp__memory__recall'), call('mcp__memory__store'), call('mcp__appium-mcp__tap'), call('Bash'), said('mcp__serena__find_symbol'), '{not json', ''];
    assert.deepStrictEqual(callsIn(lines), { mcp__memory__recall: 1, mcp__memory__store: 1, 'mcp__appium-mcp__tap': 1 });
});

test('unusedServers: a managed server with no call, by the name its tools carry; inherited and own servers are not named', () =>
{
    const registrations = [
        { name: 'memory', scope: 'project', rowId: 'memory', own: false },
        { name: 'appium', scope: 'local', rowId: 'appium', own: false },
        { name: 'my tool', scope: 'local', rowId: 'serena', own: false },
        { name: 'mine', scope: 'local', rowId: null, own: true },
        { name: 'parent', scope: 'inherited', rowId: 'sentry', own: false },
        { name: 'global', scope: 'user', rowId: 'context7', own: false },
        { name: 'two__parts', scope: 'local', rowId: 'github', own: false },
        { name: 'two', scope: 'local', rowId: 'gitlab', own: false },
    ];
    const calls = { mcp__memory__recall: 3, mcp__my_tool__find: 1, mcp__two__parts__search: 1 };
    // mcp__two__parts__search may be two's tool parts__search or two__parts' search: a call either may own counts for both,
    // so neither is named unused wrongly
    assert.deepStrictEqual(unusedServers(registrations, calls).map((registration) => registration.name), ['appium'], 'a Global server may be used in other folders, so it is not named');
});

test('readUsage reads the newest sessions of this folder, their subagents included, and none when Claude Code kept none', () =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-usage-'));
    try
    {
        const project = path.join(dir, 'project');
        const configDir = path.join(dir, 'config');
        const sessions = path.join(configDir, 'projects', projectFolderName(project));
        fs.mkdirSync(sessions, { recursive: true });
        const old = path.join(sessions, 'old.jsonl');
        fs.writeFileSync(old, `${call('mcp__sentry__search')}\n`);
        fs.utimesSync(old, new Date(2020, 0, 1), new Date(2020, 0, 1));
        for (let i = 0; i < SESSION_COUNT; i++) fs.writeFileSync(path.join(sessions, `s${i}.jsonl`), `${call('mcp__memory__recall')}\n`);
        fs.mkdirSync(path.join(sessions, 's0', 'subagents'), { recursive: true });
        fs.writeFileSync(path.join(sessions, 's0', 'subagents', 'agent-1.jsonl'), `${call('mcp__serena__find_symbol')}\n`);
        const usage = readUsage(project, { CLAUDE_CONFIG_DIR: configDir });
        assert.deepStrictEqual(usage, { sessions: SESSION_COUNT, calls: { mcp__memory__recall: SESSION_COUNT, mcp__serena__find_symbol: 1 } }, 'the oldest session is past the newest SESSION_COUNT');
        assert.strictEqual(readUsage(path.join(dir, 'elsewhere'), { CLAUDE_CONFIG_DIR: configDir }), null);
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('readUsage reads a transcript line by line: a file larger than one read, and a line past the limit, still count', () =>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-usage-'));
    try
    {
        const project = path.join(dir, 'project');
        const sessions = path.join(dir, 'config', 'projects', projectFolderName(project));
        fs.mkdirSync(sessions, { recursive: true });
        const filler = said('x'.repeat(READ_CHUNK_BYTES));
        const huge = said('y'.repeat(MAX_LINE_BYTES + 10));
        fs.writeFileSync(path.join(sessions, 's.jsonl'), [filler, call('mcp__memory__recall'), huge, call('mcp__memory__store'), filler].join('\n'));
        assert.deepStrictEqual(readUsage(project, { CLAUDE_CONFIG_DIR: path.join(dir, 'config') })!.calls, { mcp__memory__recall: 1, mcp__memory__store: 1 });
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the table names the managed servers with no call in the sessions read, and says nothing with too few sessions', () =>
{
    const registration = (name: string, rowId: string) => ({ name, scope: 'local', rowId, route: 'local', entry: {}, own: false });
    const inventory = { os: 'darwin', registrations: [registration('memory', 'memory'), registration('appium', 'appium')], unreadable: [] } as unknown as Inventory;
    const shown = renderTable({ ...inventory, usage: { sessions: 5, calls: { mcp__memory__recall: 4 } } });
    assert.match(shown, /\nNo tool call in the last 5 sessions in this folder: appium \(local\) - each one's tools load into every session; \/alfred-tools:configure 'Remove tools' takes one out, if you no longer need it\.$/m);
    assert.doesNotMatch(renderTable({ ...inventory, usage: { sessions: 2, calls: {} } }), /No tool call/);
    assert.doesNotMatch(renderTable(inventory), /No tool call/);
});
