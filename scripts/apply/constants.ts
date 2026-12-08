// The named values apply/ reads.

// A .gitignore that keeps everything in its folder out of git.
export const GITIGNORE_ALL = '*\n';
// What ensureCommonjs writes as <root>/package.json, so mcp-headers.js and mcp-bridge.js load as CommonJS there.
export const COMMONJS_PACKAGE_JSON = '{"type":"commonjs"}\n';
// The file a same-name replace saves the old registration to in <tmp>, before it removes it.
export const ROLLBACK_FILE = 'rollback.json';
// How long one runtime fetch (npm, uvx, docker) may run: a first download can take minutes.
export const FETCH_LIMIT_MS = 1800000;
// How long a server stopped with SIGTERM gets before SIGKILL.
export const KILL_AFTER_MS = 5000;
