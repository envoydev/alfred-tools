// The shapes of the usage read: the MCP tool calls per server in the newest sessions Claude Code kept for a folder.

// How many sessions were read, and each server's calls in them, keyed by the name its tools carry (mcp__<name>__<tool>).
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
