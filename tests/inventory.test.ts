import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { world, writeJson, accountKey, accountWith } from './helpers.ts';
import { makeTempDir } from '../scripts/core/tmpdir.ts';
import * as inv from '../scripts/inventory/inventory.ts';
import * as catalogLib from '../scripts/catalog/catalog.ts';
import * as account from '../scripts/core/account.ts';
import crypto from 'node:crypto';
import { MARKER, maskCredentials } from '../scripts/core/kept.ts';
import * as roots from '../scripts/roots/roots.ts';
import { signInFormOf } from '../scripts/entries/sign-in.ts';
import type { World } from './types.ts';
import type { BuildOptions, Inventory, InvRegistration, PluginRow } from '../scripts/inventory/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';

const catalog = catalogLib.load();
const SERENA = { command: 'uvx', args: ['--python', '3.13', '--exclude-newer', '2026-10-20T23:59:59Z', '--from', 'serena-agent@2.1.0', 'serena', 'start-mcp-server'], env: { SERENA_HOME: '/x' } };
const PW = (engine: string, ver = '0.0.83'): ServerEntry => ({ command: 'npx', args: ['-y', `@playwright/mcp@${ver}`, '--browser', engine, '--user-data-dir', `/p/${engine}`] });
const URL_ = (u: string): ServerEntry => ({ type: 'http', url: u });
const build = (w: World, extra: Partial<BuildOptions> = {}) => inv.buildInventory({ project: w.project, env: w.env, catalog, ...extra });

test('a registration is matched by what it launches, under any name', () => {
    const cases: [ServerEntry, string][] = [
        [SERENA, 'serena'],
        [{ command: 'uvx', args: ['--from', 'mcp-memory-service[sqlite]==12.1.1', 'memory', 'server'] }, 'memory'],
        [PW('chrome'), 'playwright-chrome'], [PW('msedge'), 'playwright-msedge'], [PW('firefox'), 'playwright-firefox'], [PW('webkit'), 'playwright-webkit'],
        [{ command: 'npx', args: ['-y', 'appium-mcp@1.97.1'] }, 'appium'],
        [{ command: 'uvx', args: ['--from', 'macos-mcp==0.4.6', 'macos-mcp', 'serve'] }, 'macos-control'],
        [{ command: 'uvx', args: ['--from', 'windows-mcp==0.8.8', 'windows-mcp', 'serve'] }, 'windows-control'],
        [URL_('https://mcp.context7.com/mcp'), 'context7'],
        [{ command: 'npx', args: ['-y', '@upstash/context7-mcp@4.4.4'] }, 'context7'],
        [URL_('https://api.githubcopilot.com/mcp/'), 'github'],
        [{ command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', 'ghcr.io/github/github-mcp-server:v2.0.2', 'stdio'] }, 'github'],
        [{ command: 'github-mcp-server', args: ['stdio'] }, 'github'],
        [URL_('https://gitlab.com/api/v4/mcp'), 'gitlab'],
        [URL_('https://git.corp.example/api/v4/mcp'), 'gitlab'], // a self-managed host is recognised too
        [URL_('https://mcp.atlassian.com/v2/mcp'), 'atlassian'], [URL_('https://mcp.atlassian.com/v1/mcp'), 'atlassian'],
        [URL_('https://mcp.sentry.dev/mcp'), 'sentry'], [URL_('https://mcp.sentry.dev/mcp/acme/web'), 'sentry'],
        [{ command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'] }, 'sentry'],
    ];
    for (const [entry, row] of cases)
    {
        const m = inv.matchEntry(entry, catalog);
        assert.ok(m, `${JSON.stringify(entry)} should match ${row}`);
        assert.strictEqual(m.rowId, row, JSON.stringify(entry));
    }
});

test('the cmd /c wrapper is looked through, and a bare Playwright with no --browser is nobody\'s', () => {
    assert.strictEqual(inv.matchEntry({ command: 'cmd', args: ['/c', 'npx', '-y', '@playwright/mcp@0.0.83', '--browser', 'firefox'] }, catalog)!.rowId, 'playwright-firefox');
    assert.strictEqual(inv.matchEntry({ command: 'cmd.exe', args: ['/d', '/s', '/c', 'npx', '-y', 'appium-mcp@1.97.1'] }, catalog)!.rowId, 'appium');
    assert.strictEqual(inv.matchEntry({ command: 'npx', args: ['-y', '@playwright/mcp@latest'] }, catalog), null);
    assert.strictEqual(inv.matchEntry({ command: 'npx', args: ['-y', '@playwright/mcp@latest', '--browser=webkit'] }, catalog)!.rowId, 'playwright-webkit');
});

test('a user\'s own server is never matched, even under a catalog name', () => {
    const own = [
        { command: 'node', args: ['/home/me/my-serena/server.js'] },
        { command: 'uvx', args: ['--from', 'git+https://example.com/fork/serena', 'serena'] },
        URL_('https://example.com/mcp'),
        URL_('https://github.example.com/mcp'),
        { command: 'npx', args: ['-y', '@playwright/mcp-extras', '--browser', 'chrome'] },
    ];
    for (const e of own) assert.strictEqual(inv.matchEntry(e, catalog), null, JSON.stringify(e));
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { serena: own[0], memory: own[2] } });
        const i = build(w);
        assert.deepStrictEqual(i.registrations.map((r) => [r.name, r.rowId, r.own]), [['serena', null, true], ['memory', null, true]]);
        assert.strictEqual(inv.installedOf(i, 'serena').length, 0);
        assert.strictEqual(inv.installedOf(i, 'memory').length, 0);
    }
    finally { w.clean(); }
});

test('a row installed at two scopes under two names is both found', () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { 'docs-lib': URL_('https://mcp.context7.com/mcp') } });
        accountWith(w, { user: { c7: URL_('https://mcp.context7.com/mcp') }, local: { 'proj-serena': SERENA } });
        const i = build(w);
        const c7 = inv.installedOf(i, 'context7');
        assert.deepStrictEqual(c7.map((x) => [x.name, x.scope, x.route]).sort(), [['c7', 'user', 'remote'], ['docs-lib', 'project', 'remote']]);
        assert.deepStrictEqual(inv.installedOf(i, 'serena').map((x) => [x.name, x.scope]), [['proj-serena', 'local']]);
        assert.strictEqual(i.unreadable.length, 0);
    }
    finally { w.clean(); }
});

test('local entries of another project are not this project\'s', () => {
    const w = world();
    try
    {
        writeJson(account.accountFile(w.env), { projects: { '/somewhere/else': { mcpServers: { serena: SERENA } }, [accountKey(w.project)]: { mcpServers: {} } } });
        assert.strictEqual(build(w).registrations.length, 0);
    }
    finally { w.clean(); }
});

