// Servers already set up (spec D6, F4): a matching registration, a plugin's server and a claude.ai connector. One the user
// leaves on its own is listed in its family root's mcps.json `own`; a managed one is not.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { present, world, writeJson, readMcpsList } from './helpers.ts';
import { load } from '../scripts/catalog/catalog.ts';
import * as existing from '../scripts/inventory/existing.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import * as cli from '../scripts/core/claude-cli.ts';
import { FILES, helperSource } from '../scripts/roots/roots.ts';
import { seed } from './fix-helpers.ts';
import type { Inventory, InvRegistration } from '../scripts/inventory/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
const catalog = load();

const GH = { type: 'http', url: 'https://api.githubcopilot.com/mcp/' };
const C7 = { type: 'http', url: 'https://mcp.context7.com/mcp' };
const HOME = '/Users/me';
const ctx = { home: HOME, exists: () => false };
const invOf = (extra: Partial<Inventory> = {}): Inventory => ({
    version: 1, project: '/work/shop', os: 'darwin', arch: 'arm64', cli: null, unreadable: [], registrations: [], plugins: [], pluginServers: [],
    marketplaces: [], alfredCodeEnabled: false, sources: {}, lists: { project: null, global: null }, roots: { map: { version: 1, global: null, projects: {} } }, ...extra,
});
const regOf = (name: string, scope: string, entry: ServerEntry, rowId: string | null, route: string | null, extra: Partial<InvRegistration> = {}): InvRegistration => ({ name, scope, entry, rowId, route, own: !rowId, alfredRetired: false, choice: null, ...extra });

test('connector names match a hosted row by prefix', () => {
    assert.deepStrictEqual(existing.HOSTED_ROWS, ['context7', 'github', 'gitlab', 'atlassian', 'sentry']);
    assert.deepStrictEqual(['Atlassian', 'Atlassian_Rovo', 'GitHub', 'Sentry', 'Context7', 'GitLab'].map(existing.matchConnector), ['atlassian', 'atlassian', 'github', 'sentry', 'context7', 'gitlab']);
    assert.deepStrictEqual(['Notion', 'Memory', '', 'Serena', 'My-GitHub'].map(existing.matchConnector), [null, null, null, null, null]);
    assert.deepStrictEqual(existing.parseConnectors(',Atlassian,,Atlassian ,'), ['Atlassian']);
    assert.deepStrictEqual([existing.parseConnectors(''), existing.parseConnectors(null)], [[], []]);
});

test("a plugin's servers are read from its .mcp.json and its manifest", () => {
    const w = world();
    try
    {
        const a = path.join(w.dir, 'cache', 'a');
        writeJson(path.join(a, '.mcp.json'), { mcpServers: { docs: C7 } });
        writeJson(path.join(a, '.claude-plugin', 'plugin.json'), { name: 'a', mcpServers: { gh: GH } });
        assert.deepStrictEqual(existing.pluginServers(a), [{ server: 'docs', entry: C7 }, { server: 'gh', entry: GH }]);
        // a map at the top of .mcp.json, and a manifest path to a file
        const b = path.join(w.dir, 'cache', 'b');
        const MEM = { command: 'uvx', args: ['--from', 'mcp-memory-service', 'memory', 'server'] };
        writeJson(path.join(b, '.mcp.json'), { sentry: { type: 'http', url: 'https://mcp.sentry.dev/mcp' } });
        writeJson(path.join(b, 'servers.json'), { mcpServers: { mem: MEM } });
        writeJson(path.join(b, '.claude-plugin', 'plugin.json'), { name: 'b', mcpServers: './servers.json' });
        assert.deepStrictEqual(existing.pluginServers(b).map((s) => s.server), ['sentry', 'mem']);
        // a broken file, a path above the root, nothing there: nothing read, nothing thrown
        const c = path.join(w.dir, 'cache', 'c');
        fs.mkdirSync(path.join(c, '.claude-plugin'), { recursive: true });
        fs.writeFileSync(path.join(c, '.mcp.json'), '{oops');
        writeJson(path.join(c, '.claude-plugin', 'plugin.json'), { name: 'c', mcpServers: '../b/servers.json' });
        assert.deepStrictEqual(existing.pluginServers(c), []);
        assert.deepStrictEqual([existing.pluginServers(path.join(w.dir, 'none')), existing.pluginServers(null)], [[], []]);
    }
    finally { w.clean(); }
});

