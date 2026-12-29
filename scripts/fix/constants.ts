// The named values fix/ reads.
import { CLIENT_NAME } from '../entries/constants.ts';
import { FILES } from '../core/constants.ts';
import type { SwitchFlag, ValueFlag } from './types.ts';

// A token field that is one ${VAR} and nothing else; its one group is the variable's name.
export const ONE_VAR = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/;

// What a sign-in-name finding says where an Atlassian sign-in needs its name and .mcps-secrets holds no value for it.
export const nameBlockOf = (file: string): string => `write your name as ${CLIENT_NAME.keyName}=<name> in ${file}, then run /alfred-tools:update`;

// What a name line finding tells the user to do after writing the name, by what waits for it.
export const NAME_LINE_NEXT = {
    move: 'write your name after it, then run /alfred-tools:update',
    bridge: 'write your name after it - the bridge reads it at each start, so restart the server after you write it',
    plain: "write your name after it - it is used when atlassian signs in through the shared sign-in (Atlassian's v2 server needs one)",
} as const;

// Why a key file's name line is wanted, strongest first: a move onto the bridge form waits for the name, the bridge form reads it at
// each start, and a plain or keyed entry uses it only once it signs in through the shared sign-in.
export const NAME_MODE = { move: 'move', bridge: 'bridge', plain: 'plain' } as const;
export const NAME_MODE_ORDER: readonly string[] = [NAME_MODE.move, NAME_MODE.bridge, NAME_MODE.plain];

// What it says where the bridge or the key file the move needs cannot be used as they are.
export const rootIgnoreBlockOf = (reason: string): string => `${reason} - run /alfred-tools:fix (root-ignore) first`;
export const bridgeEditedBlockOf = (root: string): string => `mcp-bridge.js in ${root} changed since alfred-tools wrote it - run /alfred-tools:fix (helper-stale) first`;
export const rootMismatchBlockOf = (own: string, family: string, root: string): string => `its sign-in is kept in ${own}, not in the ${family} root ${root}, where the bridge goes - run /alfred-tools:configure to move it there`;
export const noRootBlockOf = (family: string): string => `no ${family} root folder is known, so the bridge has nowhere to go - run /alfred-tools:configure to set one`;

// The fix rows fix/'s code names, by their catalog/fixes.json id.
export const FIX_ID = {
    context7KeyEnv: 'context7-key-env', context7AlwaysLoad: 'context7-always-load', sentryAuthEnv: 'sentry-auth-env', keyToLauncher: 'key-to-launcher', retiredServer: 'retired-server', macosConfig: 'macos-config', startTimeout: 'start-timeout',
    serenaContext: 'serena-context', serenaProjectFolder: 'serena-project-folder', listImport: 'list-import', retiredPlugin: 'retired-plugin', lspBinary: 'lsp-binary', readGuard: 'read-guard',
    clientDrift: 'client-drift', helperForeign: 'helper-foreign', helperForeignFile: 'helper-foreign-file', helperMissing: 'helper-missing', signInName: 'sign-in-name', atlassianV2: 'atlassian-v2', cursorBridge: 'cursor-bridge', projectMoved: 'project-moved', serenaLanguageServers: 'serena-empty-language-servers',
} as const;

// The answers that settle an open client-drift, in the order a line names them: 'leave' is never one.
export const DRIFT_SETTLING = ['restore', 'keep', 'drop'] as const;

// The upgrade rows that write a changed Cursor copy, so each waits for an open client-drift.
export const DRIFT_WAITING: ReadonlySet<string> = new Set([FIX_ID.keyToLauncher, FIX_ID.signInName, FIX_ID.atlassianV2, FIX_ID.cursorBridge]);

// What a cursor-bridge finding says where the entry's helper is in another folder than the root the bridge goes to.
export const helperElsewhereBlockOf = (own: string, family: string, root: string): string => `its entry reads the key through a helper in ${own}, not in the ${family} root ${root}, where the bridge goes - remove it with /alfred-tools:configure, then add it again with /alfred-tools:install`;

