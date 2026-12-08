import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { load, fingerprintKey, CATALOG_DIR } from '../scripts/catalog/catalog.ts';
import { reservedFrom } from '../scripts/catalog/refresh-reserved.ts';
import * as bridge from '../scripts/copied/mcp-bridge.js';
import { FILES } from '../scripts/core/constants.ts';
import type { CatalogRoute } from '../scripts/catalog/types.ts';

const cat = load();
const ROOT = path.join(import.meta.dirname, '..');

const MCP_ROW = ['id', 'kind', 'group', 'label', 'summary', 'name', 'os', 'recommendedRoute', 'routes', 'dangerous'];
const OSES = ['darwin', 'linux', 'win32'];
const GROUPS = ['code', 'docs', 'browsers', 'machine'];
const PLACEHOLDER = /\{(root|name|host|value|version|minor|contextFile)\}/g;

test('the catalog has 15 rows and no plugin kind', () => {
    const ids = cat.tools.map((r) => r.id);
    assert.strictEqual(ids.length, 15);
    assert.strictEqual(new Set(ids).size, 15);
    assert.ok(cat.tools.every((t) => t.kind === 'mcp'));
    assert.deepStrictEqual([...ids].sort(), ['appium', 'atlassian', 'context7', 'github', 'gitlab', 'macos-control',
        'memory', 'playwright-chrome', 'playwright-firefox', 'playwright-msedge', 'playwright-webkit', 'sentry', 'serena', 'sonarqube', 'windows-control']);
    // the rule for a later row (spec D8)
    assert.match(JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'tools.json'), 'utf8')).note, /A plugin row is added only when it works in Claude Code and Cursor/);
});

test('every row has the fields its kind needs', () => {
    for (const row of cat.tools)
    {
        const need = row.kind === 'mcp' ? MCP_ROW : null;
        assert.ok(need, `${row.id}: kind ${row.kind}`);
        for (const key of need) assert.ok(key in row, `${row.id} lacks ${key}`);
        assert.ok(GROUPS.includes(row.group), `${row.id}: group ${row.group}`);
        assert.ok(row.os.length && row.os.every((o) => OSES.includes(o)), `${row.id}: os`);
    }
});

test('the four groups are the brief\'s and hold the rows the brief lists', () => {
    assert.deepStrictEqual(cat.groups.map((g) => g.id), GROUPS);
    const of = (g: string) => cat.tools.filter((r) => r.group === g).map((r) => r.id).sort();
    assert.deepStrictEqual(of('code'), ['memory', 'serena', 'sonarqube']);
    assert.deepStrictEqual(of('docs'), ['atlassian', 'context7', 'github', 'gitlab']);
    assert.deepStrictEqual(of('browsers'), ['playwright-chrome', 'playwright-firefox', 'playwright-msedge', 'playwright-webkit']);
    assert.deepStrictEqual(of('machine'), ['appium', 'macos-control', 'sentry', 'windows-control']);
});

