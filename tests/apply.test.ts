import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { world, writeJson, readJson, tempOf, files, helperCmd, pointProcessTemp, present, firstListed, readCursor, readMcpJson, readMcpsList, readRootsMap, readFetchJob, serverOf, localServersOf, listedOf, envOf, readAccountDoc } from './helpers.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply, REFUSED, refusedLine } from '../scripts/apply/run.ts';
import * as account from '../scripts/core/account.ts';
import * as cli from '../scripts/core/claude-cli.ts';
import { MARKER } from '../scripts/core/kept.ts';
import { launcherParts } from '../scripts/entries/launcher.ts';
import * as roots from '../scripts/roots/roots.ts';
import { GITIGNORE, mapKey, READ_GUARD } from '../scripts/roots/roots.ts';
import { allQuestions } from '../scripts/plan/asks-all.ts';
import { load } from '../scripts/catalog/catalog.ts';
import { HELPER_VERSION as HV } from '../scripts/copied/mcp-headers.js';
import { fetchStep } from '../scripts/entries/names.ts';
import { BRIDGE_VERSION as BV } from '../scripts/copied/mcp-bridge.js';
import { tmpdir } from 'node:os';
import { retireHelper } from '../scripts/apply/retire-helper.ts';
import { trackedState } from '../scripts/apply/git-tracked.ts';
import { rootIgnoreLines, rootIgnore, denyRead, listWrite, serenaConfigInit, moveRootFile } from '../scripts/apply/file-steps.ts';
import { readList } from '../scripts/mcps-list/mcps-list.ts';
import { isRecord } from '../scripts/core/shapes.ts';
import * as cursorMcp from '../scripts/cursor/cursor-mcp.ts';
import type { World } from './types.ts';
import { mcpJson, runSteps, stepCtx } from './apply-helpers.ts';
import type { Answers, PlanOptions, ListWriteStep, Reconnect } from '../scripts/plan/types.ts';
import type { CliOptions, CliResult } from '../scripts/core/types.ts';
import type { Inventory } from '../scripts/inventory/types.ts';
import type { RecordEntry } from '../scripts/roots/types.ts';

// the whole chain, as the walk runs it: inventory -> plan -> apply, against the fake claude on the world's PATH
function walk(w: World, answers: Answers, { fail, planOpts = {} }: { fail?: string; planOpts?: PlanOptions } = {})
{
    const env = { ...w.env };
    if (fail) env.FAKE_CLAUDE_FAIL = fail;
    const inv = inventory.buildInventory({ project: w.project, env });
    const p = plan(inv, answers, { home: w.home, env, ...planOpts });
    const lines: string[] = [];
    const report = apply(p, { env, tmp: path.join(w.dir, 'tmp'), log: (...a) => lines.push(a.join(' ')) });
    return { inv, p, report, lines, text: lines.join('\n'), env };
}
const accountDoc = (w: World) => readAccountDoc(account.accountFile(w.env));

test('an apply from a subfolder reads back where the CLI wrote (M4)', () => {
    const w = world();
    try
    {
        spawnSync('git', ['init', '-q', w.project]);
        const sub = path.join(w.project, 'packages', 'app');
        fs.mkdirSync(sub, { recursive: true });
        const env = { ...w.env };
        const inv = inventory.buildInventory({ project: sub, env });
        const p = plan(inv, { picks: { serena: { scope: 'local' }, context7: { route: 'remote', scope: 'project' } } }, { home: w.home, env });
        assert.deepStrictEqual(p.errors, []);
        const lines: string[] = [];
        const report = apply(p, { env, tmp: path.join(w.dir, 'tmp'), log: (...a) => lines.push(a.join(' ')) });
        assert.strictEqual(report.failed, null, lines.join('\n'));
        assert.deepStrictEqual(Object.keys(localServersOf(accountDoc(w), w.project)), ['serena'], 'local scope: keyed on the repo root');
        assert.deepStrictEqual(Object.keys(readMcpJson(path.join(sub, '.mcp.json')).mcpServers), ['context7'], "project scope: the subfolder's own .mcp.json");
        assert.ok(!fs.existsSync(path.join(w.project, '.mcp.json')));
        assert.deepStrictEqual(report.readback.map((r) => r.found), [true, true], 'both read back');
    }
    finally { w.clean(); }
});

test('a fresh install writes through the CLI at each scope, and every add is read back from the file', () => {
    const w = world();
    try
    {
        const r = walk(w, { picks: { serena: { scope: 'local' }, 'playwright-chrome': { scope: 'user' }, context7: { route: 'remote', scope: 'project', token: false } } });
        assert.deepStrictEqual(r.p.errors, []);
        assert.strictEqual(r.report.failed, null, r.text);
        // local: the account file's project entry; user: the top level; project: .mcp.json
        const proj = localServersOf(accountDoc(w), w.project);
        assert.deepStrictEqual(Object.keys(proj), ['serena']);
        assert.deepStrictEqual(Object.keys(accountDoc(w).mcpServers ?? {}), ['playwright-chrome']);
        assert.deepStrictEqual(mcpJson(w), { mcpServers: { context7: { type: 'http', url: 'https://mcp.context7.com/mcp', alwaysLoad: false } } });
        // in the project root, absolute at local scope (serena on Windows too, the throwaway path being space-free)
        assert.ok(present(envOf(serverOf(proj, 'serena')).SERENA_HOME).startsWith(w.project), 'an absolute path at local scope');
        // the argv the CLI saw
        const adds = w.calls().filter((a) => a[1] === 'add-json');
        assert.deepStrictEqual(adds.map((a) => [a[2], a[4], a[5]]), [['serena', '-s', 'local'], ['playwright-chrome', '-s', 'user'], ['context7', '-s', 'project']]);
        assert.match(r.text, /Read back:\n\s+ok\s+serena - local scope, local route \(serena\)/);
        // the slow half is handed to fetch.ts, never run here: no download and no `claude mcp get` inside the apply
        assert.ok(!w.calls().some((a) => a[0] === 'mcp' && a[1] === 'get'), 'apply asks the CLI for no status');
        assert.deepStrictEqual(w.fetches(), [], 'apply runs no runtime');
        assert.match(r.text, /7\. later  serena: fetch serena-agent@/);
        // each root got its .gitignore first (R13): the project root for serena, the global root for playwright-chrome
        for (const root of [path.join(w.project, '.alfred-tools'), path.join(w.home, '.alfred-tools')]) assert.strictEqual(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), GITIGNORE, root);
        assert.match(r.text, /Fetch next, in the background \(a first download can take minutes\): .*fetch\.json/);
        const job = readFetchJob(r.report.fetchFile!);
        assert.deepStrictEqual(job.fetch.map((s: { name: string }) => s.name), ['serena', 'playwright-chrome']);
        assert.deepStrictEqual(job.check, ['serena', 'playwright-chrome', 'context7'], 'every server written, the hosted one too');
        assert.match(r.text, /Restart Claude Code/);
        // the data folders got a .gitignore holding *: local scope in the project root, user scope in the global root
        assert.strictEqual(fs.readFileSync(path.join(w.project, '.alfred-tools', 'serena', '.gitignore'), 'utf8'), '*\n');
        assert.strictEqual(fs.readFileSync(path.join(w.home, '.alfred-tools', 'playwright-chrome', '.gitignore'), 'utf8'), '*\n');
        // serena's settings file is written before the registration, with its project folder key
        const serenaHome = path.join(w.project, '.alfred-tools', 'serena');
        assert.match(fs.readFileSync(path.join(serenaHome, 'serena_config.yml'), 'utf8'), /^projects: \[\]\nbase_modes: \[\]\nproject_serena_folder_location: '.*\/projects\/\$projectFolderName'\n$/);
        // the project's own .gitignore is never created or edited
        assert.ok(!fs.existsSync(path.join(w.project, '.gitignore')));
    }
    finally { w.clean(); }
});

