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
// a registration of the parent folder's .mcp.json is that folder's to change
export const INHERITED_SCOPE = 'inherited';
