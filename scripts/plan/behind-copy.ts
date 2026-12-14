// Whether a Cursor copy is only behind its list entry. Pure: two entries in, a boolean out.
import { compareVersions } from '../core/versions.ts';
import { deepEqual } from '../core/json-file.ts';
import { CUTOFF_ENV, PINNED_ARGUMENT } from './constants.ts';
import type { ServerEntry } from '../core/types.ts';

// An argument as package and version, or null when it is no pinned package.
function pinOf(argument: string): { name: string; version: string } | null
{
    const [, name, version] = PINNED_ARGUMENT.exec(argument) ?? [];
    return name !== undefined && version !== undefined ? { name, version } : null;
}

// Whether `argument` of the copy is the list's `listed` argument, or the same package at an older version.
function argumentBehind(argument: string, listed: string): 'same' | 'older' | 'other'
{
    if (argument === listed) return 'same';
    const copyPin = pinOf(argument);
    const listedPin = pinOf(listed);
    return copyPin && listedPin && copyPin.name === listedPin.name && compareVersions(copyPin.version, listedPin.version) === -1 ? 'older' : 'other';
}

// Whether `copy` is `listed` with an older version of the same pinned package in its args and, in its env, a strictly older
// cut-off (or none on both sides) - and nothing else different. Both are the entries as compared for a hand change (credentials masked).
export function isBehindCopy(copy: ServerEntry, listed: ServerEntry): boolean
{
    const { args: copyArgs, env: copyEnv, ...copyRest } = copy;
    const { args: listedArgs, env: listedEnv, ...listedRest } = listed;
    if (!deepEqual(copyRest, listedRest) || !Array.isArray(copyArgs) || !Array.isArray(listedArgs) || copyArgs.length !== listedArgs.length) return false;
    const verdicts = copyArgs.map((argument, index) => argumentBehind(String(argument), String(listedArgs[index])));
    if (verdicts.includes('other') || !verdicts.includes('older')) return false;
    const { [CUTOFF_ENV]: copyCutoff, ...copyOtherEnv } = copyEnv ?? {};
    const { [CUTOFF_ENV]: listedCutoff, ...listedOtherEnv } = listedEnv ?? {};
    if (!deepEqual(copyOtherEnv, listedOtherEnv)) return false;
    // behind needs a strictly older cut-off: an older pin under the list's own cut-off is a downgrade by hand, which is kept
    if (copyCutoff === undefined || listedCutoff === undefined) return copyCutoff === listedCutoff;
    return copyCutoff < listedCutoff;
}
