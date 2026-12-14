// The values entries/ names: the flags and argument places of the launches it builds and reads, and the patterns that read them.

// Read back from an installed entry (currentOf), and edited by a change of the answer (plan/pick/entry.ts).
export const EXECUTABLE_PATH_FLAG = '--executable-path';
export const API_KEY_FLAG = '--api-key';

// Claude Code's server field that keeps a server's tools behind tool search when false (2.1.287 and later). A route sets it
// in the catalog; the registration holds it as written, and Cursor's copy of the entry goes without it (scripts/cursor's
// CLAUDE_ONLY_KEYS).
export const ALWAYS_LOAD_KEY = 'alwaysLoad';

// A bridge launch, `node <path>/mcp-bridge.js <template> <KEY> <SCHEME> <pkg> [<root>] [--header <pair>]...`: each
// argument's place counted from the bridge's own path.
export const BRIDGE_SLOT = { path: 0, template: 1, keyName: 2, scheme: 3, packageSpec: 4, globalRoot: 5 } as const;
// the command a bridge, a launcher and a helper run under
export const NODE_COMMAND = 'node';

// macos-mcp's own config file under the home: when it is there, turning a tool off makes the server read the root's file in
// its place (spec D4)
export const MACOS_USER_CONFIG = ['.macos-mcp', 'config.toml'] as const;

// The separators that end a folder path: a root written with one still names the same folder
export const TRAILING_SEPARATORS = /[\\/]+$/;

// A stdio key launcher, `node <path>/mcp-bridge.js --run <ENV>=<KEY_NAME>[?] [<global root>] -- <command> <args>...`: the
// bridge's own flag, the end of its own arguments and the mark of an optional key. RUN_PAIR is the bridge's pattern for
// the `<ENV>=<KEY_NAME>[?]` argument.
export const RUN = { flag: '--run', end: '--', optional: '?' } as const;
// the ENV names the bridge keeps for itself (its RESERVED_ENV): a launcher naming one is not a launcher.
export const RUN_RESERVED_ENV = /^PT_BRIDGE_/;
export const RUN_PAIR = /^([A-Za-z_][A-Za-z0-9_]*)=([A-Za-z_][A-Za-z0-9_]*)(\?)?$/;

// A script file in a helper command's arguments
export const SCRIPT_FILE = /\.[cm]?js$/i;

// A hand-built key helper beside this plugin's mcp-headers.js: `mcp-headers-<anything>.js|.cjs|.mjs` (the user's own, as for
// my-sonarqube). The plugin's own two files never match it.
export const FOREIGN_HELPER_FILE = /^mcp-headers-.+\.[cm]?js$/i;

// A helper or bridge launch's flag before each header pair, and the characters a pair's text splits at: `NAME=VAR` names an
// entry of .mcps-secrets, `NAME:value` is a fixed value (the helper's parsePairs reads them the same way).
export const HEADER_FLAG = '--header';
export const PAIR_SEPARATOR = /[=:]/;

// mcp-remote's OAuth client (ruling 15, the user, 2026-12-10: no app name at all). The flag overrides the client metadata
// mcp-remote sends when it registers (docs/sources.md, 'mcp-remote - the name a service sees'): no name, a local link in
// place of its project link, and no software id. Two servers refuse an empty name. GitLab ('client_name is too long', and
// it puts its own '[Unverified Dynamic Application]' before any name) keeps the name 'Claude Code'. Atlassian's v2 auth
// server (HTTP 400 invalid_client, 'Could not create dynamic client'; docs/sources.md, 2026-12-14) gets the user's own name
// from .mcps-secrets (0.13.6, CLIENT_NAME below), through the bridge, never from a registration.
// The client is saved per URL and reused whatever the flag says, so this form keeps its sign-in in a folder of its own,
// <root>/sign-in/ (FILES.signInHome); 0.13.1-0.13.2 used <root>/oauth/ (FILES.namedSignInHome).
export const SIGN_IN_CLIENT = {
    flag: '--static-oauth-client-metadata',
    name: 'Claude Code',
    nameless: '{"client_name":"","client_uri":"http://localhost","software_id":"","software_version":""}',
    named: '{"client_name":"Claude Code","client_uri":"http://localhost","software_id":"","software_version":""}',
    namedPath: /\/api\/v4\/mcp\/?$/,
    userNamedHost: 'mcp.atlassian.com',
} as const;

// Atlassian's sign-in starts through the bridge's client-name mode (bridge 8, the user's ruling 2026-12-14, 'Let's add in MCP
// secrets the name for the account'): `node <path>/mcp-bridge.js --client-name <KEY_NAME> [<global root>] -- <command> <args>...`.
// The bridge reads KEY_NAME from .mcps-secrets at each start, cleans it (UNSAFE_NAME_CHARACTERS) and appends the client
// metadata flag to the command. The name is a person's, never a credential: the key's name carries none of keys.ts's
// credential words.
// The names a product registers under: Claude Code's own, and mcp-remote's default where no client metadata is given. Neither is the
// user's, so an Atlassian sign-in holding one inline waits for the name in .mcps-secrets as one holding none does.
export const PRODUCT_CLIENT_NAMES: readonly string[] = ['Claude Code', 'MCP CLI Proxy'];
export const CLIENT_NAME = { flag: '--client-name', keyName: 'ATLASSIAN_CLIENT_NAME', end: '--', row: 'atlassian' } as const;

// Characters a client name never holds: cmd.exe acts on & | < > ^ % outside quotes, and on ! where delayed expansion is on, and the escaped quotes of the JSON flip
// its quote state inside `cmd /c npx ...` (Windows); a double quote and a control character have no place in a name either.
// A copy of it is in scripts/copied/mcp-bridge.js, which cleans the name at each start (tests/lint.ts checks they are equal).
export const UNSAFE_NAME_CHARACTERS = /[&|<>^%!"\u0000-\u001f\u007f-\u009f]/g;
