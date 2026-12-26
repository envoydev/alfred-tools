// The named values core/ reads: how a command is looked up and quoted on Windows, the claude CLI's limits, the names
// a temp-folder write refuses, the grace at an async entry's end, and the names several features share: a root folder's, the recommended mark, .mcp.json,
// the scope list and the files a step writes or hands on.

// ---- Windows command lines (cmd-line.ts) ----------------------------------------------------------------------------
export const PATH_LIST_SEPARATOR = ';';
export const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD';
export const PATH_SEPARATOR_PATTERN = /[\\/]/;
// a PATH entry written in double quotes, which cmd.exe reads without them
export const QUOTED_PATH_ENTRY_PATTERN = /^"(.*)"$/;
// a file cmd.exe reads a second time through its %*: a .cmd or .bat
export const SHIM_FILE_PATTERN = /\.(?:cmd|bat)$/i;
// the name rule, used only when the name resolves to no file: npm, npx, pnpm and yarn are shims on Windows
export const SHIM_NAME_PATTERN = /^(?:(?:npm|npx|pnpm|yarn)|.*\.(?:cmd|bat))$/i;
// a launch through cmd.exe: the program cmd or cmd.exe, then /c before the program it starts
export const CMD_PROGRAM_PATTERN = /^cmd(\.exe)?$/i;
export const CMD_RUN_FLAG_PATTERN = /^\/c$/i;
// the characters cmd.exe reads as its own, each escaped with a caret (cross-spawn 7.0.6's metaCharsRegExp)
export const CMD_META_PATTERN = /([()\][%!^"`<>&|;, *?])/g;

// ---- the machine (machine.ts) ---------------------------------------------------------------------------------------
// the endings `which` tries on Windows, the bare name first
export const WHICH_EXTENSIONS = ['', '.exe', '.cmd', '.bat'] as const;
// npm and npx are .cmd shims on Windows: a shell is what runs them
export const SHELL_RUN_PATTERN = /^(npm|npx)$/;

// ---- the claude CLI (claude-cli.ts) ---------------------------------------------------------------------------------
export const CLI_TIMEOUT_MS = 120000;
export const CLI_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

// ---- the end of an async entry (exit.ts) ------------------------------------------------------------------------------
// how long a handle that stays open may hold the process after its command settled
export const EXIT_GRACE_MS = 2000;

// ---- a write into a temp folder (temp-write.ts) ---------------------------------------------------------------------
// the last parts of a path that name no file
export const NO_FILE_NAMES = new Set(['', '.', '..']);

// ---- a root folder's names (roots/roots.ts re-exports FILES, ROOT_NAME, FORMER_ROOT_NAME) ---------------------------
// what mcp-bridge.js does, for the plan's write-bridge step: one file serves a URL bridge and a stdio key launcher
export const BRIDGE_WHY = 'fills a hosted URL or starts a stdio server with its key from .mcps-secrets each time the server starts';
export const BRIDGE_RENDER = "this plugin's bridge: it fills a hosted URL or starts a stdio server with its key";
// the files a root folder holds, and the roots map's name in the plugin's data folder
export const FILES = { secrets: '.mcps-secrets', helper: 'mcp-headers.js', record: 'preferred-tools.json', map: 'roots.json', bridge: 'mcp-bridge.js', list: 'mcps.json', signIns: 'mcp-remote-v1', signInHome: 'sign-in', namedSignInHome: 'oauth', serenaContext: 'serena-context.yml', macosExclude: 'macos-mcp.toml' };
// the root folder's name, and the one this plugin gave it under its former name (preferred-tools until 0.4.0, spec D3)
export const ROOT_NAME = '.alfred-tools';
export const FORMER_ROOT_NAME = '.preferred-tools';
// alfred-code's data folder in a project or the home: its workspace record sits in it, and it can serve as a root
export const ALFRED_DATA = '.alfred';

// ---- a question's options (plan/, inventory/ and update/ mark the recommended one) ----------------------------------
// the mark on a recommended option's label: every question builder adds it, and plan/record-resolve.ts takes it off
export const RECOMMENDED_SUFFIX = ' (Recommended)';
// the answers to 'who looks after this server' (spec D6), stored in a registration's record and a list's `own`
export const CHOICE = { own: 'own', manage: 'manage', add: 'add' } as const;

// ---- Claude Code's files (core/, fix/, inventory/ and mcps-list/ read or name them) ---------------------------------
// the project's shared file of MCP servers, at a project's root and at a plugin's
export const MCP_JSON = '.mcp.json';
export const LSP_JSON = '.lsp.json';

// ---- files a step writes or hands on (apply/ names them; fix/, entries/ and update/ write the same) -----------------
// git's ignore file, written in a root, a data folder or serena's home
export const GITIGNORE_FILE = '.gitignore';
// npm's package file: ensureCommonjs writes one in a root
export const PACKAGE_JSON = 'package.json';
// the fetch job an apply leaves in <tmp> for fetch.ts
export const FETCH_FILE = 'fetch.json';

// ---- a registration's scopes (inventory/ and plan/ read them) -------------------------------------------------------
// every scope a registration or a plugin install can have, in the inventory table's column order
export const ALL_SCOPES: readonly string[] = ['local', 'project', 'user'];

// ---- The plugin root (plugin-root.ts) -------------------------------------------------------------------------------
// The file that marks the plugin's root folder: a bundle in dist/ finds the catalog and the copied files by walking up to it
export const PLUGIN_MANIFEST = '.claude-plugin/plugin.json';

// a Windows network path, \\server\share or \\?\UNC\..., never the local \\?\C:\ form
export const NETWORK_PATH = /^\\\\(?:\?\\UNC\\|(?![?.]\\))/i;