test('every MCP route carries what its transport needs', () => {
    for (const row of cat.tools.filter((r) => r.kind === 'mcp'))
    {
        assert.ok(row.routes[row.recommendedRoute], `${row.id}: recommended route exists`);
        assert.match(row.name, new RegExp(cat.rules.nameRe), `${row.id}: default name`);
        for (const [routeId, route] of Object.entries(row.routes))
        {
            const at = `${row.id}/${routeId}`;
            assert.ok(['local', 'remote', 'bridge'].includes(routeId), at);
            assert.ok(!('projectScope' in route), `${at}: no projectScope - every route may sit at every scope`);
            assert.ok(Array.isArray(route.fingerprints) && route.fingerprints.length, `${at}: fingerprints`);
            assert.ok(Array.isArray(route.prereqs), `${at}: prereqs`);
            if (routeId === 'remote')
            {
                assert.strictEqual(route.type, 'http', at);
                assert.match(route.url!, /^https:\/\//, at);
                assert.ok(['oauth', 'token', 'optional-token'].includes(route.authMode!), `${at}: authMode`);
            }
            else if (routeId === 'bridge') assert.strictEqual(route.runtime, 'bridge', at);
            else
            {
                assert.ok(['uvx', 'npx', 'docker'].includes(route.runtime!), `${at}: runtime`);
                assert.ok(Array.isArray(route.run), `${at}: run`);
                if (route.runtime === 'uvx')
                {
                    assert.match(route.python!, /^3\.\d+$/, at);
                    assert.ok(route.package!.fromSpec!.includes('{version}'), at);
                }
                if (route.runtime === 'docker') assert.ok(route.image!.name && route.image!.tag, at);
                else
                {
                    const p = route.package!;
                    assert.ok(p.name && /^\d+\.\d+\.\d+$/.test(p.version) && /^\d{4}-\d\d-\d\dT23:59:59Z$/.test(p.cutoff), `${at}: pin and cut-off`);
                    assert.ok(['pypi', 'npm'].includes(p.registry), at);
                }
            }
        }
    }
});

test('every fingerprint is unique across the catalog', () => {
    const seen = new Map();
    for (const row of cat.tools)
    {
        const prints = row.kind === 'plugin' ? [`plugin:${row.plugin}@${row.marketplace!.name}`]
            : Object.values(row.routes).flatMap((r) => r.fingerprints.map(fingerprintKey));
        for (const key of prints)
        {
            assert.ok(!seen.has(key), `${key} is claimed by ${seen.get(key)} and ${row.id}`);
            seen.set(key, row.id);
        }
    }
    // the four Playwright engines share a package and differ by --browser
    assert.strictEqual([...seen.keys()].filter((k) => k.startsWith('pkg:@playwright/mcp')).length, 4);
});

test('every location root derives its paths from one root, in the row\'s locations map', () => {
    for (const row of cat.tools.filter((r) => r.locations))
    {
        const loc = row.locations!;
        assert.ok(['project', 'account'].includes(loc.defaultSide), row.id);
        assert.strictEqual(typeof loc.relative, 'boolean', `${row.id}: relative - proven by tests/probes/relative-root.js`);
        assert.ok(loc.alfred, `${row.id}: the alfred-code root it reads from original-mcps.json`);
        assert.ok(loc.derived.length >= 1 && loc.derived[0]!.sub !== undefined, row.id);
        for (const d of loc.derived) assert.ok(['arg', 'env'].includes(d.in) && d.key, row.id);
    }
    // the flags as measured (docs/sources.md 'Relative data folders - the probe'): serena, memory and the Playwright engine
    // passed from a root and a child; appium-mcp from a read of its pinned source (O3). A pin bump of any of these runs
    // the probe again before this list changes.
    assert.deepStrictEqual(cat.tools.filter((r) => r.locations).map((r) => [r.id, r.locations!.relative]), [
        ['serena', true], ['memory', true], ['playwright-chrome', true], ['playwright-msedge', true], ['playwright-firefox', true],
        ['playwright-webkit', true], ['appium', true]]);
    const loc = (id: string) => cat.byId.get(id)!.locations!.derived.map((d) => `${d.in}:${d.key}:${d.sub}`);
    assert.deepStrictEqual(loc('serena'), ['env:SERENA_HOME:']);
    assert.deepStrictEqual(loc('memory'), ['env:MCP_MEMORY_SQLITE_PATH:memory.db']);
    assert.deepStrictEqual(loc('playwright-chrome'), ['arg:--user-data-dir:', 'arg:--output-dir:output']);
    assert.deepStrictEqual(loc('appium'), ['env:SCREENSHOTS_DIR:screenshots', 'env:PAGE_SOURCES_DIR:page-sources']);
    assert.strictEqual(cat.byId.get('memory')!.locations!.defaultSide, 'project');
    // the old roots are the ones original-mcps.json holds, not a pattern
    assert.strictEqual(cat.byId.get('serena')!.locations!.alfred, '.alfred/serena/home');
    assert.strictEqual(cat.byId.get('playwright-webkit')!.locations!.alfred, '.alfred/webkit-control');
    assert.strictEqual(cat.byId.get('appium')!.locations!.alfred, '.alfred/mobile-control');
    assert.strictEqual(cat.byId.get('memory')!.locations!.alfred, '~/.alfred-memory');
});

test('each Playwright engine is its own row with --browser and --no-webmcp', () => {
    for (const engine of ['chrome', 'msedge', 'firefox', 'webkit'])
    {
        const route = cat.byId.get(`playwright-${engine}`)!.routes.local!;
        assert.deepStrictEqual(route.run, ['--browser', engine, '--no-webmcp']);
        assert.deepStrictEqual(route.optionalArgs!.executablePath, ['--executable-path', '{value}']);
    }
});

test('only placeholders the builder knows appear, and no file holds a secret', () => {
    const text = fs.readFileSync(path.join(CATALOG_DIR, 'tools.json'), 'utf8');
    for (const m of text.matchAll(/(?<!\$)\{[a-zA-Z]+\}/g)) assert.ok(/^\{(root|name|host|value|version|minor|contextFile)\}$/.test(m[0]), `placeholder ${m[0]}`);
    // every ${VAR} is a bare reference
    for (const m of text.matchAll(/\$\{([^}]*)\}/g)) assert.match(m[1]!, /^[A-Z][A-Z0-9_]*$/, `\${${m[1]}}`);
    // known token shapes
    for (const file of fs.readdirSync(CATALOG_DIR))
    {
        const body = fs.readFileSync(path.join(CATALOG_DIR, file), 'utf8');
        assert.doesNotMatch(body, /(ghp_|github_pat_|glpat-|sntrys_|sk-ant-|xox[bp]-)[A-Za-z0-9_]{8,}/, file);
    }
    assert.ok(PLACEHOLDER);
});

