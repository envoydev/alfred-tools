// Where an Atlassian sign-in's bridge form goes and whether the entry may move onto it now: the bridge, its helper and the name
// line are written in the family's root (plan/root-files.ts), so the entry names that root's bridge, and it waits while the
// root's key file would be committed, the root's bridge copy is the user's own, or the name has no usable value.
import * as common from './common.ts';
import * as roots from '../roots/roots.ts';
import * as ready from '../roots/name-ready.ts';
import { isInside, pathFor } from '../entries/platform.ts';
import { bridgeEditedBlockOf, nameBlockOf, noRootBlockOf, rootIgnoreBlockOf, rootMismatchBlockOf } from './constants.ts';
import type { FixCtx, NamePlace } from './types.ts';

// `own` is the root the entry's sign-in folder is in now, null for an entry that has none (a plain http one).
export function namePlaceOf(context: FixCtx, scope: string, own: string | null): NamePlace
{
    const family = roots.familyOf(scope);
    const resolved = common.rootsOf(context);
    const root = resolved[family] ?? null;
    if (!root) return { root: null, files: [], ignore: null, blocked: noRootBlockOf(family) };
    const pathApi = pathFor(context.platform);
    const files = ready.nameFilesOf(root, scope === 'local' ? resolved.global : null, context.platform);
    const gap = ready.secretsGapOf(root, family);
    const ignore = gap === null ? null : rootIgnoreBlockOf(gap);
    const elsewhere = own !== null && !(isInside(pathApi, root, own, { orSame: true }) && isInside(pathApi, own, root, { orSame: true }));
    const blocked = ignore
        ?? (elsewhere ? rootMismatchBlockOf(own, family, root) : null)
        ?? (ready.bridgeIsEdited(root, context.platform) ? bridgeEditedBlockOf(root) : null)
        ?? (ready.nameIsUsable(files) ? null : nameBlockOf(files[0] ?? ''));
    return { root, files, ignore, blocked };
}
