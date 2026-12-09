// One MCP pick's form for Cursor (D5): a keyless OAuth route is the http form in both apps, each signing in on its own;
// a keyed one keeps its helper for Claude Code and gets the bridge for Cursor (the list's cursorEntry), unless it sends a
// header of its own the bridge has no place for. A stdio route holding its key in the registration (D6) reaches Cursor at
// global scope only.
import { pathFor } from '../../entries/platform.ts';
import { subst } from '../../entries/entry.ts';
import { launcherParts } from '../../entries/launcher.ts';
import { directFormOf, droppedText, signInParts } from '../../entries/sign-in.ts';
import * as roots from '../../roots/roots.ts';
import * as cursorMcp from '../../cursor/cursor-mcp.ts';
import type { ServerEntry } from '../../core/types.ts';
import type { PickAnswers, PickBase, PickCursor, Plan, PlanCtx } from '../types.ts';

export function pickCursor(base: PickBase, answers: PickAnswers, built: ServerEntry, context: PlanCtx, out: Plan): PickCursor
{
    const { row, routeId, route, scope, name } = base;
    const { params, wantToken } = answers;
    let entry = built;
    let clients = base.clients;
    let form: string | null = null;
    if (routeId === 'remote' && route.keyless === 'oauth' && !wantToken)
    {
        // each app signs in on its own (the user, 2026-12-09): mcp-remote in front of the server signed in as its own
        // OAuth client, whose name the service showed beside the user's; an entry read in that form goes back to http
        const was = signInParts(entry);
        const direct = directFormOf(entry);
        if (was && direct)
        {
            out.notes.push(`${name}: no mcp-remote in front of it now - Claude Code signs in on its own (/mcp), and so does Cursor; ${pathFor(context.platform).join(was.dir, roots.FILES.signIns)}/ holds the old sign-in, unused${droppedText(entry)}`);
            entry = { ...direct, url: row.params && params.host ? subst(route.url, params) : was.url };
        }
    }
    else if (routeId === 'remote' && entry.headersHelper && clients.includes('cursor'))
    {
        const other = cursorMcp.otherHeaders(entry);
        if (other.length)
        {
            out.notes.push(`${name}: set up for Claude Code only - its ${other.join(', ')} header${other.length > 1 ? 's have' : ' has'} no bridge equivalent`);
            clients = clients.filter((client) => client !== 'cursor');
        }
        else form = 'two';
    }

    // .cursor/mcp.json may be committed, and project scope is closed to a stdio key already
    if (scope === 'local' && clients.includes('cursor') && (cursorMcp.stdioKeyed(entry, row, routeId) || launcherParts(entry) !== null))
    {
        out.notes.push('Cursor: not written - Cursor has no private per-project file, and .cursor/mcp.json may be committed; install at user scope for Cursor');
        clients = clients.filter((client) => client !== 'cursor');
    }
    return { entry, form, clients };
}
