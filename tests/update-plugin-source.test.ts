// A plugin whose marketplace entry is a GitHub source with no version: the check reads the version from the source's own
// .claude-plugin/plugin.json, at the entry's sha, else its ref, else the default branch (HEAD).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { world, writeJson } from './helpers.ts';
import { run, fakeRegistry } from './update-helpers.ts';
import { pluginVersionOf } from '../scripts/catalog/registry.ts';
import type { World } from './types.ts';

type Source = { source: 'github'; repo: string; ref?: string; sha?: string };

// a marketplace clone whose one entry is `source`, and that plugin installed at user scope at `installed`
function githubPlugin(w: World, source: Source, installed: string): void
{
    const clone = path.join(w.dir, 'clones', 'gh');
    writeJson(path.join(clone, '.claude-plugin', 'marketplace.json'), { name: 'gh', owner: { name: 'o' }, plugins: [{ name: 'remote-one', source }] });
    writeJson(path.join(w.dir, 'state', 'plugins.json'), {
        marketplaces: [{ name: 'gh', repo: 'x/gh', installLocation: clone }],
        installed: [{ id: 'remote-one@gh', version: installed, scope: 'user', enabled: true, installPath: path.join(w.dir, 'cache', 'remote-one@gh') }],
    });
}

test('a GitHub-sourced plugin behind its source manifest is offered, and All of them updates it', async () =>
{
    const w = world();
    try
    {
        githubPlugin(w, { source: 'github', repo: 'acme/remote-one', ref: 'main' }, '1.0.0');
        const registry = fakeRegistry({}, { 'acme/remote-one@main': '1.2.0' });
        const env = { ...w.env, FAKE_CLAUDE_VERSIONS: JSON.stringify({ 'remote-one@gh': '1.2.0' }) };
        const check = await run(w, ['--check', '--no-refresh'], { env, registry });
        assert.match(check.text, /Other plugins:\n\s+remote-one@gh \(user\)\s+1\.0\.0 -> 1\.2\.0/);
        assert.doesNotMatch(check.text, /lists no version/);
        const applied = await run(w, ['--apply', 'all', '--no-refresh'], { env, registry });
        assert.strictEqual(applied.code, 0, applied.text);
        assert.match(applied.text, /ok\s+remote-one@gh \(user\): 1\.0\.0 -> 1\.2\.0/);
    }
    finally { w.clean(); }
});

test('a GitHub source at its manifest version is current; a sha is read before the ref, and no ref reads HEAD', async () =>
{
    const w = world();
    try
    {
        githubPlugin(w, { source: 'github', repo: 'acme/remote-one', ref: 'main', sha: 'a'.repeat(40) }, '1.2.0');
        const pinned = await run(w, ['--check', '--no-refresh'], { registry: fakeRegistry({}, { [`acme/remote-one@${'a'.repeat(40)}`]: '1.2.0', 'acme/remote-one@main': '9.0.0' }) });
        assert.match(pinned.text, /everything current/);
        fs.rmSync(path.join(w.dir, 'clones'), { recursive: true });
        githubPlugin(w, { source: 'github', repo: 'acme/remote-one' }, '1.0.0');
        const head = await run(w, ['--check', '--no-refresh'], { registry: fakeRegistry({}, { 'acme/remote-one@HEAD': '1.1.0' }) });
        assert.match(head.text, /remote-one@gh \(user\)\s+1\.0\.0 -> 1\.1\.0/);
    }
    finally { w.clean(); }
});

test('a GitHub source whose manifest cannot be read stays unchecked, with a note naming the source', async () =>
{
    const w = world();
    try
    {
        githubPlugin(w, { source: 'github', repo: 'acme/remote-one', ref: 'main' }, '1.0.0');
        const check = await run(w, ['--check', '--no-refresh'], { registry: fakeRegistry({}) });
        assert.match(check.text, /lists no version.*\n\s+remote-one@gh \(user\)\s+1\.0\.0/);
        assert.match(check.text, /remote-one@gh \(user\): acme\/remote-one@main's \.claude-plugin\/plugin\.json could not be read \(.*HTTP 404\)/);
    }
    finally { w.clean(); }
});

test('pluginVersionOf reads <base>/<repo>/<ref>/.claude-plugin/plugin.json as text, and refuses a repo or ref of another shape', async () =>
{
    const asked: string[] = [];
    const answer = (status: number, body: string) => async (url: string) => { asked.push(url); return { ok: status === 200, status, text: async () => body }; };
    const env = { ALFRED_TOOLS_GITHUB_RAW_URL: 'https://raw.example/' };
    assert.strictEqual(await pluginVersionOf('acme/remote-one', 'main', { env, fetchFn: answer(200, '{ "name": "remote-one", "version": "2.3.4" }') }), '2.3.4');
    assert.deepStrictEqual(asked, ['https://raw.example/acme/remote-one/main/.claude-plugin/plugin.json']);
    await assert.rejects(pluginVersionOf('acme/remote-one', 'main', { env, fetchFn: answer(404, '') }), /answered HTTP 404/);
    await assert.rejects(pluginVersionOf('acme/remote-one', 'main', { env, fetchFn: answer(200, '{ "name": "remote-one" }') }), /names no version/);
    await assert.rejects(pluginVersionOf('acme/remote-one', 'main', { env, fetchFn: answer(200, '<html>') }), /is not JSON/);
    for (const [repo, ref] of [['acme', 'main'], ['acme/remote-one/x', 'main'], ['../..', 'main'], ['acme/..', 'main'], ['acme/remote-one', '../../etc'], ['acme/remote-one', 'a b']] as const)
        await assert.rejects(pluginVersionOf(repo, ref, { env, fetchFn: answer(200, '{}') }), /is not a GitHub repo and ref/);
    assert.strictEqual(asked.length, 4, 'a refused repo or ref is never asked for');
});
