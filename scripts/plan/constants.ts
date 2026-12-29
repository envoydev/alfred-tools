// The plan's named values: those no one question builder or reader owns, and those a builder, the plan command or a
// shape check would otherwise declare beside its code.
import type { Family } from '../roots/types.ts';
import type { PlanMode } from './types.ts';

// AskUserQuestion's limits: the options one question holds, and the questions one call carries.
export const MAX_OPTIONS = 4;
export const MAX_QUESTIONS = 4;
// A per-project registration name is cut to this many characters.
export const MAX_NAME_LENGTH = 64;
// A per-project registration name: each run of characters a name may not hold becomes one dash, and dashes at its ends go.
export const NAME_UNSAFE_RUN = /[^A-Za-z0-9_-]+/g;
export const EDGE_DASHES = /^-+|-+$/g;
// The folder part of a per-project name when the project folder's name leaves nothing.
export const PROJECT_NAME_FALLBACK = 'project';

// The root questions (asks-roots.ts): one per scope family, its header and its text.
export const ROOT_HEADER: Record<Family, string> = { project: 'Project root', global: 'Global root' };
export const ROOT_TEXT: Record<Family, string> = {
    project: "Which folder holds this project's keys, key helper and tool data (project and local scope)?",
    global: 'Which folder holds the keys, key helper and tool data for every project (global scope)?',
};
// The scope question of a server set up for Cursor only (spec D3): Cursor's two files. One file serves Local and Project.
export const CURSOR_SCOPE_TEXT: Record<string, string> = {
    local: 'this project (.cursor/mcp.json in this folder, the one file Cursor has for Local and Project)',
    project: ".cursor/mcp.json in this folder - Cursor's file for this project; it names this machine's paths, so a teammate's clone points at yours, and never holds a key",
    user: "every project on this machine (Cursor's ~/.cursor/mcp.json)",
};

// A root folder in configure's pick (asks-tool.ts): its label, and what a move of it moves.
export const ROOT_LABEL: Record<Family, string> = { project: 'Project root folder', global: 'Global root folder' };
export const ROOT_MOVES: Record<Family, string> = { project: "this project's keys, key helper and tool data", global: 'the keys, key helper and tool data for every project' };

// What a user does about it wherever a plan or an ask says a child folder's session has no key (asks-keys.ts,
// PARENT_HELPER_IN_CHILD).
export const CHILD_FOLDER_REMEDY = 'start a session in the folder that holds `.mcp.json`, or move the server to Global with configure';

// The picks file's fields (files/shapes.ts): the lists of names, and the maps.
export const PICKS_LISTS = ['rows', 'targets', 'done', 'clients', 'skipped'];
export const PICKS_MAPS = ['routes', 'scopes', 'names', 'roots', 'existing', 'tokens', 'recorded', 'apps'];

// The plan command's arguments (command.ts): the mode flags, the flags that take a value, the files a walk mode takes,
// and the usage it prints with a refusal.
export const MODE_FLAGS: Record<string, PlanMode> = { '--questions': 'questions', '--record': 'record', '--rewind': 'rewind', '--skip': 'skip' };
export const VALUE_FLAGS: Record<string, 'data' | 'connectors' | 'out'> = { '--data': 'data', '--connectors': 'connectors', '--out': 'out' };
export const WALK_FILES = 3;
export const USAGE =
    'usage: plan.mjs <inventory.json> <answers.json> [--out plan.json] [--data <dir>]\n' +
    '       plan.mjs --questions <inventory.json> [<picks.json>] [--data <dir>] [--connectors <Name>,<Name>]\n' +
    '       plan.mjs --record <inventory.json> <picks.json> <answers.json> <step.json> [--data <dir>] [--connectors <Name>,<Name>]\n' +
    '       plan.mjs --rewind <inventory.json> <picks.json> <answers.json> [<pick>] [--data <dir>] [--connectors <Name>,<Name>]\n' +
    '       plan.mjs --skip <inventory.json> <picks.json> <answers.json> <pick> [--data <dir>]';


// A Cursor copy that is only behind its list entry (behind-copy.ts): the env value that holds the cut-off, and the shape of a
// pinned package argument - `<package>@<version>`.
export const CUTOFF_ENV = 'npm_config_before';
export const PINNED_ARGUMENT = /^(.+)@(\d[^@]*)$/;

// spec D5: a server in both apps becomes Cursor only and changes scope family in one run
export const SCOPE_FAMILY = 'in both apps now - moving it to Cursor only and to another scope are two changes: change the apps first, apply, then the scope or the route';

// The two apps a server can be set up for, as a line names them.
export const APP_NAMES: Record<string, string> = { claude: 'Claude Code', cursor: 'Cursor' };

// The restart line's sentence for Cursor (spec D7): while a fetch is still to run it waits for it, since two first starts
// at once break an npx server.
export const CURSOR_RESTART = 'Restart Cursor, and approve the server when it asks.';
export const CURSOR_RESTART_AFTER_FETCH = 'After the fetch reports, restart Cursor, and approve the server when it asks.';
// where no entry was added or changed, Cursor asks for no approval
export const CURSOR_RESTART_PLAIN = 'Restart Cursor.';
export const CURSOR_RESTART_PLAIN_AFTER_FETCH = 'After the fetch reports, restart Cursor.';