test('os-restricted rows are the desktop servers', () => {
    assert.deepStrictEqual(cat.byId.get('macos-control')!.os, ['darwin']);
    assert.deepStrictEqual(cat.byId.get('windows-control')!.os, ['win32']);
    assert.strictEqual(cat.tools.filter((r) => r.os.length < 3).length, 2);
});

test('code-running tools are named per row', () => {
    const danger = (id: string) => cat.byId.get(id)!.dangerous.map((d) => d.tool);
    assert.deepStrictEqual(danger('playwright-chrome'), ['browser_run_code_unsafe']);
    assert.deepStrictEqual(danger('windows-control'), ['App']);
    assert.deepStrictEqual(danger('macos-control'), ['Shell']);
});

test('retired-plugin names the three plugins the catalog dropped and this plugin\'s former id, and no row', () => {
    const r = cat.fixes.find((f) => f.id === 'retired-plugin')!;
    assert.deepStrictEqual(r.ids, ['typescript-lsp@claude-plugins-official', 'csharp-lsp@claude-plugins-official', 'claude-hud@claude-hud', 'preferred-tools@envoydev']);
    assert.deepStrictEqual([r.kind, r.upgrade, r.tool], ['machine', '0.5.0', []]);
});

test('lsp-binary is a machine row with the recorded installs and no upgrade step', () => {
    const r = cat.fixes.find((f) => f.id === 'lsp-binary')!;
    assert.deepStrictEqual([r.kind, r.tool, r.os, r.detect, r.fix, r.upgrade], ['machine', [], ['darwin', 'linux', 'win32'], 'lspBinaryDetect', 'lspBinaryFix', undefined]);
    assert.deepStrictEqual(r.installs, { 'typescript-language-server': 'npm install -g typescript-language-server typescript@6', 'csharp-ls': 'dotnet tool install --global csharp-ls' });
});

test('no catalog default name is in the reserved set, and the shipped set is the alfred-code one', (t) => {
    assert.ok(cat.reserved.size >= 17);
    for (const row of cat.tools.filter((r) => r.kind === 'mcp'))
        assert.ok(!cat.reserved.has(row.name), `${row.name} is reserved`);
    assert.ok(cat.reserved.has('browser') && cat.reserved.has('alfred-navigation') && cat.reserved.has('chrome-control'));
    // original names alfred-code exempts stay out
    for (const n of ['serena', 'memory', 'context7', 'appium-mcp', 'windows-desktop', 'macos-desktop', 'playwright-chrome']) assert.ok(!cat.reserved.has(n), n);
    // the 2.0.0 retires stay out (their retire fires only on an update from before 2.0.0)
    for (const n of ['sentry', 'context7-local', 'angular-cli', 'chrome-devtools']) assert.ok(!cat.reserved.has(n), n);
    const alfred = path.join(ROOT, '..', 'alfred-code');
    if (!fs.existsSync(path.join(alfred, 'meta', 'retired-plugins.json'))) return t.skip('no alfred-code checkout beside this repo');
    assert.deepStrictEqual([...cat.reserved].sort(), reservedFrom(alfred));
});

