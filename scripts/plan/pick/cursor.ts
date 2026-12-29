// One MCP pick's form for Cursor (D5): a keyless OAuth route for both apps is the shared mcp-remote sign-in in the
// family's root, for Claude Code only the http form; a keyed one keeps its helper for Claude Code and gets the bridge
// for Cursor (the list's cursorEntry), unless it sends a header of its own the bridge has no place for. A stdio route
// holding its key in the registration (D6) reaches Cursor at global scope only.
import { pathFor } from '../../entries/platform.ts';
import { existsOf } from '../../core/machine.ts';
import { subst } from '../../entries/entry.ts';
import { launcherParts } from '../../entries/launcher.ts';
import { isCurrentSignIn, currentSignInOf, signInFormOf, signInHomeOf, signInLabelOf, signInParts } from '../../entries/sign-in.ts';
import { needsUserName } from '../../entries/client-name.ts';
import { CLIENT_NAME } from '../../entries/constants.ts';
import * as ready from '../../roots/name-ready.ts';
import { ALFRED_DATA } from '../../core/constants.ts';
import * as roots from '../../roots/roots.ts';
import * as cursorMcp from '../../cursor/cursor-mcp.ts';
import { required } from '../required.ts';
import { refuse } from './stop.ts';
import type { ServerEntry } from '../../core/types.ts';
import type { Catalog } from '../../catalog/types.ts';
import type { PickAnswers, PickBase, PickCursor, Plan, PlanCtx, Stop } from '../types.ts';

// Cursor's form, or the stop where Cursor is all the pick has and it cannot be given it (spec D5).
export function pickCursor(base: PickBase, answers: PickAnswers, built: ServerEntry, context: PlanCtx, catalog: Catalog, out: Plan): PickCursor | Stop
{
    const { row, current, routeId, route, scope, name } = base;
    const { params, wantToken } = answers;
    let entry = built;
    let clients = base.clients;
    let form: string | null = null;
    let signInRoot: string | null = null;
    if (routeId === 'remote' && route.keyless === 'oauth' && !wantToken)
    {
        const family = roots.familyOf(scope);
        const root = context.roots && context.roots[family];
        const pathApi = pathFor(context.platform);
        const was = signInParts(entry);
        const httpUrl = row.params && params.host ? subst(route.url, params) : (was ? was.url : entry.url);
        const exists = existsOf(context);
        if (clients.includes('cursor') && root && (exists(root) || pathApi.basename(root) === ALFRED_DATA) && roots.gitIgnores(pathApi.join(signInHomeOf(root, context.platform), roots.FILES.signIns, roots.SIGN_IN_PROBE)) === false)
        {
            if (!clients.includes('claude')) return refuse(out, `${name}: git would commit ${pathApi.join(signInHomeOf(root, context.platform), roots.FILES.signIns)} - /alfred-tools:fix (root-ignore) covers it, then run this again`);
            out.notes.push(`${root}: git would commit ${roots.FILES.signInHome}/${roots.FILES.signIns}/ - ${name} is set up for Claude Code only; /alfred-tools:fix (root-ignore) covers it, then configure adds Cursor`);
            clients = clients.filter((client) => client !== 'cursor');
        }
        // an Atlassian entry that exists keeps working as it is while the bridge cannot start for want of a name: it moves onto the
        // bridge form only where the name is usable (a fresh install has nothing working to break)
        const globalRoot = scope === 'local' ? context.roots?.global ?? null : null;
        const nameFiles = root ? ready.nameFilesOf(root, globalRoot, context.platform) : [];
        const waiting = Boolean(clients.includes('cursor') && root && current && httpUrl && needsUserName(httpUrl) && !isCurrentSignIn(current.entry) && !ready.nameIsUsable(nameFiles));
        if (waiting && !was)
        {
            if (!clients.includes('claude')) return refuse(out, `${name}: write your name as ${CLIENT_NAME.keyName}=<your name> in ${nameFiles[0]} first, then run this again`);
            out.notes.push(`${name}: set up for Claude Code only for now - write your name as ${CLIENT_NAME.keyName}=<your name> in ${nameFiles[0]}, then configure adds Cursor`);
            clients = clients.filter((client) => client !== 'cursor');
        }
        if (clients.includes('cursor') && root && waiting)
        {
            form = 'signin';
            signInRoot = root;
            out.notes.push(`${name}: kept as it is - write your name as ${CLIENT_NAME.keyName}=<your name> in ${nameFiles[0]}, then run configure or /alfred-tools:update: its sign-in then moves to the bridge, and it keeps working until then`);
        }
        else if (clients.includes('cursor') && root)
        {
            // a hosted OAuth route has a URL: the catalog's, or the sign-in's as read
            const url = required(httpUrl, `${row.id}: its hosted route has no URL`);
            // a form read keeps its pin; it moves to the current client metadata and the root's sign-in/ folder (ruling 15)
            // an Atlassian sign-in's bridge reads its name from the root's .mcps-secrets, and at local scope the global root's too
            entry = currentSignInOf(was ? entry : null, { url, root, platform: context.platform, globalRoot }) ?? signInFormOf(url, root, catalog, { platform: context.platform, globalRoot });
            delete entry.url;
            form = 'signin';
            signInRoot = root;
            const folder = pathApi.join(signInHomeOf(root, context.platform), roots.FILES.signIns);
            if (current && !isCurrentSignIn(current.entry)) out.notes.push(`${name}: sign in once more - the sign-in now lives in ${folder}/, serves ${clients.includes('claude') ? 'both apps' : 'Cursor'}, and registers ${signInLabelOf(url)}`);
            if (needsUserName(url) && !ready.nameIsUsable(nameFiles))
                out.notes.push(`${name}: write your name as ${CLIENT_NAME.keyName}=<your name> in ${nameFiles[0]} - the sign-in registers under it, read each time the server starts, and it does not start until the name is there`);
        }
        else
        {
            if (was) entry = { type: 'http', url: httpUrl };
            if (current && signInParts(current.entry)) out.notes.push(`${name}: Claude Code signs in on its own again (/mcp)`);
        }
    }
    else if (routeId === 'remote' && entry.headersHelper && clients.includes('cursor'))
    {
        const other = cursorMcp.otherHeaders(entry);
        if (other.length)
        {
            if (!clients.includes('claude')) return refuse(out, `${name}: its ${other.join(', ')} header${other.length > 1 ? 's have' : ' has'} no bridge equivalent - keep Claude Code, or remove the header`);
            out.notes.push(`${name}: set up for Claude Code only - its ${other.join(', ')} header${other.length > 1 ? 's have' : ' has'} no bridge equivalent`);
            clients = clients.filter((client) => client !== 'cursor');
        }
        else form = 'two';
    }

    // .cursor/mcp.json may be committed, and project scope is closed to a stdio key already
    if (scope === 'local' && clients.includes('cursor') && (cursorMcp.stdioKeyed(entry, row, routeId) || launcherParts(entry) !== null))
    {
        if (!clients.includes('claude')) return refuse(out, `${name}: a keyed local route reaches Cursor at Global scope only - pick Global scope`);
        out.notes.push('Cursor: not written - Cursor has no private per-project file, and .cursor/mcp.json may be committed; install at user scope for Cursor');
        clients = clients.filter((client) => client !== 'cursor');
    }
    return { entry, form, clients, signInRoot };
}