test('Windows: local servers are found under the key Claude Code writes - the cwd as typed, `/` for `\\`, its case kept', () => {
    const w = world();
    try
    {
        const local = (projects: Record<string, unknown>, project: string, platform = 'win32') =>
        {
            writeJson(account.accountFile(w.env), { projects });
            return Object.keys(account.readAccount(w.env, project, platform).local);
        };
        const entry = (name: string) => ({ mcpServers: { [name]: SERENA } });
        assert.deepStrictEqual(local({ 'C:/work/shop': entry('serena') }, 'C:\\work\\shop'), ['serena'], 'the slash form');
        assert.deepStrictEqual(local({ 'C:/Work/Shop': entry('serena') }, 'c:\\work\\shop'), ['serena'], 'typed in another case, the same NTFS folder');
        assert.deepStrictEqual(local({ 'C:/work/shop': entry('upper'), 'c:/work/shop': entry('lower') }, 'c:\\work\\shop'), ['lower'], 'the key typed as this cwd wins');
        assert.deepStrictEqual(local({ 'C:/work/shop2': entry('serena') }, 'C:\\work\\shop'), [], 'a longer name is another folder');
        assert.deepStrictEqual(local({ '/work/Shop': entry('serena') }, '/work/shop', 'linux'), [], 'Linux keys stay exact');
    }
    finally { w.clean(); }
});

test('a missing, an empty and a malformed .mcp.json each say what they are', () => {
    const w = world();
    try
    {
        const f = path.join(w.project, '.mcp.json');
        let inventory = build(w);
        assert.strictEqual(inventory.sources.project?.state, 'missing');
        assert.deepStrictEqual(inventory.unreadable, []);
        fs.writeFileSync(f, '');
        inventory = build(w);
        assert.strictEqual(inventory.sources.project?.state, 'empty');
        assert.deepStrictEqual(inventory.unreadable, []);
        fs.writeFileSync(f, '{ "mcpServers": { "a": ');
        inventory = build(w);
        assert.strictEqual(inventory.sources.project?.state, 'malformed');
        assert.deepStrictEqual(inventory.unreadable.map((u) => [u.scope, u.state]), [['project', 'malformed']]);
        assert.strictEqual(inventory.registrations.length, 0);
        fs.writeFileSync(f, '{"mcpServers": []}');
        assert.doesNotThrow(() => build(w));
    }
    finally { w.clean(); }
});

test('a BOM at the start of .mcp.json does not read as an empty file', () => {
    const w = world();
    try
    {
        fs.writeFileSync(path.join(w.project, '.mcp.json'), `﻿${JSON.stringify({ mcpServers: { serena: SERENA } })}`);
        const inventory = build(w);
        assert.strictEqual(inventory.sources.project?.state, 'ok');
        assert.strictEqual(inventory.registrations[0]!.rowId, 'serena');
    }
    finally { w.clean(); }
});

test('a malformed account file makes the local and user scopes unreadable and does not hide the project scope', () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { serena: SERENA } });
        fs.writeFileSync(account.accountFile(w.env), '{ nope');
        const inventory = build(w);
        assert.deepStrictEqual(inventory.unreadable.map((u) => u.scope).sort(), ['local', 'user']);
        assert.strictEqual(inventory.registrations.length, 1);
    }
    finally { w.clean(); }
});

test('CLAUDE_CONFIG_DIR picks the account file, and a missing one is just empty', () => {
    const w = world();
    try
    {
        assert.strictEqual(account.accountFile(w.env), path.join(w.account, '.claude.json'));
        assert.strictEqual(account.accountFile({ HOME: '/h' }), path.join('/h', '.claude.json'));
        assert.strictEqual(account.configDir({ HOME: '/h' }), path.join('/h', '.claude'));
        assert.strictEqual(build(w).sources.account!.state, 'missing');
    }
    finally { w.clean(); }
});

test('servers under a name alfred-code once registered are marked retired, whatever they launch', () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { 'chrome-control': PW('chrome'), 'alfred-navigation': SERENA, serena: SERENA } });
        const i = build(w);
        const by: Record<string, InvRegistration> & { serena?: InvRegistration } = Object.fromEntries(i.registrations.map((r) => [r.name, r]));
        assert.strictEqual(by['chrome-control']!.alfredRetired, true);
        assert.strictEqual(by['alfred-navigation']!.alfredRetired, true);
        assert.strictEqual(by.serena!.alfredRetired, false);
        // offered nothing over: installedOf skips them
        assert.deepStrictEqual(inv.installedOf(i, 'playwright-chrome'), []);
        assert.strictEqual(inv.installedOf(i, 'serena').length, 1);
    }
    finally { w.clean(); }
});

test('plugins: by exact id, enabled read from the settings file at their scope, errors kept; none is a catalog row since 0.5.0', () => {
    const w = world();
    try
    {
        const proj = account.projectKey(w.project);
        writeJson(path.join(w.dir, 'state', 'plugins.json'), { marketplaces: [{ name: 'claude-hud', repo: 'jarrodwatts/claude-hud', installLocation: '/m' }], installed: [
            { id: 'claude-hud@claude-hud', version: '0.12.1', scope: 'user', enabled: false, installPath: '/c' },
            { id: 'typescript-lsp@claude-plugins-official', version: '1.0.0', scope: 'project', enabled: false, projectPath: proj, installPath: '/c' },
            { id: 'csharp-lsp@claude-plugins-official', version: '1.0.0', scope: 'project', enabled: true, projectPath: '/other/project', installPath: '/c' },
            { id: 'alfred-code@envoydev', version: '2.9.0', scope: 'user', enabled: true, installPath: '/c' },
            { id: 'alfred-navigation@envoydev', version: '2.9.0', scope: 'user', enabled: true, installPath: '/c' },
            { id: 'broken@somewhere', version: '1.0.0', scope: 'user', enabled: false, errors: ['cannot load'], installPath: '/c' },
        ] });
        // the list's flag says false for claude-hud, the settings file at its scope says true: the file wins
        writeJson(path.join(w.account, 'settings.json'), { enabledPlugins: { 'claude-hud@claude-hud': true, 'alfred-code@envoydev': true } });
        writeJson(path.join(w.project, '.claude', 'settings.json'), { enabledPlugins: { 'typescript-lsp@claude-plugins-official': true } });
        const i = build(w);
        const by = Object.fromEntries(i.plugins.map((p) => [p.id, p]));
        assert.strictEqual(by['claude-hud@claude-hud']!.enabled, true);
        assert.strictEqual(by['claude-hud@claude-hud']!.enabledFrom, 'settings');
        assert.strictEqual(by['claude-hud@claude-hud']!.rowId, null, 'claude-hud is no catalog row - retired-plugin offers its uninstall');
        assert.strictEqual(by['typescript-lsp@claude-plugins-official']!.enabled, true);
        assert.ok(!('csharp-lsp@claude-plugins-official' in by), 'another project\'s plugin row is not this project\'s');
        assert.strictEqual(by['alfred-navigation@envoydev']!.alfredRetired, true);
        assert.deepStrictEqual(by['broken@somewhere']!.errors, ['cannot load']);
        assert.strictEqual(by['broken@somewhere']!.rowId, null);
        assert.strictEqual(by['broken@somewhere']!.installPath, '/c', 'the list row\'s installPath is kept');
        assert.strictEqual(i.alfredCodeEnabled, true);
        assert.deepStrictEqual(i.marketplaces.map((m) => m.name), ['claude-hud']);
    }
    finally { w.clean(); }
});

