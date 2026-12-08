// The hook replay (tests/probes/alfred-hooks.ts): it reads the script calls out of each command - a call it misses is a
// step it never replays - and fires a hook only where Claude Code's matcher would.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commandLines, matches } from './probes/alfred-hooks.ts';

test('the hook replay reads every script call of the commands', () =>
{
    for (const name of ['install', 'configure', 'fix', 'update'])
    {
        const { body, lines } = commandLines(name);
        const calls = body.match(/node "\$\{CLAUDE_PLUGIN_ROOT\}\/dist\/[a-z-]+\.mjs"/g) ?? [];
        assert.ok(calls.length > 0, `${name}: the command calls no script`);
        assert.equal(lines.length, calls.length, `${name}: ${lines.length} of ${calls.length} script calls read`);
        assert.ok(lines.every((line) => line.script.endsWith('.mjs')), `${name}: ${lines.map((line) => line.script).join(', ')}`);
    }
});

test('a hook matcher of plain names is a name or a list of names, and any other matcher is a regex', () =>
{
    const preTool = (matcher: string) => ({ event: 'PreToolUse', matcher, command: 'hook.js' });
    assert.equal(matches(preTool('Edit, Write'), { tool_name: 'Write' }), true);
    assert.equal(matches(preTool('Edit|Write'), { tool_name: 'Write' }), true);
    assert.equal(matches(preTool('Edit'), { tool_name: 'NotebookEdit' }), false);
    assert.equal(matches(preTool('^Notebook'), { tool_name: 'NotebookEdit' }), true);
    assert.equal(matches(preTool('*'), { tool_name: 'Bash' }), true);
});
