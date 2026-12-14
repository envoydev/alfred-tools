// The update command's named values.

// What the command exits with: done, an offer that failed or was not offered, a bad argument, no claude CLI.
export const EXIT_CODE = { ok: 0, failed: 1, usage: 2, noCli: 3 } as const;
// The command's switches and the flags that take a value, each with the UpdateArgs field it sets; --input is read apart.
export const SWITCHES = { '--check': 'check', '--questions': 'questions', '--json': 'json', '--no-refresh': 'no-refresh' } as const;
export const VALUED = { '--apply': 'apply', '--steps': 'steps', '--project': 'project', '--tmp': 'tmp', '--data': 'data' } as const;
export const INPUT_FLAG = '--input';
// AskUserQuestion's limit on a question's header, in characters.
export const MAX_HEADER_LENGTH = 12;
// How many offers 'All of them' names in its description before it counts the rest.
export const MAX_NAMED_OFFERS = 4;
// A marketplace entry's source kind whose files are read from GitHub (the plugin marketplace docs).
export const GITHUB_SOURCE = 'github';
// The new ways to pass data that remove something, each run as an apply call of its own (update --steps), with the words
// its call is described by: auto mode's classifier judges a call by what it names.
export const REMOVAL_WORDS: Readonly<Record<string, string>> = Object.freeze({
    'retired-server': 'Remove the retired server',
    'retired-plugin': 'Uninstall the retired plugin',
    'helper-foreign-file': 'Delete the left key helper',
});
// The words a note line of the apply starts with: the same note line is printed once in a run.
export const NOTE_PREFIX = 'note   ';
// The ids of an apply that runs no offer, and the step that says so.
export const NO_OFFER = 'none';
export const ALL_OFFERS = 'all';
// The answers to update's Cursor offer, passed as --input cursor-offer:<root>=<answer>.
export const CURSOR_ANSWER = { set: 'set', declined: 'declined' } as const;