// A version that is three numbers and nothing else.
export const PLAIN_VERSION = /^\d+\.\d+\.\d+$/;

// What a cursor-bridge finding says.
export const CURSOR_BRIDGE_FOUND = 'kept for Cursor alone, its entry reads the key through a helper Cursor does not run, so Cursor connects without the key - it gets mcp-bridge.js, which reads the key at each start';

// The scopes whose stdio key a launcher carries: a committed Project file takes none.
export const LAUNCHER_SCOPES = ['local', 'user'] as const;

// A retired server's decline id (spec D3): `mcp:<name>`, and at local and project scope `:<project>` - the first hex
// characters of the SHA-256 of the project's absolute path - so a decline in one project never silences another's.
export const DECLINE = { prefix: 'mcp:', hash: 'sha256', hexLength: 12, userScope: 'user' } as const;

// What the read guard's two rules leave open, residual by the user's ruling (2026-11-19, 'Record as residual'): named at
// the end of every read-guard finding. The sandbox runs on macOS, Linux and WSL2, never on native Windows.
export const READ_GUARD_RESIDUAL = {
    sandboxed: ' - a recursive grep or a script that opens the file still reads it unless Claude Code\'s sandbox is on (/sandbox)',
    win32: ' - a recursive grep or a script that opens the file still reads it: native Windows has no sandbox (WSL2 has)',
} as const;

// lsp-binary: the install that gives typescript-language-server a TypeScript with a tsserver.js, the command it is for, and
// the package and folder names its TypeScript is found by. TypeScript 7 ships no lib/tsserver.js, and the server reads one
// from the TypeScript installed beside it.
export const TYPESCRIPT_SERVER = { command: 'typescript-language-server', install: 'npm install -g typescript@6', tsserver: ['lib', 'tsserver.js'], module: 'typescript-language-server', package: 'typescript', modules: 'node_modules' } as const;
// The node_modules folder a realpath of the server sits in; its one group is that folder.
export const NODE_MODULES_OF_SERVER = new RegExp(`^(.*[\\\\/]${TYPESCRIPT_SERVER.modules})[\\\\/]${TYPESCRIPT_SERVER.module}(?:[\\\\/]|$)`);
// csharp-ls lands in <home>/.dotnet/tools, off PATH until the user adds that folder; the tool needs dotnet.
export const CSHARP_SERVER = { command: 'csharp-ls', folder: ['.dotnet', 'tools'], runtime: 'dotnet' } as const;

// The fix command's flags, each word with the FixArgs field it sets: one that stands alone, and one that takes the next word.
export const SWITCH_FLAGS: ReadonlyMap<string, SwitchFlag> = new Map<string, SwitchFlag>([['--detect', 'detect'], ['--questions', 'questions'], ['--json', 'json']]);
export const VALUE_FLAGS: ReadonlyMap<string, ValueFlag> = new Map<string, ValueFlag>([['--apply', 'apply'], ['--only', 'only'], ['--input', 'input'], ['--project', 'project'], ['--tmp', 'tmp'], ['--data', 'data']]);

// Atlassian's v1 endpoints (/v1/mcp, /v1/mcp/authv2, /v1/sse): v2 is the recommended one, and from 2027-03-01 a v1
// connection serves v2's tools, where a client may need to clear its saved client to sign in (docs/sources.md, 'Atlassian -
// Rovo MCP server'). atlassian-v2 moves an entry to the catalog's v2 URL.
export const ATLASSIAN_V1 = { row: 'atlassian', host: 'mcp.atlassian.com', pathPrefix: '/v1/' } as const;

// serena-empty-language-servers: the project files serena reads, the local one first (it overrides the other); the extension
// each language's files carry, in the order a tie is broken by; and how many tracked files make a language count.
export const SERENA_PROJECT_FILES = ['project.local.yml', 'project.yml'] as const;
export const LANGUAGE_BY_EXTENSION: ReadonlyMap<string, string> = new Map<string, string>([['.cs', 'csharp'], ['.ts', 'typescript'], ['.tsx', 'typescript'], ['.js', 'typescript'], ['.py', 'python'], ['.go', 'go'], ['.rs', 'rust'], ['.java', 'java']]);
export const LANGUAGE_MIN_FILES = 5;