test('a re-run with the same answers makes no CLI call and says so', () => {
    const w = world();
    try
    {
        const answers = { picks: { serena: { scope: 'local' }, context7: { route: 'remote', scope: 'project' } } };
        const first = walk(w, answers);
        assert.strictEqual(first.report.failed, null, first.text);
        const before = w.calls().length;
        const beforeFiles = [fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8'), fs.readFileSync(account.accountFile(w.env), 'utf8')];
        const again = walk(w, answers);
        assert.strictEqual(again.p.noop, true);
        assert.strictEqual(again.report.noop, true);
        assert.match(again.text, /No claude call was made/);
        // the inventory reads (--version, plugin list) are not writes; apply itself spawned nothing
        const after = w.calls().slice(before);
        assert.ok(after.every((a) => a[0] === '--version' || a[0] === 'plugin'), JSON.stringify(after));
        assert.deepStrictEqual(w.writes().filter((a) => a[1] !== 'add-json').length, 0);
        assert.strictEqual(w.writes().length, 2, 'only the first run wrote');
        assert.deepStrictEqual([fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8'), fs.readFileSync(account.accountFile(w.env), 'utf8')], beforeFiles);
    }
    finally { w.clean(); }
});

test('a step that throws is a failed step: the list takes Cursor off the entry it never reached', () => {
    const w = world();
    try
    {
        fs.writeFileSync(path.join(w.project, '.cursor'), 'a file where Cursor\'s folder goes\n');
        let r!: ReturnType<typeof walk>;
        assert.doesNotThrow(() => { r = walk(w, { clients: ['claude', 'cursor'], picks: { serena: { scope: 'local' } } }); });
        assert.ok(r.report.failed, r.text);
        assert.strictEqual(r.report.failed.op, 'cursor-write');
        assert.match(r.text, /FAILED/);
        const list = readMcpsList(path.join(w.project, '.alfred-tools', 'mcps.json'));
        assert.deepStrictEqual(listedOf(list, 'serena').clients, ['claude'], 'Cursor taken off the entry');
    }
    finally { w.clean(); }
});

test('a failure mid-apply stops there, leaves the earlier steps in place and names them', () => {
    const w = world();
    try
    {
        const r = walk(w, { picks: { context7: { route: 'remote', scope: 'project', token: false }, gitlab: { scope: 'project', token: false }, atlassian: { scope: 'project', token: false } } }, { fail: 'add-json gitlab' });
        assert.ok(r.report.failed);
        assert.strictEqual(r.report.failed.op, 'mcp-add');
        assert.deepStrictEqual(Object.keys(mcpJson(w).mcpServers), ['context7'], 'the first add stays, the failed one and the one after it are absent');
        assert.match(r.text, /Stopped at step 3\. Already applied and left in place: 1 \(wrote .*\.gitignore .*\); 2 \(added 'context7' at project scope\)/);
        assert.match(r.text, /Not run: 4 mcp-add, 5 list-write/);
        // the list holds what was applied before the stop, and nothing after it
        assert.match(r.text, /^ {3}list: wrote .*mcps\.json \(1 server\)$/m);
        assert.deepStrictEqual(readMcpsList(path.join(w.project, '.alfred-tools', 'mcps.json')).servers.map((s: { name: string }) => s.name), ['context7']);
        assert.ok(!w.calls().some((a) => a.includes('atlassian') && a[1] === 'add-json'), 'nothing after the failure ran');
    }
    finally { w.clean(); }
});

test('the fetch file holds only what was written: a failed add hands nothing of it to fetch.ts', () => {
    const w = world();
    try
    {
        const r = walk(w, { picks: { serena: { scope: 'local' }, 'playwright-chrome': { scope: 'local' } } }, { fail: 'add-json playwright-chrome' });
        assert.strictEqual(r.report.failed!.op, 'mcp-add');
        const job = readFetchJob(r.report.fetchFile!);
        assert.deepStrictEqual([job.fetch.map((s: { name: string }) => s.name), job.check], [['serena'], ['serena']]);
        // nothing written at all: no fetch file
        const none = walk(w, { picks: { 'playwright-firefox': { scope: 'local' } } }, { fail: 'add-json playwright-firefox' });
        assert.ok(none.report.failed);
        assert.strictEqual(none.report.fetchFile, null);
        assert.doesNotMatch(none.text, /Fetch next/);
    }
    finally { w.clean(); }
});

test('a same-name rewrite saves the old JSON first and re-adds it when the add fails', () => {
    const w = world();
    try
    {
        // the data in the project root, so the move to the global root (under the home) is the add that fails
        walk(w, { picks: { 'playwright-chrome': { scope: 'user', location: { side: 'project' } } } });
        const old = serverOf(accountDoc(w).mcpServers, 'playwright-chrome');
        // the home as the add-json argument spells it: a Windows path's backslashes are escaped in the JSON
        const r = walk(w, { change: { 'mcp:playwright-chrome~user': { location: { side: 'account' } } } }, { fail: JSON.stringify(w.home).slice(1, -1) });
        // every add-json carrying the new location (under the account home) fails; the old one is under the project and succeeds
        assert.ok(r.report.failed, r.text);
        assert.strictEqual(r.report.failed.op, 'mcp-replace');
        assert.match(r.report.failed.detail, /the old entry was re-added/);
        assert.deepStrictEqual(serverOf(accountDoc(w).mcpServers, 'playwright-chrome'), old, 'the server is back as it was');
        const rollback = readJson(path.join(w.dir, 'tmp', 'rollback.json'));
        assert.ok(isRecord(rollback), 'rollback.json holds an object');
        assert.deepStrictEqual(rollback['entry'], old);
        assert.deepStrictEqual([rollback['name'], rollback['scope']], ['playwright-chrome', 'user']);
    }
    finally { w.clean(); }
});

test('when the re-add also fails the report prints the line that restores it by hand', () => {
    const w = world();
    try
    {
        walk(w, { picks: { appium: { scope: 'user', location: { side: 'project' } } } });
        const old = serverOf(accountDoc(w).mcpServers, 'appium-mcp');
        const r = walk(w, { change: { 'mcp:appium-mcp~user': { location: { side: 'account' } } } }, { fail: 'add-json appium-mcp' });
        assert.match(r.report.failed!.detail, /RESTORE BY HAND: claude mcp add-json appium-mcp '/);
        assert.ok(r.report.failed!.detail.includes(JSON.stringify(old).slice(0, 40)));
        assert.strictEqual(accountDoc(w).mcpServers?.['appium-mcp'], undefined);
    }
    finally { w.clean(); }
});

test('a rename adds the new name first, reads it back, then removes the old one; a failed add keeps the old', () => {
    const w = world();
    try
    {
        walk(w, { picks: { serena: { scope: 'user' } } });
        const calls0 = w.calls().length;
        const ok = walk(w, { change: { 'mcp:serena~user': { name: 'shop-serena' } } });
        assert.strictEqual(ok.report.failed, null, ok.text);
        assert.deepStrictEqual(Object.keys(accountDoc(w).mcpServers ?? {}), ['shop-serena']);
        const order = w.calls().slice(calls0).filter((a) => a[0] === 'mcp').map((a) => `${a[1]} ${a[2]}`);
        assert.deepStrictEqual(order.slice(0, 2), ['add-json shop-serena', 'remove serena']);
        // a failed add leaves 'shop-serena' alone
        const bad = walk(w, { change: { 'mcp:shop-serena~user': { name: 'other-serena' } } }, { fail: 'add-json other-serena' });
        assert.ok(bad.report.failed);
        assert.deepStrictEqual(Object.keys(accountDoc(w).mcpServers ?? {}), ['shop-serena']);
        assert.ok(!w.calls().some((a) => a[1] === 'remove' && a[2] === 'shop-serena'));
    }
    finally { w.clean(); }
});

test('a scope move re-reads the paths for the new scope and removes the old scope last', () => {
    const w = world();
    try
    {
        walk(w, { picks: { context7: { route: 'remote', scope: 'project' } } });
        const r = walk(w, { change: { 'mcp:context7~project': { scope: 'user' } } });
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(mcpJson(w).mcpServers, {});
        assert.deepStrictEqual(Object.keys(accountDoc(w).mcpServers ?? {}), ['context7']);
    }
    finally { w.clean(); }
});

test('a malformed .mcp.json: the CLI refuses, nothing is written there, and the failure is named', () => {
    const w = world();
    try
    {
        fs.writeFileSync(path.join(w.project, '.mcp.json'), '{ "mcpServers": ');
        const inv = inventory.buildInventory({ project: w.project, env: w.env });
        const p = plan(inv, { picks: { context7: { route: 'remote', scope: 'project' } } }, { home: w.home, env: w.env });
        assert.match(p.errors[0]!, /project scope is unreadable/);
        assert.strictEqual(p.steps.length, 0);
        assert.strictEqual(fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8'), '{ "mcpServers": ');
        assert.deepStrictEqual(w.writes(), []);
    }
    finally { w.clean(); }
});

test('remove runs one remove per pick at the scope shown and reads the absence back', () => {
    const w = world();
    try
    {
        walk(w, { picks: { serena: { scope: 'user' }, context7: { route: 'remote', scope: 'project' } } });
        const r = walk(w, { remove: [{ kind: 'mcp', name: 'serena', scope: 'user' }] });
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(accountDoc(w).mcpServers, {});
        assert.deepStrictEqual(Object.keys(mcpJson(w).mcpServers), ['context7'], 'what was not picked stays');
        // the data folder stays: the report does not delete it (on Windows serena's home is <home>\.serena, serena-windows-home)
        assert.ok(fs.existsSync(path.join(w.home, '.alfred-tools', 'serena')));
    }
    finally { w.clean(); }
});

test('a user\'s own server beside the catalog\'s is never touched by any apply', () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { mine: { command: 'node', args: ['server.js'] } } });
        walk(w, { picks: { context7: { route: 'remote', scope: 'project' } } });
        walk(w, { remove: [{ kind: 'mcp', name: 'context7', scope: 'project' }] });
        assert.deepStrictEqual(mcpJson(w), { mcpServers: { mine: { command: 'node', args: ['server.js'] } } });
        assert.ok(!w.calls().some((a) => a.includes('mine')));
    }
    finally { w.clean(); }
});

test('a plugin is neither installed nor changed nor removed: the catalog lists none since 0.5.0', () => {
    const w = world();
    try
    {
        const inv = inventory.buildInventory({ project: w.project, env: w.env });
        const p = plan(inv, { picks: { 'claude-hud': {} }, change: { 'plugin:claude-hud@claude-hud~user': { scope: 'project' } }, remove: [{ kind: 'plugin', id: 'claude-hud@claude-hud', scope: 'user' }] }, { home: w.home, env: w.env });
        assert.deepStrictEqual(p.errors, [
            "unknown tool 'claude-hud'",
            "change: nothing is installed as 'plugin:claude-hud@claude-hud~user' (a key is mcp:<name>~<scope>)",
            'remove: claude-hud@claude-hud is a plugin - the catalog lists none since 0.5.0; claude plugin uninstall claude-hud@claude-hud --scope user removes it',
        ]);
        assert.ok(!p.steps.some((s) => /^plugin-|^hud$/.test(s.op)));
    }
    finally { w.clean(); }
});

test('no token value reaches any file the install wrote', () => {
    const w = world();
    try
    {
        const tokens = { GITHUB_PERSONAL_ACCESS_TOKEN: ['gh', 'p_', 'AAAA0123456789zzzzAAAA0123456789zzzz'].join(''), SENTRY_ACCESS_TOKEN: ['sntr', 'ys_', 'BBBB0123456789yyyyBBBB'].join(''), CONTEXT7_API_KEY: ['ctx7', 'sk-', 'CCCC0123456789xxxxCCCC'].join('') };
        const env = { ...w.env, ...tokens };
        const inv = inventory.buildInventory({ project: w.project, env });
        const answers = { picks: { github: { route: 'remote', scope: 'project' }, sentry: { route: 'local', scope: 'user' }, context7: { route: 'remote', scope: 'user', token: true }, gitlab: { scope: 'project' } } };
        const p = plan(inv, answers, { home: w.home, env });
        const report = apply(p, { env, tmp: path.join(w.dir, 'tmp'), log: () => {} });
        assert.strictEqual(report.failed, null);
        const files: string[] = [];
        const walkDir = (d: string): void => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walkDir(path.join(d, e.name)) : files.push(path.join(d, e.name))));
        walkDir(w.dir);
        assert.ok(files.length > 3);
        for (const f of files)
        {
            const body = fs.readFileSync(f, 'utf8');
            for (const [name, value] of Object.entries(tokens)) assert.ok(!body.includes(value), `${name} value found in ${path.relative(w.dir, f)}`);
        }
        // a hosted key is read by mcp-headers.js when Claude Code connects: the committed entry names the helper, no key
        assert.deepStrictEqual(serverOf(mcpJson(w).mcpServers, 'github'), { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headersHelper: helperCmd(path.join(w.project, '.alfred-tools', 'mcp-headers.js'), 'GITHUB_PERSONAL_ACCESS_TOKEN', 'Bearer') });
        const sentry = serverOf(accountDoc(w).mcpServers, 'sentry');
        assert.strictEqual(launcherParts(sentry)?.keyName, 'SENTRY_ACCESS_TOKEN', 'the launcher names the key and holds none');
        assert.strictEqual(envOf(sentry)['SENTRY_AUTH_TOKEN'], undefined, 'a key in the shell is never written in: the launcher reads .mcps-secrets only');
    }
    finally { w.clean(); }
});

test('the CLI form applies a written plan and exits 1 on a failure', () => {
    const w = world();
    try
    {
        const inv = inventory.buildInventory({ project: w.project, env: w.env });
        const p = plan(inv, { picks: { atlassian: { scope: 'project' } } }, { home: w.home, env: w.env });
        fs.writeFileSync(path.join(w.dir, 'plan.json'), JSON.stringify(p));
        const script = path.join(import.meta.dirname, '..', 'scripts', 'apply.ts');
        const bad = spawnSync(process.execPath, [script, path.join(w.dir, 'plan.json'), '--tmp', path.join(w.dir, 'tmp')], { encoding: 'utf8', env: { ...w.env, FAKE_CLAUDE_FAIL: 'add-json atlassian' } });
        assert.strictEqual(bad.status, 1);
        assert.match(bad.stdout, /FAILED/);
        const ok = spawnSync(process.execPath, [script, path.join(w.dir, 'plan.json'), '--tmp', path.join(w.dir, 'tmp')], { encoding: 'utf8', env: w.env });
        assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr);
        assert.strictEqual(serverOf(mcpJson(w).mcpServers, 'atlassian').url, 'https://mcp.atlassian.com/v2/mcp');
        const withErrors = { ...p, errors: ['x'] };
        fs.writeFileSync(path.join(w.dir, 'bad.json'), JSON.stringify(withErrors));
        assert.strictEqual(spawnSync(process.execPath, [script, path.join(w.dir, 'bad.json')], { encoding: 'utf8', env: w.env }).status, 1);
    }
    finally { w.clean(); }
});

test('the CLI form refuses a plan file it cannot read, or one that is not a plan, with exit 2 and nothing applied', () => {
    const w = world();
    try
    {
        const script = path.join(import.meta.dirname, '..', 'scripts', 'apply.ts');
        const missing = spawnSync(process.execPath, [script, path.join(w.dir, 'absent.json')], { encoding: 'utf8', env: w.env });
        assert.strictEqual(missing.status, 2, missing.stderr);
        assert.match(missing.stderr, /^apply: cannot read .*absent\.json/m);
        fs.writeFileSync(path.join(w.dir, 'shape.json'), JSON.stringify({ project: w.project }));
        const shape = spawnSync(process.execPath, [script, path.join(w.dir, 'shape.json')], { encoding: 'utf8', env: w.env });
        assert.strictEqual(shape.status, 2, shape.stderr);
        assert.match(shape.stderr, /shape\.json is not a plan - nothing applied/);
        assert.strictEqual(fs.existsSync(path.join(w.project, '.mcp.json')), false, 'nothing applied');
    }
    finally { w.clean(); }
});

// ---- live values and the temp folder (no live credential in a file a command line names) -------------------------------

const hex = (n: number) => crypto.randomBytes(n).toString('hex');
const register = (w: World, name: string, entry: unknown, scope = 'local') => assert.strictEqual(cli.runClaude(['mcp', 'add-json', name, JSON.stringify(entry), '-s', scope], { cwd: w.project, env: w.env }).status, 0);
// the walk as the commands run it: the inventory as inventory.ts writes it (every credential value kept), the plan from
// it, then the apply, which puts the real values back from the registrations it reads
function keptWalk(w: World, answers: Answers, { fail }: { fail?: string } = {})
{
    const env = { ...w.env };
    if (fail) env.FAKE_CLAUDE_FAIL = fail;
    const inv = inventory.keptOf(inventory.buildInventory({ project: w.project, env }));
    const p = plan(inv, answers, { home: w.home, env });
    const lines: string[] = [];
    const report = apply(p, { env, tmp: path.join(w.dir, 'tmp'), log: (...a) => lines.push(a.join(' ')) });
    return { p, report, text: lines.join('\n') };
}

