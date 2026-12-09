// What the plan folder reads from the outside world, and the entries that wire those reads to the logic files
// (repair-tail, settings-guards, walk-output): each read is one small call, each entry hands the logic its read.
import fs from 'node:fs';
import * as catalogLib from '../catalog/catalog.ts';
import * as cursorMcp from '../cursor/cursor-mcp.ts';
import * as roots from '../roots/roots.ts';
import { errorCode } from '../core/guards.ts';
import { repairTailWith } from './repair-tail.ts';
import { denyReadStepsWith, pluginConfigDirs, readGuardWith, startTimeoutStepsWith, startTimeoutWith, usedConfigDirs } from './settings-guards.ts';
import type { Catalog } from '../catalog/types.ts';
import type { DenyReadStep, DirProbe, PlanOut, PlanStep, ReadGuard, RepairCtx, RepairOptions, RepairReads, SettingsCtx, SettingsEnvStep, SettingsReads, StartTimeoutRead, WalkHost } from './types.ts';
import type { Inventory } from '../inventory/types.ts';

// -> a file's text, null when it is absent, and `unreadable` when it is there but cannot be read
export function readTextFile(file: string): { text: string | null; unreadable: boolean }
{
    try { return { text: fs.readFileSync(file, 'utf8'), unreadable: false }; }
    catch (caught) { return { text: null, unreadable: errorCode(caught) !== 'ENOENT' }; }
}

// The folder reads that find the config dirs under a home: each answers null or false where the disk says no.
export const dirProbe: DirProbe = {
    names: (dir) => { try { return fs.readdirSync(dir); } catch { return null; } },
    realPath: (dir) => { try { return fs.realpathSync(dir); } catch { return null; } },
    isFile: (file) => { try { return fs.statSync(file).isFile(); } catch { return false; } },
    text: (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } },
};

const settingsReads: SettingsReads = { readText: readTextFile, dirProbe };

const loadCatalog = (): Catalog => catalogLib.load();

const repairReads: RepairReads = { catalog: loadCatalog, readCursorFile: (file) => cursorMcp.readCursor(file) };

// The read guard's settings file, read from the disk (settings-guards.ts's readGuardWith)
export const readGuardOf = (context: SettingsCtx, want: string[], dir?: string): ReadGuard => readGuardWith(readTextFile, context, want, dir);

// The start limit's settings file, read from the disk (settings-guards.ts's startTimeoutWith)
export const startTimeoutOf = (context: SettingsCtx, dir?: string): StartTimeoutRead => startTimeoutWith(readTextFile, context, dir);

// The config dirs other than `current` that have this plugin installed, found on the disk; `platform` is the host's unless the caller names one.
export const configDirsWithPlugin = (home: string, current: string, platform: string = process.platform): string[] => pluginConfigDirs(dirProbe, home, current, platform);

// The config dirs other than `current` that Claude Code has used, found on the disk; `platform` is the host's unless the caller names one.
export const configDirsUnderHome = (home: string, current: string, platform: string = process.platform): string[] => usedConfigDirs(dirProbe, home, current, platform);

// The read guard's deny-read step for a plan, from the settings file on the disk
export const denyReadSteps = (steps: PlanStep[], context: SettingsCtx, out: Pick<PlanOut, 'notes'>): DenyReadStep[] => denyReadStepsWith(readTextFile, steps, context, out);

// The start limit's settings-env steps for a plan, from the settings files on the disk
export const startTimeoutSteps = (steps: PlanStep[], context: SettingsCtx, out: Pick<PlanOut, 'notes'>): SettingsEnvStep[] => startTimeoutStepsWith(settingsReads, steps, context, out);

// A repair's tail, with the catalog (when the context has none) and Cursor's file read from the disk
export const repairTail = (inventory: Inventory, context: RepairCtx, regSteps: PlanStep[], options?: RepairOptions): PlanStep[] => repairTailWith(repairReads, inventory, context, regSteps, options);

// What the walk reads from the host: the process environment and platform, the catalog and the roots map
export const walkHost = (): WalkHost => ({ env: process.env, platform: process.platform, catalog: loadCatalog, readRootsMap: (data) => roots.readMap(data) });
