// The usage read's logic: the session folder's name, the calls in a transcript's lines, and the servers with none.
import { isRecord } from '../core/guards.ts';
import { FOLDER_NAME_DASH, FOLDER_NAME_UNSAFE, INHERITED_SCOPE, MCP_NAME_SEPARATOR, MCP_TOOL_PREFIX, TOOL_NAME_UNDERSCORE, TOOL_NAME_UNSAFE, TOOL_USE } from './constants.ts';
import type { UsageRegistration } from './types.ts';

// The folder under <config dir>/projects/ that holds a project's sessions.
export const projectFolderName = (project: string): string => project.replace(FOLDER_NAME_UNSAFE, FOLDER_NAME_DASH);

// The name a server's tools carry: mcp__<this>__<tool>.
export const toolServerName = (name: string): string => name.replace(TOOL_NAME_UNSAFE, TOOL_NAME_UNDERSCORE);

// The server a tool_use block calls, or null for a tool that is not a server's.
function serverOf(block: unknown): string | null
{
    if (!isRecord(block) || block['type'] !== TOOL_USE || typeof block['name'] !== 'string' || !block['name'].startsWith(MCP_TOOL_PREFIX)) return null;
    const rest = block['name'].slice(MCP_TOOL_PREFIX.length);
    const end = rest.indexOf(MCP_NAME_SEPARATOR);
    return end > 0 ? rest.slice(0, end) : null;
}

// Each server's calls in a transcript's lines; a line that is not JSON, or holds no tool_use block, counts none.
export function callsIn(lines: Iterable<string>, into: Record<string, number> = {}): Record<string, number>
{
    for (const line of lines)
    {
        if (!line.includes(TOOL_USE)) continue;
        let record: unknown;
        try { record = JSON.parse(line); } catch { continue; }
        const message = isRecord(record) ? record['message'] : undefined;
        const content = isRecord(message) ? message['content'] : undefined;
        for (const block of Array.isArray(content) ? content : [])
        {
            const server = serverOf(block);
            if (server) into[server] = (into[server] ?? 0) + 1;
        }
    }
    return into;
}

// The managed servers registered here with no call: not the user's own, and not a parent folder's.
export const unusedServers = <Registration extends UsageRegistration>(registrations: Registration[], calls: Record<string, number>): Registration[] =>
    registrations.filter((registration) => registration.rowId && !registration.own && registration.scope !== INHERITED_SCOPE && !calls[toolServerName(registration.name)]);