test('a configure move and an in-place replace of an entry with live values write them at the target and no file under <tmp> holds them', () => {
    const w = world();
    try
    {
        const token = `sntryu_${hex(16)}`;
        const key = `sk-live-${hex(16)}`;
        const sentry = { command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'], env: { SENTRY_ACCESS_TOKEN: token } };
        register(w, 'sentry-live', sentry);
        // appium with a key the user added to its env; a location change rewrites it in place
        walk(w, { picks: { appium: { scope: 'user', location: { side: 'project' } } } });
        const appium = serverOf(accountDoc(w).mcpServers, 'appium-mcp');
        cli.runClaude(['mcp', 'remove', 'appium-mcp', '-s', 'user'], { cwd: w.project, env: w.env });
        register(w, 'appium-mcp', { ...appium, env: { ...appium.env, APPIUM_API_KEY: key } }, 'user');
        const r = keptWalk(w, { change: { 'mcp:sentry-live~local': { name: 'sentry-moved' }, 'mcp:appium-mcp~user': { location: { side: 'account' } } } });
        assert.deepStrictEqual(r.p.errors, []);
        assert.deepStrictEqual(r.p.steps.filter((s) => s.op.startsWith('mcp-')).map((s) => s.op).sort(), ['mcp-move', 'mcp-replace']);
        const planText = JSON.stringify(r.p);
        assert.ok(planText.includes(MARKER) && !planText.includes(token) && !planText.includes(key), 'the plan carries the marker');
        assert.strictEqual(r.report.failed, null, r.text);
        const local = localServersOf(accountDoc(w), w.project);
        assert.deepStrictEqual(local['sentry-moved'], sentry, 'the real value at the target');
        assert.strictEqual(local['sentry-live'], undefined);
        const moved = serverOf(accountDoc(w).mcpServers, 'appium-mcp');
        assert.strictEqual(moved.env?.['APPIUM_API_KEY'], key, 'the in-place rewrite keeps the real key');
        assert.notDeepStrictEqual(moved.env?.['SCREENSHOTS_DIR'], appium.env?.['SCREENSHOTS_DIR'], 'the location changed');
        const tmp = files(path.join(w.dir, 'tmp'));
        assert.ok(tmp.some((f) => f.endsWith('rollback.json')), 'the replace saved its rollback file');
        for (const f of tmp) for (const v of [token, key]) assert.ok(!fs.readFileSync(f, 'utf8').includes(v), `a live value in ${path.basename(f)}`);
        for (const v of [token, key]) assert.ok(!r.text.includes(v), 'nothing printed holds a live value');
    }
    finally { w.clean(); }
});

test('a failed replace prints a restore line with the marker, never the value', () => {
    const w = world();
    try
    {
        const key = `ctx7sk-${hex(8)}-${hex(8)}`;
        register(w, 'context7', { type: 'http', url: 'https://mcp.context7.com/mcp', headers: { 'X-API-Key': key } });
        const r = keptWalk(w, { change: { 'mcp:context7~local': { token: true } } }, { fail: 'add-json context7' });
        assert.strictEqual(r.report.failed!.op, 'mcp-replace');
        assert.match(r.report.failed!.detail, /RESTORE BY HAND: claude mcp add-json context7 '.*"X-API-Key":"\$\{ALFRED_TOOLS_KEPT\}".*' -s local/);
        assert.match(r.report.failed!.detail, /put the real value back in place of \$\{ALFRED_TOOLS_KEPT\}/);
        assert.ok(!r.text.includes(key) && !r.report.failed!.detail.includes(key));
        for (const f of files(path.join(w.dir, 'tmp'))) assert.ok(!fs.readFileSync(f, 'utf8').includes(key));
    }
    finally { w.clean(); }
});

test('a registration changed since it was read is not written over', () => {
    const w = world();
    try
    {
        register(w, 'context7', { type: 'http', url: 'https://mcp.context7.com/mcp', headers: { 'X-API-Key': `ctx7sk-${hex(8)}-${hex(8)}` } });
        const inv = inventory.keptOf(inventory.buildInventory({ project: w.project, env: w.env }));
        const p = plan(inv, { change: { 'mcp:context7~local': { token: true } } }, { home: w.home, env: w.env });
        // the key is taken out of the registration between the read and the apply
        cli.runClaude(['mcp', 'remove', 'context7', '-s', 'local'], { cwd: w.project, env: w.env });
        register(w, 'context7', { type: 'http', url: 'https://mcp.context7.com/mcp', headers: { 'X-API-Key': '${CONTEXT7_API_KEY}' } });
        const before = w.writes().length;
        const report = apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} });
        assert.match(report.failed!.detail, /'context7' changed since it was read - run the command again/);
        assert.strictEqual(w.writes().length, before, 'no CLI write');
    }
    finally { w.clean(); }
});

test('apply removes <tmp> when no fetch follows', () => {
    const w = world();
    try
    {
        const t = tempOf(w);
        const script = path.join(import.meta.dirname, '..', 'scripts', 'apply.ts');
        const run = (picks: NonNullable<Answers['picks']>) =>
        {
            const dir = t.made();
            const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), { picks }, { home: w.home, env: w.env });
            fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(p));
            const r = spawnSync(process.execPath, [script, path.join(dir, 'plan.json'), '--tmp', dir], { encoding: 'utf8', env: t.env });
            assert.strictEqual(r.status, 0, r.stdout + r.stderr);
            return { dir, r };
        };
        const hosted = run({ atlassian: { scope: 'project' } });
        assert.ok(!fs.existsSync(hosted.dir), 'nothing handed on: the folder is gone');
        const fetched = run({ serena: { scope: 'local' } });
        assert.ok(fs.existsSync(path.join(fetched.dir, 'fetch.json')), 'a fetch file handed on keeps the folder for fetch.ts');
        assert.match(fetched.r.stdout, /Fetch next/);
    }
    finally { w.clean(); }
});

test('apply never removes a --tmp it did not make', () => {
    const w = world();
    try
    {
        const t = tempOf(w);
        const script = path.join(import.meta.dirname, '..', 'scripts', 'apply.ts');
        // beside the temp folder, and in it under another name
        for (const [dir, tool] of [[path.join(w.dir, 'mine'), 'atlassian'], [t.made('other-'), 'gitlab']] as [string, string][])
        {
            const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), { picks: { [tool]: { scope: 'project' } } }, { home: w.home, env: w.env });
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(p));
            const r = spawnSync(process.execPath, [script, path.join(dir, 'plan.json'), '--tmp', dir], { encoding: 'utf8', env: t.env });
            assert.strictEqual(r.status, 0, r.stdout + r.stderr);
            assert.ok(fs.existsSync(path.join(dir, 'plan.json')), `${path.basename(dir)} is left`);
            assert.match(r.stdout, /left as it is/);
        }
    }
    finally { w.clean(); }
});

test('tmpdir sweeps only its own folders older than 24 hours', () => {
    const w = world();
    try
    {
        const t = tempOf(w);
        const old = t.made();
        const fresh = t.made();
        const other = t.made('other-');
        const day = new Date(Date.now() - 25 * 3600 * 1000);
        for (const d of [old, other]) fs.utimesSync(d, day, day);
        const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'scripts', 'tmpdir.ts')], { encoding: 'utf8', env: t.env });
        assert.strictEqual(r.status, 0, r.stderr);
        const made = r.stdout.trim();
        assert.strictEqual(path.dirname(made), fs.realpathSync(t.root));
        assert.match(path.basename(made), /^alfred-tools-/);
        assert.ok(fs.existsSync(made));
        assert.ok(!fs.existsSync(old), 'its own folder older than 24 hours is swept');
        assert.ok(fs.existsSync(fresh), 'a newer one is left');
        assert.ok(fs.existsSync(other), 'another program\'s folder is left');
    }
    finally { w.clean(); }
});

test('move-root-file: renamed when the new root lacks it, the old copy removed when the new one holds the same bytes, else stopped with both named', () => {
    const w = world();
    try
    {
        const from = path.join(w.dir, 'old-root');
        const to = path.join(w.dir, 'new-root');
        fs.mkdirSync(from, { recursive: true });
        assert.deepStrictEqual(moveRootFile(path.join(from, 'mcps.json'), path.join(to, 'mcps.json')), { ok: true, detail: `${path.join(from, 'mcps.json')}: not there - nothing to move` });
        fs.writeFileSync(path.join(from, 'mcps.json'), '{"version":1}\n');
        assert.strictEqual(moveRootFile(path.join(from, 'mcps.json'), path.join(to, 'mcps.json')).ok, true);
        assert.deepStrictEqual([fs.existsSync(path.join(from, 'mcps.json')), fs.readFileSync(path.join(to, 'mcps.json'), 'utf8')], [false, '{"version":1}\n'], 'moved, the new root made');
        fs.writeFileSync(path.join(from, 'mcps.json'), '{"version":1}\n');
        assert.match(moveRootFile(path.join(from, 'mcps.json'), path.join(to, 'mcps.json')).detail, /holds the same as/);
        assert.ok(!fs.existsSync(path.join(from, 'mcps.json')), 'the same bytes: the old copy goes');
        fs.writeFileSync(path.join(from, 'mcps.json'), '{"version":2}\n');
        const clash = moveRootFile(path.join(from, 'mcps.json'), path.join(to, 'mcps.json'));
        assert.strictEqual(clash.ok, false);
        assert.deepStrictEqual([fs.readFileSync(path.join(from, 'mcps.json'), 'utf8'), fs.readFileSync(path.join(to, 'mcps.json'), 'utf8')], ['{"version":2}\n', '{"version":1}\n'], 'nothing moved');
        fs.mkdirSync(path.join(from, 'mcp-remote-v1'));
        fs.writeFileSync(path.join(from, 'mcp-remote-v1', 'tokens.json'), 'x');
        assert.strictEqual(moveRootFile(path.join(from, 'mcp-remote-v1'), path.join(to, 'mcp-remote-v1')).ok, true);
        assert.strictEqual(fs.readFileSync(path.join(to, 'mcp-remote-v1', 'tokens.json'), 'utf8'), 'x', 'a folder moves whole');
    }
    finally { w.clean(); }
});

test('apply makes its temp folder as tmpdir.ts does: in the real temp folder, after sweeping this plugin\'s folders older than 24 hours', () =>
{
    const w = world();
    // apply runs in this process: its os.tmpdir() is pointed at the world's own temp folder for the test
    let restoreTemp = (): void => {};
    try
    {
        const t = tempOf(w);
        restoreTemp = pointProcessTemp(t.root);
        const old = t.made();
        const day = new Date(Date.now() - 25 * 3600 * 1000);
        fs.utimesSync(old, day, day);
        const report = apply({ project: w.project, steps: [{ op: 'ensure-dir', path: path.join(w.dir, 'made'), why: 'a folder' }] }, { env: w.env, log: () => {}, fetchFile: false });
        assert.strictEqual(report.failed, null);
        assert.ok(!fs.existsSync(old), 'its own folder older than 24 hours is swept');
        assert.strictEqual(path.dirname(report.tmp ?? ''), fs.realpathSync.native(t.root));
    }
    finally
    {
        restoreTemp();
        w.clean();
    }
});

// ---- key files (D7): the key is written in by the target scope, from the file the scope reads ----------------------

const S = 'SENTRY_ACCESS_TOKEN';
const SA = 'SENTRY_AUTH_TOKEN';
const G = 'GITHUB_PERSONAL_ACCESS_TOKEN';
// alfred-code enabled for every project, as `claude plugin list` and the user settings report it
function alfredOn(w: World)
{
    writeJson(path.join(w.dir, 'state', 'plugins.json'), { marketplaces: [], installed: [{ id: 'alfred-code@envoydev', version: '3.2.1', scope: 'user', enabled: true, installPath: '/c' }] });
    writeJson(path.join(w.account, 'settings.json'), { enabledPlugins: { 'alfred-code@envoydev': true } });
}
const noValueIn = (w: World, r: { text: string; p: unknown }, values: string[]) =>
{
    for (const f of files(path.join(w.dir, 'tmp'))) for (const v of values) assert.ok(!fs.readFileSync(f, 'utf8').includes(v), `a key value in ${path.basename(f)}`);
    for (const v of values) assert.ok(!r.text.includes(v) && !JSON.stringify(r.p).includes(v), 'no key value printed or in the plan');
};

test('a stdio key at local scope starts through the launcher and is written nowhere, a hosted route at project scope gets the helper and no ${VAR}, and no file under <tmp> holds the value', () => {
    const w = world();
    try
    {
        const [s, g] = [`s%^"${hex(12)}`, `g-${hex(12)}`];
        mcps(path.join(w.project, '.alfred-tools'), { [S]: s, [G]: g });
        const r = walk(w, { picks: { sentry: { route: 'local', scope: 'local' }, github: { route: 'remote', scope: 'project' } } });
        assert.deepStrictEqual(r.p.errors, []);
        assert.strictEqual(r.report.failed, null, r.text);
        const sentry = serverOf(localServersOf(accountDoc(w), w.project), 'sentry');
        assert.deepStrictEqual([launcherParts(sentry)?.envVar, launcherParts(sentry)?.keyName], [SA, S], 'the launcher names the variable and the key');
        assert.strictEqual(envOf(sentry)[SA], undefined, 'no key value in the registration');
        onlyIn(w, s, [path.join(w.project, '.alfred-tools', '.mcps-secrets')]);
        assert.deepStrictEqual(serverOf(mcpJson(w).mcpServers, 'github'), { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headersHelper: helperCmd(path.join(w.project, '.alfred-tools', 'mcp-headers.js'), G, 'Bearer') }, 'the project file names the helper by absolute path');
        assert.ok(!r.text.includes(`${S} for 'sentry' (local) from `), 'the apply writes no key in');
        noValueIn(w, r, [s, g]);
    }
    finally { w.clean(); }
});

