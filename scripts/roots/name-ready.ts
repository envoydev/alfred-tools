// Whether an Atlassian sign-in's bridge can start now: the name the user wrote in .mcps-secrets is usable, and the root's bridge
// copy is one this plugin may rewrite. The effects are reads only - a value is read in this process and never leaves it.
import fs from 'node:fs';
import { cleanedName } from '../entries/client-name.ts';
import { CLIENT_NAME } from '../entries/constants.ts';
import { pathFor } from '../entries/platform.ts';
import * as keys from '../keys/keys.ts';
import * as roots from './roots.ts';
import type { Family } from './types.ts';

// The .mcps-secrets files the bridge reads the name from for a sign-in in `root`, in its order: the root's, and at local scope
// the global root's.
export function nameFilesOf(root: string, globalRoot: string | null | undefined, platform: string): string[]
{
    const pathApi = pathFor(platform);
    return [...new Set([root, globalRoot].filter((dir): dir is string => Boolean(dir)).map((dir) => pathApi.join(dir, roots.FILES.secrets)))];
}

// Whether the bridge finds a usable name there: the first value the chain holds, cleaned as the bridge cleans it, is not empty.
export function nameIsUsable(files: string[]): boolean
{
    const found = keys.valueIn(files, CLIENT_NAME.keyName);
    return found !== null && cleanedName(found.value) !== '';
}

// Whether the root's bridge copy was edited by hand: an update leaves it as it is, so an older or changed one may not start the
// client-name mode.
export const bridgeIsEdited = (root: string, platform: string): boolean => roots.shippedState('bridge', pathFor(platform).join(root, roots.FILES.bridge)).state === 'edited';

// Whether the root folder is there already.
export const rootExists = (root: string): boolean => fs.existsSync(root);

// The reason git would commit the root's key file, else null: a name written there would be committed. A root not there yet is
// written with its own .gitignore.
export function secretsGapOf(root: string, family: Family): string | null
{
    if (!rootExists(root)) return null;
    const gap = roots.ignoreGap(root, family, { writes: [roots.FILES.bridge] });
    return gap && gap.secrets ? gap.reason : null;
}
