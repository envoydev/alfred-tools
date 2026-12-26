// The rules tests/lint.ts applies, apart from the lint so a test can feed each one a bad line: the command rules over
// commands/, skills/ and README.md (a command runs the bundles in dist/, built from scripts/ by npm run build), the
// copied files' first lines, and the names rules over scripts/.
import path from 'node:path';
import ts from 'typescript';

// a script call must go through the plugin root: `node` then a plugin folder reached any other way
export const PLUGIN_ROOT_CALL = /\bnode\s+(?!"\$\{CLAUDE_PLUGIN_ROOT\}\/)["']?(\.\/)?(?:scripts|dist)\//;

// allowed-tools is a pre-approval, so it never covers a call that changes an install: the CLI's own prompt is the guard
// beside the command's written ask. A script that writes is listed only with a read-only flag.
// fetch downloads and runs a package's own install, and sign-in opens a browser and writes tokens, so both count as a write; cursor-mcp.ts writes Cursor's files
// update --check, and --questions without --no-refresh, refresh the marketplaces (claude plugin marketplace update): a write.
export const WRITES = /(?:scripts|dist)\/(?:apply|fetch|sign-in)\.(?:ts|mjs)|cursor-mcp\.ts|(?:scripts|dist)\/(?:fix|update)\.(?:ts|mjs)"\s*(?:\*|--apply|\))|(?:scripts|dist)\/update\.(?:ts|mjs)"\s*(?:--check|--questions(?! --no-refresh))/;

// A call of an entry that reads the roots map and the records: a line of a code block or a backticked one in prose.
export const CALL = /(?:node "\$\{CLAUDE_PLUGIN_ROOT\}\/dist\/|`)(inventory|plan|apply|fix|update)\.mjs"?\s+([^`\n]*)/g;

// Node's own recursive copy and removal, which scripts/ never calls: core/tree.ts says why
export const NODE_TREE_CALL = /\b(?:cpSync|rmSync)\s*\(/;

// The bundles run on Node 22.18 and newer: each command says what an older Node prints and what to tell the user, before
// its first script call in the body. Read with its line breaks folded, since prose wraps.
export const OLD_NODE = 'If a script fails to start with a `SyntaxError`, a `TypeError` that names a missing function, or an error naming a `node:` module, stop and tell the user: alfred-tools needs Node 22.18 or newer - `node --version` shows yours.';

export const FIRST_CALL = 'node "${CLAUDE_PLUGIN_ROOT}/dist/';

// a call left on a source entry, which a user's Node may not run
export const OLD_ENTRY_CALL = /\bnode\s+["']?[^\s"']*scripts\/[a-z-]+\.ts/;

// a home folder of a real user on macOS, Linux or Windows; a placeholder (<you>, ${USER}, a glob) is no path
export const LOCAL_PATH = /\/Users\/[^\/\\\s'"`<>${}*]+\/|\/home\/[^\/\\\s'"`<>${}*]+\/|C:\\Users\\[^\/\\\s'"`<>${}*]+\\(?!<)/;

// every command is manual: disable-model-invocation: true in its frontmatter keeps its description out of every session
export const isManualCommand = (text: string): boolean =>
    /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1]?.split('\n').some((line) => /^disable-model-invocation:\s*true\s*$/.test(line)) ?? false;

// a catalog file named in a command line that runs node or passes --catalog
export const CATALOG_PATH = /(?<!CLAUDE_PLUGIN_ROOT\}\/)catalog\/[a-z-]+\.json/;

// a read-only flag of a bundle call, which must be its first argument
export const READ_ONLY_FLAG = /--(?:detect|questions|check)\b/;

// the first line of each copied file, which carries its version
export const HELPER_FIRST_LINE = /^\/\/ alfred-tools mcp-headers (\d+)\r?$/m;
export const BRIDGE_FIRST_LINE = /^\/\/ alfred-tools mcp-bridge (\d+)\r?$/m;
export const SERENA_FIRST_LINE = /^# alfred-tools serena-context (\d+)\r?$/;

// the one-letter names scripts/ may use, and the abbreviations it may not
export const ONE_LETTER_OK = new Set(['i', 'j', 'k', '_']);
export const ABBREVIATIONS = new Set(['inv', 'res', 'ret', 'opts', 'cfg', 'fn', 'cb', 'obj', 'arr', 'str', 'val', 'acc', 'cur', 'idx', 'el', 'tmpl', 'rctx', 'ws', 'ctx']);
// i, j and k name a numeric index only: a for loop's counter, the result of an index lookup, the index parameter of an
// array callback, a parameter typed number, or the index of `for (const [i, item] of list.entries())` (never a key of
// `Object.entries(object)`). INDEX_CALLBACKS gives each callback's index parameter by its position.
export const INDEX_LOOKUPS = new Set(['indexOf', 'lastIndexOf', 'findIndex', 'findLastIndex']);
export const INDEX_CALLBACKS: Record<string, number> = { map: 1, flatMap: 1, filter: 1, forEach: 1, find: 1, findIndex: 1, findLast: 1, findLastIndex: 1, some: 1, every: 1, reduce: 2 };

// Every call of a script that reads the roots map and the records carries the plugin's data folder (spec D2, D6), and a
// read-only flag stays first, so the allowed-tools patterns (`--detect *`, `--questions *`, `--check *`) still match. A
// call is a line of a code block or a backticked one in prose; the allowed-tools line itself is not a call.
export const DATA = '--data "${CLAUDE_PLUGIN_DATA}"';
export const dataCallProblems = (line: string): string[] =>
{
    if (/^allowed-tools:/.test(line)) return [];
    const problems: string[] = [];
    for (const match of line.matchAll(CALL))
    {
        if (!match[2]!.includes(DATA)) problems.push(`${match[1]}.mjs call without ${DATA}`);
        const readOnlyFlag = READ_ONLY_FLAG.exec(match[2]!);
        if (readOnlyFlag && readOnlyFlag.index !== 0) problems.push(`${match[1]}.mjs call - ${readOnlyFlag[0]} must be its first argument`);
    }
    return problems;
};

// Public repo: no absolute local path and no home directory in anything shipped. The folders tests/, docs/ and .claude/
// are not shipped, so they may hold one. `file` is the path relative to the repo root.
export const localPathProblem = (file: string, body: string): string | undefined =>
{
    const match = body.match(LOCAL_PATH);
    if (!match) return undefined;
    if (['tests', 'docs', '.claude'].some((folder) => file.startsWith(folder + path.sep))) return undefined;
    return `${file}: absolute local path ${match[0]}`;
};

// i, j and k name an index only (INDEX_LOOKUPS and INDEX_CALLBACKS above): isIndex says whether a variable, parameter or
// binding element is one.
const calledName = (call: ts.Node): string | null => ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : null;
const holdsLookup = (node: ts.Node): boolean => (calledName(node) !== null && INDEX_LOOKUPS.has(calledName(node)!)) || (ts.forEachChild(node, (child) => holdsLookup(child) || undefined) ?? false);
export function isIndex(node: ts.Node): boolean
{
    if (ts.isVariableDeclaration(node))
        return (ts.isVariableDeclarationList(node.parent) && ts.isForStatement(node.parent.parent)) || (node.initializer !== undefined && holdsLookup(node.initializer));
    if (ts.isParameter(node))
    {
        if (node.type && node.type.kind === ts.SyntaxKind.NumberKeyword) return true;
        const callback = node.parent;
        const call = callback.parent;
        const at = INDEX_CALLBACKS[calledName(call) ?? ''];
        return (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) && at !== undefined && callback.parameters.indexOf(node) === at;
    }
    if (ts.isBindingElement(node))
    {
        const pattern = node.parent;
        const loop = pattern.parent && pattern.parent.parent && pattern.parent.parent.parent;
        return ts.isArrayBindingPattern(pattern) && pattern.elements.indexOf(node) === 0 && loop !== undefined && ts.isForOfStatement(loop) && calledName(loop.expression) === 'entries' && (loop.expression as ts.CallExpression).arguments.length === 0;
    }
    return false;
}