// Whether a plugin runs HERE: the first boolean in the git root's settings.local.json, this folder's settings.local.json,
// its settings.json, then the user settings, whatever the install scope (docs/sources.md, P1-P6)
const plugState = (w: World, ids: [string, string, boolean?][]) => writeJson(path.join(w.dir, 'state', 'plugins.json'), { marketplaces: [], installed: ids.map(([id, scope, enabled = true]) =>
    ({ id, version: '1.0.0', scope, enabled, installPath: '/c', ...(scope === 'user' ? {} : { projectPath: account.projectKey(w.project) }) })) });
const here = (i: Inventory) => Object.fromEntries(i.plugins.map((p) => [p.id, [p.enabled, p.enabledHere]]));

test('plugins: enabledHere reads the local files, then settings.json, then the user settings, whatever the install scope (P1-P3, P6)', () => {
    const w = world();
    try
    {
        plugState(w, [['a@m', 'user'], ['b@m', 'user'], ['c@m', 'user'], ['d@m', 'project'], ['e@m', 'local'], ['f@m', 'local'], ['g@m', 'project', false]]);
        writeJson(path.join(w.account, 'settings.json'), { enabledPlugins: { 'a@m': true, 'b@m': true, 'c@m': true, 'g@m': true } });
        writeJson(path.join(w.project, '.claude', 'settings.json'), { enabledPlugins: { 'a@m': false, 'b@m': false, 'd@m': false, 'e@m': false, 'f@m': false } });
        writeJson(path.join(w.project, '.claude', 'settings.local.json'), { enabledPlugins: { 'b@m': true, 'e@m': true } });
        // [enabled at the install scope, enabledHere]: the first reading stays what configure and update act on; f and g
        // carry no key in their own install file, so the list's flag (true, false) is their per-scope reading
        assert.deepStrictEqual(here(build(w)), { 'a@m': [true, false], 'b@m': [true, true], 'c@m': [true, true], 'd@m': [false, false], 'e@m': [true, true], 'f@m': [true, false], 'g@m': [false, true] });
    }
    finally { w.clean(); }
});

test("plugins: from a git subfolder, the git root's settings.local.json counts first (P4, P5)", () => {
    const w = world();
    try
    {
        spawnSync('git', ['init', '-q', w.project]);
        const sub = path.join(w.project, 'sub');
        plugState(w, [['a@m', 'user'], ['b@m', 'user'], ['c@m', 'user'], ['d@m', 'user']]);
        writeJson(path.join(w.account, 'settings.json'), { enabledPlugins: { 'a@m': true, 'b@m': true, 'c@m': true, 'd@m': true } });
        writeJson(path.join(w.project, '.claude', 'settings.local.json'), { enabledPlugins: { 'a@m': false, 'b@m': true } });
        writeJson(path.join(w.project, '.claude', 'settings.json'), { enabledPlugins: { 'c@m': false } });
        writeJson(path.join(sub, '.claude', 'settings.local.json'), { enabledPlugins: { 'a@m': true, 'b@m': false } });
        writeJson(path.join(sub, '.claude', 'settings.json'), { enabledPlugins: { 'b@m': false, 'd@m': false } });
        const i = inv.buildInventory({ project: sub, env: w.env, catalog });
        assert.deepStrictEqual(Object.fromEntries(i.plugins.map((p) => [p.id, p.enabledHere])), { 'a@m': false, 'b@m': true, 'c@m': true, 'd@m': false });
    }
    finally { w.clean(); }
});

test('the inventory reads only: no write call reaches the CLI and no server starts', () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { serena: SERENA } });
        build(w);
        assert.deepStrictEqual(w.writes(), []);
        assert.ok(w.calls().every((a) => a[0] === '--version' || a[0] === 'plugin'), JSON.stringify(w.calls()));
    }
    finally { w.clean(); }
});

test('a marketplace list that fails or is not JSON is named as unreadable, never read as no marketplace registered', () => {
    const answer = (status: number, stdout: string) => ({ status, stdout, stderr: '', error: null, signal: null });
    for (const [listed, state] of [[answer(0, 'Error: unknown option --json'), 'malformed'], [answer(1, ''), 'unreadable']] as const)
    {
        const w = world();
        try
        {
            const inventory = build(w, { run: (args: string[]) => (args[1] === 'marketplace' ? listed : answer(0, '[]')) });
            assert.deepStrictEqual(inventory.marketplaces, []);
            assert.deepStrictEqual(inventory.unreadable.map((u) => [u.scope, u.file, u.state]), [['marketplaces', 'claude plugin marketplace list --json', state]]);
        }
        finally { w.clean(); }
    }
});

test('a plugin list that fails or is not JSON is named as unreadable, never read as no plugin installed', () => {
    const answer = (status: number, stdout: string) => ({ status, stdout, stderr: '', error: null, signal: null });
    for (const [listed, state] of [[answer(1, ''), 'unreadable'], [answer(0, 'Error: unknown option --json'), 'malformed']] as const)
    {
        const w = world();
        try
        {
            const inventory = build(w, { run: (args: string[]) => (args[1] === 'list' ? listed : answer(0, '[]')) });
            assert.deepStrictEqual(inventory.plugins, []);
            assert.deepStrictEqual(inventory.unreadable.map((u) => [u.scope, u.file, u.state]), [['plugins', 'claude plugin list --json', state]]);
        }
        finally { w.clean(); }
    }
});

