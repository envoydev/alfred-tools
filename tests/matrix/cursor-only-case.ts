// M8 of the matrix (spec 2026-12-29): Cursor only, against the real CLI in the harness's throwaway home. cursor.test.ts
// registers it; the files it reads after each run are the evidence, never the exit code alone.
import type { TestContext } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as account from '../../scripts/core/account.ts';
import * as kept from '../../scripts/core/kept.ts';
import * as catalogLib from '../../scripts/catalog/catalog.ts';
import type { ServerEntry } from '../../scripts/core/types.ts';
import type { McpsList } from '../../scripts/mcps-list/types.ts';
import type { Harness, HarnessRun } from '../harness.ts';
import { NETWORK, which } from './matrix-helpers.ts';

const CURSOR_ONLY = ['cursor'];
const SCOPES = ['local', 'project', 'user'];
// the user's own entry in Cursor's project file, which no run may change
const OWN_ENTRY = { command: 'echo', args: ['mine'] };
const BOTH_NAME = 'playwright-chrome';
// what a Cursor-only run must never say (AC8): `/mcp` as a command, not the path `.cursor/mcp.json`
const CLAUDE_ONLY_ADVICE = /Restart Claude Code|\s\/mcp(?![\w./-])|trust prompt|trust dialog/i;

const readJson = (file: string) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
const listServers = (root: string): McpsList['servers'] => (readJson(path.join(root, 'mcps.json')) as McpsList | null)?.servers ?? [];