test('every fix row has the fields the brief names and points at an existing row and a distinct id', () => {
    const FIX = ['id', 'tool', 'os', 'symptom', 'detect', 'fix', 'verifiedOn', 'source'];
    assert.strictEqual(new Set(cat.fixes.map((f) => f.id)).size, cat.fixes.length);
    assert.deepStrictEqual(cat.fixes.map((f) => f.id), ['root-move', 'root-repoint', 'serena-windows-home', 'serena-windows-ts-shim', 'uvx-python', 'windows-arm-python',
        'windows-npx-cmd', 'playwright-webmcp', 'appium-sdk-env', 'serena-telemetry', 'token-sync', 'context7-key-env', 'sentry-auth-env', 'context7-always-load', 'key-to-launcher', 'serena-context', 'serena-base-modes', 'serena-project-folder', 'list-import', 'retired-plugin', 'lsp-binary', 'retired-server', 'read-guard', 'start-timeout', 'client-drift', 'cursor-file', 'windows-mcp-one-per-desktop', 'data-folder-ignore', 'npx-cache-entry',
        'key-to-helper', 'helper-foreign', 'helper-foreign-file', 'helper-missing', 'helper-stale', 'root-ignore', 'project-relative-path', 'mcp-order', 'helper-child-folder', 'macos-config']);
    for (const f of cat.fixes)
    {
        for (const k of FIX as (keyof typeof f)[]) assert.ok(f[k] !== undefined && f[k] !== '', `${f.id} lacks ${k}`);
        for (const t of f.tool) assert.ok(cat.byId.has(t), `${f.id}: unknown row ${t}`);
        assert.ok(f.os.every((o) => OSES.includes(o)), f.id);
    }
    for (const id of ['key-to-helper', 'helper-missing', 'helper-stale', 'root-ignore'])
    {
        const tools = cat.fixes.find((f) => f.id === id)!.tool;
        for (const t of ['gitlab', 'atlassian']) assert.ok(tools.includes(t), `${id} lists ${t}`);
    }
});

