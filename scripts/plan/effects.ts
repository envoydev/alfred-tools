// What the plan folder's logic files read from the outside world: the disk, the process and the host's own facts. Each
// is one small read, so repair-tail, serena-init and walk-output stay logic and a test can hand them values instead.
import fs from 'node:fs';
import * as catalogLib from '../catalog/catalog.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as roots from '../roots/roots.ts';
import { existsOf } from '../core/machine.ts';
import { errorCode } from '../core/guards.ts';
import type { Catalog } from '../catalog/types.ts';

// -> a file's text, null when it is absent, and `unreadable` when it is there but cannot be read
export function readTextFile(file: string): { text: string | null; unreadable: boolean }
{
    try { return { text: fs.readFileSync(file, 'utf8'), unreadable: false }; }
    catch (caught) { return { text: null, unreadable: errorCode(caught) !== 'ENOENT' }; }
}

// The folder reads that find the config dirs under a home: each answers null or false where the disk says no.
export const dirProbe = {
    // a folder's names, null when it cannot be listed
    names: (dir: string): string[] | null => { try { return fs.readdirSync(dir); } catch { return null; } },
    // a folder's real path, null when it is not there or loops
    realPath: (dir: string): string | null => { try { return fs.realpathSync(dir); } catch { return null; } },
    isFile: (file: string): boolean => { try { return fs.statSync(file).isFile(); } catch { return false; } },
    // a file's text, null when it cannot be read
    text: (file: string): string | null => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } },
};

export const hostPlatform = (): string => process.platform;

export const hostEnv = (): NodeJS.ProcessEnv => process.env;

export const loadCatalog = (): Catalog => catalogLib.load();

export const readCursorFile = (file: string): ReturnType<typeof cursorMcp.readCursor> => cursorMcp.readCursor(file);

export const readRootsMap = (data: string): ReturnType<typeof roots.readMap> => roots.readMap(data);

// A context's existence check, or the disk's when the context brings none
export const existsFor = (context: { exists?: ((file: string) => boolean) | undefined }): ((file: string) => boolean) => existsOf(context);