test('a configure move local -> project of a github remote re-adds its helper with an absolute path and no ${VAR}; an old Authorization header is refused there', () => {
    const w = world();
    try
    {
        const helper = (p: string) => helperCmd(p, G, 'Bearer');
        register(w, 'github', { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headersHelper: helper(path.join(w.project, '.alfred-tools', 'mcp-headers.js')) });
        const r = keptWalk(w, { change: { 'mcp:github~local': { scope: 'project' } } });
        assert.deepStrictEqual(r.p.errors, []);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(serverOf(mcpJson(w).mcpServers, 'github'), { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headersHelper: helper(path.join(w.project, '.alfred-tools', 'mcp-headers.js')) });
        assert.ok(!fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8').includes('${'));
        assert.strictEqual((localServersOf(accountDoc(w), w.project) || {})['github'], undefined, 'the local one is gone');
        // a 0.1.x registration holding the key in its header: never carried into the committed file (fix moves it first)
        const g = `g-${hex(12)}`;
        register(w, 'gh-old', { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: `Bearer ${g}` } });
        const old = keptWalk(w, { change: { 'mcp:gh-old~local': { scope: 'project' } } });
        assert.match(old.p.errors.join(), /'gh-old' holds a credential in headers\.Authorization, which the committed \.mcp\.json must not carry - keep it at local scope, or run \/alfred-tools:fix first: key-to-helper moves the key into mcp-headers\.js/);
        assert.ok(!fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8').includes(g));
        noValueIn(w, old, [g]);
    }
    finally { w.clean(); }
});

test('a configure move to project scope is refused while the entry holds a credential no route field takes - a header of the user\'s own never reaches .mcp.json', () => {
    const w = world();
    try
    {
        const [k, x, u] = [`ctx7sk-${hex(12)}`, `x-${hex(12)}`, `glpat-${hex(12)}`];
        register(w, 'context7', { type: 'http', url: 'https://mcp.context7.com/mcp', headers: { CONTEXT7_API_KEY: k } });
        register(w, 'ctx-x', { type: 'http', url: 'https://mcp.context7.com/mcp', headers: { 'X-API-Key': x } });
        register(w, 'gitlab', { type: 'http', url: `https://dev:${u}@gitlab.com/api/v4/mcp` });
        const r = keptWalk(w, { change: { 'mcp:context7~local': { scope: 'project' }, 'mcp:ctx-x~local': { scope: 'project' }, 'mcp:gitlab~local': { scope: 'project' } } });
        assert.strictEqual(r.p.errors.length, 3, r.p.errors.join('\n'));
        assert.match(r.p.errors[0]!, /context7: 'context7' holds a credential in headers\.CONTEXT7_API_KEY, which the committed \.mcp\.json must not carry/);
        assert.match(r.p.errors[1]!, /context7: 'ctx-x' holds a credential in headers\.X-API-Key/);
        assert.match(r.p.errors[2]!, /gitlab: 'gitlab' holds a credential in url, which the committed \.mcp\.json must not carry - keep it at local scope, or take it out of url first/);
        assert.ok(!r.p.errors.some((e) => /\$\{VAR\}/.test(e)), 'a key never becomes a ${VAR} in the committed file');
        assert.ok(!fs.existsSync(path.join(w.project, '.mcp.json')) || ![k, x, u].some((v) => fs.readFileSync(path.join(w.project, '.mcp.json'), 'utf8').includes(v)));
        const local = localServersOf(accountDoc(w), w.project);
        assert.deepStrictEqual(Object.keys(local).sort(), ['context7', 'ctx-x', 'gitlab'], 'each stays where it is');
        noValueIn(w, r, [k, x, u]);
    }
    finally { w.clean(); }
});

test('a configure move local -> user points the helper into the global root and keeps the name it passes', () => {
    const w = world();
    try
    {
        register(w, 'github', { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headersHelper: `node ${path.join(w.project, '.alfred-tools', 'mcp-headers.js')} ACME_GITHUB_TOKEN Bearer` });
        const r = keptWalk(w, { change: { 'mcp:github~local': { scope: 'user' } } });
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(serverOf(accountDoc(w).mcpServers, 'github'), { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headersHelper: helperCmd(path.join(w.home, '.alfred-tools', 'mcp-headers.js'), 'ACME_GITHUB_TOKEN', 'Bearer') });
        assert.deepStrictEqual(r.p.keys.map((k) => [k.variable, k.scope, k.files[0]]), [['ACME_GITHUB_TOKEN', 'user', path.join(w.home, '.alfred-tools', '.mcps-secrets')]]);
    }
    finally { w.clean(); }
});

test('a failed add prints a key the apply wrote in as the marker, never the value - raw or JSON-escaped', () => {
    const w = world();
    try
    {
        // a plain registration that holds its key stays plain through a rename and is filled at the apply
        const s = `s%^"\\${hex(12)}`;
        mcps(path.join(w.project, '.alfred-tools'), { [S]: s });
        register(w, 'sentry', { command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'], env: { [S]: `old-${hex(12)}` } });
        const r = keptWalk(w, { change: { 'mcp:sentry~local': { name: 'sentry-2' } } }, { fail: 'add-json sentry-2' });
        assert.strictEqual(r.report.failed!.op, 'mcp-move');
        assert.match(r.report.failed!.detail, /injected failure/, 'the CLI output is still shown');
        assert.ok(r.report.failed!.detail.includes(MARKER), r.report.failed!.detail);
        noValueIn(w, r, [s, JSON.stringify(s).slice(1, -1)]);
        assert.ok(!r.report.failed!.detail.includes(s) && !r.report.failed!.detail.includes(JSON.stringify(s).slice(1, -1)));
    }
    finally { w.clean(); }
});

test('a missing key writes the launcher and the name, never a value or a ${VAR}, and the note names the file to fill', () => {
    const w = world();
    try
    {
        const r = walk(w, { picks: { sentry: { route: 'local', scope: 'local' } } });
        const file = path.join(w.project, '.alfred-tools', '.mcps-secrets');
        assert.strictEqual(r.report.failed, null, r.text);
        const sentry = serverOf(localServersOf(accountDoc(w), w.project), 'sentry');
        assert.strictEqual(launcherParts(sentry)?.keyName, S);
        assert.strictEqual(envOf(sentry)[SA], undefined);
        assert.ok(fs.readFileSync(file, 'utf8').includes(`${S}=`), 'the name is in the file, empty');
        assert.ok(r.p.notes.some((n) => n.startsWith(`sentry: fill ${S} in ${file}; the launcher reads it each time the server starts`)), r.p.notes.join('\n'));
    }
    finally { w.clean(); }
});

test('a configure of a filled global registration reads only the global root\'s key file: a project\'s store never swaps its key', () => {
    const w = world();
    try
    {
        alfredOn(w);
        const [live, other, home] = [`a-${hex(12)}`, `b-${hex(12)}`, `c-${hex(12)}`];
        fs.mkdirSync(path.join(w.project, '.alfred'), { recursive: true });
        fs.writeFileSync(path.join(w.project, '.alfred', ['.', 'secrets'].join('')), `${S}=${other}\n`);
        mcps(path.join(w.project, '.alfred-tools'), { [S]: other });
        register(w, 'sentry', { command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'], env: { [S]: live } }, 'user');
        const r = keptWalk(w, { change: { 'mcp:sentry~user': { name: 'sentry-2' } } });
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(envOf(serverOf(accountDoc(w).mcpServers, 'sentry-2'))[S], live, "this project's files never swap the key of a server for every project");
        assert.match(r.text, /SENTRY_ACCESS_TOKEN for 'sentry-2' \(user\) is in none of .* - the key it holds is kept/);
        mcps(path.join(w.home, '.alfred-tools'), { [S]: home });
        const h = keptWalk(w, { change: { 'mcp:sentry-2~user': { name: 'sentry' } } });
        assert.strictEqual(h.report.failed, null, h.text);
        assert.strictEqual(envOf(serverOf(accountDoc(w).mcpServers, 'sentry'))[S], home, 'the global root\'s file changes it');
        noValueIn(w, h, [live, other, home]);
    }
    finally { w.clean(); }
});

// ---- 0.2.0: the key's name, the stdio chain and the server's settings (spec D9, plan R1 and R7) ----------------------
const mcps = (dir: string, pairs: Record<string, string>) => { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(path.join(dir, '.mcps-secrets'), Object.entries(pairs).map(([k, v]) => `${k}=${v}\n`).join('')); };
const DOCKER = { command: 'docker', args: ['run', '-i', '--rm', '-e', G, 'ghcr.io/github/github-mcp-server:v2.1.0', 'stdio'] };
// the fake CLI's calls.jsonl stands in for the claude process: it records the argv, and a key reaches the account file
// only through add-json's argument (the CLI is the only writer)
const onlyIn = (w: World, value: string, allowed: string[]) =>
{
    const hits = files(w.dir).filter((f) => path.basename(f) !== 'calls.jsonl' && fs.readFileSync(f, 'utf8').includes(value));
    assert.deepStrictEqual(hits.sort(), allowed.sort(), 'the value is only where it belongs');
};

test('configure recommends the name the registration uses', () => {
    const w = world();
    try
    {
        const live = `live-${hex(12)}`;
        register(w, 'github', { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headersHelper: `node ${path.join(w.project, '.alfred-tools', 'mcp-headers.js')} ACME_GITHUB_TOKEN Bearer` });
        register(w, 'gh-docker', { ...DOCKER, env: { [G]: live } });
        mcps(path.join(w.project, '.alfred-tools'), { [G]: `other-${hex(8)}`, MY_GITHUB_TOKEN: live });
        // the questions read the inventory file the command passes - masked - and the live registration in-process
        const inv = inventory.keptOf(inventory.buildInventory({ project: w.project, env: w.env }));
        assert.ok(!JSON.stringify(inv).includes(live), 'the inventory is masked');
        const q = allQuestions(inv, { targets: ['mcp:github~local', 'mcp:gh-docker~local'] }, load(), { env: w.env, home: w.home });
        assert.strictEqual(q.keyNames!['mcp:github~local']!.question.options[0]!.label, 'ACME_GITHUB_TOKEN (Recommended)', 'the helper\'s argument');
        assert.strictEqual(q.keyNames!['mcp:gh-docker~local']!.question.options[0]!.label, 'MY_GITHUB_TOKEN (Recommended)', 'the name whose value equals the written-in key');
        assert.ok(!JSON.stringify(q).includes(live));
        assert.strictEqual(q.settings!['mcp:gh-docker~local']!.question.options[0]!.label, 'No settings (Recommended)');
        assert.strictEqual(q.settings!['mcp:github~local'], undefined, 'a hosted route takes no settings');
    }
    finally { w.clean(); }
});

test('unfilled at install, filled later, the launcher reads the key with no configure and a configure keeping the name changes nothing', () => {
    const w = world();
    try
    {
        const first = walk(w, { picks: { github: { route: 'local', scope: 'local' } }, keyNames: { github: 'ACME_GITHUB_TOKEN' } });
        assert.strictEqual(first.report.failed, null, first.text);
        const file = path.join(w.project, '.alfred-tools', '.mcps-secrets');
        const added = serverOf(localServersOf(accountDoc(w), w.project), 'github');
        assert.deepStrictEqual([launcherParts(added)?.envVar, launcherParts(added)?.keyName, envOf(added)[G]], [G, 'ACME_GITHUB_TOKEN', undefined]);
        assert.ok(first.p.notes.some((n) => n.startsWith(`github: fill ACME_GITHUB_TOKEN in ${file}; the launcher reads it each time the server starts`)), first.p.notes.join('\n'));
        const value = `acme-${hex(12)}`;
        mcps(path.dirname(file), { ACME_GITHUB_TOKEN: value });
        const again = keptWalk(w, { change: { 'mcp:github~local': {} }, keyNames: { 'mcp:github~local': 'ACME_GITHUB_TOKEN' } });
        assert.deepStrictEqual(again.p.steps.filter((s) => s.op.startsWith('mcp-')), [], 'the registration already reads the filled name');
        assert.strictEqual(again.p.unchanged.length, 1);
        onlyIn(w, value, [file]);
        noValueIn(w, again, [value]);
    }
    finally { w.clean(); }
});

test('the launcher names the chosen key and holds no value; an unfilled name gives the launcher and a note, never a ${VAR}', () => {
    const w = world();
    try
    {
        const s = `s-${hex(12)}`;
        const file = path.join(w.project, '.alfred-tools', '.mcps-secrets');
        mcps(path.dirname(file), { ACME_SENTRY_TOKEN: s });
        const r = walk(w, { picks: { sentry: { route: 'local', scope: 'local' } }, keyNames: { sentry: 'ACME_SENTRY_TOKEN' } });
        assert.strictEqual(r.report.failed, null, r.text);
        const sentry = serverOf(localServersOf(accountDoc(w), w.project), 'sentry');
        assert.deepStrictEqual([launcherParts(sentry)?.envVar, launcherParts(sentry)?.keyName, envOf(sentry)[SA]], [SA, 'ACME_SENTRY_TOKEN', undefined]);
        noValueIn(w, r, [s]);
        onlyIn(w, s, [file]);
        // not filled: the launcher and the note, at global scope from the global root's file
        const u = walk(w, { picks: { github: { route: 'local', scope: 'user' } } });
        assert.strictEqual(u.report.failed, null, u.text);
        const github = serverOf(accountDoc(w).mcpServers, 'github');
        assert.deepStrictEqual([launcherParts(github)?.keyName, envOf(github)[G]], [G, undefined]);
        assert.ok(u.p.notes.some((n) => n.startsWith(`github: fill ${G} in ${path.join(w.home, '.alfred-tools', '.mcps-secrets')}; the launcher reads it`)), u.p.notes.join('\n'));
        assert.ok(!JSON.stringify(accountDoc(w)).includes(`\${${G}}`) && !JSON.stringify(accountDoc(w)).includes(`\${${S}}`), 'never a ${VAR}');
    }
    finally { w.clean(); }
});

test('a replace or a move keeps the stdio key the registration holds when the chain has none', () => {
    const w = world();
    try
    {
        const old = `fake-old-${hex(12)}`;
        register(w, 'github', { ...DOCKER, env: { [G]: old } });
        const file = path.join(w.project, '.alfred-tools', '.mcps-secrets');
        const r = keptWalk(w, { change: { 'mcp:github~local': {} }, settings: { 'mcp:github~local': { GITHUB_TOOLSETS: 'repos' } } });
        assert.deepStrictEqual(r.p.steps.filter((s) => s.op.startsWith('mcp-')).map((s) => s.op), ['mcp-replace']);
        assert.strictEqual(r.report.failed, null, r.text);
        const e = serverOf(localServersOf(accountDoc(w), w.project), 'github');
        assert.deepStrictEqual([e.env?.[G], e.env?.['GITHUB_TOOLSETS']], [old, 'repos']);
        assert.ok(r.text.includes(`${G} for 'github' (local) is in none of ${file}`) && r.text.includes(`the key it holds is kept; fill ${G} in ${file} to replace it`), r.text);
        const m = keptWalk(w, { change: { 'mcp:github~local': { name: 'gh2' } } });
        assert.strictEqual(m.report.failed, null, m.text);
        const renamed = localServersOf(accountDoc(w), w.project);
        assert.deepStrictEqual([envOf(serverOf(renamed, 'gh2'))[G], renamed['github']], [old, undefined]);
        for (const x of [r, m]) noValueIn(w, x, [old]);
        // a ${VAR} is no value: never carried to local or global scope
        register(w, 'gh-var', { ...DOCKER, env: { [G]: `\${${G}}` } }, 'project');
        const v = keptWalk(w, { change: { 'mcp:gh-var~project': { scope: 'user' } } });
        assert.strictEqual(v.report.failed, null, v.text);
        assert.strictEqual(envOf(serverOf(accountDoc(w).mcpServers, 'gh-var'))[G], '');
    }
    finally { w.clean(); }
});

// ---- 0.2.0: the apply's file steps (spec D2-D4, D6, D8; plan R8, R13) -------------------------------------------------
const HELPER_SRC = path.join(import.meta.dirname, '..', 'scripts', 'copied', 'mcp-headers.js');
const KEY_HEAD = '# alfred-tools MCP keys - fill in each value; this file is never committed';
const git = (dir: string, ...args: string[]) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });

test('write-helper: absent is written; a lower number is rewritten; the same number is left; a higher number is left with the note', () => {
    const w = world();
    try
    {
        const src = fs.readFileSync(HELPER_SRC, 'utf8');
        const root = path.join(w.project, '.alfred-tools');
        const dest = path.join(root, 'mcp-headers.js');
        const step = { op: 'write-helper', path: root };
        let r = runSteps(w, [step]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), src);
        assert.ok(r.text.includes(`wrote ${dest} (helper ${HV})`), r.text);
        fs.writeFileSync(dest, src.replace(/^\/\/ alfred-tools mcp-headers \d+/, '// alfred-tools mcp-headers 0'));
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), src);
        assert.ok(r.text.includes(`rewrote ${dest} (helper 0 -> ${HV})`), r.text);
        r = runSteps(w, [step]);
        assert.ok(r.text.includes(`${dest} is up to date - left as it is`), r.text);
        const edited = `${src}// mine\n`;
        fs.writeFileSync(dest, edited);
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), edited);
        assert.ok(r.text.includes(`${dest} changed since alfred-tools wrote it - left; /alfred-tools:fix rewrites it`), r.text);
        const newer = src.replace(/^\/\/ alfred-tools mcp-headers \d+/, '// alfred-tools mcp-headers 9');
        fs.writeFileSync(dest, newer);
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), newer);
        assert.ok(r.text.includes(`mcp-headers.js in ${root} is newer than this plugin - update alfred-tools`), r.text);
        assert.strictEqual(r.report.failed, null);
    }
    finally { w.clean(); }
});