// A secret guard reads a string under a key named like a credential as a key, so the catalog holds none: its mode
// fields are `authMode` and `keyless`, and a credential-named field holds only a ${VAR}, a variable's name or a flag.
// Then no guard treats the catalog as a key file, whatever words it knows. The one subtree skipped is `envSince`: its
// keys are env names (SENTRY_AUTH_TOKEN) and its values are release numbers, never a key.
test('no catalog field named like a credential holds a plain string', () => {
    const CREDENTIAL = /(?:auth|token|key|secret|passw(?:or)?d|pwd|credentials?)$/i;
    const NOT_A_VALUE = [/^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/, /^[A-Z][A-Z0-9_]*$/, /^--[a-z0-9-]+$/];
    const bad: string[] = [];
    const walk = (v: unknown, at: string): void =>
    {
        if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${at}[${i}]`));
        if (!v || typeof v !== 'object') return undefined;
        for (const [k, x] of Object.entries(v))
        {
            if (k === 'envSince') continue;
            if (typeof x === 'string' && CREDENTIAL.test(k) && !NOT_A_VALUE.some((re) => re.test(x))) bad.push(`${at}.${k}`);
            walk(x, `${at}.${k}`);
        }
        return undefined;
    };
    walk(cat, 'catalog');
    assert.deepStrictEqual(bad, []);
});

test('hosted keyed routes carry a helper block and no Authorization header', () => {
    const want: Record<string, string[]> = { context7: ['CONTEXT7_API_KEY', 'Bearer', 'optional-token'], github: ['GITHUB_PERSONAL_ACCESS_TOKEN', 'Bearer', 'token'], sentry: ['SENTRY_ACCESS_TOKEN', 'Sentry-Bearer', 'optional-token'],
        gitlab: ['GITLAB_TOKEN', 'Bearer', 'optional-token'], atlassian: ['ATLASSIAN_API_TOKEN', 'Basic', 'optional-token'], sonarqube: ['SONARQUBE_TOKEN', 'Bearer', 'token'] };
    for (const row of cat.tools.filter((r) => r.kind === 'mcp' && r.routes.remote))
    {
        const r = row.routes.remote as CatalogRoute & { headers?: Record<string, string> };
        assert.ok(!r.headers || !Object.keys(r.headers).some((h) => h.toLowerCase() === 'authorization'), `${row.id}: no Authorization header`);
        assert.ok(!JSON.stringify(r).includes('${'), `${row.id}: no \${VAR} in a hosted route`);
        assert.ok(!('tokenVar' in r), `${row.id}: a hosted route names its key through helper.var`);
        if (want[row.id])
        {
            assert.deepStrictEqual([r.helper!.var, r.helper!.scheme, r.authMode], want[row.id], row.id);
            assert.match(r.helper!.var, /^[A-Za-z_][A-Za-z0-9_]*$/);
            assert.match(r.helper!.scheme, /^[!-~]+$/);
        }
        else assert.strictEqual(r.helper, undefined, `${row.id}: OAuth only`);
    }
});

test('the order lists every MCP row once and nothing else', () => {
    const mcp = cat.tools.filter((r) => r.kind === 'mcp').map((r) => r.id).sort();
    assert.deepStrictEqual([...cat.order].sort(), mcp);
    assert.deepStrictEqual(cat.order, ['atlassian', 'github', 'gitlab', 'context7', 'sentry', 'sonarqube', 'memory', 'serena',
        'windows-control', 'macos-control', 'appium', 'playwright-chrome', 'playwright-msedge', 'playwright-firefox', 'playwright-webkit']);
});

test('gitlab and atlassian take a key through the helper, with OAuth as the keyless way', () => {
    const want: Record<string, [string, string]> = { gitlab: ['GITLAB_TOKEN', 'Bearer'], atlassian: ['ATLASSIAN_API_TOKEN', 'Basic'] };
    for (const [id, [v, scheme]] of Object.entries(want))
    {
        const r = cat.byId.get(id)!.routes.remote!;
        assert.strictEqual(r.helper!.var, v, id);
        assert.strictEqual(r.helper!.scheme, scheme, id);
        assert.strictEqual(r.keyless, 'oauth', id);
        assert.strictEqual(r.authMode, 'optional-token', id);
        assert.ok(typeof r.helper!.hint === 'string' && r.helper!.hint.length > 0, `${id}: hint`);
    }
});

test('memory keeps its data in the root of its scope', () => assert.strictEqual(cat.byId.get('memory')!.locations!.defaultSide, 'project'));

test('a bridge route: template names equal urlVars, a key helper, a pinned mcp-remote and a bridge fingerprint', () => {
    const routes = cat.tools.filter((r) => r.kind === 'mcp').flatMap((r) => Object.entries(r.routes).filter(([, x]) => x.runtime === 'bridge').map(([id, x]) => [`${r.id}/${id}`, x] as [string, CatalogRoute]));
    assert.deepStrictEqual(routes.map(([at]) => at), ['sentry/bridge']);
    for (const [at, route] of routes)
    {
        const names = bridge.templateNames(route.url);
        assert.ok(names, `${at}: a template the bridge reads`);
        assert.deepStrictEqual(names.map((n) => n.name), route.urlVars!.map((v) => v.var), `${at}: urlVars in the template's order`);
        assert.ok(route.urlVars!.every((v) => typeof v.label === 'string' && v.label), `${at}: each URL name has a label`);
        assert.strictEqual(route.authMode, 'token', at);
        assert.ok(route.helper!.var && route.helper!.scheme, `${at}: helper`);
        assert.strictEqual(route.package!.name, 'mcp-remote', at);
        assert.match(route.package!.version, /^\d+\.\d+\.\d+$/, at);
        assert.match(route.package!.cutoff, /^\d{4}-\d{2}-\d{2}T23:59:59Z$/, at);
        assert.deepStrictEqual(route.prereqs, ['npx'], at);
        assert.ok(route.fingerprints.every((fp) => typeof fp.bridge === 'string' && fp.bridge.endsWith('/')), `${at}: bridge fingerprints`);
    }
    const sentry = cat.tools.find((r) => r.id === 'sentry')!;
    assert.strictEqual(sentry.recommendedRoute, 'remote', 'the bridge is a third choice, never the recommended one');
});

