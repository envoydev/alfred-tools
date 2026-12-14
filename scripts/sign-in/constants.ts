// The values sign-in/ shares: the client's bin and flag, the time it may wait, the scopes and the words it prints.
export const CLIENT_BIN = 'mcp-remote-client';
// npx with no prompt for a package it fetches, `-p` naming that package; cmd /c is the shell that runs npx on Windows
export const NPX = 'npx';
export const NPX_FLAGS = ['-y', '-p'] as const;
export const CMD_RUN = ['cmd', '/c'] as const;
// taskkill's flags that stop a process and everything it started
export const TASKKILL_TREE = ['/T', '/F'] as const;
export const AUTH_TIMEOUT_FLAG = '--auth-timeout';
// the browser sign-in may take five minutes; the run is allowed that and the npx start on top, and ends before the Bash
// tool's own 330000 (the commands) so the failure line is printed, never cut off with the harness's kill
export const AUTH_TIMEOUT_SECONDS = 300;
export const RUN_TIMEOUT_MS = 320000;
export const TIMEOUT_ERROR_CODE = 'ETIMEDOUT';
// mcp-remote keeps a sign-in as <config dir>/mcp-remote-v1/<md5 of the server URL>_tokens.json (docs/sources.md)
export const TOKENS_SUFFIX = '_tokens.json';
export const SCOPES: readonly string[] = ['project', 'local', 'user'];
export const USAGE = 'usage: sign-in.mjs <name> <project|local|user>';
export const EXIT_CODE = { ok: 0, failed: 1, usage: 2 } as const;
export const LINE = {
    signedIn: 'signed in',
    notSharedForm: 'not the shared sign-in form (mcp-remote with its sign-in folder) - nothing to sign in',
    notNamed: "an older sign-in form, whose client shows an app name ('MCP CLI Proxy' up to 0.12, 'Claude Code' in 0.13.1-0.13.2) - run /alfred-tools:update first (sign-in-name)",
    noTokens: 'the client finished but no sign-in was stored',
} as const;
// the lines mcp-remote writes to stderr (docs/sources.md, mcp-remote-client): the authorize block, whose next line is
// the URL, and the one that follows when no browser could be opened; each is `[<pid>] <text>`
export const AUTHORIZE_MARKER = 'Please authorize this client by visiting:';
export const NO_BROWSER_MARKER = 'Could not open a browser automatically';
export const PID_PREFIX_PATTERN = /^\[\d+\]\s*/;
export const LINK_PROTOCOL = 'https:';
// white space, or a control character a terminal would act on: a link holding one is not printed
export const UNSAFE_LINK_CHARACTER = /[\s\u0000-\u001f\u007f-\u009f]/;
// a stderr line longer than this is no marker and no URL of the client's; it is skipped unread (an authorize URL with its
// state and challenge runs to a few hundred characters, a long scope list to a few thousand)
export const MAX_LINE_LENGTH = 65536;
// what a failed run names of the client's stderr: the last REASON_LINE_LIMIT lines that say what went wrong, each cut to
// REASON_LENGTH_LIMIT characters, joined by REASON_SEPARATOR. A stack line is no reason, a URL's query (state, code) never
// leaves, nor does a value after a secret's name (SECRET_PATTERN), and a control character a terminal would act on is dropped.
export const REASON_PATTERN = /error|rejected|refused|denied|invalid|failed|no value for|no usable name/i;
export const STACK_LINE_PATTERN = /^(?:\[\d+\])?\s+at\s/;
export const URL_QUERY_PATTERN = /\?\S*/g;
// a secret a line may hold outside a URL query - `code=...`, `"access_token":"..."`, `password = ...` - cut from its value to the end of the word
export const SECRET_PATTERN = /\b(code|state|\w*token|\w*secret|code_verifier|password)["']?\s*[=:]\s*\S+/gi;
export const REDACTED = '<redacted>';
export const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f-\u009f]/g;
export const REASON_LINE_LIMIT = 3;
export const REASON_LENGTH_LIMIT = 300;
export const REASON_SEPARATOR = ' | ';
// how long a stopped client gets to exit on SIGTERM before it is killed
export const KILL_GRACE_MS = 5000;
// after the client exits, a grandchild that kept its stderr pipe open is given this long before the pipe is closed on it
export const STDERR_GRACE_MS = 2000;
// 128 plus the signal number: what a shell reports for a process the signal stopped
export const SIGNAL_EXIT_CODE: ReadonlyMap<NodeJS.Signals, number> = new Map([['SIGINT', 130], ['SIGTERM', 143]]);