test('write-helper leaves a CRLF copy of the same helper as it is', () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        const crlf = fs.readFileSync(HELPER_SRC, 'utf8').replace(/\n/g, '\r\n');
        fs.mkdirSync(root, { recursive: true });
        fs.writeFileSync(path.join(root, 'mcp-headers.js'), crlf);
        const r = runSteps(w, [{ op: 'write-helper', path: root }]);
        assert.strictEqual(fs.readFileSync(path.join(root, 'mcp-headers.js'), 'utf8'), crlf);
        assert.match(r.text, /is up to date - left as it is/);
    }
    finally { w.clean(); }
});

test('ensure-key-name: names appended, existing lines byte-identical, no value written, refused when git would not ignore the file', () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        const file = path.join(root, '.mcps-secrets');
        let r = runSteps(w, [{ op: 'ensure-key-name', file, names: [G, 'CONTEXT7_API_KEY'] }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), `${KEY_HEAD}\n${G}=\nCONTEXT7_API_KEY=\n`);
        assert.match(r.text, /names only, you fill in each value/);
        // an existing file: each line byte-identical, the missing name appended in the file's own line ending
        const mine = `# mine\r\n${G}=fake-${hex(6)}\r\nexport OTHER="x"`;
        fs.writeFileSync(file, mine);
        r = runSteps(w, [{ op: 'ensure-key-name', file, names: [G, S] }]);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), `${mine}\r\n${S}=\r\n`);
        assert.ok(r.text.includes(`appended ${S}= to ${file} - names only`), r.text);
        r = runSteps(w, [{ op: 'ensure-key-name', file, names: [G] }]);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), `${mine}\r\n${S}=\r\n`, 'nothing missing: left');
        // inside a git work tree that would commit it: refused, nothing written
        assert.strictEqual(git(w.project, 'init', '-q').status, 0);
        const loose = path.join(w.project, 'keys', '.mcps-secrets');
        r = runSteps(w, [{ op: 'ensure-key-name', file: loose, names: [G] }]);
        assert.strictEqual(r.report.failed!.op, 'ensure-key-name');
        assert.ok(r.report.failed!.detail.includes(`git would commit ${loose} - not written`), r.report.failed!.detail);
        assert.ok(!fs.existsSync(loose));
        // the root's .gitignore makes git ignore it
        r = runSteps(w, [{ op: 'root-ignore', path: root }, { op: 'ensure-key-name', file, names: ['NEW_GITHUB_TOKEN'] }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.ok(fs.readFileSync(file, 'utf8').endsWith('NEW_GITHUB_TOKEN=\r\n'));
    }
    finally { w.clean(); }
});

test('ensure-key-name creates the key file readable by its owner only', { skip: process.platform === 'win32' }, () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', '.mcps-secrets');
        runSteps(w, [{ op: 'ensure-key-name', file, names: [G] }]);
        assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
        fs.chmodSync(file, 0o640);
        runSteps(w, [{ op: 'ensure-key-name', file, names: [S] }]);
        assert.strictEqual(fs.statSync(file).mode & 0o777, 0o640, "an existing file's mode is the user's");
    }
    finally { w.clean(); }
});

test('root-ignore: written once, left when present, never under .alfred', () => {
    const w = world();
    try
    {
        const root = path.join(w.project, '.alfred-tools');
        const file = path.join(root, '.gitignore');
        let r = runSteps(w, [{ op: 'root-ignore', path: root }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), GITIGNORE);
        r = runSteps(w, [{ op: 'root-ignore', path: root }]);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), GITIGNORE);
        assert.ok(r.text.includes(`${file} has every line it needs - left as it is`), r.text);
        // a 0.1.x .gitignore holding *: the lines it lacks appended, none rewritten
        fs.writeFileSync(file, '*\n');
        runSteps(w, [{ op: 'root-ignore', path: root }]);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), '*\n!.gitignore\n!mcp-headers.js\n!mcp-bridge.js\n!serena-context.yml\n!macos-mcp.toml\n');
        // a folder holding the user's own files: only the key file, the record, the list and the sign-in folder, never *
        const named = path.join(w.project, 'tools');
        fs.mkdirSync(named, { recursive: true });
        fs.writeFileSync(path.join(named, 'notes.txt'), 'mine');
        runSteps(w, [{ op: 'root-ignore', path: named }]);
        assert.strictEqual(fs.readFileSync(path.join(named, '.gitignore'), 'utf8'), `.mcps-secrets\n${roots.FILES.record}\nmcps.json\nmcp-remote-v1/\n`);
        // .alfred is alfred-code's: nothing written
        const alfred = path.join(w.project, '.alfred');
        r = runSteps(w, [{ op: 'root-ignore', path: alfred }]);
        assert.strictEqual(r.report.failed, null);
        assert.ok(!fs.existsSync(path.join(alfred, '.gitignore')));
        assert.match(r.text, /alfred-code's - its own \.gitignore covers it/);
    }
    finally { w.clean(); }
});

test('record-root: the entry written, a second project beside it, the key normalised', () => {
    const w = world();
    try
    {
        const data = path.join(w.dir, 'data');
        const other = path.join(w.dir, 'other');
        fs.mkdirSync(other, { recursive: true });
        const r1 = path.join(w.project, 'keys-root');
        let r = runSteps(w, [{ op: 'record-root', family: 'project', project: `${w.project}${path.sep}.${path.sep}`, root: r1 }], { data });
        assert.strictEqual(r.report.failed, null, r.text);
        const file = path.join(data, 'roots.json');
        assert.deepStrictEqual(readRootsMap(file), { version: 1, global: null, projects: { [roots.mapKey(w.project)]: r1 } });
        runSteps(w, [{ op: 'record-root', family: 'project', project: other, root: path.join(other, '.alfred-tools') }, { op: 'record-root', family: 'global', project: other, root: path.join(w.home, 'keys') }], { data });
        assert.deepStrictEqual(readRootsMap(file), { version: 1, global: path.join(w.home, 'keys'), projects: { [roots.mapKey(w.project)]: r1, [roots.mapKey(other)]: path.join(other, '.alfred-tools') } });
        // without --data (R8): ok, with the note
        r = runSteps(w, [{ op: 'record-root', family: 'project', project: w.project, root: r1 }]);
        assert.strictEqual(r.report.failed, null);
        assert.match(r.text, /no plugin data folder given - the root is found from its files next time/);
    }
    finally { w.clean(); }
});

test('list-write keeps the own entries record-clean kept: those live still has, in order; a key in keep and in entries takes the entries one', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        const a = { name: 'a', scope: 'local', fingerprint: { pkg: 'x' }, choice: 'own' };
        const gone = { name: 'gone', scope: 'local', fingerprint: { pkg: 'y' }, choice: 'own' };
        const moved = { name: 'moved', scope: 'local', fingerprint: { pkg: 'old' }, choice: 'own' };
        const plug = { plugin: 'p@m', server: 's', fingerprint: { host: 'h' }, choice: 'add' };
        const conn = { connector: 'Notion', choice: 'own' };
        const b = { name: 'b', scope: 'user', fingerprint: { pkg: 'z' }, choice: 'manage' };
        const live = { servers: { 'mcp:a~local': { pkg: 'x' }, 'mcp:b~user': { pkg: 'z' }, 'mcp:moved~local': { pkg: 'new' }, 'plugin-mcp:p@m/s': { host: 'h' } }, connectors: null };
        let r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [a, gone, moved, 'junk', plug, conn, b], keep: [], live: live } }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(readMcpsList(file), { version: 1, servers: [], own: [a, conn] }, 'gone, moved, junk, add and manage dropped; the connector kept with no list');
        // a run that passed the connectors drops one it lacks (R14)
        runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [a, conn], keep: [], live: { ...live, connectors: ['Linear'] } } }]);
        assert.deepStrictEqual(readMcpsList(file).own.map(roots.recordKey), ['mcp:a~local']);
        // keep is written as it is, before the entries; a key in both takes the entries one
        const x = { name: 'x', scope: 'project', fingerprint: { pkg: 'q' }, choice: 'own' };
        runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [a], keep: [x, { ...a, fingerprint: { pkg: 'stale' } }], live: live } }]);
        assert.deepStrictEqual(readMcpsList(file).own, [x, a]);
        assert.deepStrictEqual([roots.recordKey(a), roots.recordKey(plug), roots.recordKey(conn), roots.recordKey({ x: 1 } as unknown as RecordEntry)], ['mcp:a~local', 'plugin-mcp:p@m/s', 'connector:Notion', null]);
    }
    finally { w.clean(); }
});

test('list-write writes own entries only, deletes an empty list, and never touches a file that is not this plugin\'s list', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        const manage = { name: 'm', scope: 'local', fingerprint: 'pkg:m', choice: 'manage' };
        const add = { plugin: 'p@m', server: 's', fingerprint: 'url:h', choice: 'add' };
        const own = { name: 'o', scope: 'local', fingerprint: 'pkg:o', choice: 'own' };
        const live = { servers: { 'mcp:m~local': 'pkg:m', 'plugin-mcp:p@m/s': 'url:h', 'mcp:o~local': 'pkg:o' }, connectors: null };
        writeJson(file, { version: 1, servers: [], own: [manage, add] });
        let r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [], keep: [], live: live } }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.ok(!fs.existsSync(file), 'a list left with nothing is deleted');
        assert.ok(r.text.includes(`removed ${file} - no server is listed`), r.text);
        // not there: nothing to write
        r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [], keep: [], live: live } }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.ok(!fs.existsSync(file));
        // another tool's JSON under this name: byte-identical afterwards
        fs.writeFileSync(file, '{"foo":1}');
        r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [], keep: [], live: live } }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), '{"foo":1}');
        // a newer record: left as it is
        const newer = '{ "version": 2, "servers": [] }\n';
        fs.writeFileSync(file, newer);
        r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [own], keep: [], live: live } }]);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), newer);
        assert.match(r.text, /is version 2, newer than this plugin's 1 - left as it is; update alfred-tools/);
        // an own entry: the file holds exactly it (Review Focus 5)
        fs.rmSync(file);
        r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [own, manage], keep: [], live: live } }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(readMcpsList(file), { version: 1, servers: [], own: [own] });
    }
    finally { w.clean(); }
});