test('sonarqube is a hosted token row with two region fingerprints', () => {
    const row = cat.byId.get('sonarqube')!;
    assert.deepStrictEqual([row.group, row.os, row.recommendedRoute, Object.keys(row.routes), row.dangerous], ['code', OSES, 'remote', ['remote'], []]);
    assert.deepStrictEqual(row.params, [{ id: 'host', label: 'SonarQube Cloud region', default: 'api.sonarcloud.io',
        choices: [{ value: 'api.sonarcloud.io', label: 'SonarQube Cloud' }, { value: 'api.sonarqube.us', label: 'SonarQube Cloud US' }] }]);
    const route = row.routes.remote!;
    assert.deepStrictEqual([route.type, route.url, route.authMode, route.prereqs], ['http', 'https://{host}/mcp', 'token', []]);
    assert.deepStrictEqual(route.fingerprints, [{ host: 'api.sonarcloud.io', pathPrefix: '/mcp' }, { host: 'api.sonarqube.us', pathPrefix: '/mcp' }]);
    assert.deepStrictEqual(route.helper, { var: 'SONARQUBE_TOKEN', scheme: 'Bearer', hint: 'a SonarQube Cloud user token (My Account, Security)',
        headers: [{ header: 'SONARQUBE_ORG', var: 'SONARQUBE_ORG', label: 'organization key' }] });
    assert.deepStrictEqual(route.settings, [{ header: 'SONARQUBE_READ_ONLY', label: 'read-only tools', values: ['true'], default: 'true' },
        { header: 'SONARQUBE_TOOLSETS', label: 'toolsets', values: ['analysis', 'coverage', 'dependency-risks', 'duplications', 'issues', 'measures', 'projects', 'quality-gates', 'rules', 'security-hotspots'] }]);
    const NOT_FOR_IT = ['windows-npx-cmd', 'npx-cache-entry', 'token-sync', 'sentry-auth-env', 'key-to-launcher', 'start-timeout'];
    for (const f of cat.fixes) assert.strictEqual(f.tool.includes('sonarqube'), f.tool.includes('sentry') && !NOT_FOR_IT.includes(f.id), f.id);
});

test('the optional catalog fields keep their shapes: choices, helper headers and route settings', () => {
    const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
    for (const row of cat.tools)
    {
        for (const param of row.params || [])
        {
            if (!param.choices) continue;
            assert.ok(param.choices.length >= 2 && param.choices.length <= 4, `${row.id}: 2-4 choices`);
            for (const choice of param.choices) assert.ok(choice.value && choice.label, `${row.id}: a choice has a value and a label`);
            assert.strictEqual(param.choices[0]!.value, param.default, `${row.id}: the default choice is first`);
        }
        for (const [routeId, route] of Object.entries(row.routes))
        {
            const at = `${row.id}/${routeId}`;
            for (const header of route.helper?.headers || [])
            {
                assert.match(header.header, /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/, `${at}: a header name`);
                assert.match(header.var, NAME, `${at}: a name .mcps-secrets can hold`);
                assert.ok(header.label, `${at}: a label`);
            }
            for (const setting of route.settings || [])
            {
                assert.ok(route.type === 'http' && route.helper, `${at}: settings belong to a hosted route with a helper`);
                assert.match(setting.header, NAME, `${at}: a setting header`);
                assert.ok(setting.label, `${at}: a label`);
                if (setting.values) assert.ok(setting.values.length && new Set(setting.values).size === setting.values.length, `${at}: distinct values`);
                if (setting.default !== undefined) assert.ok(!setting.values || setting.values.includes(setting.default), `${at}: the default is one of the values`);
            }
        }
    }
});

test('macos-control names its exclude file as the roots do (spec D4)', () => {
    assert.deepStrictEqual(cat.byId.get('macos-control')!.routes['local']!.excludeFile, { file: FILES.macosExclude, flag: '--config', tools: ['Shell'] });
});
