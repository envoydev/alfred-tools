// The usage read's named values (docs/sources.md, 'Claude Code - where a folder's sessions are kept').

// The newest sessions read, and the fewest that say anything: a server new since then shows as unused until it is used.
export const SESSION_COUNT = 10;
export const MIN_SESSIONS = 3;
// <config dir>/projects/<the folder, each character but a letter or a digit a dash>/<session>.jsonl, and a session's
// subagents in <session>/subagents/*.jsonl
export const PROJECTS_FOLDER = 'projects';
export const SUBAGENTS_FOLDER = 'subagents';
export const TRANSCRIPT_EXTENSION = '.jsonl';
export const FOLDER_NAME_UNSAFE = /[^a-zA-Z0-9]/g;
export const FOLDER_NAME_DASH = '-';
// A call of a server's tool is a tool_use block named mcp__<server>__<tool>, the server's name with every character but a
// letter, a digit, _ or - made _.
export const TOOL_USE = 'tool_use';
export const MCP_TOOL_PREFIX = 'mcp__';
export const MCP_NAME_SEPARATOR = '__';
export const TOOL_NAME_UNSAFE = /[^a-zA-Z0-9_-]/g;
export const TOOL_NAME_UNDERSCORE = '_';
// Not judged by one folder's sessions: a parent folder's .mcp.json is that folder's to change, and a Global (user scope)
// server may be used in other folders.
export const UNJUDGED_SCOPES: ReadonlySet<string> = new Set(['inherited', 'user']);
// A transcript is read in chunks, a line at a time; a line longer than MAX_LINE_BYTES (a pasted file, an image) is
// skipped whole - a tool_use record is short.
export const READ_CHUNK_BYTES = 1024 * 1024;
export const MAX_LINE_BYTES = 4 * 1024 * 1024;
export const NEWLINE = 0x0a;
