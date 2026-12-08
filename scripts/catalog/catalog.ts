// The catalog, loaded and indexed. Everything else reads rows through here, so the shape lives in one place.
import fs from 'node:fs';
import path from 'node:path';
import { pluginRoot } from '../core/plugin-root.ts';
import { errorMessage } from '../core/guards.ts';
import { isFixesFile, isReservedFile, isToolsFile } from './shapes.ts';
import { FIXES_FILE, RESERVED_FILE, TOOLS_FILE } from './constants.ts';
import type { Catalog, Fingerprint } from './types.ts';

export const CATALOG_DIR = path.join(pluginRoot(), 'catalog');

// One of the catalog's files, checked by its shape: a file of another shape stops the load with the file named.
function readChecked<Doc>(file: string, isDoc: (value: unknown) => value is Doc): Doc
{
    let value: unknown;
    try { value = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (caught) { throw new Error(`catalog: ${file} cannot be read (${errorMessage(caught)}) - reinstall the plugin`, { cause: caught }); }
    if (!isDoc(value)) throw new Error(`catalog: ${file} is not in the shape alfred-tools ships - reinstall the plugin`);
    return value;
}

export function load(dir: string = CATALOG_DIR): Catalog
{
    const tools = readChecked(path.join(dir, TOOLS_FILE), isToolsFile);
    const reserved = new Set(readChecked(path.join(dir, RESERVED_FILE), isReservedFile).names);
    const byId = new Map(tools.tools.map((row) => [row.id, row]));
    return { ...tools, reserved, byId, fixes: readChecked(path.join(dir, FIXES_FILE), isFixesFile).fixes };
}

// One string per fingerprint, equal for two rows exactly when they would match the same registration.
export function fingerprintKey(fingerprint: Fingerprint): string
{
    if (fingerprint.bridge) return `bridge:${fingerprint.bridge}`;
    if (fingerprint.pkg) return `pkg:${fingerprint.pkg}${fingerprint.flag ? `+${fingerprint.flag}=${fingerprint.value}` : ''}`;
    if (fingerprint.command) return `cmd:${fingerprint.command}`;
    return `url:${fingerprint.host || '*'}${fingerprint.pathPrefix || ''}`;
}

