// The plugin offers: each installed plugin behind its marketplace's release.
import fs from 'node:fs';
import path from 'node:path';
import { bareName, pinnedVersion } from '../inventory/fingerprint.ts';
import { clone } from '../core/json-file.ts';
import { errorMessage, isRecord } from '../core/guards.ts';
import { compareVersions } from '../core/versions.ts';
import { PLUGIN_MANIFEST } from '../core/constants.ts';
import { DEFAULT_REF } from '../catalog/constants.ts';
import { GITHUB_SOURCE } from './constants.ts';
import { MARKETPLACE_LIST_UNREAD } from '../inventory/constants.ts';
import type { ServerEntry } from '../core/types.ts';
import type { Listed, PluginOffer, UpdateCheck, UpdateCtx } from './types.ts';

// ---- the pin, edited -------------------------------------------------------------------------------------------------

// The entry with `pkg`'s pin moved to `to` and its cut-off to `cutoff`. Only a cut-off the entry already carries moves: a
// user who removed it keeps it removed. null when the entry pins no version of `pkg`.
export function bumpEntry(entry: ServerEntry, packageName: string, to: string, cutoff: string): ServerEntry | null
{
    const from = pinnedVersion(entry, packageName);
    if (!from) return null;
    const bumped = clone(entry);
    let done = false;
    bumped.args = (bumped.args || []).map((argument) =>
    {
        if (!done && !argument.startsWith('-') && bareName(argument) === packageName && argument.endsWith(from)) { done = true; return argument.slice(0, argument.length - from.length) + to; }
        return argument;
    });
    const at = bumped.args.indexOf('--exclude-newer');
    if (at >= 0 && bumped.args[at + 1] !== undefined) bumped.args[at + 1] = cutoff;
    if (bumped.env && typeof bumped.env.npm_config_before === 'string') bumped.env.npm_config_before = cutoff;
    return pinnedVersion(bumped, packageName) === to ? bumped : null;
}

// ---- plugins ---------------------------------------------------------------------------------------------------------

// What a marketplace lists for a plugin, from its clone: the plugin's own plugin.json when the entry points at a folder
// in the clone (that file wins over the entry), else the entry's `version`, else - for a GitHub source - the repo and
// the sha, ref or HEAD its plugin.json is read at. null: nothing to compare against.
function listedVersion(installLocation: string | null | undefined, pluginName: string): Listed | null
{
    if (!installLocation) return null;
    let file = installLocation;
    try { if (!fs.statSync(file).isFile()) file = path.join(installLocation, '.claude-plugin', 'marketplace.json'); } catch { return null; }
    let doc: unknown;
    try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
    // the clone is the marketplace's own text: a list or an entry of another shape lists no version, and the check goes on
    const marketplace: Record<string, unknown> = isRecord(doc) ? doc : {};
    const plugins: unknown[] = Array.isArray(marketplace['plugins']) ? marketplace['plugins'] : [];
    const entry = plugins.find((plugin): plugin is Record<string, unknown> => isRecord(plugin) && plugin['name'] === pluginName);
    if (!entry) return null;
    const root = path.dirname(path.dirname(file));
    const metadata = marketplace['metadata'];
    const pluginRoot = isRecord(metadata) && typeof metadata['pluginRoot'] === 'string' ? metadata['pluginRoot'] : '';
    const source = entry['source'];
    if (typeof source === 'string')
    {
        const dir = path.resolve(root, pluginRoot, source);
        try { const version = JSON.parse(fs.readFileSync(path.join(dir, PLUGIN_MANIFEST), 'utf8')).version; if (version) return { version: String(version) }; } catch { /* the entry's own */ }
    }
    if (entry['version']) return { version: String(entry['version']) };
    return githubSourceOf(source);
}

// A GitHub source's repo and the ref its files are read at: the sha beats the ref (the marketplace docs), and neither
// means the default branch. null for any other source.
function githubSourceOf(source: unknown): Listed | null
{
    if (!isRecord(source) || source['source'] !== GITHUB_SOURCE || typeof source['repo'] !== 'string') return null;
    const pick = [source['sha'], source['ref']].find((value): value is string => typeof value === 'string' && value !== '');
    return { github: { repo: source['repo'], ref: pick ?? DEFAULT_REF } };
}

export async function pluginOffers(context: UpdateCtx, out: UpdateCheck): Promise<void>
{
    const refreshed = new Map<string, string | null>();
    const listUnread = (context.inventory.unreadable || []).some((unreadable) => unreadable.scope === MARKETPLACE_LIST_UNREAD.scope);
    for (const plugin of context.inventory.plugins)
    {
        if (!refreshed.has(plugin.marketplace))
        {
            if (!context.refresh) refreshed.set(plugin.marketplace, null);
            else
            {
                const result = context.runCli(['plugin', 'marketplace', 'update', plugin.marketplace], { cwd: context.project, env: context.env });
                refreshed.set(plugin.marketplace, !result.error && result.status === 0 ? null : `marketplace ${plugin.marketplace} did not refresh (${`${result.stderr}${result.stdout}`.trim().split('\n').slice(-1)[0] || 'no output'}) - compared against its last clone`);
            }
            const note = refreshed.get(plugin.marketplace);
            if (note) out.notes.push(note);
        }
        const market = context.inventory.marketplaces.find((marketplace) => marketplace.name === plugin.marketplace);
        const listed = listedVersion(market && market.installLocation, plugin.plugin);
        const base: Omit<PluginOffer, 'to'> = { kind: 'plugin', id: `plugin:${plugin.id}~${plugin.scope}`, plugin: plugin.id, scope: plugin.scope, from: plugin.version || null, group: plugin.rowId ? 'catalog' : 'other', label: `${plugin.id} (${plugin.scope})` };
        if (!market) { out.skipped.push(`${plugin.id} (${plugin.scope}): ${listUnread ? `the marketplace list could not be read (${MARKETPLACE_LIST_UNREAD.file})` : `its marketplace '${plugin.marketplace}' is not registered`}, so nothing to compare against`); continue; }
        const to = listed && 'github' in listed ? await sourceVersion(context, listed.github, base.label, out) : listed ? listed.version : null;
        if (to === null) { out.unchecked.push({ ...base, to: null }); continue; }
        const comparison = compareVersions(plugin.version || '', to);
        const behind = comparison === null ? plugin.version !== to : comparison === -1;
        if (behind) out.offers.push({ ...base, to });
    }
}


// A GitHub source's version, from its own plugin.json; null, with a note naming the source and why, when it cannot be read.
async function sourceVersion(context: UpdateCtx, github: { repo: string; ref: string }, label: string, out: UpdateCheck): Promise<string | null>
{
    try { return await context.registry.pluginVersionOf(github.repo, github.ref); }
    catch (caught) { out.notes.push(`${label}: ${github.repo}@${github.ref}'s ${PLUGIN_MANIFEST} could not be read (${errorMessage(caught)})`); return null; }
}