test('the CLI form names a CLI list it could not read as a list, never as a scope', () => {
    const w = world();
    try
    {
        const failing = { ...w.env, FAKE_CLAUDE_FAIL: 'plugin list --json,plugin marketplace list --json' };
        const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'scripts', 'inventory.ts'), '--project', w.project], { encoding: 'utf8', env: failing });
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(r.stderr, /claude plugin list --json is unreadable \(the command failed\) - the plugin list could not be read, so this run takes no plugin as installed\./);
        assert.match(r.stderr, /claude plugin marketplace list --json is unreadable \(the command failed\) - the marketplace list could not be read, so update offers no plugin update from it\./);
        assert.doesNotMatch(r.stderr, /the (plugins|marketplaces) scope/);
    }
    finally { w.clean(); }
});

test('an account file whose server is not the shape Claude Code writes makes the local and user scopes unreadable', () => {
    const w = world();
    try
    {
        writeJson(account.accountFile(w.env), { mcpServers: { odd: { command: 'node', args: 'srv.js' } }, projects: {} });
        const inventory = build(w);
        assert.deepStrictEqual(inventory.unreadable.map((u) => [u.scope, u.state, u.error]).sort(), [['local', 'malformed', 'a field holds a value of the wrong type'], ['user', 'malformed', 'a field holds a value of the wrong type']]);
        assert.deepStrictEqual(inventory.registrations, []);
    }
    finally { w.clean(); }
});

test("another project's entry in the account file, of a shape this plugin does not read, leaves this project's local scope read", () => {
    const w = world();
    try
    {
        writeJson(account.accountFile(w.env), { projects: { '/somewhere/else': { mcpServers: { odd: { command: 'node', env: { PORT: 8080 } } } }, [accountKey(w.project)]: { mcpServers: { serena: SERENA } } } });
        const inventory = build(w);
        assert.deepStrictEqual(inventory.unreadable, []);
        assert.deepStrictEqual(inventory.registrations.map((r) => [r.name, r.scope]), [['serena', 'local']]);
        writeJson(account.accountFile(w.env), { projects: { [accountKey(w.project)]: { mcpServers: { odd: { command: 'node', env: { PORT: 8080 } } } } } });
        assert.deepStrictEqual(build(w).unreadable.map((u) => [u.scope, u.state]).sort(), [['local', 'malformed'], ['user', 'malformed']], "this project's own entry of the wrong shape is still unreadable");
    }
    finally { w.clean(); }
});

