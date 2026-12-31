// The words of asks-other.ts that record.ts reads back.

// The description of a host question's default host option: its label is the host. A region choice carries its host in
// its description instead.
export const DEFAULT_HOST_DESCRIPTION = 'the hosted service';

// The which-answers question: how many options it holds, and what 'Another one' answers.
export const REWIND_MAX_OPTIONS = 4;
export const REWIND_ANOTHER = 'another';

// The apps question's choices (spec D2): each label, its description and the apps it answers.
export const BOTH_APPS = { label: 'Claude Code and Cursor', description: "each server is written to .mcp.json or your account and to Cursor's mcp.json", value: ['claude', 'cursor'] };
export const CLAUDE_ONLY = { label: 'Claude Code only', description: 'Cursor is left as it is', value: ['claude'] };
export const CURSOR_ONLY = { label: 'Cursor only', description: "each server is written to Cursor's mcp.json; Claude Code gets no server, only the rule that keeps its sessions out of the key files", value: ['cursor'] };
