// The machine as the commands look at it - files, PATH, a command run - behind the MachineProbe a test replaces.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { machineLaunchOf, shimOfLaunch } from './cmd-line.ts';
import { WHICH_EXTENSIONS } from './constants.ts';
import type { Env, MachineProbe } from './types.ts';

// A context's existence check, or the disk's when the context brings none (a test passes its own).
export const existsOf = (context: { exists?: ((file: string) => boolean) | undefined }): ((file: string) => boolean) => context.exists || ((file: string) => fs.existsSync(file));

// The first file a PATH folder holds under one of `names` with one of `extensions` ('' is the bare name), in PATH order,
// or null. A folder of that name is no match. cmd.exe's own lookup, which starts in the working folder and follows
// PATHEXT, is cmd-line.ts's resolveOnPath.
export function findOnPath(names: readonly string[], extensions: readonly string[], env: Env, platform: string): string | null
{
    const key = Object.keys(env).find((variableName) => variableName.toUpperCase() === 'PATH');
    const pathApi = platform === 'win32' ? path.win32 : path.posix;
    for (const dir of String((key && env[key]) || '').split(pathApi.delimiter).filter(Boolean))
        for (const name of names)
            for (const extension of extensions)
            {
                const file = pathApi.join(dir, `${name}${extension}`);
                try { if (fs.statSync(file).isFile()) return file; } catch { /* next */ }
            }
    return null;
}

export function realMachine({ env = process.env, platform = process.platform }: { env?: Env; platform?: string } = {}): MachineProbe
{
    return {
        exists: (file: string) => fs.existsSync(file),
        realpath: (file: string) => { try { return fs.realpathSync(file); } catch { return null; } },
        which: (name: string) => findOnPath([name], platform === 'win32' ? WHICH_EXTENSIONS : [''], env, platform),
        // `options.cwd` and `options.env` (merged over the machine's) are for the audit, which runs in a temp folder
        run: (cmd: string, args: string[], options: { cwd?: string; env?: Env } = {}) =>
        {
            const runEnv = { ...env, ...(options.env || {}) };
            const shim = platform === 'win32' ? shimOfLaunch(cmd, args, runEnv, fs.existsSync, options.cwd) : undefined;
            const launch = machineLaunchOf(cmd, args, platform, shim);
            return spawnSync(launch.file, launch.args, { encoding: 'utf8', env: runEnv, cwd: options.cwd, shell: launch.shell, windowsHide: true });
        },
        nodeVersion: process.versions.node,
    };
}