test('a failed order step warns and the apply still succeeds, its list written', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        const own = { name: 'o', scope: 'local', fingerprint: 'pkg:o', choice: 'own' };
        const mcp = path.join(w.project, '.mcp.json');
        fs.writeFileSync(mcp, '{ "mcpServers": { "a": { "command": "a" }, } }');
        const r = runSteps(w, [
            { op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [own], keep: [], live: { servers: { 'mcp:o~local': 'pkg:o' }, connectors: null } } },
            { op: 'order-mcp-json', file: mcp, own: [] },
        ]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(readMcpsList(file).own, [own]);
        assert.match(r.text, /2\. ok +warning: .*\.mcp\.json.* left as it is - \/alfred-tools:fix \(mcp-order\) orders it/);
        assert.strictEqual(fs.readFileSync(mcp, 'utf8'), '{ "mcpServers": { "a": { "command": "a" }, } }');
    }
    finally { w.clean(); }
});

test("list-write keeps another project's own entry that live does not list (Ruling 10)", () => {
    const w = world();
    try
    {
        const file = path.join(w.home, '.alfred-tools', 'mcps.json');
        const x = { name: 'x', scope: 'project', fingerprint: 'pkg:x', choice: 'own' };
        const y = { name: 'y', scope: 'user', fingerprint: 'pkg:y', choice: 'manage' };
        writeJson(file, { version: 1, servers: [], own: [x, y] });
        const r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [], keep: [x], live: { servers: {}, connectors: null } } }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.deepStrictEqual(readMcpsList(file), { version: 1, servers: [], own: [x] });
    }
    finally { w.clean(); }
});

test('ensure-key-name: a UTF-16 key file is left as it is and the apply goes on', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', '.mcps-secrets');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('OTHER=x\r\n', 'utf16le')]);
        fs.writeFileSync(file, bytes);
        const r = runSteps(w, [{ op: 'ensure-key-name', file, names: [G] }, { op: 'record-root', family: 'project', project: w.project, root: path.dirname(file) }], { data: path.join(w.dir, 'data') });
        assert.strictEqual(r.report.failed, null, r.text);
        assert.match(r.text, new RegExp(`${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is UTF-16 - add ${G}= to it yourself; nothing written`));
        assert.ok(fs.readFileSync(file).equals(bytes), 'byte-identical');
        assert.ok(fs.existsSync(path.join(w.dir, 'data', 'roots.json')), 'the next step ran');
    }
    finally { w.clean(); }
});

test('list-write and record-root: a newer version is left as it is, an unreadable file is kept as .bak before the write replaces it, and an unchanged list writes nothing', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const b = { name: 'b', scope: 'user', fingerprint: { pkg: 'z' }, choice: 'own' };
        const live = { servers: { 'mcp:b~user': { pkg: 'z' } }, connectors: null };
        // a newer record: never replaced
        const newer = '{ "version": 2, "servers": [], "more": true }\n';
        fs.writeFileSync(file, newer);
        let r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [b], keep: [], live: live } }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(file, 'utf8'), newer);
        assert.match(r.text, /is version 2, newer than this plugin's 1 - left as it is; update alfred-tools/);
        // not JSON: the old bytes kept beside it, then the merge written
        fs.writeFileSync(file, '{oops');
        r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [b], keep: [], live: live } }]);
        assert.strictEqual(fs.readFileSync(`${file}.bak`, 'utf8'), '{oops');
        assert.deepStrictEqual(readMcpsList(file), { version: 1, servers: [], own: [b] });
        assert.match(r.text, /the old file kept as .*mcps\.json\.bak/);
        // the same answers again: nothing written
        const before = fs.statSync(file).mtimeMs;
        fs.utimesSync(file, new Date(0), new Date(0));
        r = runSteps(w, [{ op: 'list-write', file, family: 'project', upserts: [], drops: [], own: { entries: [b], keep: [], live: live } }]);
        assert.match(r.text, /already holds these servers - left as it is/);
        assert.strictEqual(fs.statSync(file).mtimeMs, 0, `not rewritten (was ${before})`);
        assert.deepStrictEqual(fs.readdirSync(path.dirname(file)).filter((f) => f.endsWith('.tmp')), [], 'no temporary file left');

        // the roots map, the same three ways
        const data = path.join(w.dir, 'data');
        const map = path.join(data, 'roots.json');
        fs.mkdirSync(data, { recursive: true });
        const root = path.join(w.project, '.alfred-tools');
        const newerMap = '{ "version": 2, "global": null, "projects": {} }\n';
        fs.writeFileSync(map, newerMap);
        r = runSteps(w, [{ op: 'record-root', family: 'project', project: w.project, root }], { data });
        assert.strictEqual(fs.readFileSync(map, 'utf8'), newerMap);
        assert.match(r.text, /is version 2, newer than this plugin's 1 - left as it is; update alfred-tools/);
        fs.writeFileSync(map, 'nope');
        runSteps(w, [{ op: 'record-root', family: 'project', project: w.project, root }], { data });
        assert.strictEqual(fs.readFileSync(`${map}.bak`, 'utf8'), 'nope');
        assert.strictEqual(Object.values(readRootsMap(map).projects)[0], root);
        fs.utimesSync(map, new Date(0), new Date(0));
        r = runSteps(w, [{ op: 'record-root', family: 'project', project: w.project, root }], { data });
        assert.match(r.text, /already names the project root .* - left as it is/);
        assert.strictEqual(fs.statSync(map).mtimeMs, 0, 'not rewritten');
    }
    finally { w.clean(); }
});

test('a new root gets root-ignore with GITIGNORE before any other step', () => {
    const w = world();
    try
    {
        const r = walk(w, { picks: { github: { route: 'remote', scope: 'local' } } });
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(r.p.steps[0]!.op, 'root-ignore');
        const root = path.join(w.project, '.alfred-tools');
        assert.strictEqual(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), GITIGNORE);
        assert.match(r.text, /^1\. ok {5}wrote .*\.gitignore \(\*, !\.gitignore, !mcp-headers\.js, !mcp-bridge\.js, !serena-context\.yml, !macos-mcp\.toml\)$/m);
    }
    finally { w.clean(); }
});

test('a re-run after a failed add writes no file again', () => {
    const w = world();
    try
    {
        const inv = inventory.buildInventory({ project: w.project, env: w.env });
        const p = plan(inv, { picks: { github: { route: 'remote', scope: 'local' } } }, { home: w.home, env: w.env });
        assert.deepStrictEqual(p.steps.map((s) => s.op), ['root-ignore', 'write-helper', 'ensure-key-name', 'mcp-add', 'deny-read', 'list-write', 'record-root']);
        const data = path.join(w.dir, 'data');
        const root = path.join(w.project, '.alfred-tools');
        const first = apply(p, { env: { ...w.env, FAKE_CLAUDE_FAIL: 'add-json github' }, tmp: path.join(w.dir, 'tmp'), log: () => {}, data });
        assert.strictEqual(first.failed!.op, 'mcp-add');
        const snap = () => ['.gitignore', 'mcp-headers.js', '.mcps-secrets'].map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8'), fs.statSync(path.join(root, f)).mtimeMs]);
        const before = snap();
        const lines: string[] = [];
        const second = apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: (...a) => lines.push(a.join(' ')), data });
        assert.strictEqual(second.failed, null, lines.join('\n'));
        assert.deepStrictEqual(snap(), before, 'byte-identical and untouched');
        assert.ok(present(serverOf(localServersOf(accountDoc(w), w.project), 'github').headersHelper).endsWith(`mcp-headers.js ${G} Bearer`));
        assert.deepStrictEqual(readRootsMap(path.join(data, 'roots.json')).projects, { [mapKey(w.project)]: root });
    }
    finally { w.clean(); }
});

test('sonarqube: helper 7 and the key names are written before the registration that sends the header pairs', () => {
    const w = world();
    try
    {
        const inv = inventory.buildInventory({ project: w.project, env: w.env });
        const p = plan(inv, { picks: { sonarqube: { scope: 'local' } } }, { home: w.home, env: w.env });
        assert.deepStrictEqual(p.steps.map((s) => s.op), ['root-ignore', 'write-helper', 'ensure-key-name', 'mcp-add', 'deny-read', 'list-write', 'record-root']);
        const root = path.join(w.project, '.alfred-tools');
        const lines: string[] = [];
        const r = apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: (...a) => lines.push(a.join(' ')), data: path.join(w.dir, 'data') });
        assert.strictEqual(r.failed, null, lines.join('\n'));
        assert.ok(fs.readFileSync(path.join(root, 'mcp-headers.js'), 'utf8').startsWith(`// alfred-tools mcp-headers ${HV}\n`));
        assert.deepStrictEqual(fs.readFileSync(path.join(root, '.mcps-secrets'), 'utf8').split('\n').filter((line) => line && !line.startsWith('#')), ['SONARQUBE_TOKEN=', 'SONARQUBE_ORG='], 'names only, empty');
        const helper = serverOf(localServersOf(accountDoc(w), w.project), 'sonarqube').headersHelper as string;
        assert.ok(helper.endsWith('mcp-headers.js SONARQUBE_TOKEN Bearer --header SONARQUBE_ORG=SONARQUBE_ORG --header SONARQUBE_READ_ONLY:true'), helper);
    }
    finally { w.clean(); }
});

// ---- 0.3.0: 'needs authentication' explained (F3) ---------------------------------------------------------------------

test('the apply repeats the reconnect lines after the read-back, and names a refused key with the row\'s hint', () => {
    // what claude mcp get printed for a 401 to a helper's key (tests/matrix/field-fixes.test.ts X7, docs/sources.md)
    const ISSUE = 'Issue: Server rejected the Authorization header minted by the configured headersHelper (HTTP 401). Check that the helper command returns a valid credential for this MCP endpoint — OAuth fallback is disabled when the helper supplies Authorization. Error detail: Error POSTing to endpoint:';
    assert.match(ISSUE, REFUSED);
    for (const other of ['Issue: ECONNREFUSED: Unable to connect. Is the computer able to access the url?', 'Issue: HTTP 500: Error POSTing to endpoint:', 'Issue: Dynamic Client Registration rejected (HTTP 401):']) assert.doesNotMatch(other, REFUSED);
    assert.strictEqual(refusedLine({ name: 'x', variable: 'V' } as Pick<Reconnect, 'name' | 'variable' | 'hint'>), 'x: the server refused the key in V - check the value');
    const w = world();
    try
    {
        const file = path.join(w.home, '.alfred-tools', '.mcps-secrets');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, 'ATLASSIAN_API_TOKEN=a@b.example:x-not-printed\nSENTRY_ACCESS_TOKEN=s-not-printed\n');
        const gets: string[] = [];
        const runCli = (argv: string[], o?: CliOptions) =>
        {
            if (argv[0] !== 'mcp' || argv[1] !== 'get') return cli.runClaude(argv, o);
            gets.push(argv[2]!);
            return { status: 0, stdout: `${argv[2]}:\n  Status: ✘ Failed to connect\n  ${ISSUE}\n`, stderr: '' } as CliResult;
        };
        const run = (answers: Answers, extra: Partial<Inventory> = {}) =>
        {
            const p = plan({ ...inventory.buildInventory({ project: w.project, env: w.env }), ...extra }, answers, { home: w.home, env: w.env });
            assert.deepStrictEqual(p.errors, []);
            const lines: string[] = [];
            const report = apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), runCli, log: (...a) => lines.push(a.join(' ')) });
            assert.strictEqual(report.failed, null, lines.join('\n'));
            return { p, report, text: lines.join('\n') };
        };
        const a = load().byId.get('atlassian')!;
        const r = run({ picks: { atlassian: { scope: 'user', token: true }, sentry: { route: 'remote', scope: 'user', token: true }, serena: { scope: 'local' } } });
        const tail = r.text.slice(r.text.indexOf('Read back:'));
        assert.ok(tail.includes(`${a.name}: connects with its key at the next session start; in a session already running, /mcp -> ${a.name} -> Reconnect`), r.text);
        assert.ok(tail.includes(`${a.name}: the server refused the key in ATLASSIAN_API_TOKEN - ${a.routes.remote!.helper!.hint}`), r.text);
        assert.ok(tail.includes('sentry: the server refused the key in SENTRY_ACCESS_TOKEN - check the value'), r.text);
        // the hosted names are asked now; serena's package goes to the fetch job, which checks only it
        assert.deepStrictEqual(gets.sort(), [a.name, 'sentry'].sort());
        assert.deepStrictEqual(r.report.fetch!.check, ['serena']);
        assert.ok(!r.text.includes('not-printed'));
        // an untrusted folder: the key never left the file, so the line is the trust one
        const u = run({ picks: { atlassian: { scope: 'local', token: true } } }, { trusted: false });
        assert.ok(!/refused the key/.test(u.text), u.text);
        assert.ok(u.text.includes(`accept the trust dialog the next time Claude Code starts in ${w.project} - until then the server connects without its key`), u.text);
    }
    finally { w.clean(); }
});

// ---- the bridge file (0.4.0) ------------------------------------------------------------------------------------------

