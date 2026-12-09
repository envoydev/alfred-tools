// The shapes of the usage read: the MCP tool calls per server in the newest sessions Claude Code kept for a folder.

// How many sessions were read, and the calls of each server tool in them, keyed by the tool's name (mcp__<server>__<tool>).
export interface Usage
{
    sessions: number; // stored - do not rename
    calls: Record<string, number>; // stored - do not rename
}

// The part of a registration the note reads.
export interface UsageRegistration
{
    name: string;
    scope: string;
    rowId: string | null;
    own?: boolean | undefined;
}