export async function cursorOnlyCase(t: TestContext, hh: Harness): Promise<void>
{
    const project = hh.project('m8');
    const projectRoot = path.join(project, '.alfred-tools');
    const cursorFiles = { project: path.join(project, '.cursor', 'mcp.json'), user: path.join(hh.home, '.cursor', 'mcp.json') };
    const projectMcp = path.join(project, '.mcp.json');
    const cursorServers = (scope: string): Record<string, ServerEntry> => readJson(scope === 'user' ? cursorFiles.user : cursorFiles.project)?.mcpServers ?? {};
    const listed = () => [...listServers(projectRoot), ...listServers(path.join(hh.home, '.alfred-tools'))];
    const inClaude = (name: string) => SCOPES.filter((scope) => account.readRegistration(name, scope, project, hh.env));
    const names = () => listed().map((server) => `${server.name}~${server.scope}`).sort();
    const ran = (run: HarnessRun) =>
    {
        assert.deepStrictEqual(run.plan.errors, [], run.rendered);
        assert.strictEqual(run.report.failed, null, `${run.rendered}\n${run.text}`);
    };
    // every Cursor-only server of the list: in Cursor's file as listed, and at no scope of Claude Code
    const matchesList = () =>
    {
        for (const server of listed())
        {
            assert.deepStrictEqual(server.clients, CURSOR_ONLY, `${server.name}: listed for Cursor only`);
            const entry = cursorServers(server.scope)[server.name];
            assert.ok(entry, `${server.name}: in Cursor's ${server.scope} file`);
            assert.deepStrictEqual(kept.maskCredentials(entry, catalogLib.load().byId.get(server.row!)), server.cursorEntry || server.entry, `${server.name}: Cursor's entry is the list's`);
            assert.deepStrictEqual(inClaude(server.name), [], `${server.name}: not in Claude Code`);
        }
        assert.deepStrictEqual(cursorServers('project')['mine'], OWN_ENTRY, 'the user\'s own entry is as it was');
    };
    fs.mkdirSync(path.dirname(cursorFiles.project), { recursive: true });
    fs.writeFileSync(cursorFiles.project, JSON.stringify({ mcpServers: { mine: OWN_ENTRY } }, null, 2));

    // 1. install for Cursor only: no claude mcp step, no .mcp.json, Cursor's entries equal the list's
    const install = hh.run(project, { clients: CURSOR_ONLY, picks: { context7: { route: 'remote', scope: 'user', token: true }, memory: { scope: 'project' }, serena: { scope: 'project' } } });
    ran(install);
    assert.deepStrictEqual(install.plan.steps.filter((step) => step.op.startsWith('mcp-')), [], 'no claude mcp step');
    assert.ok(!fs.existsSync(projectMcp), 'no .mcp.json is written');
    assert.ok(!fs.existsSync(path.join(hh.home, '.serena')), 'no .serena folder in the home');
    assert.deepStrictEqual(names(), ['context7~user', 'memory~project', 'serena~project']);
    matchesList();
    for (const name of ['context7', 'memory', 'serena']) assert.match(install.text, new RegExp(`ok +${name} - \\w+ scope, \\w+ route, in Cursor`), install.text);
    assert.doesNotMatch(install.text, CLAUDE_ONLY_ADVICE, 'no line sends the user to Claude Code');
    assert.match(install.text, /restart Cursor/i);
    t.diagnostic(`install: ${names().join(', ')}; .mcp.json ${fs.existsSync(projectMcp) ? 'written' : 'absent'}`);

    // 2. memory and serena start from Cursor's file (the spec's third assumption)
    await t.test('memory and serena start from Cursor\'s file, serena\'s settings in the project root', async (st) =>
    {
        if (!which('uvx')) return st.skip('NOT RUN: uvx not on PATH');
        assert.ok(install.report.fetchFile, 'the apply wrote a fetch job');
        const fetched = await hh.fetch(install.report.fetchFile);
        const offline = fetched.warnings.find((warning) => NETWORK.test(warning));
        if (offline) return st.skip(`NOT RUN: no network (${offline.slice(0, 160)})`);
        assert.deepStrictEqual(fetched.warnings, [], fetched.text);
        assert.deepStrictEqual(['memory', 'serena'].filter((name) => !fetched.started.includes(name)), [], `both answer their first start:\n${fetched.text}`);
        const home = cursorServers('project')['serena']!.env!['SERENA_HOME']!;
        assert.strictEqual(home, path.join(projectRoot, 'serena'));
        assert.ok(fs.existsSync(path.join(home, 'serena_config.yml')), 'serena\'s settings file is in the project root');
        assert.ok(!fs.existsSync(projectMcp), 'the fetch writes no .mcp.json');
        assert.ok(!fs.existsSync(path.join(hh.home, '.serena')), 'serena\'s first start makes no .serena folder in the home');
        assert.doesNotMatch(fetched.text, CLAUDE_ONLY_ADVICE);
        assert.doesNotMatch(fetched.text, /claude mcp get/);
        st.diagnostic(fetched.text.split('\n').filter((line) => / ok | skip /.test(line)).join(' | '));
    });

    // 3. a server set up for both goes to Cursor only and leaves claude mcp get
    const both = hh.run(project, { clients: ['claude', 'cursor'], picks: { [BOTH_NAME]: { scope: 'project' } } });
    ran(both);
    const before = hh.claude(project, ['mcp', 'get', BOTH_NAME]);
    assert.strictEqual(before.status, 0, `claude mcp get before: ${before.stdout}${before.stderr}`);
    assert.ok(readJson(projectMcp).mcpServers[BOTH_NAME] && cursorServers('project')[BOTH_NAME], 'in both apps');
    const moved = hh.run(project, { change: { [`mcp:${BOTH_NAME}~project`]: { clients: CURSOR_ONLY } } });
    ran(moved);
    const after = hh.claude(project, ['mcp', 'get', BOTH_NAME]);
    assert.notStrictEqual(after.status, 0, `claude mcp get after: ${after.stdout}`);
    assert.strictEqual(readJson(projectMcp)?.mcpServers?.[BOTH_NAME], undefined, '.mcp.json no longer holds it');
    assert.deepStrictEqual(names(), ['context7~user', 'memory~project', `${BOTH_NAME}~project`, 'serena~project']);
    matchesList();
    t.diagnostic(`both to Cursor only: claude mcp get exit ${before.status} before, ${after.status} after (${`${after.stdout}${after.stderr}`.trim().split('\n')[0]})`);

    // 4. remove one from Cursor: it leaves the file and the list, and nothing else does
    const mcpText = fs.existsSync(projectMcp) ? fs.readFileSync(projectMcp, 'utf8') : null;
    const removed = hh.run(project, { remove: [{ kind: 'mcp', name: 'memory', scope: 'project', clients: CURSOR_ONLY }] });
    ran(removed);
    assert.deepStrictEqual(names(), ['context7~user', `${BOTH_NAME}~project`, 'serena~project']);
    assert.deepStrictEqual(Object.keys(cursorServers('project')).sort(), ['mine', BOTH_NAME, 'serena']);
    matchesList();
    assert.strictEqual(fs.existsSync(projectMcp) ? fs.readFileSync(projectMcp, 'utf8') : null, mcpText, '.mcp.json is as it was');
    t.diagnostic(`remove memory from Cursor: ${names().join(', ')}; Cursor's project file holds ${Object.keys(cursorServers('project')).join(', ')}`);
    assert.deepStrictEqual(hh.realUntouched().changed, [], 'the real home and account are untouched');
}