const BRIDGE_SRC = path.join(import.meta.dirname, '..', 'scripts', 'copied', 'mcp-bridge.js');
test('write-bridge writes, rewrites a lower copy, and leaves an edited or newer one', () => {
    const w = world();
    try
    {
        const src = fs.readFileSync(BRIDGE_SRC, 'utf8');
        const root = path.join(w.project, '.alfred-tools');
        const dest = path.join(root, 'mcp-bridge.js');
        const step = { op: 'write-bridge', path: root };
        let r = runSteps(w, [step]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), src);
        assert.ok(r.text.includes(`wrote ${dest} (bridge ${BV})`), r.text);
        fs.writeFileSync(dest, src.replace(/^\/\/ alfred-tools mcp-bridge \d+/, '// alfred-tools mcp-bridge 0'));
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), src);
        assert.ok(r.text.includes(`rewrote ${dest} (bridge 0 -> ${BV})`), r.text);
        r = runSteps(w, [step]);
        assert.ok(r.text.includes(`${dest} is up to date - left as it is`), r.text);
        const edited = `${src}// mine\n`;
        fs.writeFileSync(dest, edited);
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), edited);
        assert.ok(r.text.includes(`${dest} changed since alfred-tools wrote it - left; /alfred-tools:fix rewrites it`), r.text);
        const newer = src.replace(/^\/\/ alfred-tools mcp-bridge \d+/, `// alfred-tools mcp-bridge ${BV + 1}`);
        fs.writeFileSync(dest, newer);
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), newer);
        assert.ok(r.text.includes(`mcp-bridge.js in ${root} is newer than this plugin - update alfred-tools`), r.text);
    }
    finally { w.clean(); }
});

test('write-helper and write-bridge write package.json type commonjs when absent, and never change one that is there', () => {
    const w = world();
    try
    {
        for (const op of ['write-helper', 'write-bridge'])
        {
            const root = path.join(w.project, `.root-${op}`);
            const pkg = path.join(root, 'package.json');
            let r = runSteps(w, [{ op, path: root }]);
            assert.strictEqual(r.report.failed, null, r.text);
            assert.strictEqual(fs.readFileSync(pkg, 'utf8'), '{"type":"commonjs"}\n', op);
            fs.writeFileSync(pkg, '{"type":"module"}\n');
            fs.rmSync(path.join(root, op === 'write-helper' ? 'mcp-headers.js' : 'mcp-bridge.js'));
            r = runSteps(w, [{ op, path: root }]);
            assert.strictEqual(fs.readFileSync(pkg, 'utf8'), '{"type":"module"}\n', `${op}: left byte-identical`);
            assert.ok(r.text.includes(`${pkg} says "type": "module" - mcp-headers.js and mcp-bridge.js cannot load there; set it to "commonjs", or remove it`), r.text);
            fs.writeFileSync(pkg, '{"name":"x"}\n');
            fs.rmSync(path.join(root, op === 'write-helper' ? 'mcp-headers.js' : 'mcp-bridge.js'));
            r = runSteps(w, [{ op, path: root }]);
            assert.strictEqual(fs.readFileSync(pkg, 'utf8'), '{"name":"x"}\n');
            assert.ok(!r.text.includes('cannot load there'), r.text);
        }
    }
    finally { w.clean(); }
});

test('a bridge step with filled: false is left out of the fetch job\'s check; filled: true is in it', () => {
    const w = world();
    try
    {
        const entry = (_n?: string) => ({ command: 'node', args: [path.join(w.project, '.alfred-tools', 'mcp-bridge.js'), 'https://mcp.sentry.dev/mcp/{SENTRY_ORG}', 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.16.0'], env: { npm_config_before: '2026-11-11T23:59:59Z' } });
        const steps = [
            { op: 'mcp-add', name: 'sentry', scope: 'local', entry: entry(), row: 'sentry', route: 'bridge', filled: false, why: 'x' },
            fetchStep('sentry', entry(), 'sentry'),
            { op: 'mcp-add', name: 'sentry2', scope: 'local', entry: entry(), row: 'sentry', route: 'bridge', filled: true, why: 'y' },
            fetchStep('sentry2', entry(), 'sentry'),
        ];
        const fetchFile = path.join(w.dir, 'fetch.json');
        const { report } = runSteps(w, steps, { fetchFile });
        assert.strictEqual(report.failed, null);
        assert.deepStrictEqual(report.fetch!.check, ['sentry2']);
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(fetchFile, 'utf8')).check, ['sentry2']);
    }
    finally { w.clean(); }
});

test('rootIgnoreLines puts mcps.json in a user-files root\'s short list', () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'pt-ignore-'));
    try
    {
        fs.writeFileSync(path.join(dir, 'notes.md'), 'mine\n');
        const r = rootIgnoreLines(dir);
        assert.strictEqual(r.mine, false);
        assert.deepStrictEqual(r.want, ['.mcps-secrets', roots.FILES.record, 'mcps.json', 'mcp-remote-v1/']);
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- list-write (0.5.0, spec D1) -------------------------------------------------------------------------------------

const listOf = (file: string) => readList(file);
const memEntry = (pkg: string) => ({ type: 'stdio', command: 'uvx', args: [pkg], env: {} });
const upsert = (name: string, scope: string, extra = {}) => ({ server: { name, scope, row: 'memory', route: 'local', clients: ['claude'], entry: null, key: null, ...extra }, after: `mcp:${name}~${scope}`, cursorFile: null });

test('list-write records an upsert only after its registration step succeeded', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        const r = runSteps(w, [
            { op: 'mcp-add', name: 'a', scope: 'local', entry: memEntry('mcp-memory-service'), row: 'memory', route: 'local' },
            { op: 'mcp-add', name: 'b', scope: 'local', entry: memEntry('mcp-memory-service'), row: 'memory', route: 'local' },
            { op: 'list-write', file, family: 'project', upserts: [upsert('a', 'local'), upsert('b', 'local')], drops: [], own: null },
        ], { env: { ...w.env, FAKE_CLAUDE_FAIL: 'add-json b' } });
        assert.strictEqual(r.report.failed!.op, 'mcp-add', r.text);
        assert.deepStrictEqual(listOf(file)!.servers.map((s) => s.name), ['a'], r.text);
        assert.match(r.text, /list: wrote .*mcps\.json/);
    }
    finally { w.clean(); }
});

test('list-write takes the entry from the registration as read back', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        const r = runSteps(w, [
            { op: 'mcp-add', name: 'a', scope: 'local', entry: memEntry('mcp-memory-service'), row: 'memory', route: 'local' },
            { op: 'list-write', file, family: 'project', upserts: [upsert('a', 'local', { entry: { command: 'stale' } })], drops: [], own: null },
        ]);
        assert.strictEqual(r.report.failed, null, r.text);
        const s = listOf(file)!.servers[0]!;
        assert.deepStrictEqual(s.entry.args, ['mcp-memory-service']);
        assert.strictEqual(s.entry.command, 'uvx');
    }
    finally { w.clean(); }
});

test('a failed cursor-write leaves no list entry naming cursor for that file', { skip: process.platform === 'win32' && 'NOT RUN: a symlink needs Developer Mode on Windows' }, () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        const cursorFile = path.join(w.project, '.cursor', 'mcp.json');
        fs.mkdirSync(path.dirname(cursorFile), { recursive: true });
        fs.writeFileSync(path.join(w.dir, 'elsewhere.json'), '{"mcpServers":{}}');
        fs.symlinkSync(path.join(w.dir, 'elsewhere.json'), cursorFile);
        const r = runSteps(w, [
            { op: 'mcp-add', name: 'a', scope: 'local', entry: memEntry('mcp-memory-service'), row: 'memory', route: 'local' },
            { op: 'list-write', file, family: 'project', upserts: [{ ...upsert('a', 'local', { clients: ['claude', 'cursor'] }), cursorFile }], drops: [], own: null },
            { op: 'cursor-write', file: cursorFile, family: 'project', lists: [{ file, scopes: ['local', 'project'] }], before: [], skip: [], replace: [] },
        ]);
        assert.strictEqual(r.report.failed!.op, 'cursor-write', r.text);
        assert.deepStrictEqual(listOf(file)!.servers[0]!.clients, ['claude']);
    }
    finally { w.clean(); }
});

test('a remove drops the list entry once the removal succeeded', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        runSteps(w, [
            { op: 'mcp-add', name: 'a', scope: 'local', entry: memEntry('mcp-memory-service'), row: 'memory', route: 'local' },
            { op: 'list-write', file, family: 'project', upserts: [upsert('a', 'local')], drops: [], own: null },
        ]);
        assert.strictEqual(listOf(file)!.servers.length, 1);
        const r = runSteps(w, [
            { op: 'mcp-remove', name: 'a', scope: 'local' },
            { op: 'list-write', file, family: 'project', upserts: [], drops: [{ key: 'mcp:a~local', after: 'mcp:a~local' }], own: null },
        ]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(listOf(file), null, 'the empty list is deleted');
    }
    finally { w.clean(); }
});

test('cursor-write runs after the registration steps and before order-mcp-json', () => {
    const w = world();
    try
    {
        const file = path.join(w.project, '.alfred-tools', 'mcps.json');
        const cursorFile = path.join(w.project, '.cursor', 'mcp.json');
        const r = runSteps(w, [
            { op: 'mcp-add', name: 'a', scope: 'local', entry: memEntry('mcp-memory-service'), row: 'memory', route: 'local' },
            { op: 'list-write', file, family: 'project', upserts: [{ ...upsert('a', 'local', { clients: ['claude', 'cursor'] }), cursorFile }], drops: [], own: null },
            { op: 'cursor-write', file: cursorFile, family: 'project', lists: [{ file, scopes: ['local', 'project'] }], before: [], skip: [], replace: [] },
            { op: 'order-mcp-json', file: path.join(w.project, '.mcp.json'), own: [] },
        ]);
        assert.strictEqual(r.report.failed, null, r.text);
        const at = (re: RegExp) => r.text.split('\n').findIndex((l) => re.test(l));
        assert.ok(at(/added 'a'/) < at(/wrote .*\.cursor.mcp\.json/) && at(/wrote .*\.cursor.mcp\.json/) < at(/\.mcp\.json: not there/), r.text);
        assert.deepStrictEqual(serverOf(readCursor(cursorFile).mcpServers, 'a'), memEntry('mcp-memory-service'));
        assert.deepStrictEqual(firstListed(readMcpsList(file)).clients, ['claude', 'cursor'], 'the cursor-write applied: cursor stays');
    }
    finally { w.clean(); }
});

// ---- the sign-in folder and the read guard (0.5.0, spec D5, ruling 13) ----------------------------------------------

test('rootIgnoreLines lists mcp-remote-v1/ for a root of the user\'s own files, and root-ignore appends it', () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'pt-ignore-')));
    try
    {
        fs.writeFileSync(path.join(dir, 'notes.md'), 'mine\n');
        fs.writeFileSync(path.join(dir, '.gitignore'), `.mcps-secrets\n${roots.FILES.record}\nmcps.json\n`);
        assert.deepStrictEqual(rootIgnoreLines(dir).lack, ['mcp-remote-v1/']);
        assert.strictEqual(rootIgnore(dir).detail, `appended mcp-remote-v1/ to ${path.join(dir, '.gitignore')}`);
        assert.strictEqual(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), `.mcps-secrets\n${roots.FILES.record}\nmcps.json\nmcp-remote-v1/\n`);
        // a root holding only what the plugin and mcp-remote write is still the plugin's: '*' covers the folder
        const own = path.join(dir, 'own');
        fs.mkdirSync(path.join(own, 'mcp-remote-v1'), { recursive: true });
        fs.writeFileSync(path.join(own, '.mcps-secrets'), '');
        assert.strictEqual(rootIgnoreLines(own).mine, true);
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('deny-read adds only the lacking rules and keeps every other settings key and order', () => {
    const w = world();
    try
    {
        const file = path.join(w.dir, 'account', 'settings.json');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, '\ufeff' + JSON.stringify({ model: 'x', permissions: { allow: ['Bash(ls)'], deny: [READ_GUARD.secrets], ask: [] }, z: 1 }, null, 2));
        const r = runSteps(w, [{ op: 'deny-read', file, rules: [READ_GUARD.signIns, READ_GUARD.secrets], why: 'x' }]);
        assert.strictEqual(r.report.failed, null, r.text);
        const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.deepStrictEqual(Object.keys(doc), ['model', 'permissions', 'z']);
        assert.deepStrictEqual(Object.keys(doc.permissions), ['allow', 'deny', 'ask']);
        assert.deepStrictEqual(doc.permissions.deny, [READ_GUARD.secrets, READ_GUARD.signIns]);
        assert.deepStrictEqual(doc.permissions.allow, ['Bash(ls)']);
        const again = denyRead(file, [READ_GUARD.signIns]);
        assert.deepStrictEqual([again.ok, again.unchanged], [true, true]);
        // an absent file: both keys made
        const fresh = path.join(w.dir, 'account', 'fresh', 'settings.json');
        assert.strictEqual(denyRead(fresh, [READ_GUARD.signIns]).ok, true);
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(fresh, 'utf8')), { permissions: { deny: [READ_GUARD.signIns] } });
    }
    finally { w.clean(); }
});