test('the CLI form writes the JSON file and prints one line; a missing claude stops with one line', () => {
    const w = world();
    const tmp = makeTempDir();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { a: SERENA, b: { command: 'node' } } });
        const out = path.join(tmp, 'inv.json');
        const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'scripts', 'inventory.ts'), '--project', w.project, '--json', out], { encoding: 'utf8', env: w.env });
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(r.stdout, /inventory: 2 registrations \(1 match a catalog row, 1 are your own\), 0 plugins/);
        assert.strictEqual(JSON.parse(fs.readFileSync(out, 'utf8')).registrations.length, 2);
        // an empty PATH, not node's own folder: on Linux a global npm install puts claude beside node
        const empty = path.join(w.dir, 'empty-bin');
        fs.mkdirSync(empty);
        const bare = { ...w.env, PATH: empty };
        const r2 = spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'scripts', 'inventory.ts'), '--project', w.project], { encoding: 'utf8', env: bare });
        assert.strictEqual(r2.status, 3);
        assert.match(r2.stderr, /the claude CLI is not on PATH/);
        assert.strictEqual(r2.stderr.trim().split('\n').length, 1);
    }
    finally { w.clean(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('the CLI form writes every credential value as the marker; nothing it prints holds one', () => {
    const w = world();
    const tmp = makeTempDir();
    try
    {
        const token = `sntryu_${crypto.randomBytes(16).toString('hex')}`;
        const key = `sk-live-${crypto.randomBytes(16).toString('hex')}`;
        accountWith(w, { local: {
            'sentry-live': { command: 'npx', args: ['-y', '@sentry/mcp-server@0.42.0'], env: { SENTRY_ACCESS_TOKEN: token } },
            mine: { command: 'node', args: ['srv.js'], env: { API_KEY: key, MODE: 'x' } },
        } });
        const script = path.join(import.meta.dirname, '..', 'scripts', 'inventory.ts');
        const out = path.join(tmp, 'inv.json');
        const r = spawnSync(process.execPath, [script, '--project', w.project, '--json', out], { encoding: 'utf8', env: w.env });
        assert.strictEqual(r.status, 0, r.stderr);
        const printed = spawnSync(process.execPath, [script, '--project', w.project], { encoding: 'utf8', env: w.env });
        const text = fs.readFileSync(out, 'utf8');
        for (const v of [token, key]) for (const where of [text, r.stdout, r.stderr, printed.stdout]) assert.ok(!where.includes(v), 'no live value written or printed');
        const regs = JSON.parse(text).registrations;
        const sentry = regs.find((x: { name: string }) => x.name === 'sentry-live');
        assert.strictEqual(sentry.entry.env.SENTRY_ACCESS_TOKEN, MARKER);
        assert.strictEqual(sentry.rowId, 'sentry', 'still matched by what it launches');
        assert.deepStrictEqual(regs.find((x: { name: string }) => x.name === 'mine').entry.env, { API_KEY: MARKER, MODE: 'x' });
    }
    finally { w.clean(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ---- inherited servers: the .mcp.json files above the project, as Claude Code reads them (docs/sources.md, '.mcp.json
// in parent folders', M1-M7). A tree shaped like tests/probes/mcp-tree.ts's under the world's folder: a file above
// HOME, in HOME, in ws and in ws/api; ws/api and ws/web are git repos, ws one only when `gitWs`.

const SRV = (tag: string) => ({ command: 'node', args: ['server.js', tag] });
function tree(w: World, { gitWs = true }: { gitWs?: boolean } = {})
{
    const ws = path.join(w.home, 'ws');
    const t = { above: w.dir, home: w.home, ws, api: path.join(ws, 'api'), src: path.join(ws, 'api', 'src'), web: path.join(ws, 'web'), notes: path.join(ws, 'notes') };
    for (const d of [t.src, t.web, t.notes]) fs.mkdirSync(d, { recursive: true });
    writeJson(path.join(t.above, '.mcp.json'), { mcpServers: { 'p-above': SRV('p-above') } });
    writeJson(path.join(t.home, '.mcp.json'), { mcpServers: { 'p-home': SRV('p-home') } });
    writeJson(path.join(t.ws, '.mcp.json'), { mcpServers: { 'p-ws': SRV('p-ws'), dup: SRV('ws') } });
    writeJson(path.join(t.api, '.mcp.json'), { mcpServers: { 'p-api': SRV('p-api'), dup: SRV('api') } });
    for (const repo of gitWs ? [t.ws, t.api, t.web] : [t.api, t.web]) spawnSync('git', ['init', '-q', repo]);
    return t;
}
// what came from inside the world (a real file above the temp folder is the machine's, not the test's)
const inherited = (w: World, i: Inventory) => i.registrations.filter((r) => r.scope === 'inherited' && !path.relative(w.dir, r.from!).startsWith('..'));
const fromOf = (w: World, i: Inventory) => inherited(w, i).map((r) => `${r.name}@${path.relative(w.dir, r.from!).split(path.sep).join('/') || '.'}`);
const atProject = (w: World, project: string) => inv.buildInventory({ project, env: w.env, catalog });

test('the walk reads the parent .mcp.json files Claude Code reads (M1)', () => {
    for (const gitWs of [true, false])
    {
        const w = world();
        try
        {
            const folders = tree(w, { gitWs });
            const dirs = (p: string) => inv.ancestorMcpFiles(p).map((f) => f.dir).filter((d) => !path.relative(w.dir, d).startsWith('..'));
            assert.deepStrictEqual(dirs(folders.api), [folders.ws, folders.home, folders.above], `ws/api, nearest first, HOME and above included (git ws: ${gitWs})`);
            assert.deepStrictEqual(dirs(folders.src), [folders.api, folders.ws, folders.home, folders.above], `ws/api/src (git ws: ${gitWs})`);
            assert.deepStrictEqual(fromOf(w, atProject(w, folders.src)), ['p-api@home/ws/api', 'dup@home/ws/api', 'p-ws@home/ws', 'dup@home/ws', 'p-home@home', 'p-above@.']);
            assert.deepStrictEqual(fromOf(w, atProject(w, folders.api)), ['p-ws@home/ws', 'dup@home/ws', 'p-home@home', 'p-above@.'], "the project's own file is not inherited");
            const r = inherited(w, atProject(w, folders.src)).find((x) => x.name === 'p-api')!;
            assert.deepStrictEqual([r.file, r.own, r.rowId], [path.join(folders.api, '.mcp.json'), true, null]);
        }
        finally { w.clean(); }
    }
});

test('the same name nearer wins, the farther one is shadowed (M2)', () => {
    const w = world();
    try
    {
        const folders = tree(w);
        const dups = (p: string) => inherited(w, atProject(w, p)).filter((r) => r.name === 'dup').map((r) => [path.relative(w.home, r.from!).split(path.sep).join('/'), r.shadowed]);
        assert.deepStrictEqual(dups(folders.src), [['ws/api', null], ['ws', { scope: 'inherited', from: folders.api }]]);
        assert.deepStrictEqual(dups(folders.api), [['ws', { scope: 'project', from: folders.api }]], "the project's own .mcp.json is nearer still");
    }
    finally { w.clean(); }
});

test('a local copy shadows the inherited one (M3)', () => {
    const w = world();
    try
    {
        const folders = tree(w);
        writeJson(account.accountFile(w.env), { projects: { [accountKey(folders.web)]: { mcpServers: { dup: SRV('local') } } } });
        const i = atProject(w, folders.web);
        assert.deepStrictEqual(inherited(w, i).find((r) => r.name === 'dup')!.shadowed, { scope: 'local', from: null });
        assert.ok(i.registrations.some((r) => r.name === 'dup' && r.scope === 'local'));
    }
    finally { w.clean(); }
});

test('a malformed parent .mcp.json is named, not fatal', () => {
    const w = world();
    try
    {
        const folders = tree(w);
        fs.writeFileSync(path.join(folders.ws, '.mcp.json'), '{ not json');
        const i = atProject(w, folders.api);
        assert.deepStrictEqual(fromOf(w, i), ['p-home@home', 'p-above@.'], 'only that file is lost, as M6 measured');
        const u = i.unreadable.filter((x) => x.scope === 'inherited');
        assert.deepStrictEqual(u.map((x) => [x.file, x.state]), [[path.join(folders.ws, '.mcp.json'), 'malformed']]);
        assert.ok(i.sources.inherited!.some((s) => s.file === path.join(folders.ws, '.mcp.json') && s.state === 'malformed'));
        assert.deepStrictEqual(i.registrations.filter((r) => r.scope === 'project').map((r) => r.name), ['p-api', 'dup'], 'its own file still read');
    }
    finally { w.clean(); }
});

test('the walk follows a symlinked cwd the way Claude Code does (M5)', () => {
    const w = world();
    try
    {
        const folders = tree(w);
        const link = path.join(w.dir, 'link');
        fs.symlinkSync(folders.api, link, process.platform === 'win32' ? 'junction' : 'dir');
        const i = atProject(w, link);
        assert.deepStrictEqual(fromOf(w, i), ['p-ws@home/ws', 'dup@home/ws', 'p-home@home', 'p-above@.'], "the real folder's parents, not the link's");
        assert.deepStrictEqual(inherited(w, i).map((r) => inv.fromHere(i, r.from!)), ['..', '..', '../..', '../../..'], 'named from the real folder, as Claude Code walks it');
    }
    finally { w.clean(); }
});

test('the approval of an inherited server follows the measured rules (M7)', () => {
    const w = world();
    try
    {
        const folders = tree(w);
        const acct = account.accountFile(w.env);
        const childLocal = path.join(folders.web, '.claude', 'settings.local.json');
        const parentLocal = path.join(folders.ws, '.claude', 'settings.local.json');
        const user = path.join(w.account, 'settings.json');
        const approval = ({ trusted = false, entry = {}, files = {} } = {}) =>
        {
            for (const f of [childLocal, parentLocal, user]) fs.rmSync(f, { force: true });
            for (const [f, doc] of Object.entries(files)) writeJson(f, doc);
            writeJson(acct, { projects: { [accountKey(folders.web)]: { hasTrustDialogAccepted: trusted, ...entry } } });
            return inherited(w, atProject(w, folders.web)).find((r) => r.name === 'p-ws')!.approval;
        };
        const on = { enabledMcpjsonServers: ['p-ws'] };
        const off = { disabledMcpjsonServers: ['p-ws'] };
        assert.strictEqual(approval({ trusted: true }), 'pending', 'nothing set');
        assert.strictEqual(approval({ trusted: true, entry: on }), 'approved', "the account file's entry, trusted");
        assert.strictEqual(approval({ trusted: false, entry: on }), 'pending', "the account file's entry, untrusted");
        assert.strictEqual(approval({ trusted: true, files: { [childLocal]: on } }), 'approved', "the folder's settings.local.json, trusted");
        assert.strictEqual(approval({ trusted: false, files: { [childLocal]: on } }), 'pending', "the folder's settings.local.json, untrusted");
        assert.strictEqual(approval({ trusted: true, files: { [parentLocal]: on } }), 'pending', "a parent folder's settings approve nothing");
        assert.strictEqual(approval({ trusted: false, entry: off }), 'rejected', "disabled in the account file's entry");
        assert.strictEqual(approval({ trusted: true, files: { [childLocal]: off } }), 'rejected', "disabled in the folder's settings.local.json");
        assert.strictEqual(approval({ trusted: false, files: { [user]: { enableAllProjectMcpServers: true } } }), 'approved', 'enableAllProjectMcpServers in the user settings, untrusted');
    }
    finally { w.clean(); }
});

test("this folder's own .mcp.json server carries its approval, by the same rules (M8)", () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { wd: SRV('wd') } });
        const own = () => build(w).registrations.find((r) => r.scope === 'project' && r.name === 'wd')!.approval;
        assert.strictEqual(own(), 'pending', 'nothing set');
        const local = path.join(w.project, '.claude', 'settings.local.json');
        writeJson(local, { disabledMcpjsonServers: ['wd'] });
        assert.strictEqual(own(), 'rejected', "disabled in the folder's settings.local.json");
        fs.rmSync(local);
        writeJson(path.join(w.account, 'settings.json'), { enableAllProjectMcpServers: true });
        assert.strictEqual(own(), 'approved', 'enableAllProjectMcpServers in the user settings');
    }
    finally { w.clean(); }
});

test('no parent file, no inherited entry', () => {
    const w = world();
    try
    {
        writeJson(path.join(w.project, '.mcp.json'), { mcpServers: { mine: SRV('mine') } });
        const i = build(w);
        assert.deepStrictEqual(inherited(w, i), []);
        assert.deepStrictEqual(i.sources.inherited!.filter((s) => !path.relative(w.dir, s.file).startsWith('..')), []);
    }
    finally { w.clean(); }
});

test('a subfolder session reads the project file and key M4 measured', () => {
    for (const gitWs of [true, false])
    {
        const w = world();
        try
        {
            const folders = tree(w, { gitWs });
            writeJson(path.join(folders.src, '.mcp.json'), { mcpServers: { here: SRV('here') } });
            // inside a repo the local key is the repo root; in no repo, the folder itself
            const notesKey = gitWs ? folders.ws : folders.notes;
            writeJson(account.accountFile(w.env), { projects: {
                [accountKey(folders.api)]: { mcpServers: { 'at-root': SRV('root') } },
                [accountKey(folders.src)]: { mcpServers: { 'at-cwd': SRV('cwd') } },
                [accountKey(notesKey)]: { mcpServers: { 'notes-key': SRV('notes') } },
            } });
            const src = atProject(w, folders.src);
            assert.deepStrictEqual(src.registrations.filter((r) => r.scope === 'project').map((r) => r.name), ['here'], "ws/api/src's own .mcp.json is its project file");
            assert.deepStrictEqual(src.registrations.filter((r) => r.scope === 'local').map((r) => r.name), ['at-root'], 'ws/api/src: the local servers keyed on the repo root');
            assert.deepStrictEqual(atProject(w, folders.notes).registrations.filter((r) => r.scope === 'local').map((r) => r.name), ['notes-key'], `ws/notes (git ws: ${gitWs})`);
            assert.strictEqual(account.readRegistration('at-root', 'local', folders.src, w.env)!.args![1], 'root');
            assert.strictEqual(account.readRegistration('here', 'project', folders.src, w.env)!.args![1], 'here');
        }
        finally { w.clean(); }
    }
});

// ---- windows-mcp: the servers that start here ------------------------------------------------------------------------

const WM = (scope: string, name: string, extra: Partial<InvRegistration> = {}): InvRegistration => ({ name, scope, entry: {}, rowId: 'windows-control', route: 'local', own: false, alfredRetired: false, ...extra });
const PLUG = (id: string, enabled: boolean, scope = 'user') => { const [plugin, marketplace] = id.split('@'); return { id, plugin, marketplace, scope, enabled, rowId: null, alfredRetired: plugin === 'windows-control' } as PluginRow; };
const startsHere = (registrations: InvRegistration[], plugins: PluginRow[] = []) => inv.windowsMcpServers({ registrations, plugins }).map((s) => `${s.name} ${s.scope} ${s.owner}`);

test('windowsMcpServers: one per name at its nearest scope, approved inherited only, enabled alfred-code plugins only', () => {
    const registrations: InvRegistration[] = [
        WM('user', 'windows-desktop'),
        WM('local', 'windows-desktop'),
        { name: 'windows-control', scope: 'local', entry: {}, rowId: null, route: null, own: true, alfredRetired: true },
        WM('inherited', 'wd-parent', { from: '/a', approval: 'approved', shadowed: null }),
        WM('inherited', 'wd-pending', { from: '/a', approval: 'pending', shadowed: null }),
        WM('inherited', 'wd-rejected', { from: '/a', approval: 'rejected', shadowed: null }),
        WM('inherited', 'wd-shadowed', { from: '/b', approval: 'approved', shadowed: { scope: 'inherited', from: '/a' } }),
    ];
    const plugins = [PLUG('windows-control@envoydev', true), PLUG('windows-desktop@envoydev', false), PLUG('windows-desktop@other', true)];
    assert.deepStrictEqual(startsHere(registrations, plugins),
        ['windows-desktop local catalog', 'windows-control local alfred-code', 'wd-parent inherited catalog', 'windows-control@envoydev user alfred-code']);
    // an approved parent's copy ranks above user scope (M2, M3): one server, the inherited one
    assert.deepStrictEqual(startsHere([WM('user', 'wd-parent'), WM('inherited', 'wd-parent', { from: '/a', approval: 'approved', shadowed: null })]), ['wd-parent inherited catalog']);
    // a nearer server of the same name that is not windows-mcp is the one that starts
    assert.deepStrictEqual(startsHere([{ name: 'windows-desktop', scope: 'local', entry: {}, rowId: null, route: null, own: true, alfredRetired: false }, WM('user', 'windows-desktop')]), []);
    // alfred-code's 2.4.0 plugin name launches it too
    assert.deepStrictEqual(startsHere([], [PLUG('windows-desktop@envoydev', true, 'local')]), ['windows-desktop@envoydev local alfred-code']);
});

test('windowsMcpServers: a plugin that cannot load is not counted - a dropped id says so only in its errors (S13, S25)', () => {
    const dropped = { ...PLUG('windows-control@envoydev', true), errors: ['plugin windows-control not found in marketplace envoydev'] };
    assert.deepStrictEqual(startsHere([WM('local', 'windows-desktop')], [dropped]), ['windows-desktop local catalog']);
});

test("windowsMcpServers: this folder's own server counts once approved, a plugin where it is on here (M8, P1-P5)", () => {
    for (const approval of ['pending', 'rejected'] as const) assert.deepStrictEqual(startsHere([WM('project', 'wd-p', { approval })]), [], approval);
    assert.deepStrictEqual(startsHere([WM('project', 'wd-p', { approval: 'approved' })]), ['wd-p project catalog']);
    assert.deepStrictEqual(startsHere([WM('project', 'wd-p')]), ['wd-p project catalog'], 'a hand-built inventory, as in 0.1.4');
    // a pending one does not take its name's slot: the user-scope one of that name is what starts
    assert.deepStrictEqual(startsHere([WM('project', 'wd', { approval: 'pending' }), WM('user', 'wd')]), ['wd user catalog']);
    assert.deepStrictEqual(startsHere([], [{ ...PLUG('windows-control@envoydev', true), enabledHere: false }]), [], 'off for this project');
    assert.deepStrictEqual(startsHere([], [{ ...PLUG('windows-control@envoydev', false), enabledHere: true }]), ['windows-control@envoydev user alfred-code'], 'on for this project only');
});

test('windowsMcpServers: one plugin id installed at two scopes is one server, at the nearer scope (S28)', () => {
    const at = (scope: string, enabled: boolean) => ({ ...PLUG('windows-control@envoydev', enabled, scope), enabledHere: true });
    assert.deepStrictEqual(startsHere([], [at('user', false), at('project', true)]), ['windows-control@envoydev project alfred-code']);
    assert.deepStrictEqual(startsHere([], [at('user', true), at('local', true)]), ['windows-control@envoydev local alfred-code']);
});

test('the inventory reads trust and the roots map from --data', () => {
    const w = world();
    const tmp = makeTempDir();
    try
    {
        const data = path.join(w.dir, 'data');
        const named = path.join(w.project, 'tools', 'keys');
        const g = path.join(w.dir, 'global-keys');
        for (const d of [data, named, g]) fs.mkdirSync(d, { recursive: true });
        writeJson(path.join(data, 'roots.json'), { version: 1, global: g, projects: { [roots.mapKey(w.project)]: named } });
        writeJson(account.accountFile(w.env), { projects: { [accountKey(w.project)]: { hasTrustDialogAccepted: true } } });
        const i = build(w, { data });
        assert.strictEqual(i.trusted, true);
        assert.deepStrictEqual(i.roots!.project, { path: named, from: 'map' });
        assert.deepStrictEqual(i.roots!.global, { path: g, from: 'map' });
        assert.strictEqual(i.roots!.map.global, g);
        const none = build(w);
        assert.deepStrictEqual([none.roots!.project, none.roots!.global, none.roots!.map.projects], [null, null, {}], 'no --data: no map');
        writeJson(account.accountFile(w.env), { projects: { [accountKey(w.project)]: { hasTrustDialogAccepted: false } } });
        assert.strictEqual(build(w, { data }).trusted, false);
        // the CLI passes --data through
        const out = path.join(tmp, 'inv.json');
        const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'scripts', 'inventory.ts'), '--project', w.project, '--json', out, '--data', data], { encoding: 'utf8', env: w.env });
        assert.strictEqual(r.status, 0, r.stderr);
        const file = JSON.parse(fs.readFileSync(out, 'utf8'));
        assert.deepStrictEqual([file.trusted, file.roots.project], [false, { path: named, from: 'map' }]);
    }
    finally { w.clean(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("the inventory reads each enabled plugin's MCP servers, matched to a row, and the kept file masks them", () => {
    const w = world();
    try
    {
        const value = `fake-${crypto.randomBytes(8).toString('hex')}`;
        const docs = path.join(w.dir, 'cache', 'docs');
        writeJson(path.join(docs, '.mcp.json'), { mcpServers: { c7: { ...URL_('https://mcp.context7.com/mcp'), headers: { Authorization: `Bearer ${value}` } }, mine: { command: 'my-server' } } });
        const off = path.join(w.dir, 'cache', 'off');
        writeJson(path.join(off, '.mcp.json'), { mcpServers: { gh: URL_('https://api.githubcopilot.com/mcp/') } });
        writeJson(path.join(w.dir, 'state', 'plugins.json'), { marketplaces: [], installed: [
            { id: 'docs@m', version: '1.0.0', scope: 'user', enabled: true, installPath: docs },
            { id: 'off@m', version: '1.0.0', scope: 'user', enabled: false, installPath: off },
        ] });
        const i = build(w);
        assert.deepStrictEqual(i.pluginServers.map((s) => [s.plugin, s.server, s.rowId, s.route, s.choice]), [['docs@m', 'c7', 'context7', 'remote', null], ['docs@m', 'mine', null, null, null]]);
        assert.ok(JSON.stringify(i).includes(value), 'read in this process');
        assert.ok(!JSON.stringify(inv.keptOf(i)).includes(value), 'never in the kept file');
        assert.deepStrictEqual(i.lists, { project: null, global: null });
        assert.ok(i.registrations.every((r) => r.choice === null));
    }
    finally { w.clean(); }
});

test('a bridge registration matches sentry route bridge; mcp-remote by hand and a launcher of the user\'s match nothing', () => {
    const T = 'https://mcp.sentry.dev/mcp/{SENTRY_SLUG}';
    const tail = [T, 'SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'mcp-remote@0.16.0'];
    assert.deepStrictEqual(inv.matchEntry({ command: 'node', args: ['/h/.alfred-tools/mcp-bridge.js', ...tail] }, catalog), { rowId: 'sentry', route: 'bridge' });
    assert.deepStrictEqual(inv.matchEntry({ command: 'node.exe', args: ['C:/Users/dev/.alfred-tools/mcp-bridge.js', ...tail] }, catalog), { rowId: 'sentry', route: 'bridge' });
    assert.deepStrictEqual(inv.matchEntry({ command: 'node', args: ['C:\\Users\\dev\\.alfred-tools\\mcp-bridge.js', ...tail] }, catalog), { rowId: 'sentry', route: 'bridge' }, 'a Windows path');
    // a user's own Sentry setup stays the user's
    assert.strictEqual(inv.matchEntry({ command: 'npx', args: ['-y', 'mcp-remote@0.15.2', 'https://mcp.sentry.dev/mcp/acme'] }, catalog), null);
    assert.strictEqual(inv.matchEntry({ command: 'node', args: ['/w/.alfred/sentry-mcp.js'] }, catalog), null);
    assert.strictEqual(inv.matchEntry({ command: 'node', args: ['/w/my-bridge.js', 'https://mcp.sentry.dev/mcp/{X}'] }, catalog), null);
    assert.strictEqual(inv.matchEntry({ command: 'node', args: ['/w/mcp-bridge.js', 'https://example.com/mcp/{X}', 'K', 'Bearer', 'mcp-remote@0.16.0'] }, catalog), null, 'a bridge to another host');
    assert.deepStrictEqual(inv.matchEntry(URL_('https://mcp.sentry.dev/mcp'), catalog), { rowId: 'sentry', route: 'remote' });
    assert.strictEqual(inv.matchEntry(URL_('https://mcp.context7.com/mcp'), catalog)!.rowId, 'context7');
    assert.strictEqual(inv.matchEntry(URL_('https://gitlab.example.com/api/v4/mcp'), catalog)!.rowId, 'gitlab', 'a hosted URL is never the bridge route');
});

test('fingerprintKey gives a bridge fingerprint its own key', () => {
    assert.strictEqual(catalogLib.fingerprintKey({ bridge: 'mcp.sentry.dev/mcp/' }), 'bridge:mcp.sentry.dev/mcp/');
});

test('inv.cursor reads both Cursor files; entries hold only the names a list marks for Cursor, kept', () => {
    const w = world();
    try
    {
        const S = { command: 'uvx', args: ['--from', 'serena-agent@2.1.0', 'serena', 'start-mcp-server'] };
        writeJson(path.join(w.project, '.alfred-tools', 'mcps.json'), { version: 1, own: [], servers: [
            { name: 'serena', scope: 'project', row: 'serena', route: 'local', clients: ['claude', 'cursor'], entry: S, key: null },
            { name: 'memory', scope: 'project', row: 'memory', route: 'local', clients: ['claude'], entry: { command: 'uvx', args: ['mcp-memory-service'] }, key: null },
        ] });
        writeJson(path.join(w.project, '.cursor', 'mcp.json'), { mcpServers: { serena: S, memory: { command: 'x' }, mine: { command: 'node', args: ['mine.js'] } } });
        const inventory = build(w);
        const file = path.join(w.project, '.cursor', 'mcp.json');
        assert.deepStrictEqual([inventory.cursor!.project.file, inventory.cursor!.project.state, inventory.cursor!.project.names], [file, 'ok', ['serena', 'memory', 'mine']]);
        assert.deepStrictEqual(Object.keys(inventory.cursor!.project.entries), ['serena']);
        assert.deepStrictEqual((inventory.cursor!.project.entries as Record<string, ServerEntry> & { serena?: ServerEntry }).serena, maskCredentials(S, catalog.byId.get('serena')));
        assert.deepStrictEqual([inventory.cursor!.global.state, inventory.cursor!.global.names, inventory.cursor!.global.entries], ['absent', [], {}]);
        assert.strictEqual(inventory.cursor!.global.file, path.join(account.homeDir(w.env), '.cursor', 'mcp.json'));
    }
    finally { w.clean(); }
});

test('inventory matches the shared sign-in form to its row\'s remote route, and a hand-made mcp-remote entry to no row', () => {
    for (const [id, url] of [['gitlab', 'https://gitlab.com/api/v4/mcp'], ['atlassian', 'https://mcp.atlassian.com/v2/mcp'], ['sentry', 'https://mcp.sentry.dev/mcp']] as const)
        assert.deepStrictEqual(inv.matchEntry(signInFormOf(url, '/r', catalog, { platform: 'darwin' }), catalog), { rowId: id, route: 'remote' }, id);
    assert.strictEqual(inv.matchEntry({ command: 'npx', args: ['-y', 'mcp-remote@0.16.0', 'https://mcp.atlassian.com/v2/mcp'] }, catalog), null);
    assert.strictEqual(inv.matchEntry({ command: 'npx', args: ['-y', 'mcp-remote@0.16.0', 'https://mcp.example.com/mcp'], env: { MCP_REMOTE_CONFIG_DIR: '/r' } }, catalog), null);
});

test('inv.workspace is alfred-code\'s workspace as read, and no workspace without a record', () => {
    const w = world();
    try
    {
        assert.deepStrictEqual(build(w).workspace, { root: null, members: [], ancestors: [], notes: [] });
        writeJson(path.join(w.project, '.alfred', 'workspace.json'), { role: 'root', children: ['a'] });
        writeJson(path.join(w.project, 'a', '.alfred', 'workspace.json'), { parent: '..' });
        const inventory = build(w);
        assert.deepStrictEqual([inventory.workspace!.root, inventory.workspace!.members], [path.resolve(w.project), [path.join(path.resolve(w.project), 'a')]]);
    }
    finally { w.clean(); }
});

test('--json outside a folder tmpdir.mjs made is refused with exit 2 and writes nothing', () => {
    const w = world();
    const tmp = makeTempDir();
    try
    {
        const script = path.join(import.meta.dirname, '..', 'scripts', 'inventory.ts');
        const target = path.join(w.dir, 'inv.json');
        const refused = spawnSync(process.execPath, [script, '--project', w.project, '--json', target], { encoding: 'utf8', env: w.env });
        assert.strictEqual(refused.status, 2, refused.stderr);
        assert.match(refused.stderr, /^alfred-tools: --json/);
        assert.ok(!fs.existsSync(target));
        // a link planted at the file or its .tmp name is replaced, never written through
        const victim = path.join(w.dir, 'victim.txt');
        fs.writeFileSync(victim, 'untouched');
        fs.symlinkSync(victim, path.join(tmp, 'inv.json'));
        fs.symlinkSync(victim, path.join(tmp, 'inv.json.tmp'));
        const made = spawnSync(process.execPath, [script, '--project', w.project, '--json', path.join(tmp, 'inv.json')], { encoding: 'utf8', env: w.env });
        assert.strictEqual(made.status, 0, made.stderr);
        assert.strictEqual(fs.readFileSync(victim, 'utf8'), 'untouched');
        assert.ok(!fs.lstatSync(path.join(tmp, 'inv.json')).isSymbolicLink());
        // <tmp>/<link to outside>/../x.json is refused, not written through the link
        fs.mkdirSync(path.join(w.dir, 'sub'));
        fs.symlinkSync(path.join(w.dir, 'sub'), path.join(tmp, 'to-outside'));
        const through = spawnSync(process.execPath, [script, '--project', w.project, '--json', `${path.join(tmp, 'to-outside')}${path.sep}..${path.sep}x.json`], { encoding: 'utf8', env: w.env });
        // Windows removes `<link>\..` from the path text before the file system sees it (docs/sources.md, 'Windows - `..`
        // in a path'): the path names <tmp>\x.json, inside the checked folder, and it is written there
        assert.strictEqual(through.status, process.platform === 'win32' ? 0 : 2, through.stderr);
        assert.strictEqual(fs.existsSync(path.join(tmp, 'x.json')), process.platform === 'win32');
        assert.ok(!fs.existsSync(path.join(w.dir, 'x.json')));
    }
    finally { w.clean(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
