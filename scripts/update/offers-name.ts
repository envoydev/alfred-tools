// Update's Cursor offer and the Atlassian servers in it: a server listed for Claude Code only whose sign-in would move onto the
// bridge form is left out of the offer while the name has no usable value in .mcps-secrets (the bridge would not start, and the
// working entry is not moved to it), and the check says what to write, before anything is applied. Reads key files, no values.
import path from 'node:path';
import { needsUserName } from '../entries/client-name.ts';
import { CLIENT_NAME } from '../entries/constants.ts';
import { isCurrentSignIn, signInParts } from '../entries/sign-in.ts';
import * as ready from '../roots/name-ready.ts';
import type { ListServer } from '../mcps-list/types.ts';

// The servers split by whether the offer may move them now, with a note for each held back. `root` is the root the list is in;
// `globalFile` the global list's file, whose folder is the global root a local-scope server's name is also read from.
export function splitByName(servers: ListServer[], place: { root: string; globalFile: string | null; platform: string }): { offered: ListServer[]; notes: string[] }
{
    const notes: string[] = [];
    const offered = servers.filter((server) =>
    {
        const url = server.entry?.url ?? signInParts(server.entry)?.url;
        if (typeof url !== 'string' || !needsUserName(url) || isCurrentSignIn(server.entry)) return true;
        const globalRoot = server.scope === 'local' && place.globalFile ? path.dirname(place.globalFile) : null;
        const files = ready.nameFilesOf(place.root, globalRoot, place.platform);
        if (ready.nameIsUsable(files)) return true;
        notes.push(`${server.name} (${server.scope}): stays Claude Code only until you write your name as ${CLIENT_NAME.keyName}=<your name> in ${files[0]}, then run /alfred-tools:update - its sign-in for Cursor reads it at each start`);
        return false;
    });
    return { offered, notes };
}
