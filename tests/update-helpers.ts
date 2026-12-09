// The builders tests/update.test.ts shares with the flat update test files: a fake registry, a machine with no runtimes, the command runner, the 0.5.0 list helpers and the plugin record that names alfred-tools installed.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as update from '../scripts/update/command.ts';
import * as inventory from '../scripts/inventory/inventory.ts';
import * as cli from '../scripts/core/claude-cli.ts';
import { plan } from '../scripts/plan/plan.ts';
import { apply } from '../scripts/apply/run.ts';
import { writeJson, present, readMcpsList, listedOf } from './helpers.ts';
import { noMachine } from './fix-helpers.ts';
import type { Catalog, Release } from '../scripts/catalog/types.ts';
import type { ServerEntry } from '../scripts/core/types.ts';
import type { World } from './types.ts';

type MainOpts = NonNullable<Parameters<typeof update.runUpdateCommand>[1]>;

const DAY = 86400000;
export const NOW = Date.parse('2026-10-27T12:00:00Z');
export const ago = (days: number) => NOW - days * DAY;

// a fake registry: { 'pypi:serena-agent': [{ version, time }] }
// `manifests` maps `<owner>/<repo>@<ref>` to the version its .claude-plugin/plugin.json holds
export const fakeRegistry = (table: Record<string, Release[]>, manifests: Record<string, string> = {}) => ({
    versionsOf: async (reg: string, name: string) => { const v = table[`${reg}:${name}`]; if (!v) throw new Error(`no such package ${name}`); return v; },
    pluginVersionOf: async (repo: string, ref: string) => { const v = manifests[`${repo}@${ref}`]; if (!v) throw new Error(`${repo}@${ref} answered HTTP 404`); return v; },
});
// a machine with no runtimes on it
export const noLsp = noMachine({ nodeVersion: process.versions.node });

export async function run(w: World, argv: string[], opts: MainOpts = {})
{
    const lines: string[] = [];
    // an apply that hands a fetch file on keeps its <tmp> for the command's next step: inside the world, w.clean() takes it
    const tmp = argv.includes('--apply') && !argv.includes('--tmp') ? ['--tmp', fs.mkdtempSync(path.join(w.dir, 'alfred-tools-'))] : [];
    const code = await update.runUpdateCommand([...argv, ...tmp, '--project', w.project], { env: w.env, out: (s) => lines.push(s), machine: noLsp, now: NOW, registry: fakeRegistry({}), ...opts });
    return { code, text: lines.join('\n') };
}

export const projectList = (w: World) => path.join(w.project, '.alfred-tools', 'mcps.json');
export const listEntryOf = (w: World, name: string) => listedOf(readMcpsList(projectList(w)), name);
// the local registration `name` as the inventory reads it, or undefined
export const findLocalReg = (w: World, name: string) => inventory.buildInventory({ project: w.project, env: w.env }).registrations.find((r) => r.name === name && r.scope === 'local');
// the same, for a test that expects it there
export const localReg = (w: World, name: string) => present(findLocalReg(w, name), `the local registration ${name}`);
export const reAdd = (w: World, name: string, entry: unknown) =>
{
    cli.runClaude(['mcp', 'remove', name, '-s', 'local'], { cwd: w.project, env: w.env });
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', name, JSON.stringify(entry), '-s', 'local'], { cwd: w.project, env: w.env }).status, 0);
};

// the plugin record `claude plugin install` keeps in a config dir, naming alfred-tools installed for the user at `version`
export const recordInstallIn = (configDir: string, version: string) => writeJson(path.join(configDir, 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'alfred-tools@envoydev': [{ scope: 'user', version }] } });

// A stdio registration in the plain form an alfred-tools before 0.7.0 wrote, its key in its env: it is registered as it is, then
// a configure that only adds Cursor writes the list entry and Cursor's copy from it. A plain entry that holds its key stays
// plain through a change, so this is the form the install no longer builds.
export function installPlain(w: World, name: string, scope: string, entry: ServerEntry, catalog?: Catalog)
{
    assert.strictEqual(cli.runClaude(['mcp', 'add-json', name, JSON.stringify(entry), '-s', scope], { cwd: w.project, env: w.env }).status, 0);
    const p = plan(inventory.buildInventory({ project: w.project, env: w.env }), { change: { [`mcp:${name}~${scope}`]: { clients: ['claude', 'cursor'] } } }, { home: w.home, env: w.env, ...(catalog ? { catalog } : {}) });
    assert.deepStrictEqual(p.errors, []);
    assert.strictEqual(apply(p, { env: w.env, tmp: path.join(w.dir, 'tmp'), log: () => {} }).failed, null);
}