test('deny-read writes nothing to a settings file that is not JSON, and the plan carries the note', () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'pt-deny-')));
    try
    {
        for (const text of ['{ nope', '[]', '{"permissions": []}'])
        {
            const file = path.join(dir, 'settings.json');
            fs.writeFileSync(file, text);
            const r = denyRead(file, ['Read(//**/mcp-remote-v1/**)']);
            assert.strictEqual(r.ok, false, text);
            assert.match(r.detail, /settings\.json/);
            assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
        }
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a Claude-side rewrite keeps Cursor\'s moved pin and its added env pair', () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'pt-two-')));
    try
    {
        const file = path.join(dir, 'mcps.json');
        const helper = (root: string) => ({ type: 'http', url: 'https://mcp.context7.com/mcp', headersHelper: `node ${root}/mcp-headers.js CONTEXT7_API_KEY Bearer` });
        const moved = { command: 'node', args: [path.join(dir, 'mcp-bridge.js'), 'https://mcp.context7.com/mcp', 'CONTEXT7_API_KEY', 'Bearer', 'mcp-remote@0.17.0'], env: { npm_config_before: '2026-12-01T00:00:00Z', MINE: '1' } };
        const ctx = stepCtx(dir, {}, dir);
        // a new two-form entry: the catalog's pin
        let r = listWrite({ op: 'list-write', file, family: 'global', upserts: [{ server: { name: 'context7', scope: 'user', row: 'context7', route: 'remote', clients: ['claude', 'cursor'], entry: helper(dir), key: null, form: 'two' }, after: null, cursorFile: null }], drops: [], own: null } as unknown as ListWriteStep, ctx);
        assert.strictEqual(r.ok, true, r.detail);
        let s = JSON.parse(fs.readFileSync(file, 'utf8')).servers[0];
        assert.deepStrictEqual(s.cursorEntry, cursorMcp.bridgeFormOf(helper(dir), load()));
        assert.ok(!('form' in s), 'the form is a plan field, never stored');
        // a rename carries the prior cursorEntry (its pin moved, an env pair added): kept
        const other = path.join(dir, 'other');
        r = listWrite({ op: 'list-write', file, family: 'global', upserts: [{ server: { name: 'docs', scope: 'user', row: 'context7', route: 'remote', clients: ['claude', 'cursor'], entry: helper(other), cursorEntry: moved, key: null, form: 'two' }, after: null, cursorFile: null }], drops: [{ key: 'mcp:context7~user', after: null }], own: null } as unknown as ListWriteStep, ctx);
        s = JSON.parse(fs.readFileSync(file, 'utf8')).servers.find((x: { name: string }) => x.name === 'docs');
        assert.deepStrictEqual(s.cursorEntry.args, [path.join(other, 'mcp-bridge.js'), 'https://mcp.context7.com/mcp', 'CONTEXT7_API_KEY', 'Bearer', 'mcp-remote@0.17.0']);
        assert.deepStrictEqual(s.cursorEntry.env, { npm_config_before: '2026-12-01T00:00:00Z', MINE: '1' });
        // Cursor taken off: no cursorEntry
        r = listWrite({ op: 'list-write', file, family: 'global', upserts: [{ server: { ...s, clients: ['claude'], form: 'two' }, after: null, cursorFile: null }], drops: [], own: null } as unknown as ListWriteStep, ctx);
        assert.ok(!('cursorEntry' in JSON.parse(fs.readFileSync(file, 'utf8')).servers.find((x: { name: string }) => x.name === 'docs')));
    }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('write-serena-context makes a new home with a .gitignore holding *, and leaves a home that exists as it is', () => {
    const w = world();
    try
    {
        const home = path.join(w.project, '.alfred-tools', 'serena');
        let r = runSteps(w, [{ op: 'write-serena-context', path: home }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(path.join(home, '.gitignore'), 'utf8'), '*\n');
        assert.ok(fs.existsSync(path.join(home, 'serena-context.yml')));
        const other = path.join(w.project, 'other-home');
        fs.mkdirSync(other);
        r = runSteps(w, [{ op: 'write-serena-context', path: other }]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.ok(!fs.existsSync(path.join(other, '.gitignore')), 'a folder that was there is not given a .gitignore');
    }
    finally { w.clean(); }
});

test('retire-shipped removes only an unedited, unnamed copy and says why it left the rest', () => {
    const w = world();
    try
    {
        const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'copied', 'serena-context.yml'), 'utf8');
        const root = path.join(w.project, '.alfred-tools');
        fs.mkdirSync(root, { recursive: true });
        const file = path.join(root, 'serena-context.yml');
        const neighbour = path.join(root, 'keep-me.txt');
        fs.writeFileSync(neighbour, 'x');
        const step = (namedBy: string[]) => ({ op: 'retire-shipped', kind: 'serenaContext', file, namedBy, why: 'test' });
        fs.writeFileSync(file, src);
        let r = runSteps(w, [step(['theirs'])]);
        assert.ok(fs.existsSync(file) && r.text.includes(`left ${file} - still named by theirs`), r.text);
        fs.writeFileSync(file, `${src}# mine\n`);
        r = runSteps(w, [step([])]);
        assert.ok(fs.existsSync(file) && r.text.includes(`left ${file} - edited by hand`), r.text);
        fs.writeFileSync(file, src.replace(/^# alfred-tools serena-context \d+/, '# alfred-tools serena-context 0'));
        r = runSteps(w, [step([])]);
        assert.ok(fs.existsSync(file) && r.text.includes(`left ${file} - not this plugin's current copy`), r.text);
        fs.writeFileSync(file, src.replace(/^# alfred-tools serena-context \d+/, '# alfred-tools serena-context 3'));
        r = runSteps(w, [step([])]);
        assert.ok(fs.existsSync(file) && r.text.includes(`left ${file} - not this plugin's current copy`), r.text);
        fs.writeFileSync(file, src);
        r = runSteps(w, [step([])]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.ok(!fs.existsSync(file) && r.text.includes(`removed ${file}`), r.text);
        assert.ok(fs.existsSync(neighbour), 'nothing but the named file goes');
        r = runSteps(w, [step([])]);
        assert.strictEqual(r.report.failed, null, r.text);
    }
    finally { w.clean(); }
});

test('write-serena-context writes an absent and a lower file, keeps a higher or edited one', () => {
    const w = world();
    try
    {
        const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'copied', 'serena-context.yml'), 'utf8');
        const root = path.join(w.project, '.alfred-tools');
        const dest = path.join(root, 'serena-context.yml');
        const step = { op: 'write-serena-context', path: root };
        let r = runSteps(w, [step]);
        assert.strictEqual(r.report.failed, null, r.text);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), src);
        assert.ok(r.text.includes(`wrote ${dest} (context 2)`), r.text);
        assert.ok(!fs.existsSync(path.join(root, 'package.json')), 'a YAML file needs no package.json');
        fs.writeFileSync(dest, src.replace(/^# alfred-tools serena-context \d+/, '# alfred-tools serena-context 0'));
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), src);
        assert.ok(r.text.includes(`rewrote ${dest} (context 0 -> 2)`), r.text);
        const edited = `${src}# mine\n`;
        fs.writeFileSync(dest, edited);
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), edited);
        const newer = src.replace(/^# alfred-tools serena-context \d+/, '# alfred-tools serena-context 3');
        fs.writeFileSync(dest, newer);
        r = runSteps(w, [step]);
        assert.strictEqual(fs.readFileSync(dest, 'utf8'), newer);
        assert.ok(r.text.includes(`serena-context.yml in ${root} is newer than this plugin - update alfred-tools`), r.text);
    }
    finally { w.clean(); }
});

test('serena-config-init that cannot write says so and does not fail the apply', () => {
    const w = world();
    try
    {
        const blocker = path.join(w.dir, 'blocker');
        fs.writeFileSync(blocker, 'a file where a folder should go');
        const home = path.join(blocker, 'serena');
        const result = serenaConfigInit(path.join(home, 'serena_config.yml'), home);
        assert.strictEqual(result.ok, true);
        assert.match(result.detail, /not written .* after serena's first start/);
        const ok = serenaConfigInit(path.join(w.dir, 'h2', 'serena_config.yml'), path.join(w.dir, 'h2'));
        assert.match(ok.detail, /wrote .*serena_config\.yml with project_serena_folder_location/);
        assert.strictEqual(fs.readFileSync(path.join(w.dir, 'h2', '.gitignore'), 'utf8'), '*\n', 'a home this step creates is git-ignored');
    }
    finally { w.clean(); }
});

// ---- retire-helper: the hand-built key helper a repaired registration no longer runs ----------------------------------
const retireCtx = (w: World) => stepCtx(w.project, w.env, w.dir);
const helperFile = (w: World) => { const file = path.join(w.project, '.alfred-tools', 'mcp-headers-mine.js'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '// mine\n'); return file; };
const retire = (w: World, file: string) => retireHelper({ op: 'retire-helper', file, why: 'test' }, retireCtx(w));

test('retire-helper removes a file that nothing names and git does not track', () => {
    const w = world();
    try
    {
        const file = helperFile(w);
        const result = retire(w, file);
        assert.deepStrictEqual([result.ok, result.detail, fs.existsSync(file)], [true, `removed ${file}`, false]);
        assert.deepStrictEqual(retire(w, file), { ok: true, detail: `${file} is already gone` });
    }
    finally { w.clean(); }
});

test('retire-helper keeps a file that any registration text or Cursor file names, this project\'s or another the account lists', () => {
    const other = (w: World) => path.join(w.dir, 'other-project');
    const cases: [string, (w: World) => string][] = [
        ['the project .mcp.json', (w) => path.join(w.project, '.mcp.json')],
        ['the account file', (w) => account.accountFile(retireCtx(w).env)],
        ['the home Cursor file', (w) => path.join(w.home, '.cursor', 'mcp.json')],
        ['the project Cursor file', (w) => path.join(w.project, '.cursor', 'mcp.json')],
        ['another project\'s .mcp.json', (w) => path.join(other(w), '.mcp.json')],
        ['another project\'s Cursor file', (w) => path.join(other(w), '.cursor', 'mcp.json')],
    ];
    for (const [label, where] of cases)
    {
        const w = world();
        try
        {
            const file = helperFile(w);
            const named = where(w);
            fs.mkdirSync(path.dirname(named), { recursive: true });
            const text = JSON.stringify({ mcpServers: { x: { headersHelper: `node ${file} A B` } } });
            fs.writeFileSync(named, text);
            // another project is known to the account file by its key
            if (named.startsWith(other(w))) fs.writeFileSync(account.accountFile(retireCtx(w).env), JSON.stringify({ projects: { [other(w)]: {} } }));
            const result = retire(w, file);
            assert.ok(result.ok && fs.existsSync(file), `${label}: the file stays`);
            assert.match(result.detail, new RegExp(`^left .*mcp-headers-mine\\.js - .* names it$`), label);
        }
        finally { w.clean(); }
    }
});

test('retire-helper keeps a file git tracks', () => {
    const w = world();
    try
    {
        const file = helperFile(w);
        assert.strictEqual(spawnSync('git', ['init', '-q', w.project]).status, 0);
        assert.strictEqual(git(w.project, 'add', '--', file).status, 0);
        const result = retire(w, file);
        assert.deepStrictEqual([result.ok, result.detail, fs.existsSync(file)], [true, `left ${file} - tracked by git`, true]);
        // the same file in a work tree, untracked: removed
        assert.strictEqual(git(w.project, 'rm', '--cached', '-q', '--', file).status, 0);
        assert.strictEqual(retire(w, file).detail, `removed ${file}`);
    }
    finally { w.clean(); }
});

test('retire-helper keeps a file when the account file is not JSON, since the projects it lists cannot be read', () => {
    const w = world();
    try
    {
        const file = helperFile(w);
        const accountPath = account.accountFile(retireCtx(w).env);
        fs.mkdirSync(path.dirname(accountPath), { recursive: true });
        fs.writeFileSync(accountPath, '{"projects": ');
        const result = retire(w, file);
        assert.deepStrictEqual([result.ok, fs.existsSync(file)], [true, true]);
        assert.match(result.detail, /is not JSON - the projects it lists cannot be read$/);
    }
    finally { w.clean(); }
});

test('retire-helper compares names without case on darwin and win32, with case elsewhere', () => {
    for (const [platform, kept] of [['darwin', true], ['win32', true], ['linux', false]] as [string, boolean][])
    {
        const w = world();
        try
        {
            const file = helperFile(w);
            fs.writeFileSync(path.join(w.project, '.mcp.json'), JSON.stringify({ mcpServers: { x: { headersHelper: `node ${path.join(path.dirname(file), 'MCP-Headers-MINE.JS')} A B` } } }));
            const result = retireHelper({ op: 'retire-helper', file, why: 'test' }, retireCtx(w), { platform });
            assert.strictEqual(fs.existsSync(file), kept, `${platform}: ${result.detail}`);
        }
        finally { w.clean(); }
    }
});

test('trackedState: status 1 is untracked, 128 is untracked only for a missing repository, anything else is unknown', () => {
    const answer = (status: number | null, stderr = '') => () => ({ status, stderr });
    assert.strictEqual(trackedState('/x/f.js', answer(0)), 'tracked');
    assert.strictEqual(trackedState('/x/f.js', answer(1, 'error: pathspec did not match')), 'untracked');
    assert.strictEqual(trackedState('/x/f.js', answer(128, 'fatal: not a git repository (or any of the parent directories): .git')), 'untracked');
    assert.strictEqual(trackedState('/x/f.js', answer(128, "fatal: detected dubious ownership in repository at '/x'")), 'unknown');
    assert.strictEqual(trackedState('/x/f.js', answer(null)), 'unknown');
    assert.strictEqual(trackedState('/x/f.js', () => ({ status: null, stderr: '', error: new Error('ENOENT') })), 'unknown');
});

test('retire-helper keeps a file when git cannot say whether it is tracked (dubious ownership)', () => {
    const w = world();
    try
    {
        const file = helperFile(w);
        const result = retireHelper({ op: 'retire-helper', file, why: 'test' }, retireCtx(w), { run: () => ({ status: 128, stderr: "fatal: detected dubious ownership in repository" }) });
        assert.deepStrictEqual([result.ok, fs.existsSync(file)], [true, true]);
        assert.match(result.detail, /git could not say/);
    }
    finally { w.clean(); }
});