// client-drift's Keep guard (keep-guard.ts): the dotted-path prefixes it reads, and the header names that say a
// credential where kept.ts's key test does not.
export const ARGS_PREFIX = 'args.';
export const HEADERS_PREFIX = 'headers.';
export const ENV_PREFIX = 'env.';
// an arg that is a flag, and one that carries its value after '='
export const FLAG = /^--?[A-Za-z]/;
export const JOINED_FLAG = /^(--?[A-Za-z][^=]*)=([\s\S]*)$/;
export const CREDENTIAL_HEADER = /authorization|cookie|session|signature/i;
// What the guard counts beyond the mask's names: an env name or a flag whose last word is PAT (never PATH or COMPAT),
// the flags that give a request header, and a header argument's name and value.
export const PAT_NAME = /(?:^|[-_.])pat$/i;
export const HEADER_ARG_FLAGS: ReadonlySet<string> = new Set(['--header', '-H']);
export const HEADER_ARG = /^([^:=]+)[:=]([\s\S]*)$/;

// project-moved: the files that say a root folder holds the user's, by name only ('.secrets' is the 0.1.x key file), and the
// files the plugin copies into a root.
export const USER_FILES: readonly string[] = [FILES.list, FILES.secrets, FILES.record, '.secrets'];
// Where the writers put them, as a path below a root: serena's context file also sits in serena's own folder, the data
// folder under the root that carries the server's name (entry.ts contextPathFor).
const literal = (name: string): string => name.replaceAll('.', '\\.');
export const PLUGIN_PATH = new RegExp(`^(?:${literal(FILES.helper)}|${literal(FILES.bridge)}|(?:[^/]+/)?${literal(FILES.serenaContext)})(?=$|['"\\s])`);
// What says a folder that is there was run from: a copied script directly in its root, and what a folder of the plugin's
// own under the root may hold while nothing has used it.
export const SCRIPT_PATH = new RegExp(`^(?:${literal(FILES.helper)}|${literal(FILES.bridge)})(?=$|['"\\s])`);
export const UNUSED_FOLDER_FILES: ReadonlySet<string> = new Set(['.gitignore', FILES.serenaContext]);
// a file a system writes into any folder it shows: it says nothing about what the folder holds
export const SYSTEM_FILES: ReadonlySet<string> = new Set(['.DS_Store']);
export const NOT_CONNECTED_NOTE = 'if that folder is on a disk that is not connected, connect it and run fix again instead';
// A project folder written from the home; where a path starts inside a quoted run of a file the reader refuses, and what
// stands before it in a command line or a flag; and what stands after a file's name.
export const HOME_WRITTEN = /^(?:~|\$\{(?:HOME|USERPROFILE)\})(?=[\\/]|$)/;
export const PATH_START = /^(?:~|\$\{|\/|[A-Za-z]:|\\\\)/;
export const BEFORE_PATH = /^[^'=]*['=]/;
// What starts a new path after a list delimiter, and a step up inside a path.
export const NEW_POSIX_PATH = /^[/~$]/;
export const NEW_WINDOWS_PATH = /^(?:[A-Za-z]:|[\\/~$])/;
export const PARENT_STEP = /(?:^|[\\/])\.\.(?:[\\/]|$)/;
// what a folder left behind may hold besides the plugin's copied files and still hold nothing of the user's
export const LEFT_OVER_FILES: ReadonlySet<string> = new Set(['package.json', '.gitignore', ...SYSTEM_FILES]);
// how many of a left folder's files a note names
export const NAMED_LEFT_FILES = 5;
// the end of serena's per-project folder value, as serena-config.ts writes it
export const PROJECT_FOLDERS_TAIL = 'projects/$projectFolderName';
// What follows a path inside the text that holds it: nothing that would make it a longer name.
export const NAME_GOES_ON = /^[A-Za-z0-9_-]/;