test("a plugin's server declared later replaces one of its name, and an inline map in a manifest array is read, as Claude Code loads them", () => {
    const w = world();
    try
    {
        const a = path.join(w.dir, 'cache', 'a');
        writeJson(path.join(a, '.mcp.json'), { mcpServers: { docs: C7 } });
        writeJson(path.join(a, '.claude-plugin', 'plugin.json'), { name: 'a', mcpServers: { docs: GH } });
        assert.deepStrictEqual(existing.pluginServers(a), [{ server: 'docs', entry: GH }]);
        const b = path.join(w.dir, 'cache', 'b');
        writeJson(path.join(b, 'servers.json'), { mcpServers: { docs: C7 } });
        writeJson(path.join(b, '.claude-plugin', 'plugin.json'), { name: 'b', mcpServers: [{ gh: GH }, './servers.json'] });
        assert.deepStrictEqual(existing.pluginServers(b), [{ server: 'gh', entry: GH }, { server: 'docs', entry: C7 }]);
    }
    finally { w.clean(); }
});

test("a matching registration, a plugin's server and a connector are each one item, with its family and fingerprint", () => {
    const i = invOf({
        registrations: [regOf('github', 'user', { ...GH, headers: { Authorization: 'Bearer ${GH}' } }, 'github', 'remote'), regOf('mine', 'local', { command: 'my' }, null, null)],
        pluginServers: [{ plugin: 'docs@m', server: 'c7', entry: C7, rowId: 'context7', route: 'remote', choice: null }, { plugin: 'docs@m', server: 'x', entry: { command: 'x' }, rowId: null, route: null, choice: null }],
    });
    const items = existing.items(i, ['Atlassian', 'Notion'], catalog, ctx);
    assert.deepStrictEqual(items.map((x) => [x.key, x.kind, x.rowId, x.family, x.fingerprint, x.choice]), [
        ['mcp:github~user', 'mcp', 'github', 'global', 'url:api.githubcopilot.com/mcp', null],
        ['plugin-mcp:docs@m/c7', 'plugin', 'context7', 'project', 'url:mcp.context7.com/mcp', null],
        ['connector:Atlassian', 'connector', 'atlassian', 'global', null, null],
    ]);
    assert.ok(!('questions' in existing), 'install asks nothing about servers already set up (spec F4)');
});

test('a registration whose helper points into a root is not asked about', () => {
    const helper = regOf('github', 'local', { ...GH, headersHelper: 'node /work/shop/keys/mcp-headers.js GITHUB_PERSONAL_ACCESS_TOKEN Bearer' }, 'github', 'remote');
    const data = regOf('memory', 'user', { command: 'uvx', args: ['--from', 'mcp-memory-service', 'memory', 'server'], env: { MCP_MEMORY_SQLITE_PATH: `${HOME}/.alfred-tools/memory/memory.db` } }, 'memory', 'local');
    const elsewhere = regOf('serena', 'user', { command: 'uvx', args: ['--from', 'serena-agent@2.1.0', 'serena', 'start-mcp-server'], env: { SERENA_HOME: `${HOME}/.serena` } }, 'serena', 'local');
    const retired = regOf('chrome-control', 'local', { command: 'npx', args: ['-y', '@playwright/mcp@0.0.83'] }, 'playwright-chrome', 'local', { alfredRetired: true });
    const inherited = regOf('c7', 'inherited', C7, 'context7', 'remote');
    assert.deepStrictEqual(existing.items(invOf({ registrations: [helper, data, elsewhere, retired, inherited] }), [], catalog, ctx).map((x) => x.key), ['mcp:serena~user']);
});

test("a helper file of the user's own - no alfred-tools number line, or not this plugin's arguments - is asked about", () => {
    const w = world();
    try
    {
        const own = path.join(w.dir, 'shop', '.alfred', 'mcp-headers.js');
        fs.mkdirSync(path.dirname(own), { recursive: true });
        fs.writeFileSync(own, "#!/usr/bin/env node\nconsole.log(JSON.stringify({ Authorization: 'Bearer ' + process.env.GH }));\n");
        const real = { home: HOME };
        const hand = regOf('github', 'local', { ...GH, headersHelper: `node ${own} github` }, 'github', 'remote');
        assert.deepStrictEqual(existing.items(invOf({ registrations: [hand] }), [], catalog, real).map((x) => x.key), ['mcp:github~local'], 'a hand-made file in place');
        const shape = regOf('github', 'local', { ...GH, headersHelper: 'node /work/shop/.alfred/mcp-headers.js github' }, 'github', 'remote');
        assert.deepStrictEqual(existing.items(invOf({ registrations: [shape] }), [], catalog, ctx).map((x) => x.key), ['mcp:github~local'], "no file, and not this plugin's <NAME> <SCHEME>");
        fs.writeFileSync(own, helperSource());
        const ours = regOf('github', 'local', { ...GH, headersHelper: `node ${own} GITHUB_PERSONAL_ACCESS_TOKEN Bearer` }, 'github', 'remote');
        assert.deepStrictEqual(existing.items(invOf({ registrations: [ours] }), [], catalog, real), [], "this plugin's helper in place: not asked");
    }
    finally { w.clean(); }
});

