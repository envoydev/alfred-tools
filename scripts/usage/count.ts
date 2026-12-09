// The usage read's logic: the session folder's name, the calls in a transcript's lines, and the servers with none.
import { isRecord } from '../core/guards.ts';
import { FOLDER_NAME_DASH, FOLDER_NAME_UNSAFE, UNJUDGED_SCOPES, MCP_NAME_SEPARATOR, MCP_TOOL_PREFIX, TOOL_NAME_UNDERSCORE, TOOL_NAME_UNSAFE, TOOL_USE } from './constants.ts';
import type { UsageRegistration } from './types.ts';

// The folder under <config dir>/projects/ that holds a project's sessions.
export const projectFolderName = (project: string): string => project.replace(FOLDER_NAME_UNSAFE, FOLDER_NAME_DASH);

// The name a server's tools carry: mcp__<this>__<tool>.
export const toolServerName = (name: string): string => name.replace(TOOL_NAME_UNSAFE, TOOL_NAME_UNDERSCORE);

// The server tool a tool_use block calls (mcp__<server>__<tool>), or null for a tool that is not a server's.
function serverToolOf(block: unknown): string | null
{
    if (!isRecord(block) || block['type'] !== TOOL_USE || typeof block['name'] !== 'string') return null;
    return block['name'].startsWith(MCP_TOOL_PREFIX) ? block['name'] : null;
}

// Each server tool's calls in a transcript's lines; a line that is not JSON, or holds no tool_use block, counts none.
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
            const tool = serverToolOf(block);
            if (tool) into[tool] = (into[tool] ?? 0) + 1;
        }
    }
    return into;
}

// The managed servers this folder registers with no call - matched by the whole prefix mcp__<name>__, so a name holding
// __ is matched too. Not the user's own, not a parent folder's, and not a Global one, which other folders may use.
export function unusedServers<Registration extends UsageRegistration>(registrations: Registration[], calls: Record<string, number>): Registration[]
{
    const tools = Object.keys(calls);
    return registrations.filter((registration) =>
    {
        if (!registration.rowId || registration.own || UNJUDGED_SCOPES.has(registration.scope)) return false;
        const prefix = `${MCP_TOOL_PREFIX}${toolServerName(registration.name)}${MCP_NAME_SEPARATOR}`;
        return !tools.some((tool) => tool.startsWith(prefix));
    });
}