test('own round-trips: a server left on its own is listed in its family root\'s own, a managed one is not', () => {
    const w = world();
    try
    {
        const data = path.join(w.dir, 'data');
        seed(w, 'github', 'user', GH);
        seed(w, 'c7', 'local', C7);
        let inv = inventory.buildInventory({ project: w.project, env: w.env, data });
        assert.deepStrictEqual(existing.items(inv, ['Atlassian'], catalog, { home: w.home }).map((x) => x.key), ['mcp:c7~local', 'mcp:github~user', 'connector:Atlassian']);
        const p = plan(inv, { existing: { 'mcp:github~user': 'own', 'mcp:c7~local': 'manage', 'connector:Atlassian': 'own' } }, { home: w.home, env: w.env, connectors: ['Atlassian'] });
        assert.deepStrictEqual(p.errors, []);
        const proot = path.join(w.project, '.alfred-tools');
        const groot = path.join(w.home, '.alfred-tools');
        assert.deepStrictEqual(p.steps.map((s) => [s.op, 'file' in s ? s.file : 'path' in s ? s.path : 'root' in s ? s.root : undefined]), [
            ['root-ignore', groot], ['list-write', path.join(groot, 'mcps.json')], ['record-root', groot],
        ]);
        const r = apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {}, data });
        assert.strictEqual(r.failed, null);
        assert.ok(!fs.existsSync(path.join(proot, 'mcps.json')), 'a managed server the plan did not write is not listed');
        assert.deepStrictEqual(readMcpsList(path.join(groot, 'mcps.json')), { version: 1, servers: [], own: [{ name: 'github', scope: 'user', fingerprint: 'url:api.githubcopilot.com/mcp', choice: 'own' }, { connector: 'Atlassian', choice: 'own' }] });
        inv = inventory.buildInventory({ project: w.project, env: w.env, data });
        assert.deepStrictEqual(inv.registrations.map((x) => [x.name, x.choice]), [['c7', null], ['github', 'own']]);
        // the same plan again: nothing to write
        const again = plan(inv, {}, { home: w.home, env: w.env, connectors: ['Atlassian'] });
        assert.deepStrictEqual(again.steps.filter((s) => s.op === 'list-write'), []);
        // handing github back removes its entry; the connector's stays
        const back = plan(inv, { existing: { 'mcp:github~user': 'manage' } }, { home: w.home, env: w.env, connectors: ['Atlassian'] });
        assert.strictEqual(apply(back, { env: w.env, tmp: path.join(w.dir, 'tmp2'), log: () => {}, data }).failed, null);
        assert.deepStrictEqual(readMcpsList(path.join(groot, 'mcps.json')).own, [{ connector: 'Atlassian', choice: 'own' }]);
        // a launch that changed since is no longer on its own
        assert.strictEqual(cli.runClaude(['mcp', 'remove', 'github', '-s', 'user'], { cwd: w.project, env: w.env }).status, 0);
        seed(w, 'github', 'user', { command: 'docker', args: ['run', '-i', '--rm', 'ghcr.io/github/github-mcp-server'] });
        inv = inventory.buildInventory({ project: w.project, env: w.env, data });
        assert.strictEqual(present(inv.registrations.find((x) => x.name === 'github'), 'github').choice, null);
    }
    finally { w.clean(); }
});

test('a 0.4.x record in a named root no registration points into is found through the roots map, beside the list it becomes', () => {
    const w = world();
    try
    {
        const data = path.join(w.dir, 'data');
        const named = path.join(w.home, 'my-keys');
        writeJson(path.join(named, FILES.record), { version: 1, servers: [{ name: 'github', scope: 'user', fingerprint: 'url:api.githubcopilot.com/mcp', choice: 'own' }] });
        seed(w, 'github', 'user', GH);
        assert.strictEqual(inventory.buildInventory({ project: w.project, env: w.env, data }).registrations[0]?.choice, null, 'no map: not found');
        writeJson(path.join(data, 'roots.json'), { version: 1, global: named, projects: {} });
        const inv = inventory.buildInventory({ project: w.project, env: w.env, data });
        assert.strictEqual(inv.registrations[0]?.choice, 'own');
        const global = present(inv.lists?.global, 'the global list');
        assert.deepStrictEqual([global.file, global.old], [path.join(named, 'mcps.json'), path.join(named, FILES.record)]);
    }
    finally { w.clean(); }
});
